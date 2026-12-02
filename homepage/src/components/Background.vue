<template>
  <div class="cover" :data-mode="mode" aria-hidden="true">
    <img :src="fallback" class="bg fallback" alt="" fetchpriority="high" />
    <img
      v-if="photo"
      :key="photo.objectUrl"
      :src="photo.objectUrl"
      :data-source="photo.pool"
      class="bg random"
      :class="{ 'light-art': photo.tone === 'light' }"
      :style="photo.position ? { objectPosition: photo.position } : undefined"
      alt=""
    />
    <div class="scrim" />
    <div class="aurora" />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowReactive, watch } from "vue";
import { useMediaQuery } from "@vueuse/core";
import fallback from "../../../static/assets/home-oregon-coast.webp";
import { publicWallpaperSources, wallpaperCandidates, wallpaperDigest, wallpaperRequest } from "@/wallpapers.js";

const props = defineProps({
  mode: { type: String, required: true },
  refresh: { type: Number, required: true },
  allowSensitive: Boolean,
});
const emit = defineEmits(["wallpaper-change"]);
const portrait = useMediaQuery("(orientation: portrait)");
const layout = computed(() => portrait.value ? "pe" : "pc");
const selection = computed(() => props.mode + ":" + layout.value);
const photos = shallowReactive(new Map());
const photo = computed(() => {
  const image = photos.get(selection.value);
  return image?.sensitive && !props.allowSensitive ? undefined : image;
});
const loading = ref(false);
const sampleSize = 32;
const maxBytes = 6 * 1024 * 1024;

watch([photo, loading], ([image, pending]) => {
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
    let total = 0;
    let blank = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b, alpha] = data.subarray(i, i + 4);
      total += alpha < 64 ? 128 : 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (alpha < 64 || Math.min(r, g, b) >= 235) blank += 1;
    }
    const pixels = sampleSize * sampleSize;
    const luma = total / pixels;
    if (blank / pixels > 0.70) return;
    return { ...candidate, id, blob, tone: luma > 140 ? "light" : "balanced" };
  } finally {
    bitmap.close();
  }
}

watch([selection, () => props.refresh, () => props.allowSensitive], async ([key, refresh, allowSensitive], previous, onCleanup) => {
  const lastImage = photos.get(key);
  const refreshing = previous[1] !== refresh;
  for (const [cachedKey, image] of photos.entries()) {
    if ((image.sensitive && !allowSensitive) || (refreshing && image.pool === "approved")) {
      photos.delete(cachedKey);
      void nextTick(() => URL.revokeObjectURL(image.objectUrl));
    }
  }
  const current = photos.get(key);
  if (current && previous[1] === refresh && previous[2] === allowSensitive) {
    loading.value = false;
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = sampleSize;
  const context = canvas.getContext("2d", { willReadFrequently: true });

  if (!context) {
    loading.value = false;
    return;
  }
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]);
  const [mode, orientation] = key.split(":");
  loading.value = true;

  for (const source of publicWallpaperSources) {
    if (signal.aborted) break;
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(2_600)]);
    try {
      const candidates = await wallpaperCandidates(source, orientation, mode, lastImage?.id, requestSignal, allowSensitive);
      let image;
      for (const candidate of candidates) {
        if (requestSignal.aborted) break;
        image = await fetchWallpaper(candidate, context, requestSignal).catch(() => undefined);
        if (image && image.id !== lastImage?.id) break;
        image = undefined;
      }
      if (!image || requestSignal.aborted) continue;
      const { blob, ...metadata } = image;
      photos.set(key, { ...metadata, objectUrl: URL.createObjectURL(blob) });
      if (current) void nextTick(() => URL.revokeObjectURL(current.objectUrl));
      break;
    } catch {
      // A failed source leaves the previous wallpaper in view while trying the next one.
    }
  }
  if (!controller.signal.aborted) loading.value = false;
}, { immediate: true });

onBeforeUnmount(() => {
  for (const image of photos.values()) URL.revokeObjectURL(image.objectUrl);
});
</script>

<style lang="scss" scoped>
.cover {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  background: var(--cover-bg);

  .bg {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 64%;
  }

  .fallback {
    filter: brightness(1.7);
  }

  &[data-mode="dark"] .fallback {
    filter: brightness(0.84);
  }

  .random {
    position: absolute;
    inset: 0;
    object-position: center;
    animation: fade 0.45s ease-out;
  }

  .scrim,
  .aurora {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .scrim {
    background: var(--cover-scrim);
  }

  .aurora {
    inset: -8%;
    background:
      radial-gradient(ellipse at 8% 12%, var(--aurora-teal), transparent 51%),
      radial-gradient(ellipse at 91% 4%, var(--aurora-blue), transparent 51%),
      radial-gradient(ellipse at 65% 100%, var(--aurora-lilac), transparent 56%);
    animation: flowing-light 24s ease-in-out infinite alternate;
  }

  &[data-mode="dark"] .light-art {
    filter: brightness(0.72);
  }
}

.random + .scrim {
  background: linear-gradient(var(--art-scrim), var(--art-scrim)), var(--cover-scrim);
}

@keyframes flowing-light {
  to { transform: translate3d(3%, -2%, 0) scale(1.04); }
}
</style>
