<template>
  <Background
    :mode="activeMode"
    :refresh="wallpaperRefresh"
    :catalogue-revision="wallpaperRevision"
    :allow-sensitive="allowSensitive"
    @wallpaper-change="wallpaper = $event"
  />
  <SettingsPanel
    v-model:theme="theme"
    v-model:allow-sensitive="sensitiveWallpaper"
    :wallpaper="wallpaper"
    @wallpaper-refresh="wallpaperRefresh += 1"
    @wallpaper-review-change="wallpaperRevision += 1"
    @session-change="homeUser = $event"
  />
  <main id="main" class="home-page" tabindex="-1">
    <header class="home-header">
      <Message />
      <LocalClock />
    </header>
    <div class="dashboard" :class="{ 'without-status': !statusEnabled }">
      <ArticlesPanel v-if="homeModules.articles" id="articles" class="articles" />
      <div v-if="statusEnabled" id="activity" class="activity" tabindex="-1">
        <StatusPanel :user="homeUser" />
      </div>
      <Links id="links" class="quick-links" />
      <div v-if="homeModules.search || homeModules.weather" class="utilities cards">
        <SearchPanel v-if="homeModules.search" :searxng="homeModules.search.searxng" />
        <WeatherPanel v-if="homeModules.weather" :city="homeModules.weather" />
        <Hitokoto />
      </div>
    </div>
  </main>
  <nav class="home-dock cards" aria-label="快捷导航">
    <a href="#main">
      <Icon size="16" aria-hidden="true"><ThLarge /></Icon>
      首页
    </a>
    <a v-if="statusEnabled" href="#activity">
      <Icon size="16" aria-hidden="true"><Heartbeat /></Icon>
      状态
    </a>
    <a href="./blog/">
      <Icon size="16" aria-hidden="true"><BookOpen /></Icon>
      博客
    </a>
    <a href="/ai-farm/">
      <Icon size="16" aria-hidden="true"><Leaf /></Icon>
      AI Farm
    </a>
  </nav>
</template>

<script setup>
import { computed, defineAsyncComponent, ref, watch } from "vue";
import { useColorMode } from "@vueuse/core";
import { Icon } from "@vicons/utils";
import { BookOpen, Heartbeat, Leaf, ThLarge } from "@vicons/fa";
import homeModules from "@/assets/homeModules.json";
import Background from "@/components/Background.vue";
import Hitokoto from "@/components/Hitokoto.vue";
import Links from "@/components/Links.vue";
import LocalClock from "@/components/LocalClock.vue";
import Message from "@/components/Message.vue";
import SettingsPanel from "@/components/SettingsPanel.vue";
import ArticlesPanel from "@/components/modules/ArticlesPanel.vue";
import SearchPanel from "@/components/modules/SearchPanel.vue";
import WeatherPanel from "@/components/modules/WeatherPanel.vue";

const statusEnabled = import.meta.env.VITE_HOME_STATUS === "true";
const StatusPanel = defineAsyncComponent(() => import("@/components/StatusPanel.vue"));
const homeUser = ref(null);
const sensitiveWallpaper = ref(false);
const allowSensitive = computed(() => homeUser.value?.role === "admin" && sensitiveWallpaper.value);
const wallpaper = ref(null);
const wallpaperRefresh = ref(0);
const wallpaperRevision = ref(0);
const theme = useColorMode({ storageKey: "xigua-theme", initialValue: "auto", emitAuto: true });
const activeMode = theme.state;

watch(activeMode, (mode) => {
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", mode === "dark" ? "#151b25" : "#e9ecf0");
}, { immediate: true });
</script>

<style lang="scss" scoped>
.home-page {
  width: min(100%, calc(1080px + 2 * var(--gutter)));
  --gutter: clamp(1rem, 3vw, 2.5rem);
  margin-inline: auto;
  padding: var(--gutter) var(--gutter) calc(5.25rem + env(safe-area-inset-bottom));
}

.home-page:focus { outline: none; }

.home-header {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.5rem;
  padding-inline-end: 3.25rem;
  color: #fff;
  text-shadow: 0 2px 8px #090e1be8;
}

.dashboard {
  --module-padding: clamp(1rem, 2vw, 1.45rem);
  display: grid;
  grid-template-areas:
    "articles articles activity activity activity activity"
    "links links links tools tools tools";
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 1.1rem;
}

.dashboard.without-status {
  grid-template-areas: "articles articles articles tools tools tools"
                       "links links links links links links";
}

.dashboard > * {
  min-width: 0;
  scroll-margin-top: 1rem;
}

.articles { grid-area: articles; }
.activity {
  grid-area: activity;
  display: grid;
  gap: 0.85rem;
}
.quick-links { grid-area: links; }
.utilities {
  grid-area: tools;
  display: grid;
  align-content: start;
  gap: 0.8rem;
  padding: var(--module-padding);

  > :deep(.module-card), > :deep(.hitokoto) {
    padding: 0;
    border: 0;
    border-radius: 0;
    background: none;
    box-shadow: none;
    backdrop-filter: none;
  }

  > :deep(.module-card:not(:first-child)), > :deep(.hitokoto) {
    padding-block-start: 0.8rem;
    border-block-start: 1px solid var(--card-border);
  }
}

.home-dock {
  position: fixed;
  z-index: 8;
  inset: auto auto calc(0.7rem + env(safe-area-inset-bottom)) 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 0.14rem;
  padding: 0.3rem;
  border-radius: 999px;
  background-color: var(--glass-strong);

  a {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-height: 2.75rem;
    border-radius: inherit;
    padding-inline: clamp(0.4rem, 1.6vw, 0.85rem);
    font-size: 0.83rem;
    font-weight: 650;
    white-space: nowrap;
    transition: transform 180ms var(--flow-spring), background-color 180ms ease;

    .xicon { color: var(--xigua-icon-ink); }

    &:hover { background-color: var(--card-hover-bg); }
    &:active { transform: scale(0.94); }
  }
}

@media (max-width: 820px) {
  .dashboard, .dashboard.without-status {
    grid-template-areas: "articles" "activity" "links" "tools";
    grid-template-columns: minmax(0, 1fr);
    gap: 0.85rem;
  }

  .dashboard.without-status { grid-template-areas: "articles" "links" "tools"; }
}

@media (max-width: 650px) {
  .home-header {
    align-items: start;
    flex-direction: column;
    padding-inline-end: 0;
    gap: 0.75rem;
    margin-bottom: 1rem;
  }

  .home-header > :first-child { margin-inline-end: 3rem; }
}
</style>
