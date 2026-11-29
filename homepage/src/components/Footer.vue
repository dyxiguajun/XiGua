<template>
  <footer id="footer">
    <span>© {{ fullYear }} {{ profile.author }}</span>
    <span>模板 <a href="https://github.com/imsyy/home">imsyy/home</a></span>
  </footer>
</template>

<script setup>
import profile from "@/assets/profile.json";

const fullYear = new Date().getFullYear();
</script>

<style lang="scss" scoped>
#footer {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem 1rem;
  min-height: 2.85rem;
  padding: 0.6rem 1rem;
  background: #040e15a0;
  backdrop-filter: blur(10px);
  text-align: center;
  font-size: 0.875rem;

  a {
    text-decoration: underline;
    text-underline-offset: 0.18em;
  }
}
</style>
