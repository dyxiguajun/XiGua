import { illustrationCandidates, lastKey, recentKey } from "../../xigua/static/xigua-art/api.js";

const stores = ["localStorage", "sessionStorage"];

function historyFor(page) {
  let current;
  const ids = [];
  for (const store of stores) {
    try {
      current ??= page[store].getItem(lastKey);
      const saved = JSON.parse(page[store].getItem(recentKey));
      if (Array.isArray(saved)) ids.push(...saved.slice(0, 10));
    } catch { /* An inaccessible store or a broken preference should not block the page. */ }
  }
  return { current: current ?? ids[0], recent: [...new Set(ids)].slice(0, 10) };
}

export async function loadWallpaper(page, signal) {
  if (page.matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)").matches) return;

  const base = new URL("./assets/xigua-art/", page.document.baseURI);
  const { current, recent } = historyFor(page);
  const choices = await illustrationCandidates(base, {
    current, recent,
    dark: page.matchMedia("(prefers-color-scheme: dark)").matches,
    portrait: page.matchMedia("(orientation: portrait)").matches,
  }, signal);

  // Keep the local coast visible until a replacement has decoded successfully.
  for (const photo of choices.slice(0, 3)) {
    if (signal.aborted) return;
    const image = new page.Image();
    image.src = photo.url;
    try { await image.decode(); } catch { continue; }
    if (signal.aborted) return;

    const history = [photo.id, ...recent.filter(id => id !== photo.id)].slice(0, 10);
    for (const store of stores) {
      try {
        page[store].setItem(lastKey, photo.id);
        page[store].setItem(recentKey, JSON.stringify(history));
      } catch { /* Storage is optional in private browsing. */ }
    }
    return photo;
  }
}
