<template>
  <div class="cover" aria-hidden="true">
    <img :src="background" class="bg" alt="" fetchpriority="high" />
    <div class="gray" />
  </div>
</template>

<script setup>
import background from "../../../static/assets/home-oregon-coast.webp";
</script>

<style lang="scss" scoped>
.cover {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  background: #142322;

  .bg {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 64%;
    animation: fade-blur-in 0.8s ease-out both;
  }

  .gray {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 62% 48%, #0001, #0008);
  }
}
</style>
