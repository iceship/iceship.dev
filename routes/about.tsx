import { Head } from "fresh/runtime";
import { define } from "../utils.ts";

export default define.page(function About() {
  return (
    <main id="main-content" tabIndex={-1} class="site-shell page-content">
      <Head>
        <title>소개 — iceship.dev</title>
      </Head>
      <div class="page-heading">
        <h1>소개</h1>
      </div>
      <div class="prose-blog">
        <p>
          안녕하세요, iceship입니다. 서울에서 일하는 개발자이고, 호주 매장에서
          쓰는 커머스 도구를 만듭니다.
        </p>
        <p>
          필요한 것은 직접 만들어 보고, 그 과정에서 막혔던 문제와 해결한 방법을
          이 블로그에 기록합니다.
        </p>
        <h2>주로 다루는 것</h2>
        <ul>
          <li>
            <strong>커머스</strong> — Shopify 앱, 매장 POS, 상품과 결제 연동
          </li>
          <li>
            <strong>홈랩</strong> — Proxmox, 네트워크, 스마트홈 자동화
          </li>
          <li>
            <strong>AI 에이전트</strong>{" "}
            — 로컬 모델과 코딩 에이전트를 실제 작업에 써 보기
          </li>
        </ul>
        <h2>이 블로그</h2>
        <p>
          Deno와 Fresh로 직접 만들고 꾸준히 다듬어 갑니다. 새 글은{" "}
          <a href="/rss.xml" f-client-nav={false}>RSS</a>로 받아볼 수 있습니다.
        </p>
        <h2>연락처</h2>
        <ul>
          <li>
            이메일: <a href="mailto:iceship@gmail.com">iceship@gmail.com</a>
          </li>
          <li>
            GitHub: <a href="https://github.com/iceship">github.com/iceship</a>
          </li>
        </ul>
      </div>
    </main>
  );
});
