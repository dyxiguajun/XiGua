<template>
  <div class="cover" aria-hidden="true">
    <img
      v-if="underlay && !underlay.sensitive"
      :src="underlay.url"
      :style="{ objectPosition: underlay.position }"
      class="bg bg-underlay"
      alt=""
    />
    <img
      :key="visiblePhoto.url"
      :src="visiblePhoto.url"
      :data-source="visiblePhoto.pool"
      :data-wallpaper-id="visiblePhoto.id"
      :style="{ objectPosition: visiblePhoto.position }"
      :class="{ 'bg-loaded': loadedPhotoUrl === visiblePhoto.url, 'bg-enter': !!underlay }"
      @error="photoFailed"
      @load="photoLoaded"
      @animationend="finishAppearance"
      class="bg"
      alt=""
      fetchpriority="high"
    />
    <div class="scrim" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { useImage, useMediaQuery, useStorage } from "@vueuse/core";
import "open-props/easings.min.css";
import coast from "../../../static/assets/cannon-beach-dusk.webp";
import day from "../../../static/assets/whale-day.webp";
import night from "../../../static/assets/whale-night.webp";
import { decodeWallpaper, museumWallpapers, wallpaperCandidates, wallpaperDigest } from "@/wallpapers.js";

const props = defineProps({
  mode: { type: String, required: true },
  refresh: { type: Number, required: true },
  catalogueRevision: { type: Number, required: true },
  allowSensitive: Boolean,
});
const emit = defineEmits(["wallpaper-change"]);
const portrait = useMediaQuery("(orientation: portrait)");
const layout = computed(() => portrait.value ? "pe" : "pc");
const fallbackWallpapers = [
  { id: "sea-gaze-light", theme: "light", url: day, title: "鲸鱼娘 · 望海 · 日景" },
  { id: "sea-gaze-dark", theme: "dark", url: night, title: "鲸鱼娘 · 望海 · 夜景" },
].map(photo => ({
  ...photo, pool: "local", author: "stushansusu", position: "73% center",
  source: "https://github.com/ShiroEirin/dsh-web-ui/tree/f8d8a6040435ece4be5ff103ea6c18e4467065c1/market/dist/assets/skins/whale-maid",
  license: "CC BY-NC-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
}));
const storageKey = "xigua-last-public-wallpaper";
const sampleSize = 32;

const coastalPhoto = {
  id: "cannon-beach-dusk", url: coast, pool: "local", title: "坎农海滩 · 暮光",
  position: "57% 51%", author: "Toshio Suzuki / U.S. Fish and Wildlife Service",
  source: "https://commons.wikimedia.org/wiki/File:Oregon_coast_sunset_(54085851406).jpg",
  license: "Public domain", licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
};
function nextFallback(mode, lastId) {
  const illustration = fallbackWallpapers.find(photo => photo.theme === mode) ?? fallbackWallpapers[0];
  const pair = mode === "dark" ? [illustration, coastalPhoto] : [coastalPhoto, illustration];
  return pair.find(photo => photo.id !== lastId);
}

function readLastPublicPhoto() {
  try {
    return window.sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function readRecent() {
  try { const ids = JSON.parse(sessionStorage.getItem('xigua-recent-wallpapers') || '[]'); return Array.isArray(ids) ? ids.slice(-12) : []; }
  catch { return []; }
}
const category = useStorage("xigua-wallpaper-category", "全部混合");
const initialPhotoId = readLastPublicPhoto();
const fallback = shallowRef(nextFallback(props.mode));
const currentPhoto = shallowRef(null);
const loadedPhotoUrl = ref(null);
const underlay = shallowRef(null);
const objectUrls = new Set();
const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
const loading = ref(false);
const visiblePhoto = computed(() =>
  currentPhoto.value && (!currentPhoto.value.sensitive || props.allowSensitive)
    ? currentPhoto.value
    : fallback.value,
);

// Keep the painted image while VueUse preloads the next local composition.
const desiredLocal = shallowRef(fallback.value);
const { state: readyLocal } = useImage(computed(() => ({ src: desiredLocal.value.url, decoding: "async" })));
watch(readyLocal, image => {
  if (image?.getAttribute("src") === desiredLocal.value.url) fallback.value = desiredLocal.value;
});
const failedLocalUrls = new Set();
function photoFailed(event) {
  if (event.currentTarget.getAttribute("src") !== visiblePhoto.value.url) return;
  if (visiblePhoto.value.pool === "local") failedLocalUrls.add(visiblePhoto.value.url);
  const safe = underlay.value ?? [nextFallback(props.mode, visiblePhoto.value.id), coastalPhoto]
    .find(photo => !failedLocalUrls.has(photo.url));
  if (!safe) return;
  if (safe.pool === "local") fallback.value = safe;
  setRemotePhoto(safe.pool !== "local" ? safe : null);
}

function setRemotePhoto(photo) {
  if (photo?.url.startsWith("blob:")) objectUrls.add(photo.url);
  currentPhoto.value = photo;
}

watch(visiblePhoto, (_, previous) => {
  // An approved sensitive image must disappear as soon as access changes.
  if (previous.sensitive) underlay.value = null;
  else if (loadedPhotoUrl.value === previous.url) underlay.value = previous;
  loadedPhotoUrl.value = null;
}, { flush: "sync" });

watch([visiblePhoto, underlay, currentPhoto], () => {
  for (const url of objectUrls) {
    if (url === visiblePhoto.value.url || url === underlay.value?.url || url === currentPhoto.value?.url) continue;
    URL.revokeObjectURL(url);
    objectUrls.delete(url);
  }
}, { flush: "post" });

function photoLoaded(event) {
  const url = event.currentTarget.getAttribute("src");
  if (url !== visiblePhoto.value.url) return;
  loadedPhotoUrl.value = url;
  if (reducedMotion.value) underlay.value = null;
}

function finishAppearance(event) {
  if (event.currentTarget.getAttribute("src") === visiblePhoto.value.url) underlay.value = null;
}

watch(reducedMotion, (reduce) => {
  if (reduce) underlay.value = null;
});

function rememberPhoto(photo) {
  if (photo.sensitive) return;
  try {
    window.sessionStorage.setItem(storageKey, photo.id);
    if (photo.pool === 'museum-cache') sessionStorage.setItem('xigua-recent-wallpapers', JSON.stringify([...readRecent().filter(id=>id!==photo.id),photo.id].slice(-12)));
  } catch {
    // The current page still avoids repeating its active wallpaper.
  }
}

watch([visiblePhoto, loading], ([image, pending]) => {
  emit("wallpaper-change", { image, pending });
}, { immediate: true });

async function fetchWallpaper(candidate, context, signal) {
  const decoded = await decodeWallpaper(candidate, signal);
  if (!decoded) return;
  const { bitmap, blob } = decoded;
  try {
    if (await wallpaperDigest(blob) !== candidate.id || signal.aborted) return;
    context.clearRect(0, 0, sampleSize, sampleSize);
    context.drawImage(bitmap, 0, 0, sampleSize, sampleSize);
    const { data } = context.getImageData(0, 0, sampleSize, sampleSize);
    let blank = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 64 || Math.min(data[i], data[i + 1], data[i + 2]) >= 235) blank += 1;
    }
    if (blank <= sampleSize * sampleSize * 0.70) return { ...candidate, blob };
  } finally {
    bitmap.close();
  }
}

watch(
  [() => props.mode, layout, () => props.refresh, () => props.catalogueRevision, () => props.allowSensitive, category],
  async ([mode, orientation, refresh, revision, allowSensitive], previous, onCleanup) => {
    const initial = previous.length === 0;
    const manual = !initial && refresh !== previous[2];
    const lastId = initial ? initialPhotoId : visiblePhoto.value.id;
    if (initial) rememberPhoto(visiblePhoto.value);
    if (!initial && mode !== previous[0]) desiredLocal.value = nextFallback(mode);
    if ((currentPhoto.value?.sensitive && !allowSensitive)
      || (currentPhoto.value?.pool === "approved" && !initial && revision !== previous[3])) {
      setRemotePhoto(null);
    }

    const controller = new AbortController();
    onCleanup(() => controller.abort());
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(14_000)]);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = sampleSize;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    loading.value = true;

    if (context) {
      const catalogueSignal = AbortSignal.any([signal, AbortSignal.timeout(4_000)]);
      const [approved, museum] = await Promise.all([
        wallpaperCandidates("approved", orientation, lastId, catalogueSignal, allowSensitive),
        museumWallpapers(orientation, readRecent(), catalogueSignal, category.value),
      ]);
      const candidates = [...approved, ...museum];
      for (const candidate of candidates) {
        if (signal.aborted) break;
        const image = await fetchWallpaper(candidate, context, AbortSignal.any([signal, AbortSignal.timeout(8_000)])).catch(() => undefined);
        if (!image || signal.aborted) continue;
        const { blob, ...metadata } = image;
        const photo = { ...metadata, url: URL.createObjectURL(blob) };
        setRemotePhoto(photo);
        rememberPhoto(photo);
        loading.value = false;
        return;
      }
    }

    if (controller.signal.aborted) return;
    if (manual && !currentPhoto.value) {
      desiredLocal.value = nextFallback(mode, lastId);
    }
    rememberPhoto(visiblePhoto.value);
    loading.value = false;
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  for (const url of objectUrls) URL.revokeObjectURL(url);
});
</script>

<style scoped>
.cover {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  background: var(--cover-bg);
}

.bg {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  opacity: 0;
}

.bg-underlay { opacity: 1; }

.bg-loaded {
  opacity: 1;
}
.bg-enter.bg-loaded {
  animation: wallpaper-appear var(--xigua-motion-wallpaper) var(--ease-out-3) both;
}

@keyframes wallpaper-appear {
  from { opacity: 0; }
  to { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .bg-enter.bg-loaded { animation: none; }
}

.scrim {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(90deg, #10232ed6, #182f3a5e 46%, transparent 76%),
    linear-gradient(0deg, #0c202a66, transparent 40%);
}
@media (width < 1024px) {
  .scrim { background: linear-gradient(175deg, #102631b3, #19374788 46%, #152b3640); }
}
</style>
