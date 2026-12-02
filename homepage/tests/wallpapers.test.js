import assert from "node:assert/strict";
import test from "node:test";
import { commonsPhotos, openversePhotos, publicWallpaperSources, wallpaperCandidates, wallpaperDigest, whaleWallpapers } from "../src/wallpapers.js";

const byTheme = {
  author: "stushansusu",
  license: "CC BY-NC-SA 4.0",
  contributes: { backgroundMedia: {
    light: { type: "image", src: "assets/whale-day.webp" },
    dark: { type: "image", src: "assets/whale-night.webp" },
  } },
};

function commonsPhoto(pageid, width, height, license = "CC BY-SA 4.0") {
  return { pageid, title: "File:Oregon Coast.jpg", imageinfo: [{
    width, height, mime: "image/jpeg", thumburl: "https://thumb.wikimedia.org/oregon.jpg?utm_source=commons",
    descriptionurl: "https://commons.wikimedia.org/wiki/File:Oregon_Coast.jpg",
    extmetadata: {
      Artist: { value: "<a>Photographer</a>" }, LicenseShortName: { value: license },
      LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0/" },
    },
  }] };
}

test("approved wallpapers come first, and fallback rotation changes provider after Commons", () => {
  assert.deepEqual(publicWallpaperSources(), ["approved", "commons", "openverse", "deepseek"]);
  assert.deepEqual(publicWallpaperSources("commons-1"), ["approved", "openverse", "commons", "deepseek"]);
  assert.deepEqual(publicWallpaperSources("openverse-1"), publicWallpaperSources());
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
  const get = (allowSensitive, currentId) => wallpaperCandidates("approved", "pc", "dark", currentId, undefined, allowSensitive);
  const visitor = await get(false);
  assert.deepEqual(calls, ["./api/wallpapers"]);
  assert.deepEqual(visitor.map(({ id }) => id), [publicRecord.id]);
  const admin = await get(true, publicRecord.id);
  assert.deepEqual(calls, ["./api/wallpapers", "./api/wallpapers", "./api/wallpapers/admin"]);
  assert.deepEqual(admin.map(({ id }) => id), [sensitive.id]);
});

test("author manifest supplies real scene variants and excludes the current image", () => {
  const [night, day] = whaleWallpapers(byTheme, "dark");
  assert.match(night.url, /assets\/whale-night\.webp$/);
  assert.equal(night.author, "stushansusu");
  assert.match(day.url, /assets\/whale-day\.webp$/);
  assert.deepEqual(whaleWallpapers(byTheme, "dark", night.id), [day]);
  assert.deepEqual(whaleWallpapers({ ...byTheme, license: "unknown" }, "dark"), []);
});

test("Commons filters for dimensions, orientation and attributable photography", () => {
  const data = { query: { pages: [commonsPhoto(1, 1600, 900), commonsPhoto(2, 1080, 1920),
    commonsPhoto(3, 400, 800), commonsPhoto(4, 2000, 1200, "Unknown")] } };
  const [landscape] = commonsPhotos(data, "pc");
  assert.equal(landscape.id, "commons-1");
  assert.equal(landscape.nativeLayout, true);
  assert.equal(landscape.author, "Photographer");
  assert.equal(landscape.url, "https://thumb.wikimedia.org/oregon.jpg");
  assert.deepEqual(commonsPhotos(data, "pc", landscape.id), []);
  assert.deepEqual(commonsPhotos(data, "pe").map((photo) => photo.nativeLayout), [false, true]);
});

const flickrPhoto = {
  id: "lake", title: "Mountain lake", creator: "Photographer", mature: false,
  width: 1024, height: 683,
  url: "https://live.staticflickr.com/100/1000_abcd_b.jpg",
  foreign_landing_url: "https://www.flickr.com/photos/photographer/1000/",
  license: "by", license_version: "2.0", license_url: "https://creativecommons.org/licenses/by/2.0/",
};

test("Openverse filters unsuitable results and keeps original attribution", () => {
  const results = [
    flickrPhoto,
    { ...flickrPhoto, id: "portrait", width: 683, height: 1024 },
    { ...flickrPhoto, id: "mature", mature: true },
    { ...flickrPhoto, id: "reported", unstable__sensitivity: ["mature"] },
    { ...flickrPhoto, id: "missing-credit", creator: "" },
    { ...flickrPhoto, id: "restricted", license: "by-nc" },
    { ...flickrPhoto, id: "wrong-license-link", license_url: "https://creativecommons.org/licenses/by-sa/2.0/" },
    { ...flickrPhoto, id: "unknown-origin", url: "https://example.org/image.jpg" },
  ];
  const [photo] = openversePhotos({ results }, "pc");
  assert.equal(photo.id, "openverse-lake");
  assert.equal(photo.source, flickrPhoto.foreign_landing_url);
  assert.equal(photo.author, flickrPhoto.creator);
  assert.equal(photo.license, "CC BY 2.0");
  assert.deepEqual(openversePhotos({ results }, "pc", photo.id), []);
  assert.deepEqual(openversePhotos({ results }, "pe").map(({ nativeLayout }) => nativeLayout), [false, true]);
});

test("both backup APIs return candidates and fail closed on HTTP errors", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const endpoint = new URL(url);
    calls.push({ endpoint, options });
    if (endpoint.host === "commons.wikimedia.org") {
      return Response.json({ query: { pages: [commonsPhoto(1, 1600, 900)] } });
    }
    if (calls.length === 2) return Response.json({ results: [flickrPhoto] });
    return new Response(null, { status: 429 });
  });
  const get = (pool) => wallpaperCandidates(pool, "pc", "light");
  assert.deepEqual((await get("commons")).map(({ pool, id }) => [pool, id]), [["commons", "commons-1"]]);
  assert.deepEqual((await get("openverse")).map(({ pool, id }) => [pool, id]), [["openverse", "openverse-lake"]]);
  assert.deepEqual(await get("openverse"), []);
  assert.equal(calls[1].endpoint.searchParams.get("mature"), "false");
  assert.equal(calls[1].options.credentials, "omit");
});
