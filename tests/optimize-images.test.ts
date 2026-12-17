import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";

const SCRIPT = fileURLToPath(
  new URL("../scripts/optimize-images.ts", import.meta.url),
);

test("이미지를 WebP로 바꾸고 연도별 폴더 글의 경로도 갱신한다", async () => {
  const dir = await mkdtemp(join(tmpdir(), "optimize-images-"));
  try {
    const images = join(dir, "public", "images", "blog");
    const year = join(dir, "posts", "2026");
    await mkdir(images, { recursive: true });
    await mkdir(year, { recursive: true });
    await sharp({
      create: { width: 10, height: 10, channels: 3, background: "red" },
    }).png().toFile(join(images, "sample.png"));
    const files = [join(dir, "posts", "top.md"), join(year, "nested.md")];
    for (const file of files) {
      await writeFile(file, "![예시](/images/blog/sample.png)\n");
    }

    await promisify(execFile)(process.execPath, [SCRIPT], { cwd: dir });

    assert.deepEqual(await readdir(images), ["sample.webp"]);
    for (const file of files) {
      assert.equal(
        await readFile(file, "utf8"),
        "![예시](/images/blog/sample.webp)\n",
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
