import preact from "@astrojs/preact";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://iceship.dev",
  trailingSlash: "never",
  // /blog/글 주소를 blog/글.html로 만들어 기존 URL(끝 슬래시 없음)을 유지한다.
  build: { format: "file" },
  prefetch: { prefetchAll: true, defaultStrategy: "hover" },
  integrations: [preact()],
  vite: {
    plugins: [tailwindcss()],
    // 기본값이면 CSS 압축기가 animation-timeline을 animation 축약형에 합쳐
    // 스크롤 애니메이션이 브라우저에서 무시된다. 명시적 대상 버전으로 막는다.
    build: { cssTarget: ["chrome115", "safari17", "firefox128"] },
  },
});
