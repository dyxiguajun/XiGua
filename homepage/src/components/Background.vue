<template>
  <div class="cover" aria-hidden="true">
    <img
      :key="visiblePhoto.url"
      :src="visiblePhoto.url"
      :data-source="visiblePhoto.pool"
      :data-wallpaper-id="visiblePhoto.id"
      :style="{ objectPosition: visiblePhoto.position }"
      class="bg"
      alt=""
      fetchpriority="high"
    />
    <div class="scrim" />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { useMediaQuery } from "@vueuse/core";
import coast from "../../../static/assets/home-oregon-coast.webp";
import sunset from "../../../static/assets/home-oregon-sunset.jpg";
import { publicWallpaperSources, wallpaperCandidates, wallpaperDigest, wallpaperRequest } from "@/wallpapers.js";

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
  { id: "local-oregon-coast", pool: "local", url: coast, title: "俄勒冈海岸", position: "center 64%" },
  { id: "local-oregon-sunset", pool: "local", url: sunset, title: "坎农海滩日落",
    source: "https://commons.wikimedia.org/wiki/File:Oregon_coast_sunset_(54085851406).jpg",
    author: "Toshio Suzuki / USFWS", license: "Public Domain Mark",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/", position: "center 56%" },
];
const storageKey = "xigua-last-public-wallpaper";
const maxBytes = 6 * 1024 * 1024;
const sampleSize = 32;

function nextFallback(lastId) {
  return fallbackWallpapers.find(({ id }) => id !== lastId);
}

function readLastPublicPhoto() {
  try {
    return window.sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

const initialPhotoId = readLastPublicPhoto();
const fallback = shallowRef(nextFallback(initialPhotoId));
const currentPhoto = shallowRef(null);
const loading = ref(false);
const visiblePhoto = computed(() =>
  currentPhoto.value && (!currentPhoto.value.sensitive || props.allowSensitive)
    ? currentPhoto.value
    : fallback.value,
);

function setRemotePhoto(photo) {
  const previous = currentPhoto.value;
  currentPhoto.value = photo;
  if (previous) void nextTick(() => URL.revokeObjectURL(previous.url));
}

function rememberPhoto(photo) {
  if (photo.sensitive) return;
  try {
    window.sessionStorage.setItem(storageKey, photo.id);
  } catch {
    // The current page still avoids repeating its active wallpaper.
  }
}

watch([visiblePhoto, loading], ([image, pending]) => {
  emit("wallpaper-change", { image, pending });
}, { immediate: true });

async function fetchWallpaper(candidate, context, signal) {
  const response = await wallpaperRequest(candidate.url, signal);
  if (!response.ok || !/^image\/(?:webp|jpeg|png|avif)(?:;|$)/i.test(response.headers.get("content-type") ?? "")
    || Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    return;
  }
  const id = candidate.id ?? response.url;
  const blob = await response.blob();
  if (!blob.size || blob.size > maxBytes || signal.aborted) return;
  if (candidate.pool === "approved" && await wallpaperDigest(blob) !== id) return;
  const bitmap = await createImageBitmap(blob);
  try {
    context.clearRect(0, 0, sampleSize, sampleSize);
    context.drawImage(bitmap, 0, 0, sampleSize, sampleSize);
    const { data } = context.getImageData(0, 0, sampleSize, sampleSize);
    let blank = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 64 || Math.min(data[i], data[i + 1], data[i + 2]) >= 235) blank += 1;
    }
    if (blank <= sampleSize * sampleSize * 0.70) return { ...candidate, id, blob };
  } finally {
    bitmap.close();
  }
}

watch(
  [() => props.mode, layout, () => props.refresh, () => props.catalogueRevision, () => props.allowSensitive],
  async ([mode, orientation, refresh, revision, allowSensitive], previous, onCleanup) => {
    const initial = previous.length === 0;
    const manual = !initial && refresh !== previous[2];
    const lastId = initial ? initialPhotoId : visiblePhoto.value.id;
    if (initial) rememberPhoto(visiblePhoto.value);
    if ((currentPhoto.value?.sensitive && !allowSensitive)
      || (currentPhoto.value?.pool === "approved" && !initial && revision !== previous[3])) {
      setRemotePhoto(null);
    }

    const sources = publicWallpaperSources(lastId);
    const sourceTimeout = 2_600;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(sourceTimeout * sources.length)]);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = sampleSize;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    loading.value = true;

    if (context) {
      for (const source of sources) {
        if (signal.aborted) break;
        const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(sourceTimeout)]);
        try {
          const candidates = await wallpaperCandidates(source, orientation, mode, lastId, requestSignal, allowSensitive);
          for (const candidate of candidates) {
            if (requestSignal.aborted) break;
            const image = await fetchWallpaper(candidate, context, requestSignal).catch(() => undefined);
            if (!image || requestSignal.aborted || image.id === lastId) continue;
            const { blob, ...metadata } = image;
            const photo = { ...metadata, url: URL.createObjectURL(blob) };
            setRemotePhoto(photo);
            rememberPhoto(photo);
            loading.value = false;
            return;
          }
        } catch {
          // A failed provider does not prevent the next provider or local fallback.
        }
      }
    }

    if (controller.signal.aborted) return;
    if (manual) {
      fallback.value = nextFallback(lastId);
      setRemotePhoto(null);
    }
    rememberPhoto(visiblePhoto.value);
    loading.value = false;
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  if (currentPhoto.value) URL.revokeObjectURL(currentPhoto.value.url);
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
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
}

.scrim {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(to bottom, #080e18bf, #080e1840 13rem, #080e1810 23rem);
}
</style>
