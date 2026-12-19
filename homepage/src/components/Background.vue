<template>
  <div class="cover" aria-hidden="true">
    <div class="wallpaper-images">
      <img
        v-if="underlay"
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
        :class="{ 'bg-loaded': loadedPhotoUrl === visiblePhoto.url, 'bg-enter': underlay }"
        @load="photoLoaded"
        @animationend="finishAppearance"
        class="bg"
        alt=""
        fetchpriority="high"
      />
    </div>
    <div class="scrim" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { useMediaQuery } from "@vueuse/core";
import day from "../../../static/assets/whale-day.webp";
import night from "../../../static/assets/whale-night.webp";
import coast from "../../../static/assets/home-oregon-sunset.jpg";
import {
  decodeWallpaper, enabledWallpaperOrder, museumCategories, wallpaperCandidates,
  wallpaperDigest, wallpaperSampleFitsTheme,
} from "@/wallpapers.js";

const props = defineProps({
  mode: { type: String, required: true },
  refresh: { type: Number, required: true },
  catalogueRevision: { type: Number, required: true },
  allowSensitive: Boolean,
  enabledSources: { type: Array, required: true },
  museumCategory: { type: String, required: true },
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
const recentStorageKey = "xigua-recent-public-wallpapers";
const sampleSize = 32;
const coastalFallback = {
  id: "oregon-coast-sunset", pool: "local", url: coast, position: "center",
  title: "坎农海滩日落", author: "Toshio Suzuki / U.S. Fish and Wildlife Service",
  source: "https://commons.wikimedia.org/wiki/File:Oregon_coast_sunset_(54085851406).jpg",
  license: "Public Domain Mark 1.0", licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
};

function nextFallback(mode, lastId, recent = []) {
  const themed = fallbackWallpapers.find(({ theme }) => theme === mode) ?? fallbackWallpapers[0];
  const alternatives = [themed, coastalFallback].filter(photo => photo.id !== lastId);
  return alternatives.find(photo => !recent.includes(photo.id))
    ?? alternatives.reduce((oldest, photo) => recent.indexOf(photo.id) > recent.indexOf(oldest.id) ? photo : oldest);
}

const storageScopes = ["sessionStorage", "localStorage"];
function readStorage(scope, key) {
  try {
    return window[scope].getItem(key);
  } catch {
    return null;
  }
}

function readRecent(scope) {
  try {
    const saved = JSON.parse(readStorage(scope, recentStorageKey));
    return Array.isArray(saved) ? saved.filter(id => typeof id === "string") : [];
  } catch {
    return [];
  }
}

const initialPhotoId = storageScopes.map(scope => readStorage(scope, storageKey)).find(Boolean);
let recentPublicPhotos = [...new Set(storageScopes.flatMap(readRecent))].slice(0, 10);
const fallback = shallowRef(nextFallback(props.mode, initialPhotoId, recentPublicPhotos));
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

function setRemotePhoto(photo) {
  if (photo) objectUrls.add(photo.url);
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
  // Do not evict the last successful draw for a short-lived fallback.
  if (!loading.value || visiblePhoto.value !== fallback.value) rememberPhoto(visiblePhoto.value);
  if (reducedMotion.value) underlay.value = null;
}

function finishAppearance(event) {
  if (event.currentTarget.getAttribute("src") === visiblePhoto.value.url) underlay.value = null;
}

watch(reducedMotion, (reduce) => {
  if (reduce && loadedPhotoUrl.value === visiblePhoto.value.url) underlay.value = null;
});

function rememberPhoto(photo) {
  if (photo.sensitive) return;
  recentPublicPhotos = [photo.id, ...recentPublicPhotos.filter(id => id !== photo.id)].slice(0, 10);
  for (const scope of storageScopes) {
    try {
      window[scope].setItem(storageKey, photo.id);
      window[scope].setItem(recentStorageKey, JSON.stringify(recentPublicPhotos));
    } catch {
      // The current page can keep rotating if browser storage is unavailable.
    }
  }
}

watch([visiblePhoto, loading], ([image, pending]) => {
  emit("wallpaper-change", { image, pending });
}, { immediate: true });

async function fetchWallpaper(candidate, previousId, mode, context, signal) {
  const decoded = await decodeWallpaper(candidate, signal);
  if (!decoded) return;
  const { bitmap, blob } = decoded;
  try {
    context.clearRect(0, 0, sampleSize, sampleSize);
    context.drawImage(bitmap, 0, 0, sampleSize, sampleSize);
    const pixels = context.getImageData(0, 0, sampleSize, sampleSize).data;
    if (!wallpaperSampleFitsTheme(pixels, mode)) return;

    const id = await wallpaperDigest(blob);
    if (id === previousId || (["anime", "approved", "museum"].includes(candidate.pool) && id !== candidate.id) || signal.aborted) return;
    return { ...candidate, id, blob };
  } finally {
    bitmap.close();
  }
}

watch(
  [() => props.mode, () => props.enabledSources.includes("anime") ? "auto" : layout.value,
    () => props.refresh, () => props.catalogueRevision,
    () => props.allowSensitive, () => props.enabledSources.join(","), () => props.museumCategory],
  async ([mode, orientation, refresh, revision, allowSensitive], previous, onCleanup) => {
    // Size changes must not replace an illustration during a visit.
    if (orientation === "auto") orientation = layout.value;
    const initial = previous.length === 0;
    const manual = !initial && refresh !== previous[2];
    const lastId = initial ? initialPhotoId : visiblePhoto.value.id;
    const themeChanged = !initial && mode !== previous[0];
    if (themeChanged) fallback.value = nextFallback(mode);
    if (themeChanged || (currentPhoto.value?.sensitive && !allowSensitive)
      || (currentPhoto.value && !props.enabledSources.includes(currentPhoto.value.pool))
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
      const order = enabledWallpaperOrder(props.enabledSources);
      if (props.museumCategory !== museumCategories[0] && order.includes("museum")) {
        order.splice(order.indexOf("museum"), 1);
        order.unshift("museum");
      }
      if ((allowSensitive || (!initial && revision !== previous[3])) && order.includes("approved")) {
        order.splice(order.indexOf("approved"), 1);
        order.unshift("approved");
      }
      for (const source of order) {
        if (signal.aborted) break;
        const catalogueSignal = AbortSignal.any([signal, AbortSignal.timeout(3_500)]);
        const candidates = await wallpaperCandidates(source, orientation, lastId, catalogueSignal, allowSensitive,
          { category: props.museumCategory, recent: recentPublicPhotos, mode }).catch(() => []);
        for (const candidate of candidates) {
          if (signal.aborted) break;
          const imageSignal = AbortSignal.any([signal, AbortSignal.timeout(5_500)]);
          const image = await fetchWallpaper(candidate, lastId, mode, context, imageSignal).catch(() => undefined);
          if (!image || imageSignal.aborted) continue;
          const { blob, ...metadata } = image;
          const photo = { ...metadata, url: URL.createObjectURL(blob) };
          setRemotePhoto(photo);
          loading.value = false;
          return;
        }
      }
    }

    if (controller.signal.aborted) return;
    if (manual) {
      const photo = nextFallback(mode, lastId, recentPublicPhotos);
      const image = new Image();
      image.src = photo.url;
      try {
        await image.decode();
        if (controller.signal.aborted) return;
        fallback.value = photo;
        setRemotePhoto(null);
      } catch {
        // A previously painted wallpaper is usable if even the bundled replacement fails.
      }
    }
    if (!controller.signal.aborted) {
      loading.value = false;
      if (visiblePhoto.value === fallback.value && loadedPhotoUrl.value === visiblePhoto.value.url) {
        rememberPhoto(visiblePhoto.value);
      }
    }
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

.wallpaper-images,
.bg {
  position: absolute;
  inset: 0;
}

.bg {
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
  animation: wallpaper-appear var(--xigua-motion-wallpaper) var(--xigua-ease-out, ease-out) both;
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
  background: var(--wallpaper-shade);
}

@media (width < 1024px) {
  .cover { inset-block-end: calc(-1 * var(--mobile-background-bleed)); }
  .scrim { background: var(--wallpaper-shade-narrow); }
}
</style>
