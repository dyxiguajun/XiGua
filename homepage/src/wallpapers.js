const commonsHosts = new Set(["upload.wikimedia.org", "thumb.wikimedia.org"]);
const commonsPageHosts = new Set(["commons.wikimedia.org"]);
const licenseHosts = new Set(["creativecommons.org"]);
const commonsLicenses = /^(?:CC BY(?:-SA)? [1-4]\.0|CC0|Public domain)$/i;
const maxBytes = 6 * 1024 * 1024;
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

// Museum selections are pinned to specific CC0 works and immutable reviewed bytes.
export async function museumWallpapers(layout, recent, signal, category = "全部混合") {
  try {
    const response = await fetch('./wallpaper-library/catalogue.json', { cache: 'no-cache', signal });
    if (!response.ok) return [];
    const { items } = await response.json();
    const accepted = items.filter(item => /^[a-f0-9]{64}$/.test(item.id)
      && item.audience === 'public' && /^(CC0|CC BY(?:-SA)? [1-4]\.0|Public domain)/i.test(item.license)
      && meetsWallpaperResolution(item.width,item.height)
      && httpsUrl(item.source, new Set(['www.clevelandart.org', 'commons.wikimedia.org']))
      && (category === '全部混合' || category === item.category));
    const last = items.find(item => item.id === recent.at(-1));
    const fresh = accepted.filter(item=>!recent.includes(item.id));
    const remaining = fresh.length ? fresh : [...accepted].sort((a,b)=>recent.indexOf(a.id)-recent.indexOf(b.id)).slice(0,3);
    const pick = group => group[Math.floor(Math.random()*group.length)];
    const candidates=[];
    while(remaining.length && candidates.length<3){
      const categories=[...new Set(remaining.map(item=>item.category))];
      const other=categories.filter(name=>name!==last?.category);
      const chosen=pick(other.length?other:categories);
      const family=remaining.filter(item=>item.category===chosen);
      const source=pick([...new Set(family.map(item=>item.provider))]);
      const pool=family.filter(item=>item.provider===source);
      const fitted=pool.filter(item=>item.layout===layout);
      const item=pick(fitted.length?fitted:pool);
      remaining.splice(remaining.indexOf(item),1);
      candidates.push({...item,pool:'museum-cache',sensitive:false,url:`./wallpaper-library/${item.id}.jpg`});
    }
    return candidates;
  } catch { return []; }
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
  return fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal });
}

function samplePhotos(photos) {
  const native = photos.filter((photo) => photo.nativeLayout);
  const cropped = photos.filter((photo) => !photo.nativeLayout);
  const take = (items) => items.splice(Math.floor(Math.random() * items.length), 1)[0];
  return [take(native), take(native), take(cropped.length ? cropped : native)].filter(Boolean);
}

export async function wallpaperCandidates(pool, layout, currentId, signal, allowSensitive = false) {
  if (pool === "approved") return reviewedWallpapers(layout, currentId, signal, allowSensitive);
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
