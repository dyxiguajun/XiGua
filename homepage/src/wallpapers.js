const whaleRoot = "https://raw.githubusercontent.com/ShiroEirin/dsh-web-ui/f8d8a6040435ece4be5ff103ea6c18e4467065c1/market/dist/assets/skins/whale-maid/";
const commonsHosts = new Set(["upload.wikimedia.org", "thumb.wikimedia.org"]);
const commonsLicenses = /^(?:CC BY(?:-SA)? [1-4]\.0|CC0|Public domain)$/i;

export const publicWallpaperSources = Object.freeze(["approved", "deepseek"]);

export async function wallpaperDigest(blob) {
  const buffer = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function reviewedWallpapers(layout, currentId, signal, allowSensitive) {
  async function read(path, sensitive) {
    try {
      const response = await fetch(path, { cache: "no-store", signal });
      if (!response.ok) return [];
      const { items } = await response.json();
      return (Array.isArray(items) ? items : []).filter(item =>
        item?.id && /^[a-f0-9]{64}$/.test(item.id) && item.id !== currentId
        && item.audience === (sensitive ? "sensitive" : "public")
        && httpsUrl(item.url, commonsHosts),
      ).map(item => ({ ...item, pool: "approved", sensitive }));
    } catch {
      return [];
    }
  }

  const [safe, sensitive] = await Promise.all([
    read("./api/wallpapers", false),
    allowSensitive ? read("./api/wallpapers/admin", true) : [],
  ]);
  function candidates(items) {
    const native = items.filter(item => item.layout === layout);
    const other = items.filter(item => item.layout !== layout);
    const pick = group => group.splice(Math.floor(Math.random() * group.length), 1)[0];
    return [pick(native), pick(native), pick(other)].filter(Boolean);
  }
  return [...candidates(sensitive), ...candidates(safe)];
}

function httpsUrl(value, hosts) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && hosts.has(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

export function coastalPhotos(data, layout, currentId) {
  return (data?.query?.pages ?? []).flatMap((page) => {
    const info = page.imageinfo?.[0];
    const id = `commons-${page.pageid}`;
    if (!info || id === currentId || info.mime !== "image/jpeg" || Math.min(info.width, info.height) < 650) return [];
    const portrait = info.height > info.width;
    if (layout === "pc" && portrait) return [];
    const url = httpsUrl(info.thumburl, commonsHosts) ?? httpsUrl(info.url, commonsHosts);
    const source = httpsUrl(info.descriptionurl, new Set(["commons.wikimedia.org"]));
    const author = info.extmetadata?.Artist?.value?.replace(/<[^>]*>/g, "").trim();
    const license = info.extmetadata?.LicenseShortName?.value;
    const licenseUrl = httpsUrl(info.extmetadata?.LicenseUrl?.value, new Set(["creativecommons.org"]));
    if (!url || !source || !author || !commonsLicenses.test(license) || !licenseUrl) return [];
    url.search = "";
    return [{ id, pool: "coast", url: url.href, source: source.href, author, license, licenseUrl: licenseUrl.href,
      nativeLayout: (layout === "pe") === portrait, title: page.title.replace(/^File:/, "").replace(/\.[^.]+$/, "") }];
  });
}

export function whaleWallpapers(data, mode, currentId) {
  if (data?.author !== "stushansusu" || data?.license !== "CC BY-NC-SA 4.0") return [];
  const modes = mode === "dark" ? ["dark", "light"] : ["light", "dark"];
  return modes.flatMap((theme) => {
    const media = data.contributes?.backgroundMedia?.[theme];
    if (media?.type !== "image" || !/^assets\/whale-(?:day|night)\.webp$/.test(media.src)) return [];
    const id = `sea-gaze-${theme}`;
    return id === currentId ? [] : [{
      id, pool: "deepseek", url: new URL(media.src, whaleRoot).href,
      title: `鲸鱼娘 · 望海 · ${theme === "dark" ? "夜景" : "日景"}`,
      author: data.author, license: data.license, licenseUrl: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
      source: "https://github.com/ShiroEirin/dsh-web-ui/tree/f8d8a6040435ece4be5ff103ea6c18e4467065c1/market/dist/assets/skins/whale-maid",
      position: "73% center",
    }];
  });
}

export function wallpaperRequest(url, signal) {
  return fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal });
}

export async function wallpaperCandidates(pool, layout, mode, currentId, signal, allowSensitive = false) {
  if (pool === "approved") return reviewedWallpapers(layout, currentId, signal, allowSensitive);
  if (pool === "loli") {
    return [{ pool, title: "LoliAPI 随机壁纸", source: "https://www.loliapi.com/docs/",
      url: `https://www.loliapi.com/acg/${layout}/?random=${Date.now()}-${Math.random()}` }];
  }
  if (pool === "deepseek") {
    const response = await wallpaperRequest(new URL("skin.json", whaleRoot), signal);
    return response.ok ? whaleWallpapers(await response.json(), mode, currentId) : [];
  }

  if (pool !== "coast") return [];
  const query = new URLSearchParams({
    action: "query", generator: "categorymembers", gcmtitle: "Category:Seascapes of Oregon", gcmtype: "file", gcmlimit: "50",
    prop: "imageinfo", iiprop: "url|mime|size|extmetadata", iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl",
    iiurlwidth: "1280", format: "json", formatversion: "2", origin: "*",
  });
  const response = await wallpaperRequest(`https://commons.wikimedia.org/w/api.php?${query}`, signal);
  if (!response.ok) return [];
  const photos = coastalPhotos(await response.json(), layout, currentId);
  const native = photos.filter((photo) => photo.nativeLayout);
  const cropped = photos.filter((photo) => !photo.nativeLayout);
  const take = (items) => items.splice(Math.floor(Math.random() * items.length), 1)[0];
  return [take(native), take(native), take(cropped)].filter(Boolean);
}
