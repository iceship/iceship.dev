---
title: "마크다운으로 글 쓰는 법"
date: "2026-09-07"
tags: ["blog"]
summary: "posts 폴더에 md 파일 하나 만들면 글이 된다"
---

> 이후 글이 연도별 폴더로 옮겨졌고 블로그도 Fresh에서 Astro로 바뀌어서, 아래 경로
> 안내를 지금 구조에 맞게 고쳤다. (2026년 12월)

`posts/2026/내-글-slug.md`처럼 연도 폴더 안에 파일을 만들면 `/blog/내-글-slug`로
바로 보인다. 폴더가 달라도 파일명(slug)은 겹치면 안 된다.

## front-matter 규칙

```md
---
title: "제목"
date: "2026-09-07"
tags: ["blog"]
summary: "목록에 보이는 한 줄 요약"
---
```

- `slug` = 파일명 (영문, 하이픈 권장)
- `date` = `YYYY-MM-DD`
- 본문은 GitHub Flavored Markdown

## 다음 글 아이디어

- Deno Deploy 연결 후기
- Fresh 2에서 RSS 만드는 법
