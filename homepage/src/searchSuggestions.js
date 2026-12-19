import projects from "virtual:xigua-projects";
import { searchProjects } from "./projects.js";
import { maximumSuggestions } from "./searchResultLayout.js";

const openSearchWords = data => data?.[1];
const adapters = {
  bing: openSearchWords,
  duckduckgo: openSearchWords,
  google: openSearchWords,
  brave: openSearchWords,
  youtube: openSearchWords,
  wikipedia: openSearchWords,
  baidu: data => data?.g?.map(item => item.q),
  bilibili: data => data?.result?.tag?.map(item => item.value),
  github: data => data?.items?.map(item => item.full_name),
};

let articleIndex;

async function matchingArticles(text) {
  articleIndex ??= fetch("./search-index.json", { signal: AbortSignal.timeout(4000) })
    .then(async response => {
      if (!response.ok) throw new Error("Article index unavailable");
      const entries = await response.json();
      if (!Array.isArray(entries)) throw new Error("Invalid article index");
      return entries.filter(entry => typeof entry?.title === "string" &&
        /^blog\/[\p{L}\p{N}._%-]+\/$/u.test(entry.path) && !/%2f|%5c|%2e|\/\.{1,2}\//i.test(entry.path));
    }).catch(error => {
      articleIndex = undefined;
      throw error;
    });
  const terms = text.normalize("NFKC").toLowerCase().split(/\s+/);
  return (await articleIndex)
    .filter(entry => {
      const content = [entry.title, entry.summary, ...(entry.tags ?? [])].join(" ").normalize("NFKC").toLowerCase();
      return terms.every(term => content.includes(term));
    })
    .slice(0, maximumSuggestions)
    .map(entry => ({ text: entry.title, href: "./" + entry.path }));
}

export async function loadSuggestions(engine, text, signal) {
  try {
    if (engine === "projects") {
      return searchProjects(projects, text).slice(0, maximumSuggestions).map(project => ({ text: project.name }));
    }
    if (engine === "blog") {
      const items = await matchingArticles(text);
      return signal.aborted ? [] : items;
    }
    if (!Object.hasOwn(adapters, engine)) return [];
    const encoded = encodeURIComponent(text).replace(/[!'()*]/g, char => `%${char.charCodeAt(0).toString(16)}`);
    if (encoded.length > 192) return [];
    await new Promise(resolve => {
      const timer = setTimeout(resolve, 270);
      signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
    });
    signal.throwIfAborted();
    const response = await fetch("./api/search/suggest", {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      headers: { "X-Xigua-Suggest": encoded, "X-Xigua-Engine": engine },
      signal: AbortSignal.any([signal, AbortSignal.timeout(4250)]),
    });
    if (!response.ok) return [];
    const words = adapters[engine](await response.json());
    if (signal.aborted || !Array.isArray(words)) return [];
    return [...new Set(words.filter(word =>
      typeof word === "string" && word.trim() && word.length <= 150))]
      .slice(0, maximumSuggestions).map(word => ({ text: word }));
  } catch {
    return [];
  }
}
