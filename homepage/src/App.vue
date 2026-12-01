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
      <div class="column-scroll profile-scroll" tabindex="0" role="region" aria-label="个人介绍与文章">
        <MainLeft />
      </div>
      <div class="column-scroll" tabindex="0" role="region" aria-label="搜索、状态与常用链接">
        <MainRight :user="homeUser" />
      </div>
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
  position: fixed;
  inset: 0;
  box-sizing: border-box;
  display: grid;
  align-items: center;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  padding: clamp(1rem, 3vw, 2.5rem);
  overflow: hidden;
}

.all {
  display: grid;
  width: min(100%, 1200px);
  height: 100%;
  min-height: 0;
  margin-inline: auto;
  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  align-items: center;
  gap: clamp(2.5rem, 6vw, 6rem);
  animation: fade 0.5s ease-out;
}

.column-scroll {
  min-width: 0;
  min-height: 0;
  max-height: 100%;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scrollbar-gutter: stable;
}

.column-scroll:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 4px;
  border-radius: 0.75rem;
}

@media (min-width: 801px) {
  .profile-scroll {
    // Keep the avatar shadow inside the scrollport without shifting the profile.
    --shadow-clearance: 1.5rem;
    padding: var(--shadow-clearance);
    margin: calc(-1 * var(--shadow-clearance));
    max-height: calc(100% + var(--shadow-clearance) + var(--shadow-clearance));
  }
}

@media (max-width: 800px) {
  .container {
    position: relative;
    inset: auto;
    height: auto;
    min-height: 100vh;
    min-height: 100svh;
    max-width: 42rem;
    padding-block: 2.5rem;
    overflow: visible;
    margin-inline: auto;
  }

  .all {
    height: auto;
    max-height: none;
    grid-template-columns: minmax(0, 1fr);
    gap: 2rem;
  }

  .column-scroll {
    max-height: none;
    overflow: visible;
    overscroll-behavior-y: auto;
    scrollbar-gutter: auto;
  }
}

@media (max-height: 640px) and (min-width: 801px) {
  .container {
    padding-block: 1rem;
  }
}
</style>
