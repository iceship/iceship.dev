import { getPosts } from "../lib/posts.ts";

export async function GET(): Promise<Response> {
  const posts = await getPosts();
  const searchData = posts.map((post) => ({
    slug: post.slug,
    title: post.title,
    summary: post.summary,
    tags: post.tags,
    date: post.date,
  }));

  return Response.json(searchData, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    },
  });
}