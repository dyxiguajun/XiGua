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
    <div class="gray" />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowReactive, watch } from "vue";
import { useMediaQuery } from "@vueuse/core";
import fallback from "../../../static/assets/home-oregon-coast.webp";
import catalog from "@/assets/wallpapers.json";
import { wallpaperPlan } from "@/wallpapers.js";

const props = defineProps({
  mode: { type: String, required: true },
  refresh: { type: Number, required: true },
});
const emit = defineEmits(["wallpaper-change"]);
const files = import.meta.glob("../assets/wallpapers/*", { eager: true, query: "?url", import: "default" });
const curated = catalog.map((image) => ({ ...image, url: files[`../assets/wallpapers/${image.file}`] }));
const portrait = useMediaQuery("(orientation: portrait)");
const layout = computed(() => portrait.value ? "pe" : "pc");
const selection = computed(() => props.mode + ":" + layout.value);
const photos = shallowReactive(new Map());
const photo = computed(() => photos.get(selection.value));
const loading = ref(false);
const sampleSize = 32;
const maxBytes = 6 * 1024 * 1024;

watch([photo, loading], ([image, pending]) => {
  emit("wallpaper-change", { image, pending });
}, { immediate: true });

async function matchesMode(blob, mode, context) {
  const bitmap = await createImageBitmap(blob, {
    resizeWidth: sampleSize,
    resizeHeight: sampleSize,
    resizeQuality: "low",
  });
  try {
    // Treat transparent pixels as neutral and sample the whole source image.
    context.fillStyle = "#808080";
    context.fillRect(0, 0, sampleSize, sampleSize);
    context.drawImage(bitmap, 0, 0, sampleSize, sampleSize);
    const { data } = context.getImageData(0, 0, sampleSize, sampleSize);
    let total = 0;
    for (let i = 0; i < data.length; i += 4) {
      total += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    }
    const luma = total / (sampleSize * sampleSize);
    return mode === "dark" ? luma <= 115 : luma >= 140;
  } finally {
    bitmap.close();
  }
}

async function fetchWallpaper(candidate, mode, context, signal, attempt) {
  const remote = candidate.pool === "loli";
  const url = remote ? `${candidate.url}?random=${Date.now()}-${attempt}` : candidate.url;
  const response = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (!response.ok || !/^image\/(?:webp|jpeg|png|avif)(?:;|$)/i.test(response.headers.get("content-type") ?? "")
    || Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    return;
  }
  const blob = await response.blob();
  if (blob.size > maxBytes || signal.aborted) return;
  if (remote) return await matchesMode(blob, mode, context) ? blob : undefined;

  const bitmap = await createImageBitmap(blob, { resizeWidth: 1, resizeHeight: 1 });
  bitmap.close();
  return blob;
}

watch([selection, () => props.refresh], async ([key, refresh], previous, onCleanup) => {
  const current = photos.get(key);
  if (current && previous[1] === refresh) {
    loading.value = false;
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = sampleSize;
  const context = canvas.getContext("2d", { willReadFrequently: true });

  const controller = new AbortController();
  onCleanup(() => controller.abort());
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]);
  const [mode, orientation] = key.split(":");
  const plan = wallpaperPlan(curated, orientation, current?.id);
  loading.value = true;

  for (const [attempt, candidate] of plan.entries()) {
    if (signal.aborted) break;
    if (!candidate.url || (candidate.pool === "loli" && !context)) continue;
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(2_500)]);
    try {
      const blob = await fetchWallpaper(candidate, mode, context, requestSignal, attempt);
      if (!blob || requestSignal.aborted) continue;
      photos.set(key, { ...candidate, objectUrl: URL.createObjectURL(blob) });
      if (current) void nextTick(() => URL.revokeObjectURL(current.objectUrl));
      break;
    } catch {
      // Keep the visible wallpaper while another source is tried.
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

  .gray {
    position: absolute;
    inset: 0;
    background: var(--cover-shade);
  }

  &[data-mode="dark"] .light-art {
    filter: brightness(0.72);
  }
}

.random + .gray {
  background: var(--cover-shade), #ffffff60;
}

.cover[data-mode="dark"] .random + .gray {
  background: var(--cover-shade), #0008;
}
</style>
