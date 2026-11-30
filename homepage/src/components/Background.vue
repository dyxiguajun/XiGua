<template>
  <div class="cover" :data-mode="mode" aria-hidden="true">
    <img :src="fallback" class="bg fallback" alt="" fetchpriority="high" />
    <img v-if="randomPhoto" :key="randomPhoto" :src="randomPhoto" class="bg random" alt="" />
    <div class="gray" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, shallowReactive, watch } from "vue";
import { useMediaQuery } from "@vueuse/core";
import fallback from "../../../static/assets/home-oregon-coast.webp";

const props = defineProps({ mode: { type: String, required: true } });
const portrait = useMediaQuery("(orientation: portrait)");
const layout = computed(() => portrait.value ? "pe" : "pc");
const selection = computed(() => props.mode + ":" + layout.value);
const photos = shallowReactive(new Map());
const randomPhoto = computed(() => photos.get(selection.value));
const sampleSize = 32;
const maxBytes = 6 * 1024 * 1024;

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

watch(selection, async (key, _previous, onCleanup) => {
  if (photos.has(key)) return;

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = sampleSize;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;

  const controller = new AbortController();
  onCleanup(() => controller.abort());
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]);
  const [mode, orientation] = key.split(":");

  for (let attempt = 0; attempt < 3 && !signal.aborted; attempt += 1) {
    try {
      const response = await fetch("https://www.loliapi.com/acg/" + orientation + "/?random=" + Date.now() + "-" + attempt, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal,
      });
      if (!response.ok || !/^image\/(?:webp|jpeg|png|avif)(?:;|$)/i.test(response.headers.get("content-type") ?? "")
        || Number(response.headers.get("content-length")) > maxBytes) {
        await response.body?.cancel();
        continue;
      }
      const blob = await response.blob();
      if (blob.size <= maxBytes && await matchesMode(blob, mode, context) && !signal.aborted) {
        photos.set(key, URL.createObjectURL(blob));
        return;
      }
    } catch {
      // Keep the local background while requests or image decoding fail.
    }
  }
}, { immediate: true });

onBeforeUnmount(() => {
  for (const url of photos.values()) URL.revokeObjectURL(url);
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
}

.random + .gray {
  background: var(--cover-shade), #ffffff60;
}

.cover[data-mode="dark"] .random + .gray {
  background: var(--cover-shade), #0008;
}
</style>
