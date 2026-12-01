import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import catalog from "../src/assets/wallpapers.json" with { type: "json" };
import { wallpaperPlan } from "../src/wallpapers.js";

test("each first choice uses the configured pool weights on either orientation", () => {
  for (const layout of ["pc", "pe"]) {
    const choices = [[0, "loli"], [0.61, "deepseek"], [0.86, "personified"]];
    for (const [sample, expected] of choices) {
      const first = wallpaperPlan(catalog, layout, null, () => sample)[0];
      assert.equal(first.pool, expected);
      if (first.pool === "loli") assert.match(first.url, new RegExp(`/${layout}/$`));
      else assert.ok(first.layouts.includes(layout));
    }
  }
});

test("failed first picks have alternative sources, and a reroll excludes the current curated image", () => {
  const plan = wallpaperPlan(catalog, "pe", "deepseek-mingyue", () => 0);
  assert.deepEqual(plan.map((image) => image.pool), ["loli", "personified", "loli", "loli"]);
  assert.ok(plan.every((image) => image.id !== "deepseek-mingyue"));
  assert.deepEqual(wallpaperPlan([], "pc", null, () => 0).map((image) => image.pool), ["loli", "loli", "loli"]);
});

test("each curated source has a bundled image and its own credit", () => {
  assert.equal(new Set(catalog.map((image) => image.id)).size, catalog.length);
  for (const image of catalog) {
    assert.ok(existsSync(new URL(`../src/assets/wallpapers/${image.file}`, import.meta.url)));
    assert.ok(image.author && image.license && image.licenseUrl && image.source);
  }
});
