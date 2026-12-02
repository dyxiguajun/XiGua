const whaleRoot = "https://raw.githubusercontent.com/ShiroEirin/dsh-web-ui/f8d8a6040435ece4be5ff103ea6c18e4467065c1/market/dist/assets/skins/whale-maid/";
const commonsHosts = new Set(["upload.wikimedia.org", "thumb.wikimedia.org"]);
const commonsPageHosts = new Set(["commons.wikimedia.org"]);
const licenseHosts = new Set(["creativecommons.org"]);
const commonsLicenses = /^(?:CC BY(?:-SA)? [1-4]\.0|CC0|Public domain)$/i;
const commonsCategories = ["Seascapes of Oregon", "Lakes of Banff National Park", "Waterfalls in Yosemite National Park"];
const flickrImages = new Set(["live.staticflickr.com"]);
const flickrPages = new Set(["www.flickr.com", "flickr.com"]);
const openverseLicenses = new Map([["by", "CC BY"], ["by-sa", "CC BY-SA"], ["cc0", "CC0"]]);
const openverseQueries = ["mountain lake", "forest waterfall", "city skyline at dusk", "ocean sunset"];

export function publicWallpaperSources(currentId) {
  const landscapeSources = currentId?.startsWith("commons-") ? ["openverse", "commons"] : ["commons", "openverse"];
  return ["approved", ...landscapeSources, "deepseek"];
}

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

function photoLayout(width, height, layout) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || Math.min(width, height) < 650) return null;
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
    const url = httpsUrl(info.thumburl, commonsHosts) ?? httpsUrl(info.url, commonsHosts);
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

export function openversePhotos(data, layout, currentId) {
  const results = Array.isArray(data?.results) ? data.results : [];
  return results.flatMap((item) => {
    if (!item?.id || item.mature !== false || item.unstable__sensitivity?.length) return [];
    const id = `openverse-${item.id}`;
    const nativeLayout = photoLayout(item.width, item.height, layout);
    if (id === currentId || nativeLayout === null) return [];
    const licenseName = openverseLicenses.get(item.license);
    if (!licenseName || !/^[1-4]\.0$/.test(item.license_version)) return [];
    const licensePath = item.license === "cc0" ? "/publicdomain/zero/1.0/" : `/licenses/${item.license}/${item.license_version}/`;
    const licenseUrl = httpsUrl(item.license_url, licenseHosts);
    const url = httpsUrl(item.url, flickrImages);
    const source = httpsUrl(item.foreign_landing_url, flickrPages);
    const author = typeof item.creator === "string" ? item.creator.trim() : "";
    const title = typeof item.title === "string" ? item.title.trim() : "";
    if (!url || !source?.pathname.startsWith("/photos/") || !author || !title || licenseUrl?.pathname !== licensePath) return [];
    return [{ id, pool: "openverse", url: url.href, source: source.href, author, title, nativeLayout,
      license: `${licenseName} ${item.license_version}`, licenseUrl: licenseUrl.href }];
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

function samplePhotos(photos) {
  const native = photos.filter((photo) => photo.nativeLayout);
  const cropped = photos.filter((photo) => !photo.nativeLayout);
  const take = (items) => items.splice(Math.floor(Math.random() * items.length), 1)[0];
  return [take(native), take(native), take(cropped.length ? cropped : native)].filter(Boolean);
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

  if (pool === "openverse") {
    const query = new URLSearchParams({
      q: openverseQueries[Math.floor(Math.random() * openverseQueries.length)],
      source: "flickr", license: "by,by-sa,cc0", mature: "false", page_size: "16",
    });
    const response = await wallpaperRequest(`https://api.openverse.org/v1/images/?${query}`, signal);
    return response.ok ? samplePhotos(openversePhotos(await response.json(), layout, currentId)) : [];
  }
  if (pool !== "commons" && pool !== "coast") return [];
  const category = pool === "coast" ? commonsCategories[0] : commonsCategories[Math.floor(Math.random() * commonsCategories.length)];
  const query = new URLSearchParams({
    action: "query", generator: "categorymembers", gcmtitle: `Category:${category}`, gcmtype: "file", gcmlimit: "50",
    prop: "imageinfo", iiprop: "url|mime|size|extmetadata", iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl",
    iiurlwidth: "1280", format: "json", formatversion: "2", origin: "*",
  });
  const response = await wallpaperRequest(`https://commons.wikimedia.org/w/api.php?${query}`, signal);
  return response.ok ? samplePhotos(commonsPhotos(await response.json(), layout, currentId, pool)) : [];
}
