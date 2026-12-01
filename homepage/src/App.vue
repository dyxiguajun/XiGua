<template>
  <Background :mode="activeMode" :refresh="wallpaperRefresh" :allow-sensitive="allowSensitive" @wallpaper-change="wallpaper = $event" />
  <SettingsPanel
    v-model:theme="theme"
    v-model:allow-sensitive="sensitiveWallpaper"
    :wallpaper="wallpaper"
    @wallpaper-refresh="wallpaperRefresh += 1"
    @session-change="homeUser = $event"
  />
  <main id="main" class="container">
    <section class="all" aria-label="西瓜的个人主页">
      <MainLeft />
      <MainRight :user="homeUser" />
    </section>
  </main>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { useColorMode } from "@vueuse/core";
import MainLeft from "@/views/Main/Left.vue";
import MainRight from "@/views/Main/Right.vue";
import Background from "@/components/Background.vue";
import SettingsPanel from "@/components/SettingsPanel.vue";

const homeUser = ref(null);
const sensitiveWallpaper = ref(false);
const allowSensitive = computed(() => homeUser.value?.role === "admin" && sensitiveWallpaper.value);
const wallpaper = ref(null);
const wallpaperRefresh = ref(0);
const theme = useColorMode({ storageKey: "xigua-theme", initialValue: "auto", emitAuto: true });
const activeMode = theme.state;

watch(activeMode, (mode) => {
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", mode === "dark" ? "#142322" : "#dfe7ea");
}, { immediate: true });
</script>

<style lang="scss" scoped>
.container {
  display: grid;
  align-items: center;
  width: min(100%, 1200px);
  margin-inline: auto;
  padding: 3rem clamp(1rem, 3vw, 2.5rem);
}

.all {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  align-items: center;
  gap: clamp(2.5rem, 6vw, 6rem);
  animation: fade 0.5s ease-out;
}

@media (max-width: 800px) {
  .container {
    max-width: 42rem;
    padding-block: 2.5rem;
  }

  .all {
    grid-template-columns: minmax(0, 1fr);
    gap: 2rem;
  }
}
</style>
