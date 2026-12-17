import { deepEqual, equal, match, rejects, throws } from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  comparePosts,
  parsePostSource,
  PostValidationError,
} from "../src/lib/post-source.ts";
import { loadPosts } from "../src/lib/posts.ts";

function source(fields: Record<string, unknown> = {}) {
  // JSON values are valid YAML and preserve the date's string type.
  return `---\n${
    Object.entries({
      title: "테스트 글",
      date: "2024-02-29",
      summary: "한 줄 요약",
      ...fields,
    }).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join("\n")
  }\n---\n\n본문\n`;
}

async function makeTempDir(): Promise<string> {
  return await mkdtemp(join(tmpdir(), "posts-test-"));
}

test("valid metadata preserves body and normalizes optional tags", () => {
  const result = parsePostSource(
    source({ title: " 제목 ", tags: [" deno ", "deno", "C++"] }),
    "posts/valid.md",
  );
  deepEqual(result.fields, {
    title: "제목",
    date: "2024-02-29",
    summary: "한 줄 요약",
    tags: ["deno", "C++"],
  });
  match(result.body, /본문/);
  deepEqual(parsePostSource(source(), "posts/no-tags.md").fields.tags, []);
});

test("required fields reject missing, blank and non-string values", () => {
  for (const field of ["title", "summary", "date"]) {
    for (const value of [null, "", "   ", 123, [], {}]) {
      throws(
        () => parsePostSource(source({ [field]: value }), "posts/bad.md"),
        (error: unknown) =>
          error instanceof PostValidationError &&
          error.message.includes("posts/bad.md") &&
          error.message.includes(field),
      );
    }
    const raw = source().split("\n").filter((line) =>
      !line.startsWith(`${field}:`)
    ).join("\n");
    throws(() => parsePostSource(raw, "posts/missing.md"), new RegExp(field));
  }
});

test("calendar validation rejects rollover dates and accepts leap years", () => {
  for (
    const date of [
      "2023-02-29",
      "2024-02-30",
      "2026-04-31",
      "2026-00-01",
      "2026-13-01",
      "2026-01-00",
      "2026-9-07",
      "0000-01-01",
      "2026-09-07T00:00:00Z",
    ]
  ) {
    throws(
      () => parsePostSource(source({ date }), "posts/date.md"),
      /posts\/date.md:.*date/,
    );
  }
  for (const date of ["2000-02-29", "2024-02-29", "2026-09-07"]) {
    equal(parsePostSource(source({ date }), "posts/date.md").fields.date, date);
  }
});

test("invalid tags are rejected instead of coerced", () => {
  for (const tags of ["deno", [1], [""], ["  "], null]) {
    throws(
      () => parsePostSource(source({ tags }), "posts/tags.md"),
      /posts\/tags.md:.*tags/,
    );
  }
});

test("malformed or missing YAML reports the filename", () => {
  for (
    const raw of [
      "본문만 있습니다",
      "---\ntitle: [\n---\n본문",
      "---\n- item\n---\n본문",
    ]
  ) {
    throws(() => parsePostSource(raw, "posts/broken.md"), /posts\/broken.md:/);
  }
});

test("front-matter is parsed with CRLF line endings", () => {
  const result = parsePostSource(
    source().replace(/\n/g, "\r\n"),
    "posts/crlf.md",
  );
  equal(result.fields.title, "테스트 글");
  equal(result.fields.date, "2024-02-29");
  match(result.body, /본문/);
});

test("date ties have stable slug order and identical entries compare equal", () => {
  const posts = [
    { date: "2026-09-07", slug: "z" },
    { date: "2026-09-06", slug: "old" },
    { date: "2026-09-07", slug: "a" },
  ];
  deepEqual([...posts].sort(comparePosts).map((p) => p.slug), [
    "a",
    "z",
    "old",
  ]);
  deepEqual([...posts].reverse().sort(comparePosts).map((p) => p.slug), [
    "a",
    "z",
    "old",
  ]);
  equal(comparePosts(posts[0], posts[0]), 0);
});

test("loadPosts collects every bad file's errors sorted instead of stopping early", async () => {
  const dir = await makeTempDir();
  try {
    await writeFile(join(dir, "valid.md"), source());
    await writeFile(join(dir, "z.md"), source({ title: "" }));
    await writeFile(join(dir, "a.md"), source({ date: "2026-02-30" }));
    await writeFile(join(dir, "notes.txt"), "not a post");
    await rejects(loadPosts(dir), (error: unknown) => {
      const lines = (error as Error).message.split("\n");
      equal(lines.length, 2);
      match(lines[0], /a\.md:.*date/);
      match(lines[1], /z\.md:.*title/);
      return true;
    });
    await rejects(() => loadPosts(join(dir, "missing")), /missing/);
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("loadPosts returns [] for an empty dir, sorts posts and surfaces bad posts", async () => {
  const dir = await makeTempDir();
  try {
    deepEqual(await loadPosts(dir), []);
    await writeFile(join(dir, "z.md"), source());
    await writeFile(join(dir, "a.md"), source());
    const posts = await loadPosts(dir);
    deepEqual(posts.map((p) => p.slug), ["a", "z"]);
    equal(posts[0].title, "테스트 글");
    match(posts[0].contentHtml, /본문/);
    await writeFile(join(dir, "broken.md"), source({ summary: "" }));
    await rejects(() => loadPosts(dir), /broken\.md:.*summary/);
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("loadPosts supports posts in year-based and nested subdirectories", async () => {
  const dir = await makeTempDir();
  try {
    await mkdir(join(dir, "2025"), { recursive: true });
    await mkdir(join(dir, "2026", "09"), { recursive: true });
    await writeFile(
      join(dir, "2025", "old-post.md"),
      source({ title: "2025 글", date: "2025-11-20" }),
    );
    await writeFile(
      join(dir, "2026", "09", "new-post.md"),
      source({ title: "2026 글", date: "2026-09-11" }),
    );
    await writeFile(
      join(dir, "root-post.md"),
      source({ title: "루트 글", date: "2026-01-01" }),
    );

    const posts = await loadPosts(dir);
    equal(posts.length, 3);
    deepEqual(
      posts.map((p: { slug: string }) => p.slug),
      ["new-post", "root-post", "old-post"],
    );
    equal(posts.find((p) => p.slug === "old-post")?.title, "2025 글");
    equal(posts.find((p) => p.slug === "new-post")?.title, "2026 글");
    equal(posts.find((p) => p.slug === "root-post")?.title, "루트 글");
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("duplicate slugs in different subdirectories are rejected", async () => {
  const dir = await makeTempDir();
  try {
    await mkdir(join(dir, "2025"), { recursive: true });
    await mkdir(join(dir, "2026"), { recursive: true });
    await writeFile(
      join(dir, "2025", "same-slug.md"),
      source({ title: "2025 버전", date: "2025-01-01" }),
    );
    await writeFile(
      join(dir, "2026", "same-slug.md"),
      source({ title: "2026 버전", date: "2026-01-01" }),
    );

    await rejects(loadPosts(dir), (error: unknown) => {
      match((error as Error).message, /중복된 slug "same-slug"/);
      match((error as Error).message, /2025/);
      match((error as Error).message, /2026/);
      return true;
    });
  } finally {
    await rm(dir, { recursive: true });
  }
});
