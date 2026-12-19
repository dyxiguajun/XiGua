import { illustrationCandidates } from "../../xigua/static/xigua-art/api.js";

const commonsHosts = new Set(["upload.wikimedia.org", "thumb.wikimedia.org"]);
const commonsPageHosts = new Set(["commons.wikimedia.org"]);
const licenseHosts = new Set(["creativecommons.org"]);
const commonsLicenses = /^(?:CC BY(?:-SA)? [1-4]\.0|CC0|Public domain)$/i;
const maxBytes = 6 * 1024 * 1024;
const museumHosts = new Set(["www.clevelandart.org", "commons.wikimedia.org"]);
export const museumCategories = ["全部混合", "东方版画", "城市建筑", "宇宙天文", "抽象几何", "西方艺术"];
export const museumEnabled = import.meta.env?.VITE_HOME_ART_CATALOGUE === "true";
export const wallpaperSources = [
  { id: "anime", label: "二次元优先 · 开放插画库", enabled: true },
  { id: "approved", label: "已审核馆藏 API", enabled: true },
  ...(museumEnabled ? [{ id: "museum", label: "艺术馆藏 · 按分类轮换", enabled: true }] : []),
  { id: "coast", label: "Wikimedia 海岸摄影 API", enabled: true },
  { id: "loli", label: "LoliAPI 二次元随机图片", enabled: false },
];

export function migrateWallpaperSources(enabled) {
  const defaults = wallpaperSources.filter(source => source.enabled).map(source => source.id);
  if (!Array.isArray(enabled)) return defaults;
  // VueUse stored the old defaults even for users who never opened settings.
  // Migrate that exact list only; an empty or hand-picked set stays intact.
  const previous = defaults.filter(id => id !== "anime");
  const legacy = [previous.join(","), "approved,coast"];
  return legacy.includes(enabled.join(",")) ? defaults : enabled;
}

export function enabledWallpaperOrder(enabled, random = Math.random) {
  const sources = wallpaperSources.filter(({ id }) => id !== "anime" && enabled.includes(id)).map(({ id }) => id);
  const hosted = sources.filter(id => id === "approved" || id === "museum");
  const external = sources.filter(id => id !== "approved" && id !== "museum");
  for (const order of [hosted, external]) {
    for (let i = order.length - 1; i > 0; i--) {
      const index = Math.floor(random() * (i + 1));
      [order[i], order[index]] = [order[index], order[i]];
    }
  }
  return [...(enabled.includes("anime") ? ["anime"] : []), ...hosted, ...external];
}
const minBitsPerPixel = new Map([
  ["image/jpeg", 0.35],
  ["image/webp", 0.20],
  ["image/png", 0.30],
  ["image/avif", 0.12],
]);

export function meetsWallpaperResolution(width, height) {
  return Number.isFinite(width) && Number.isFinite(height)
    && Math.min(width, height) >= 1080 && Math.max(width, height) >= 1920;
}

export function wallpaperSampleFitsTheme(pixels, mode) {
  const count = pixels.length / 4;
  let blank = 0;
  let luma = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const red = pixels[i];
    const green = pixels[i + 1];
    const blue = pixels[i + 2];
    const alpha = pixels[i + 3];
    if (alpha < 64 || Math.min(red, green, blue) >= 235) blank += 1;
    if (mode === "dark") {
      // Use a neutral gray for the transparent part of each sample.
      const opacity = alpha / 255;
      luma += (0.2126 * red + 0.7152 * green + 0.0722 * blue) * opacity + 128 * (1 - opacity);
    }
  }
  return blank <= count * 0.70 && (mode !== "dark" || luma <= count * 115);
}

export async function decodeWallpaper(candidate, signal) {
  const response = await wallpaperRequest(candidate.url, signal);
  const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  const minimumDensity = minBitsPerPixel.get(type);
  if (!response.ok || !minimumDensity || Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    return;
  }
  if (!response.body) return;
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes || signal?.aborted) {
        await reader.cancel();
        return;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!size || signal?.aborted) return;
  const blob = new Blob(chunks, { type });
  const bitmap = await createImageBitmap(blob);
  // Still images have no bitrate. Reject unusually small encodings for their pixel count.
  if (signal?.aborted || !meetsWallpaperResolution(bitmap.width, bitmap.height)
    || (8 * size) / (bitmap.width * bitmap.height) < minimumDensity) {
    bitmap.close();
    return;
  }
  return { bitmap, blob };
}

export async function wallpaperDigest(blob) {
  const buffer = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function reviewedWallpapers(layout, currentId, signal, allowSensitive, recent) {
  async function read(path, sensitive) {
    try {
      const response = await fetch(path, { cache: "no-store", signal });
      if (!response.ok) return [];
      const { items } = await response.json();
      return (Array.isArray(items) ? items : []).filter(item =>
        item?.id && /^[a-f0-9]{64}$/.test(item.id) && item.id !== currentId
        && item.audience === (sensitive ? "sensitive" : "public")
        && (httpsUrl(item.url, commonsHosts) ||
          (!sensitive && item.url === `/wallpaper-library/${item.id}.jpg`)),
      ).map(item => ({ ...item, pool: "approved", sensitive,
        url: item.url.startsWith("/wallpaper-library/") ? "." + item.url : item.url,
      }));
    } catch {
      return [];
    }
  }

  const [safe, sensitive] = await Promise.all([
    read("./api/wallpapers", false),
    allowSensitive ? read("./api/wallpapers/admin", true) : [],
  ]);
  function candidates(items, avoidRecent = false) {
    const unseen = avoidRecent ? items.filter(item => !recent.includes(item.id)) : items;
    const pool = unseen.length ? unseen : items;
    const native = pool.filter(item => item.layout === layout);
    const other = pool.filter(item => item.layout !== layout);
    const pick = group => group.splice(Math.floor(Math.random() * group.length), 1)[0];
    return [pick(native), pick(native), pick(other)].filter(Boolean);
  }
  return [...candidates(sensitive), ...candidates(safe, true)];
}

async function museumWallpapers(layout, currentId, signal, category, recent) {
  const response = await fetch("./wallpaper-museum/catalogue.json", { cache: "no-cache", signal });
  if (!response.ok) return [];
  const { items } = await response.json();
  if (!Array.isArray(items)) return [];
  const approved = items.filter(item => item?.audience === "public" &&
    /^[a-f0-9]{64}$/.test(item.id) && item.id !== currentId &&
    /^(?:CC0(?: 1\.0| · Cleveland Museum of Art)?|CC BY(?:-SA)? [1-4]\.0|Public domain(?: mark 1\.0)?)$/i.test(item.license) &&
    meetsWallpaperResolution(item.width, item.height) && httpsUrl(item.source, museumHosts) &&
    httpsUrl(item.licenseUrl, licenseHosts) && museumCategories.includes(item.category) &&
    (category === museumCategories[0] || category === item.category));
  const lastCategory = items.find(item => item.id === recent[0])?.category;
  const unseen = approved.filter(item => !recent.includes(item.id));
  const pool = [...(unseen.length ? unseen : approved)];
  const result = [];
  while (pool.length && result.length < 3) {
    const different = pool.filter(item => item.category !== (result.at(-1)?.category ?? lastCategory));
    const alternatives = different.length ? different : pool;
    const native = alternatives.filter(item => item.layout === layout);
    const candidates = native.length ? native : alternatives;
    const item = candidates[Math.floor(Math.random() * candidates.length)];
    pool.splice(pool.indexOf(item), 1);
    result.push({ ...item, url: `./wallpaper-museum/${item.id}.jpg`, pool: "museum", sensitive: false });
  }
  return result;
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

function photoLayout(width, height, layout) {
  if (!meetsWallpaperResolution(width, height)) return null;
  const portrait = height > width;
  if (layout === "pc" && portrait) return null;
  return (layout === "pe") === portrait;
}

export function commonsPhotos(data, layout, currentId, pool = "coast") {
  return (data?.query?.pages ?? []).flatMap((page) => {
    const info = page.imageinfo?.[0];
    const id = `commons-${page.pageid}`;
    if (!info || id === currentId || info.mime !== "image/jpeg") return [];
    const nativeLayout = photoLayout(info.width, info.height, layout);
    if (nativeLayout === null) return [];
    const thumbnail = meetsWallpaperResolution(info.thumbwidth, info.thumbheight)
      ? httpsUrl(info.thumburl, commonsHosts) : null;
    const url = thumbnail ?? httpsUrl(info.url, commonsHosts);
    const source = httpsUrl(info.descriptionurl, commonsPageHosts);
    const author = info.extmetadata?.Artist?.value?.replace(/<[^>]*>/g, "").trim();
    const license = info.extmetadata?.LicenseShortName?.value;
    const licenseUrl = httpsUrl(info.extmetadata?.LicenseUrl?.value, licenseHosts);
    if (!url || !source || !author || !commonsLicenses.test(license) || !licenseUrl) return [];
    url.search = "";
    return [{ id, pool, url: url.href, source: source.href, author, license, licenseUrl: licenseUrl.href,
      nativeLayout, title: page.title.replace(/^File:/, "").replace(/\.[^.]+$/, "") }];
  });
}

export function wallpaperRequest(url, signal) {
  const contentAddressed = /^(?:\.\/|\/)wallpaper-(?:library|museum)\/[a-f0-9]{64}\.jpg$/.test(url);
  return fetch(url, {
    cache: contentAddressed ? "force-cache" : "default",
    credentials: contentAddressed ? "same-origin" : "omit",
    referrerPolicy: "no-referrer",
    signal,
  });
}

function samplePhotos(photos) {
  const native = photos.filter((photo) => photo.nativeLayout);
  const cropped = photos.filter((photo) => !photo.nativeLayout);
  const take = (items) => items.splice(Math.floor(Math.random() * items.length), 1)[0];
  return [take(native), take(native), take(cropped.length ? cropped : native)].filter(Boolean);
}

export async function wallpaperCandidates(pool, layout, currentId, signal, allowSensitive = false,
  { category = museumCategories[0], recent = [], mode = "light" } = {}) {
  if (pool === "anime") {
    const base = new URL("./assets/xigua-art/", document.baseURI);
    const photos = await illustrationCandidates(base, { portrait: layout === "pe", dark: mode === "dark",
      current: currentId, recent }, signal);
    return photos.slice(0, 3);
  }
  if (pool === "approved") return reviewedWallpapers(layout, currentId, signal, allowSensitive, recent);
  if (pool === "museum" && museumEnabled) return museumWallpapers(layout, currentId, signal, category, recent);
  if (pool === "loli") {
    return [{ pool, title: "LoliAPI 随机壁纸", source: "https://www.loliapi.com/docs/",
      url: `https://www.loliapi.com/acg/${layout}/?random=${Date.now()}-${Math.random()}` }];
  }
  if (pool !== "coast") return [];
  const query = new URLSearchParams({
    action: "query", generator: "categorymembers", gcmtitle: "Category:Seascapes of Oregon", gcmtype: "file", gcmlimit: "50",
    prop: "imageinfo", iiprop: "url|mime|size|extmetadata", iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl",
    iiurlwidth: "2560", format: "json", formatversion: "2", origin: "*",
  });
  const response = await wallpaperRequest(`https://commons.wikimedia.org/w/api.php?${query}`, signal);
  return response.ok ? samplePhotos(commonsPhotos(await response.json(), layout, currentId, pool)) : [];
}
