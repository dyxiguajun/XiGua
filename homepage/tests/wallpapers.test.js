import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { lastKey, recentKey } from "../../xigua/static/xigua-art/api.js";
import { loadWallpaper } from "../src/wallpapers.js";

const art = new URL("../../xigua/static/xigua-art/", import.meta.url);
const { items } = JSON.parse(await readFile(new URL("catalogue.json", art), "utf8"));

function pageFor(media = []) {
  const storage = () => {
    const entries = new Map();
    return { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
  };
  return {
    document: { baseURI: "https://example.test/XiGua/" },
    matchMedia: query => ({ matches: media.some(rule => query.includes(rule)) }),
    localStorage: storage(),
    sessionStorage: storage(),
    Image: class { async decode() {} },
  };
}

test("catalogue entries match the local WebPs and carry attribution", async () => {
  for (const item of items) {
    assert.match(item.key, /^[a-z0-9-]{2,40}$/);
    const bytes = await readFile(new URL(`${item.key}.webp`, art));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), item.id);
    assert.ok(item.title && item.author && item.licenseUrl.startsWith("https://creativecommons.org/licenses/"));
    assert.ok(["CC BY 4.0", "CC BY-SA 4.0"].includes(item.license));
  }
});

test("refreshes avoid the previous ten images despite a stale recommendation on Pages", async t => {
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url.href, "https://example.test/XiGua/assets/xigua-art/catalogue.json");
    return Response.json({ items }, { headers: { "X-XiGua-Wallpaper": items[0].key } });
  });
  const page = pageFor();
  const seen = new Set();
  for (let i = 0; i < 11; i++) {
    const photo = await loadWallpaper(page, new AbortController().signal);
    assert.equal(photo.url, `https://example.test/XiGua/assets/xigua-art/${photo.key}.webp`);
    assert.ok(photo.width >= photo.height && !seen.has(photo.id));
    seen.add(photo.id);
  }
  assert.equal(JSON.parse(page.localStorage.getItem(recentKey)).length, 10);
});

test("dark portrait prefers a matching scene and can fall back to session storage", async t => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ items }));
  const page = pageFor(["portrait", "dark"]);
  Object.defineProperty(page, "localStorage", { get() { throw new Error("disabled"); } });
  page.sessionStorage.setItem(recentKey, "not JSON");
  const first = await loadWallpaper(page, new AbortController().signal);
  assert.ok(first.height > first.width && first.brightness <= 112);
  assert.equal(page.sessionStorage.getItem(lastKey), first.id);
  const second = await loadWallpaper(page, new AbortController().signal);
  assert.notEqual(second.id, first.id);
  assert.ok(second.brightness <= 112);
});

test("failed images, aborted loads and high contrast never displace the fallback or alter history", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ items }));
  const controller = new AbortController();
  assert.equal(await loadWallpaper(pageFor(["prefers-contrast"]), controller.signal), undefined);
  assert.equal(fetch.mock.callCount(), 0);
  const page = pageFor();
  page.Image.prototype.decode = async () => { throw new Error("decode failed"); };
  assert.equal(await loadWallpaper(page, controller.signal), undefined);
  page.Image.prototype.decode = async () => controller.abort();
  assert.equal(await loadWallpaper(page, controller.signal), undefined);
  assert.equal(page.localStorage.getItem(lastKey), null);
  assert.equal(page.sessionStorage.getItem(recentKey), null);
});
