import assert from "node:assert/strict";
import test from "node:test";
import { commonsPhotos, decodeWallpaper, meetsWallpaperResolution, wallpaperCandidates, wallpaperDigest } from "../src/wallpapers.js";

function commonsPhoto(pageid, width, height, overrides = {}) {
  return { pageid, title: "File:Oregon Coast.jpg", imageinfo: [{
    width, height, mime: "image/jpeg",
    url: "https://upload.wikimedia.org/oregon.jpg",
    thumburl: "https://thumb.wikimedia.org/oregon.jpg?utm_source=commons",
    thumbwidth: 1280, thumbheight: 720,
    descriptionurl: "https://commons.wikimedia.org/wiki/File:Oregon_Coast.jpg",
    extmetadata: {
      Artist: { value: "<a>Photographer</a>" }, LicenseShortName: { value: "CC BY-SA 4.0" },
      LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0/" },
    },
    ...overrides,
  }] };
}

test("wallpaper must meet full HD in either orientation", () => {
  assert.equal(meetsWallpaperResolution(1920, 1080), true);
  assert.equal(meetsWallpaperResolution(1080, 1920), true);
  assert.equal(meetsWallpaperResolution(1536, 1024), false);
  assert.equal(meetsWallpaperResolution(1920, 1079), false);
  assert.equal(meetsWallpaperResolution(1200, 1200), false);
});

test("wallpaper decoder rejects under-resolution and unusually small payloads", async (t) => {
  let size = 200_000;
  let width = 1536;
  let closed = 0;
  t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array(size), {
    headers: { "content-type": "image/webp" },
  }));
  const original = Object.getOwnPropertyDescriptor(globalThis, "createImageBitmap");
  Object.defineProperty(globalThis, "createImageBitmap", { configurable: true, value: async () => ({
    width, height: 1080, close() { closed += 1; },
  }) });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "createImageBitmap", original);
    else delete globalThis.createImageBitmap;
  });
  const candidate = { url: "https://example.invalid/background.webp" };
  assert.equal(await decodeWallpaper(candidate), undefined);
  width = 1920;
  size = 20_000;
  assert.equal(await decodeWallpaper(candidate), undefined);
  assert.equal(closed, 2);
  size = 200_000;
  const image = await decodeWallpaper(candidate);
  assert.equal(image.bitmap.width, 1920);
  assert.equal(image.blob.size, size);
  image.bitmap.close();
});

test("reviewed wallpaper bytes have a stable digest and a changed response has a different digest", async () => {
  const original = await wallpaperDigest(new Blob(["abc"]));
  assert.equal(original, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.notEqual(await wallpaperDigest(new Blob(["abcd"])), original);
});

test("wallpaper rotation requests the private catalogue only when enabled", async t => {
  const publicRecord = { id: "a".repeat(64), audience: "public", layout: "pc", url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Safe.jpg" };
  const sensitive = { ...publicRecord, id: "b".repeat(64), audience: "sensitive" };
  const calls = [];
  t.mock.method(globalThis, "fetch", async path => {
    calls.push(path);
    const items = path.endsWith("/admin") ? [sensitive] : [publicRecord, sensitive];
    return Response.json({ items });
  });
  const get = (allowSensitive, currentId) => wallpaperCandidates("approved", "pc", currentId, undefined, allowSensitive);
  const visitor = await get(false);
  assert.deepEqual(calls, ["./api/wallpapers"]);
  assert.deepEqual(visitor.map(({ id }) => id), [publicRecord.id]);
  const admin = await get(true, publicRecord.id);
  assert.deepEqual(calls, ["./api/wallpapers", "./api/wallpapers", "./api/wallpapers/admin"]);
  assert.deepEqual(admin.map(({ id }) => id), [sensitive.id]);
});

test("manual Commons review prefers a qualifying thumbnail and falls back to the full image", () => {
  const data = { query: { pages: [
    commonsPhoto(1, 1600, 900),
    commonsPhoto(2, 2500, 1500),
    commonsPhoto(3, 1080, 1920),
    commonsPhoto(4, 2500, 1500, { thumbwidth: 1920, thumbheight: 1152 }),
  ] } };
  const photos = commonsPhotos(data, "pc");
  assert.deepEqual(photos.map(photo => photo.id), ["commons-2", "commons-4"]);
  assert.deepEqual(photos.map(photo => photo.url), [
    "https://upload.wikimedia.org/oregon.jpg",
    "https://thumb.wikimedia.org/oregon.jpg",
  ]);
  assert.equal(photos[0].author, "Photographer");
  assert.deepEqual(commonsPhotos(data, "pe").map(photo => photo.nativeLayout), [false, true, false]);
});

test("retired automatic wallpaper sources make no network requests", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429 }));
  for (const source of ["commons", "openverse", "deepseek"]) {
    assert.deepEqual(await wallpaperCandidates(source, "pc"), []);
  }
  assert.equal(fetch.mock.callCount(), 0);
});
