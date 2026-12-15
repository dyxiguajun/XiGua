<template>
  <div class="cover" aria-hidden="true">
    <img
      class="bg xigua-wallpaper"
      :src="photo?.url ?? coast"
      :style="{ objectPosition: photo?.position ?? 'center 64%' }"
      :data-wallpaper-id="photo?.id"
      alt=""
      fetchpriority="high"
    />
  </div>
  <footer class="xigua-credit-row">
    <a
      class="xigua-art-credit"
      :href="photo ? `./assets/xigua-art/credits.html#${photo.key}` : './assets/xigua-art/credits.html'"
      :title="photo && `${photo.title} · ${photo.license}`"
      target="_blank"
      rel="noopener noreferrer"
    >{{ photo ? `壁纸 · ${photo.author}` : "插画与字体" }}</a>
  </footer>
</template>

<script setup>
import { onBeforeUnmount, onMounted, shallowRef } from "vue";
import { loadWallpaper } from "@/wallpapers.js";
import coast from "../../../static/assets/home-oregon-coast.webp";

const photo = shallowRef();
const controller = new AbortController();

onMounted(async () => {
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    photo.value = await loadWallpaper(window, controller.signal);
  } catch {
    // The original background also works without a catalogue.
  } finally {
    clearTimeout(timer);
  }
});
onBeforeUnmount(() => controller.abort());
</script>

<style lang="scss" scoped>
.cover {
  position: fixed;
  inset: 0;
  z-index: -1;
  --xigua-art-opacity: 1;
  background: #142322;

  &::after {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(95deg, #111a, #1115 55%, #1111);
  }

  @media (prefers-color-scheme: dark) {
    --xigua-art-opacity: 0.72;
  }

  @media (max-width: 800px) {
    &::after { background: linear-gradient(#1119, #1115); }
  }
}
</style>
