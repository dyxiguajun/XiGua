import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parse } from "smol-toml";
import { groupProjects, projectTourItems, readProjects, searchProjects } from "../src/projects.js";

const site = parse(await readFile(new URL("../../xigua.toml", import.meta.url), "utf8"));
const catalog = readProjects(site.projects);
const names = (items) => items.map(({ name }) => name);
const visible = groupProjects(catalog).flatMap(({ items }) => items);

test("unfiltered real projects browse only within their configured group", () => {
  const extractor = catalog.find(({ name }) => name === "Bili CC Extractor");
  assert.deepEqual(names(projectTourItems(visible, extractor, false)), [
    "进度 Progress", "Bili CC Extractor", "XiGua",
  ]);
  assert.match(extractor.source, /dyxiguajun\/bili-cc-server$/);
  assert.equal(extractor.demo, "https://bili.dyxiguajun.dpdns.org/");
});

test("filtered tour uses the visible results in their rendered order across groups", () => {
  const filtered = groupProjects(searchProjects(catalog, "Ｐｙｔｈｏｎ"))
    .flatMap(({ items }) => items);
  assert.deepEqual(names(projectTourItems(filtered, filtered[0], true)), [
    "Bili CC Extractor", "XiGua", "GPTCH Search",
  ]);
  assert.deepEqual(names(searchProjects(filtered, "B 站字幕")), ["Bili CC Extractor"]);
  assert.deepEqual(searchProjects(catalog, "没有任何匹配的项目"), []);
});

test("project links are optional and reject non-web schemes and credentials", () => {
  const [project] = readProjects([{
    name: "Example",
    url: "https://github.com/example/repository",
    demo: "javascript:alert(1)",
    source: "https://account:secret@example.net/",
  }]);
  assert.equal(project.demo, "");
  assert.equal(project.source, "https://github.com/example/repository");
});
