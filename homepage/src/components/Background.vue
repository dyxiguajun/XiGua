<template>
  <div class="cover" aria-hidden="true">
    <img :src="fallback" class="bg fallback" alt="" fetchpriority="high" />
    <img
      v-if="!unavailable"
      :src="randomPhoto"
      class="bg random"
      :class="{ loaded }"
      alt=""
      referrerpolicy="no-referrer"
      @load="loaded = true"
      @error="unavailable = true"
    />
    <div class="gray" />
  </div>
</template>

<script setup>
import { ref } from "vue";
import fallback from "../../../static/assets/home-oregon-coast.webp";

const portrait = window.matchMedia("(orientation: portrait)").matches;
const wallpaper = portrait ? "pe" : "pc";
const randomPhoto = `https://www.loliapi.com/acg/${wallpaper}/?random=${Date.now()}`;
const loaded = ref(false);
const unavailable = ref(false);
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

  .random {
    position: absolute;
    inset: 0;
    object-position: center;
    opacity: 0;
    transition: opacity 0.45s ease-out;

    &.loaded {
      opacity: 1;
    }
  }

  .gray {
    position: absolute;
    inset: 0;
    background: var(--cover-shade);
  }
}

.random.loaded + .gray {
  background: var(--cover-shade), #ffffff60;
}

:global(.dark) .random.loaded + .gray {
  background: var(--cover-shade), #0008;
}
</style>
