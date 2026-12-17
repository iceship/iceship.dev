import {
  comparePosts,
  parsePostSource,
  postFileError,
} from "./post-source.ts";
import { basename, join } from "node:path";
import { readFile, readdir } from "node:fs/promises";
import { Marked } from "marked";
import Prism from "prismjs";
import "prismjs/components/prism-typescript.js";
import "prismjs/components/prism-javascript.js";
import "prismjs/components/prism-jsx.js";
import "prismjs/components/prism-tsx.js";
import "prismjs/components/prism-json.js";
import "prismjs/components/prism-markdown.js";
import "prismjs/components/prism-bash.js";
import "prismjs/components/prism-yaml.js";
import "prismjs/components/prism-css.js";

export interface TocItem {
  id: string;
  text: string;
  level: number;
}

export interface PostMeta {
  slug: string;
  title: string;
  date: string; // YYYY-MM-DD
  tags: string[];
  summary: string;
  readingTime: string;
}

export interface Post extends PostMeta {
  /** 렌더링된 HTML */
  contentHtml: string;
  /** 목차 목록 (h2, h3) */
  toc: TocItem[];
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s\uAC00-\uD7A3\u3131-\u3163-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function calculateReadingTime(text: string): string {
  const clean = text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/<[^>]*>/g, "")
    .trim();
  const cjkChars = (clean.match(/[\uAC00-\uD7A3\u4E00-\u9FFF]/g) || []).length;
  const nonCjkWords = clean
    .replace(/[\uAC00-\uD7A3\u4E00-\u9FFF]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 0).length;

  const minutes = Math.ceil(cjkChars / 400 + nonCjkWords / 200);
  return `${Math.max(1, minutes)}분 소요`;
}

async function renderMarkdown(
  body: string,
): Promise<{ contentHtml: string; toc: TocItem[] }> {
  const toc: TocItem[] = [];
  const seenIds = new Map<string, number>();

  const marked = new Marked({
    renderer: {
      heading(
        this: { parser: { parseInline(tokens?: unknown[]): string } },
        { tokens, depth, text }: {
          tokens: unknown[];
          depth: number;
          text: string;
        },
      ) {
        let baseId = slugify(text);
        if (!baseId) baseId = `heading-${depth}`;
        const count = seenIds.get(baseId) ?? 0;
        seenIds.set(baseId, count + 1);
        const id = count > 0 ? `${baseId}-${count}` : baseId;

        if (depth === 2 || depth === 3) {
          toc.push({ id, text, level: depth });
        }

        const innerHtml = this.parser.parseInline(tokens);
        return `<h${depth} id="${id}" class="group flex items-center scroll-mt-20"><span>${innerHtml}</span><a href="#${id}" class="heading-anchor opacity-0 group-hover:opacity-100 transition-opacity ml-2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 select-none text-base" aria-label="${
          escapeHtml(text)
        } 링크">#</a></h${depth}>\n`;
      },
      code({ text, lang }: { text: string; lang?: string }) {
        const language = lang && Prism.languages[lang] ? lang : null;
        const highlighted = language
          ? Prism.highlight(text, Prism.languages[language], language)
          : escapeHtml(text);
        const langClass = language ? ` language-${language}` : "";
        return `<div class="code-block relative group">
<pre class="language-${
          lang || "text"
        }"><code class="${langClass}">${highlighted}</code></pre>
<button type="button" class="code-copy-btn absolute top-3 right-3 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity text-xs px-2 py-1 rounded bg-neutral-800/90 text-neutral-300 hover:text-white border border-neutral-700/80 hover:border-neutral-500 backdrop-blur-sm select-none" data-code="${
          escapeHtml(text)
        }" aria-label="Copy code">Copy</button>
</div>\n`;
      },
      link(
        { href, title, text }: {
          href: string;
          title?: string | null;
          text: string;
        },
      ) {
        // javascript:, data:, vbscript: 등 위험한 프로토콜 차단
        const sanitizedHref = /^(?:https?:\/\/|\/|#|mailto:)/i.test(href)
          ? href
          : "#";
        const isExternal = sanitizedHref.startsWith("http://") ||
          sanitizedHref.startsWith("https://");
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
        const externalAttrs = isExternal
          ? ' target="_blank" rel="noopener noreferrer"'
          : "";
        return `<a href="${
          escapeHtml(sanitizedHref)
        }"${titleAttr}${externalAttrs}>${text}</a>`;
      },
      image({ href, title, text }: {
        href: string;
        title?: string | null;
        text: string;
      }) {
        const sanitizedHref = /^(?:https?:\/\/|\/)/i.test(href) ? href : "";
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
        const altText = escapeHtml(text);
        const caption = altText
          ? `<figcaption class="image-caption">${altText}</figcaption>`
          : "";
        return `<figure class="post-figure"><img src="${
          escapeHtml(sanitizedHref)
        }" alt="${altText}"${titleAttr} loading="lazy" decoding="async" class="post-image" />${caption}</figure>\n`;
      },
    },
  });

  const contentHtml = await marked.parse(body, { breaks: false });
  return {
    contentHtml: typeof contentHtml === "string" ? contentHtml : "",
    toc,
  };
}

export interface PostFileEntry {
  slug: string;
  filePath: string;
}

async function collectMarkdownFiles(dir: string): Promise<string[]> {
  const files: string[] = [];

  async function walk(currentDir: string): Promise<void> {
    const entries = await readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        files.push(fullPath);
      }
    }
  }

  try {
    await walk(dir);
  } catch (error) {
    throw postFileError(dir, error);
  }

  return files.sort();
}

/**
 * 빌드 시점에만 실행된다. 하위 폴더까지 모든 .md를 파일 경로 순으로 읽고,
 * 잘못된 글/중복 slug를 첫 오류에서 멈추지 않고 모두 모아서 정렬된 메시지로 던진다.
 */
export async function loadPosts(
  dir: string = join(process.cwd(), "posts"),
): Promise<Post[]> {
  const files = await collectMarkdownFiles(dir);

  const issues: string[] = [];
  const seen = new Map<string, string>();
  const valid: PostFileEntry[] = [];
  for (const filePath of files) {
    const slug = basename(filePath).replace(/\.md$/, "");
    const existing = seen.get(slug);
    if (existing) {
      issues.push(
        `${filePath}: 중복된 slug "${slug}"가 발견되었습니다. 이미 "${existing}"에서 사용 중입니다.`,
      );
    } else {
      seen.set(slug, filePath);
      valid.push({ slug, filePath });
    }
  }

  const results = await Promise.allSettled(
    valid.map(async ({ slug, filePath }) => {
      try {
        const raw = await readFile(filePath, "utf8");
        const { fields, body } = parsePostSource(raw, filePath);
        const { contentHtml, toc } = await renderMarkdown(body);
        const post: Post = {
          slug,
          ...fields,
          readingTime: calculateReadingTime(body),
          contentHtml,
          toc,
        };
        return post;
      } catch (error) {
        throw postFileError(filePath, error);
      }
    }),
  );

  const parseErrors = results.flatMap((result) =>
    result.status === "rejected" ? [String((result.reason as Error).message)]
    : []
  );
  const errors = [...issues, ...parseErrors].sort();
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }

  const posts = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : []
  );
  return posts.sort(comparePosts);
}

let cachedPosts: Promise<Post[]> | null = null;

/** 프로덕션(빌드)에서는 한 번만 계산해 재사용하고, 개발 중에는 매번 다시 읽는다. */
export const getPosts = (): Promise<Post[]> => {
  if (process.env.NODE_ENV === "production" && cachedPosts) {
    return cachedPosts;
  }
  cachedPosts = loadPosts();
  return cachedPosts;
};
