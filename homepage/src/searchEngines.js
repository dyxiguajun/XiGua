import { computed } from "vue";
import { createGlobalState, useStorage } from "@vueuse/core";
import modules from "./assets/homeModules.json" with { type: "json" };

const definitions = [
  ["bing", "必应", "https://www.bing.com/search", "q"],
  ["duckduckgo", "DuckDuckGo", "https://duckduckgo.com/", "q"],
  ["google", "Google", "https://www.google.com/search", "q"],
  ["github", "GitHub", "https://github.com/search", "q"],
  ["bilibili", "哔哩哔哩", "https://search.bilibili.com/all", "keyword"],
  ["blog", "站内文章", "./blog/", "q"],
  ["projects", "站内项目", "#projects", "q"],
  ["baidu", "百度", "https://www.baidu.com/s", "wd"],
  ["brave", "Brave", "https://search.brave.com/search", "q"],
  ["youtube", "YouTube", "https://www.youtube.com/results", "search_query"],
  ["wikipedia", "维基百科", "https://zh.wikipedia.org/w/index.php", "search"],
];

if (modules.search?.searxng) {
  try {
    const url = new URL(modules.search.searxng);
    if (url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash) {
      definitions.push(["searxng", "SearXNG", url.href, "q"]);
    }
  } catch {
    // Built-in engines remain available when the optional URL is malformed.
  }
}

const monochromeIcons = new Set(["github", "bilibili", "blog", "projects", "baidu", "wikipedia", "searxng"]);
const engines = new Map(definitions.map(([id, label, action, parameter]) =>
  [id, { id, label, action, parameter, icon: `./search-icons/${id}.svg`, monochrome: monochromeIcons.has(id) }]));

function siteName(name) {
  const label = typeof name === "string" ? name.trim() : "";
  return label.length <= 48 ? label : "";
}

export function parseSearchSite(name, address) {
  const label = siteName(name);
  if (!label || typeof address !== "string" || address.length > 2048) return null;
  let url;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return null;
  const searchFields = [...url.searchParams].filter(([, value]) => value === "{query}");
  const parameter = searchFields[0]?.[0];
  if (!parameter || searchFields.length !== 1 || url.searchParams.getAll(parameter).length !== 1) return null;
  url.searchParams.set(parameter, "{query}");
  return { label, action: url.href, parameter };
}

export function searchSiteAddress(engine) {
  if (engine.action === "#projects") return "#projects";
  if (engine.action === "./blog/") return "./blog/?q={query}";
  const url = new URL(engine.action);
  url.searchParams.set(engine.parameter, "{query}");
  const search = url.search.replace(/=%7Bquery%7D(?=&|$)/, "={query}");
  return url.origin + url.pathname + search + url.hash;
}

export function reviseBuiltInEngine(original, name, address) {
  const label = siteName(name);
  if (!label || typeof address !== "string") return null;
  const originalAddress = searchSiteAddress(original);
  if (address.trim() === originalAddress) return { ...original, label };
  const engine = parseSearchSite(label, address);
  if (!engine) return null;
  if (searchSiteAddress(engine) === originalAddress) return { ...original, label };
  return { ...original, ...engine, searchOverridden: true };
}

export function moveEngineTo(engines, id, destination) {
  const source = engines.findIndex(engine => engine.id === id);
  if (source < 0 || source === destination || destination < 0 || destination >= engines.length) return engines;
  const ordered = [...engines];
  ordered.splice(destination, 0, ...ordered.splice(source, 1));
  return ordered;
}

export const useSearchEngines = createGlobalState(() => {
  const selected = useStorage("xigua-search-engine", "bing");
  const order = useStorage("xigua-search-engine-order", []);
  const hidden = useStorage("xigua-search-engine-hidden", []);
  const sites = useStorage("xigua-custom-search-sites", []);
  const edits = useStorage("xigua-search-engine-edits", {});
  const available = computed(() => {
    const entries = new Map(engines);
    for (const [id, original] of engines) {
      const edit = edits.value?.[id];
      if (edit) entries.set(id, reviseBuiltInEngine(original, edit.label, edit.address) ?? original);
    }
    for (const site of Array.isArray(sites.value) ? sites.value : []) {
      if (typeof site?.id !== "string" || !site.id.startsWith("site-")) continue;
      const engine = parseSearchSite(site.label, site.address);
      if (engine) entries.set(site.id, { id: site.id, ...engine, custom: true });
    }
    return entries;
  });
  const ordered = computed(() => [...new Set([...order.value, ...available.value.keys()])]
    .map(id => available.value.get(id)).filter(Boolean));
  const providers = computed(() => {
    const visible = ordered.value.filter(({ id }) => !hidden.value.includes(id));
    return visible.length ? visible : [ordered.value[0]];
  });
  const provider = computed(() => providers.value.find(({ id }) => id === selected.value) ?? providers.value[0]);

  function reorder(id, destination) {
    const after = moveEngineTo(ordered.value, id, destination);
    if (after !== ordered.value) order.value = after.map(engine => engine.id);
  }

  function saveSearchSite(id, name, address) {
    if (id && !available.value.has(id)) return { error: "missing" };
    const original = engines.get(id);
    const engine = original ? reviseBuiltInEngine(original, name, address) : parseSearchSite(name, address);
    if (!engine) return { error: "invalid" };
    const destination = searchSiteAddress(engine);
    if (ordered.value.some(item => item.id !== id && item.custom && searchSiteAddress(item) === destination)) {
      return { error: "duplicate" };
    }
    if (original) {
      edits.value = { ...edits.value, [id]: { label: engine.label, address: destination } };
      return { id, label: engine.label };
    }
    const siteId = id ?? `site-${crypto.getRandomValues(new Uint32Array(2)).join("-")}`;
    const saved = Array.isArray(sites.value) ? sites.value : [];
    const site = { id: siteId, label: engine.label, address: destination };
    sites.value = id ? saved.map(item => item?.id === id ? site : item) : [...saved, site];
    return { id: siteId, label: engine.label };
  }

  function toggle(id) {
    const visible = new Set(providers.value.map(engine => engine.id));
    if (visible.has(id) && visible.size === 1) return;
    if (visible.has(id)) visible.delete(id);
    else visible.add(id);
    hidden.value = ordered.value.map(engine => engine.id).filter(id => !visible.has(id));
  }

  return { selected, ordered, providers, provider, reorder, toggle, saveSearchSite };
});
