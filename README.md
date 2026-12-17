# iceship.dev

[iceship.dev](https://iceship.dev)는 Astro 기반의 미니멀 개인 기술 블로그입니다.
글은 연도별 마크다운 파일(`posts/YYYY/*.md`)로 관리되며, 빌드 시 모든 페이지와
RSS, 사이트맵, 검색 데이터를 정적 파일로 생성합니다.

## 기술 스택

| 분류     | 기술                              |
| -------- | --------------------------------- |
| Framework | [Astro](https://astro.build/) 7 (정적 빌드) |
| Runtime  | [Node.js](https://nodejs.org/) 24 |
| UI       | [Preact](https://preactjs.com/) (`@astrojs/preact`) |
| Styling  | [Tailwind CSS](https://tailwindcss.com/) 4 (`@tailwindcss/vite`) |
| Markdown | [Marked](https://marked.js.org/) + [Prism.js](https://prismjs.com/) |
| Front-matter | [yaml](https://github.com/eemeli/yaml) |

## 폴더 구조

```text
├── posts/                  # 블로그 글 마크다운 파일 (연도별 폴더, 재귀 탐색)
├── public/                 # 정적 파일 (favicon, robots.txt, og-image 등)
│   └── images/blog/        # 글 본문에서 사용하는 이미지
├── scripts/
│   └── optimize-images.ts  # 이미지 최적화 스크립트 (sharp)
├── src/
│   ├── components/         # UI 컴포넌트 (Preact island 및 Astro 컴포넌트)
│   ├── layouts/
│   │   └── Base.astro      # 전체 페이지 레이아웃
│   ├── lib/
│   │   ├── posts.ts        # 마크다운 파싱, 렌더링, 읽는 시간 계산
│   │   └── post-source.ts  # front-matter 파싱 및 검증
│   ├── pages/
│   │   ├── index.astro     # 홈
│   │   ├── about.astro     # 소개
│   │   ├── en.astro        # 영문 소개
│   │   ├── 404.astro       # 에러 페이지
│   │   ├── blog/           # 글 목록 및 상세 페이지
│   │   ├── rss.xml.ts      # RSS 피드 (정적 엔드포인트)
│   │   ├── sitemap.xml.ts  # 사이트맵 (정적 엔드포인트)
│   │   └── search.json.ts  # 검색용 데이터 (정적 엔드포인트)
│   └── styles/
│       └── global.css      # Tailwind 및 전역 스타일
├── tests/                  # 단위 테스트
├── deploy/
│   ├── nginx-site.conf     # nginx 서버 설정
│   └── nginx-common.conf   # nginx 공통 설정
├── astro.config.mjs        # Astro 설정
└── package.json
```

## 시작하기

Node.js 24 이상이 필요합니다.

```bash
npm install        # 의존성 설치
npm run dev        # 개발 서버 실행
npm run build      # 프로덕션 빌드 (dist/)
npm run preview    # 빌드 결과 미리보기
npm run check      # 타입 검사
npm run test       # 단위 테스트 실행
npm run optimize:images  # 이미지 최적화
```

## 글 작성 가이드

`posts/` 디렉터리에 연도별 폴더(예: `posts/2026/`)를 만들고 `[슬러그].md`
파일을 추가하면 파일명이 곧 글의 고유 주소가 됩니다.
예: `posts/2026/matter-thread-recovery.md` →
`https://iceship.dev/blog/matter-thread-recovery`

- 하위 폴더(예: `posts/2026/09/글이름.md`)도 재귀적으로 자동 인식하며, URL은
  언제나 `/blog/[slug]` 형태입니다.
- 서로 다른 폴더라도 슬러그(파일명)는 중복되면 안 됩니다.

### Front-matter 필드 규칙

| 필드      | 필수 여부 | 타입       | 형식 및 설명                                                                                                                           |
| :-------- | :-------: | :--------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| `title`   | **필수**  | `string`   | 글 제목 (따옴표로 감싸기)                                                                                                              |
| `date`    | **필수**  | `string`   | 발행일. 따옴표로 감싼 `"YYYY-MM-DD"` 문자열 (예: `"2026-09-11"`). 실제로 있는 날짜가 아니면 빌드가 실패합니다. |
| `summary` | **필수**  | `string`   | 글 목록 카드 및 SNS OpenGraph 요약문 (`description`이 아닌 `summary` 사용)                                                             |
| `tags`    |   선택    | `string[]` | 태그 목록. 소문자/케밥케이스 인라인 배열 권장 (예: `["proxmox", "ha", "zfs"]`)                                                         |

### 본문 작성 규격

- 본문 소제목은 `##` (h2) 또는 `###` (h3)부터 시작하며, 목차에 자동 수집되고
  `#` 앵커 링크가 생성됩니다.
- 코드 블록에는 언어 식별자와 무관하게 복사 버튼이 항상 붙습니다. 하이라이팅은
  Prism 기본 언어(`html`, `css`, `javascript` 등)와 `src/lib/posts.ts`에서 추가로
  import한 언어(`typescript`, `jsx`, `tsx`, `json`, `markdown`, `bash`, `yaml`)에만
  적용되고, 그 외 언어는 일반 텍스트로 출력됩니다.
- 이미지는 `public/images/blog/`에 저장하고 다음과 같이 첨부합니다.
  `![대체 텍스트 및 캡션](/images/blog/example.webp)` — 대체 텍스트(alt)를
  작성하면 이미지 하단에 캡션이 자동 생성되며, 지연 로딩이 자동 적용됩니다.
- 링크는 `http(s)://`, `/`, `#`, `mailto:`로 시작하는 href만 허용하고 나머지
  (상대 경로 포함)는 `#`으로 바뀝니다. `http://`/`https://` 외부 링크에는
  `target="_blank" rel="noopener noreferrer"`가 자동 부여됩니다.
- `npm run optimize:images`는 `public/images/blog/`의 PNG/JPG를 최대 너비
  1400px WebP로 변환하고 원본을 삭제합니다. `posts/` 아래 모든 글(연도별 폴더
  포함)의 이미지 경로도 자동으로 바뀝니다.

### 템플릿 예시

````markdown
---
title: "게시글 제목을 입력하세요"
date: "2026-09-11"
tags: ["proxmox", "linux", "automation"]
summary: "글 목록 카드 및 SNS 공유 메타태그에 노출될 1~2줄 요약문입니다."
---

글 도입부 본문입니다.

## 1. 첫 번째 주제

코드 예시입니다:

```bash
npm run check
```

## 2. 두 번째 주제

![시스템 아키텍처 다이어그램](/images/blog/architecture-sample.webp)
````

## 배포

Pull Request에서는 검사와 빌드만 수행합니다. `main`에 push하면 검사와 빌드를
거쳐 통과했을 때만 정적 파일(`dist/`)을 rsync로 서버에 올립니다. 이 과정에서
서버에서 `dist/`에 없는 파일은 삭제됩니다.

배포에는 `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_HOST` GitHub Secrets가
필요합니다. nginx 설정 파일은 CI가 배포하지 않으므로 서버에 직접 반영해야 하며,
서버 내 경로는 각 파일의 주석을 참고하세요.
