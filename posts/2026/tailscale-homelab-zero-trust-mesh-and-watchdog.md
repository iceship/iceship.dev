---
title: "Tailscale Subnet Router·Split DNS부터 외부 서버 잠금·24/7 워치독까지: 홈랩 원격 망 재설계 기록"
date: "2026-12-21"
tags: ["homelab", "tailscale", "security", "ansible", "unifi", "monitoring"]
summary: "서브넷 라우터와 Split DNS로 밖에서도 집처럼 코딩할 수 있게 만들고, 외부 클라우드 관리 UI를 tailscale serve로 잠근 뒤, 외부 서버 상태 통합과 Dead Man's Switch 워치독까지 한 번에 묶어낸 하루의 기록."
---

홈랩과 외부 클라우드 서버를 Tailscale 단방향 메시로 묶어두고 나니, 막상 쓰다 보니 아쉬운 점들이 하나씩 보이기 시작했다.

1. 밖에서 홈랩 내부 서비스(Home Assistant, Proxmox 노드, 라우터 UI, 로컬 LLM)에 들어가려면 매번 Tailscale을 끄고 라우터 WireGuard(`home-wg`)로 갈아타야 했다.
2. 반대로 외부 VPS에서 돌고 있는 Uptime Kuma나 Coolify 관리 페이지는 여전히 공용 `443` 포트로 열려 있었다.
3. 통합 대시보드(`dash.lab.example.net`)에서는 홈랩 내부만 보이고, 정작 외부 클라우드 5대의 상태나 APT 업데이트 여부는 SSH로 일일이 들어가 봐야 했다.
4. 그리고 제일 근본적인 불안 하나 — **집 인터넷이 통째로 끊기거나 메인 호스트가 정전으로 꺼지면, 집 안에 있는 대시보드도 알림을 못 보낸다.**

오늘 하루 동안 이 네 가지를 전부 손봤다. 작업 자체도 재밌었지만 중간중간 **생각지 못한 네트워크·프록시·Ansible 함정**을 꽤 많이 밟아서, 같은 실수를 반복하지 않으려고 과정과 삽질 포인트를 정리해 둔다. *(본문 내 IP 대역, 도메인, 호스트명, 포트, 토큰 식별자는 모두 가상의 값으로 치환했다.)*

---

## 1. Subnet Router: 전체 대역 대신 4개 VLAN만 골라 광고하기

처음엔 Home Assistant나 Proxmox마다 Tailscale을 개별로 깔까 고민했는데, 라우터나 NAS처럼 설치 자체가 불가능한 장비도 있고 관리 포인트만 늘어난다. 대신 기존에 `/dev/net/tun` 패스스루가 잡혀 있고 전 VLAN에 도달 가능한 `docker-host`(`100.64.11.10`)를 **Subnet Router**로 쓰기로 했다.

여기서 중요했던 게 **어떤 서브넷을 광고할 것인가**였다.

```text
172.24.0.0/16 전체 광고 ❌  (재택 Wi-Fi/게이트웨이와 라우팅 충돌 위험)

필요한 4개 VLAN만 선택 광고 ✅
├── 172.24.11.0/24  (하이퍼바이저 관리망: node-a ~ node-d)
├── 172.24.44.0/24  (핵심 서버·DB·Docker·라우터 UI 172.24.44.1)
├── 172.24.55.0/24  (IoT·스마트홈: Home Assistant, MQTT, Zigbee)
└── 172.24.66.0/24  (사설 역방향 프록시: 172.24.66.20)
```

재택 클라이언트 대역(`172.24.22.0/24`)과 기본 게이트웨이 대역(`172.24.33.0/24`)은 일부러 광고에서 뺐다. 그리고 라우터 관리 UI가 서버망 게이트웨이 주소(`172.24.44.1`)로도 동일하게 응답하는 걸 확인해, `172.24.33.1`과 부딪힐 일 없이 라우터까지 안전하게 접근할 수 있게 됐다.

```bash
# docker-host에서 IP 포워딩 영속화 후 4개 서브넷만 광고
echo "net.ipv4.ip_forward = 1" > /etc/sysctl.d/99-tailscale.conf
sysctl -p /etc/sysctl.d/99-tailscale.conf
tailscale set --advertise-routes=172.24.11.0/24,172.24.44.0/24,172.24.55.0/24,172.24.66.0/24
```

### 외부 서버·KVM 격리는 ACL `tests`로 못 박기

서브넷을 광고하더라도 **외부 VPS, 원격 Mac, KVM 장비가 홈랩 `172.24.x.x`로 들어오면 안 된다.** 기존 단방향 ACL에서 `dst: ["*"]`는 `autogroup:member`(본인 노트북·폰)에만 열려 있었지만, 실수로 정책이 풀리지 않도록 Tailscale ACL의 `tests` 블록에 허용·차단 테스트를 직접 넣었다.

```json
{
  "tests": [
    {
      "src": "admin@example.com",
      "accept": [
        "172.24.11.240:8006",
        "172.24.44.1:443",
        "172.24.55.100:8123",
        "172.24.66.20:443"
      ]
    },
    {
      "src": "tag:external-server",
      "deny": [
        "tag:homelab-ops:22",
        "172.24.44.1:443",
        "172.24.55.100:8123",
        "172.24.66.20:443"
      ]
    }
  ]
}
```

실제로 외부 VPS(`vps-exit`)에 들어가서 확인해 보니 `docker-host` 피어의 `AllowedIPs` 자체에 `172.24.x.x`가 아예 내려오지 않았고 TCP 연결도 전부 차단됐다.

### 여행용 라우터(GL.iNet)와의 역할 분담

출장이나 여행 때 들고 다니는 여행용 라우터에 이미 집 WireGuard(`home-wg`, `172.24.77.0/24`)가 물려 있어서, 상황별 동선을 한 번에 정리했다.

| 상황 | 노트북 `Use Tailscale subnets` | 홈랩(`*.lab.example.net`, `172.24.x.x`) 경로 |
| :--- | :---: | :--- |
| 집 Wi-Fi / 유선 | **OFF** | 로컬 LAN → 라우터 직결 (최대 속도) |
| 여행 중 여행용 라우터(`home-wg` ON) | **OFF** *(이중 VPN 방지)* | 여행용 라우터 → WireGuard → 집 라우터 직통 |
| 카페·5G 직접 연결 / UDP 차단 호텔 | **ON** | Tailscale(443 DERP 통과) → `docker-host` |

핵심은 **여행용 라우터(`home-wg`)에 이미 붙어 있을 때는 기기의 `Use Tailscale subnets`를 꺼두는 것**이다. 둘 다 켜면 패킷이 WireGuard를 타고 집에 간 뒤 다시 Tailscale로 1홉을 도는 이중 우회가 생기기 때문이다. `home-wg`는 메인 서버가 완전히 꺼졌을 때의 하드웨어 비상 진입로(Break-glass)로 그대로 남겨뒀다.

---

## 2. `dig @1.1.1.1`에 속았다: 라우터 UDP 53 가로채기와 Split DNS

Subnet Router를 붙이고 나서 외부에서 `*.lab.example.net`이 바로 열릴 거라 생각했는데, 여기서 흥미로운 착각을 하나 짚고 넘어갔다.

집 안에서 `dig @1.1.1.1 portainer.lab.example.net`을 쳤을 때 사설 프록시 IP(`172.24.66.20`)가 나오길래 공인 DNS에 사설 IP가 들어있는 줄 알았는데, **UniFi 라우터(광고 차단 기능 포함)가 LAN 내부에서 나가는 UDP 53 DNS 쿼리를 투명하게 가로채서 대신 응답해 주고 있었던 것**이었다.

암호화된 Cloudflare DoH(`https://cloudflare-dns.com/dns-query`)와 외부 VPS에서 직접 조회해 보니 진짜 상태는 이랬다.

- **외부 노출이 필요한 스마트홈 (`ha.lab.example.net`)**: 공인 DNS → Cloudflare Proxy → `cloudflared` 터널
- **나머지 내부 서비스 (`dash`, `portainer`, `git`, `pve.lab.example.net`)**: 공인 DNS에는 **아예 없음 (`NXDOMAIN`)**, 오직 집 라우터 내부 DNS에만 등록됨

공인 DNS에 존재조차 하지 않으니 보안상으로는 최고지만, 밖에서 노트북으로 코딩할 때 `git push`(`git.lab.example.net`)가 안 풀리는 문제가 남는다. 이걸 **Tailscale Split DNS**로 해결했다.

```text
Tailscale Admin Console → DNS → Add nameserver → Custom
- Nameserver: 172.24.44.1 (집 라우터 내부 DNS)
- Restrict to domain (Split DNS): ON → lab.example.net
- Use with exit node: ON (해외 Exit Node 사용 중에도 내부 도메인 유지)
```

이렇게 설정하면 **전역 DNS(`Override local DNS`)는 건드리지 않기 때문에**:
- 일반 인터넷 사이트는 집에서는 기존 라우터 DNS(**UniFi 광고 차단 100% 유지**), 밖에서는 현지 DNS를 그대로 탄다.
- 오직 **`*.lab.example.net`**만 집 라우터(`172.24.44.1`)로 가서 `172.24.66.20`으로 풀린다.
- 5G 스마트폰과 카페 노트북에서 `Use Tailscale subnets` + `Use Tailscale DNS`만 켜면, 집과 똑같이 `git push`와 `dash.lab.example.net`, `portainer.lab.example.net`이 열린다.

---

## 3. 외부 클라우드 관리 UI 잠그기: `Host` 헤더 위조와 `tailscale serve`

외부 클라우드에 올려둔 두 관리 도구가 여전히 공용 `443`으로 열려 있었다.

1. **`cloud-arm`의 Uptime Kuma** (`kuma.example.com`)
2. **`paas-node`의 Coolify 관리 패널** (`paas.example.com`)

처음엔 "DNS만 사설 IP로 바꾸면 되지 않나?" 싶었지만, 두 서버 모두 실제 서비스 앱(`app.example.com` 등) 때문에 **공용 `80`/`443` 포트가 인터넷에 열려 있다.** 만약 프록시에 도메인 규칙을 그대로 둔 채 DNS만 바꾸면, 공격자가 서버의 공용 IP로 직접 접속하면서 HTTP `Host:` 헤더만 위조해 관리자 로그인 화면에 들어올 수 있다.

그래서 아예 **공용 프록시 경로를 없애고 `tailscale serve`로 분리**했다.

### 1) Uptime Kuma (`cloud-arm`)

컨테이너 포트 바인딩을 `0.0.0.0`이 아닌 Tailscale IP(`100.64.22.22:3001:3001`)로 고정하고 공용 Caddy 라벨을 제거했다. 그리고 `tailscale serve`를 켰다.

```bash
docker exec tailscale tailscale serve --bg http://100.64.22.22:3001
```

이렇게 하면 `https://cloud-arm.tail9f3c2.ts.net`으로 **Tailnet 내부 전용 Let's Encrypt HTTPS 인증서**가 자동 발급된다. 공인 DNS(`1.1.1.1`)에는 이름조차 안 나오고, Tailscale ACL상 본인 기기(`autogroup:member`)만 접속할 수 있다. *(추후 서버에 다른 서비스를 더 올릴 때 필요하면 `kuma.lab.example.net`으로 통합할 여지도 남겨뒀다.)*

### 2) Coolify (`paas-node`): 웹훅·헬스체크만 남기고 전부 `403`

Coolify는 Git 저장소에서 자동 배포를 트리거하는 **`/webhooks/*` 엔드포인트**가 공용 인터넷에서 계속 들어와야 했다. 그래서 공용 Caddy 설정에서는 `/webhooks/*`와 상태 감시용 `/api/health`(본문 `OK`만 반환) 2개만 남기고 나머지는 모두 `403 Forbidden`을 돌려주게 막았다.

```caddyfile
https://paas.example.com {
    encode zstd gzip
    handle /webhooks/* {
        reverse_proxy coolify:8080
    }
    handle /api/health {
        reverse_proxy coolify:8080
    }
    handle {
        respond "Forbidden" 403
    }
}
```

관리 UI는 `tailscale serve`로만 접속한다. 실시간 빌드 로그(`/app`)와 웹 터미널(`/terminal/ws`) WebSocket 포트까지 같이 연결해 두니 기능 제약도 없다.

```bash
tailscale serve --bg http://127.0.0.1:8000
tailscale serve --bg --set-path=/app http://127.0.0.1:6001/app
tailscale serve --bg --set-path=/terminal/ws http://127.0.0.1:6002/terminal/ws
```

> **오늘 밟은 실수 ① (`caddy-docker-proxy` 리로드 함정)**
>
> `coolify.caddy`를 고친 뒤 반영하려고 `docker exec coolify-proxy caddy reload --config /dynamic/Caddyfile`을 실행했다가, **Docker 라벨로 자동 생성되어 있던 공개 서비스(`app.example.com`) 라우트까지 순간 날아가면서 `525` 에러가 떴다.** `caddy-docker-proxy`는 컨테이너가 시작할 때 Docker 소켓 라벨과 `/dynamic/*.caddy`를 합쳐서 메모리에 올리므로, 파일만 수정한 뒤에는 수동 `caddy reload` 대신 **`docker restart coolify-proxy`**를 해야 기존 앱 라우트가 안 깨진다.

*(추가 팁: `cloud-arm`이나 `paas-node`처럼 호스트 `0.0.0.0:443`을 이미 리버스 프록시가 쓰고 있어도, `tailscaled`는 Tailnet 인터페이스로 들어오는 패킷을 받아 `tailscale serve`를 정상 처리한다. 처음 TLS 핸드셰이크를 걸 때 DNS-01 인증서 발급 때문에 30초 정도 걸릴 수 있는데, 한 번 발급되면 그다음부터는 즉시 응답한다.)*

---

## 4. 외부 서버 5대 상태·Docker·APT를 홈랩 대시보드에 통합하기

이제 외부 서버가 5대(`vps-exit`, `cloud-arm`, `vps-app1`, `vps-app2`, `paas-node`)로 늘어나다 보니, 대시보드 한 화면에서 CPU·메모리·디스크·Docker 컨테이너·APT 대기 패키지까지 같이 보고 싶었다.

별도의 Python 수집 컨테이너를 띄우고 OVH·Hetzner·OCI API 키를 전부 발급받는 방법도 있었지만, **이미 `ansible-ctrl → tag:external-server` 단방향 Tailscale SSH가 열려 있는데 굳이 클라우드 API 키를 늘릴 필요가 없었다.** 기존 홈랩 LXC 업데이트 스캔과 완전히 같은 구조를 재사용했다.

```text
[Semaphore 15분 크론 / 대시보드 버튼]
   │
   ▼
[ansible-ctrl] ──(Tailscale 단방향 SSH)──▶ 외부 서버 5대 (CPU/RAM/DSK/Docker/APT)
   │
   ▼ 원자적 JSON 저장
[docker-host:/var/lib/homelab/dashboard-data/external-servers.json]
   │
   ▼ 읽기 전용 대시보드 API (/api/external-servers)
[dash.lab.example.net]
```

이 구조의 장점은 **웹 대시보드 컨테이너 자체에는 SSH 개인키나 클라우드 API 키가 단 하나도 들어가지 않는다**는 점이다. 대시보드는 볼륨의 JSON을 읽기만 하고, 원클릭 업그레이드를 누를 때도 확인 모달을 거친 뒤 Semaphore API에 가드 코드(`CONFIRM-APT-UPGRADE`)를 넘겨 실행 상태를 폴링할 뿐이다.

### 구현 중 만난 현실적인 디테일 2가지

1. **`NOPASSWD sudo` 없는 서버에 대한 우아한 폴백 (`canUpgrade`)**
   - 4대는 root 또는 passwordless sudo가 가능했지만, `cloud-arm`의 관리 계정은 `docker` 그룹과 `apt-get -s upgrade` 시뮬레이션 조회만 되고 passwordless `sudo`가 막혀 있었다.
   - 보안상 `sudoers`를 억지로 풀기보다는, 수집 스크립트가 `canUpgrade` 플래그를 동적으로 판별하도록 했다. 5대 모두 상태·Docker·APT 대기 건수는 정상 수집하되, `canUpgrade: false`인 서버는 대시보드에서 업그레이드 버튼 대신 **`수동`** 배지로 표시한다.

2. **오늘 밟은 실수 ② (Ansible 인라인 Python과 Jinja2 중괄호 충돌)**
   - 플레이북 안의 인라인 Python 스크립트에 Docker 컨테이너 상태를 뽑으려고 `docker ps -a --format "{{.Names}}\t{{.State}}\t{{.Status}}"`를 적었더니, 실행 순간 Ansible Jinja2 엔진이 `{{.Names}}`를 템플릿 문법으로 해석해 **`Syntax error in template: unexpected '.'`**를 뿜었다.
   - `chr(123) * 2`와 `chr(125) * 2`로 중괄호 문자열을 조립해 아예 Jinja2 파서 눈에 띄지 않게 피해 갔다.
   - 또한 Semaphore는 저장소의 `inventory.ini`가 아니라 자체 DB 인벤토리를 쓰므로, Semaphore UI/API 인벤토리에도 `[external_servers]` 그룹을 똑같이 반영해야 `groups['external_servers']`가 잡힌다.

---

## 5. 집 정전·인터넷 단선 대비: 24/7 Dead Man's Switch 워치독

여기까지 해놓고 마지막 빈틈을 점검했다.
홈랩 대시보드는 내부 22개 서비스를 60초마다 감시해 Discord로 경보를 보내고, 외부 Uptime Kuma(`cloud-arm`)는 외부 서비스들을 감시해 Telegram으로 경보를 보낸다. 그런데 **만약 집 인터넷이 끊기거나 메인 호스트가 멈추면?**

집 안에 있는 대시보드와 Semaphore는 **둘 다 인터넷이 끊겨 알림 자체를 보낼 수 없다.**

이걸 해결하는 가장 단순하고 확실한 방법이 **Dead Man's Switch(하트비트 Push 모니터)**다. 방향이 중요하다.

- 보안 ACL 때문에 외부 `cloud-arm`은 홈랩으로 먼저 접속할 수 없다.
- 반대로 홈랩 `docker-host`는 `cloud-arm:3001`로 **정방향 통신이 허용**되어 있다.

```text
[매 2분마다 docker-host systemd 타이머]
  1) http://127.0.0.1:18080/health 체크 (대시보드 생존 확인)
  2) 성공 시 Tailscale로 http://100.64.22.22:3001/api/push/<secret>?status=up&ping=... 전송
  3) 집 정전/단선/대시보드 장애로 5분(180s + 60s×2) 이상 끊기면
     → 외부 cloud-arm의 Uptime Kuma가 Telegram으로 즉시 다운 경보 발송!
```

`docker-host`에는 `/etc/homelab/watchdog.env`(`chmod 600`)에 Push URL을 분리해 로그에 토큰이 남지 않게 했고, 3분 주기에 60초×2회 재시도(총 ~5분 유예)를 줘서 대시보드 컨테이너 재배포(10~20초) 때마다 거짓 경보가 울리지 않도록 맞췄다.

*(작은 교훈: 예전 도메인을 닫아두고 Uptime Kuma **Settings → General → Primary Base URL**을 안 바꾸면, Push 모니터 편집 화면에 예전 도메인이 예시로 뜬다. 실제 수신은 토큰 경로로만 동작하므로 문제없지만, Base URL을 `https://cloud-arm.tail9f3c2.ts.net`으로 바꿔두면 알림 링크까지 깔끔하게 일치한다.)*

---

## 6. 마무리 정리: 토큰 폐기 & 최종 네트워크 지도

작업을 마치고 난 뒤 제일 먼저 한 일은 **오늘 설정 자동화에 잠깐 썼던 임시 Tailscale API 토큰을 서버와 macOS Keychain 양쪽에서 모두 폐기·삭제**하고, 몇 달간 접속 기록이 없던 유령 기기들을 Tailnet에서 정리한 것이다.

최종적으로 내 노트북과 스마트폰의 접속 규칙은 이렇게 단순해졌다.

- **집 Wi-Fi / 여행용 라우터(`home-wg` ON)**: `Use Tailscale subnets = OFF`, `Use Tailscale DNS = ON`
  - 집 서비스는 로컬/WireGuard 직결, 외부 서버(`*.tail9f3c2.ts.net`)만 Tailscale 직결, UniFi 광고 차단 100% 유지
- **카페 / 5G 직접 연결**: `Use Tailscale subnets = ON`, `Use Tailscale DNS = ON`
  - Split DNS 덕분에 `git.lab.example.net`, `dash.lab.example.net`, `portainer.lab.example.net` 전부 집과 동일하게 사용
- **외부 타인 기준 노출 면적**: 공용 포트 `22`/관리 포트 전면 차단, Uptime Kuma·Coolify 관리 UI `tailscale serve` 전용, 내부 도메인 공인 DNS 미등록, 집 단절 시 5분 내 Telegram 경보

"편의성"을 올리면서도 오히려 "외부 노출 면적"은 어제보다 훨씬 더 줄어들었다. 이제 밖에서 노트북 펴고 작업할 때 VPN 껐다 켰다 할 일이 없어졌다.
