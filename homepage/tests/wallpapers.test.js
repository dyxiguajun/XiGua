import assert from "node:assert/strict";
import test from "node:test";
import { coastalPhotos, wallpaperPlan, whaleWallpapers } from "../src/wallpapers.js";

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

test("normal rotation tries each live source before a second LoliAPI request", () => {
  for (const [sample, first] of [[0, "loli"], [0.60, "deepseek"], [0.90, "coast"]]) {
    const plan = wallpaperPlan(() => sample);
    assert.equal(plan[0], first);
    assert.equal(new Set(plan.slice(0, 3)).size, 3);
    assert.equal(plan.at(-1), "loli");
  }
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
  const [landscape] = coastalPhotos(data, "pc");
  assert.equal(landscape.id, "commons-1");
  assert.equal(landscape.nativeLayout, true);
  assert.equal(landscape.author, "Photographer");
  assert.equal(landscape.url, "https://thumb.wikimedia.org/oregon.jpg");
  assert.deepEqual(coastalPhotos(data, "pc", landscape.id), []);
  assert.deepEqual(coastalPhotos(data, "pe").map((photo) => photo.nativeLayout), [false, true]);
});
