<template>
  <Background
    :mode="activeMode"
    :refresh="wallpaperRefresh"
    :catalogue-revision="wallpaperRevision"
    :allow-sensitive="allowSensitive"
    @wallpaper-change="wallpaper = $event"
  />
  <main id="main" class="container" :class="{ searching }">
    <Transition name="veil"><div v-if="searching" class="search-veil" aria-hidden="true" @click="searchPanel.close()" @wheel.prevent @touchmove.prevent /></Transition>
    <section class="all" :class="{ 'has-search': homeModules.search }" aria-label="西瓜的个人主页">
      <span v-if="homeModules.search" ref="searchStart" class="search-start" aria-hidden="true" />
      <div
        v-if="homeModules.search"
        ref="searchRail"
        class="search-rail"
        :data-pinned="desktop ? moduleScrolled : documentScrolled"
      >
        <SearchPanel ref="searchPanel" v-model:active="searching" @project-search="findProjects" />
      </div>
      <div :inert="searching" ref="profilePane" class="column-scroll profile-scroll" :tabindex="desktop ? 0 : undefined" role="region" aria-label="个人介绍与文章">
        <MainLeft />
      </div>
      <div
        :inert="searching" ref="modulePane"
        class="column-scroll module-scroll"
        :data-fade-top="!edges.top" :data-fade-bottom="!edges.bottom"
        :tabindex="desktop ? 0 : undefined"
        role="region"
        aria-label="状态与常用链接"
        @scroll.passive="moduleScrolled = $event.currentTarget.scrollTop > 4"
      >
        <MainRight :user="homeUser" :project-query="projectQuery" @clear-project-search="projectQuery = ''" />
      </div>
    </section>
  </main>
  <nav :inert="searching" class="home-dock xigua-dock" aria-label="快捷导航">
    <a v-if="statusEnabled" href="#status-title">
      <Icon size="15" aria-hidden="true"><Heartbeat /></Icon>
      状态
    </a>
    <a href="./blog/">
      <Icon size="15" aria-hidden="true"><BookOpen /></Icon>
      博客
    </a>
    <a :href="farmUrl">
      <Icon size="15" aria-hidden="true"><Leaf /></Icon>
      AI Farm
    </a>
    <SettingsPanel
      v-model:theme="theme"
      v-model:allow-sensitive="sensitiveWallpaper"
      :wallpaper="wallpaper"
      @wallpaper-refresh="wallpaperRefresh += 1"
      @wallpaper-review-change="wallpaperRevision += 1"
      @session-change="homeUser = $event"
    />
  </nav>
</template>

<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { useColorMode, useElementSize, useEventListener, useIntersectionObserver, useBreakpoints, useScroll, useResizeObserver } from "@vueuse/core";
import { Icon } from "@vicons/utils";
import { BookOpen, Heartbeat, Leaf } from "@vicons/fa";
import MainLeft from "@/views/Main/Left.vue";
import MainRight from "@/views/Main/Right.vue";
import Background from "@/components/Background.vue";
import SettingsPanel from "@/components/SettingsPanel.vue";
import SearchPanel from "@/components/modules/SearchPanel.vue";
import homeModules from "@/assets/homeModules.json";

const farmUrl = import.meta.env.VITE_PRIVATE_PREVIEW === "true" ? `https://${location.hostname}:9454/` : "./ai-farm/";
const statusEnabled = import.meta.env.VITE_HOME_STATUS === "true";
const homeUser = ref(null);
const sensitiveWallpaper = ref(false);
const allowSensitive = computed(() => homeUser.value?.role === "admin" && sensitiveWallpaper.value);
const wallpaper = ref(null);
const wallpaperRefresh = ref(0);
const wallpaperRevision = ref(0);
const theme = useColorMode({ storageKey: "xigua-theme", initialValue: "auto", emitAuto: true });
const activeMode = theme.state;
const desktop = useBreakpoints({ desktop: 1024 }).greaterOrEqual("desktop");
const searchStart = ref(null);
const searchRail = ref(null);
const profilePane = ref(null);
const modulePane = ref(null);
const moduleScrolled = ref(false);
const documentScrolled = ref(false);
const projectQuery = ref("");
const searching = ref(false);
const searchPanel = ref(null);
const { arrivedState: edges, measure } = useScroll(modulePane, { offset: { top: 2, bottom: 2 } });
useResizeObserver(modulePane, measure);
useResizeObserver(() => modulePane.value?.firstElementChild, measure);

const { height: searchHeight } = useElementSize(searchRail, undefined, { box: "border-box" });

async function findProjects(query) {
  projectQuery.value = query;
  await nextTick();
  const results = document.getElementById("projects");
  results?.focus({ preventScroll: true });
  results?.scrollIntoView({ block: "start", behavior: "instant" });
}

useIntersectionObserver(searchStart, ([entry]) => {
  documentScrolled.value = entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0);
}, { rootMargin: "-8px 0px 0px 0px" });

watch([desktop, searchHeight], ([wide, height]) => {
  document.documentElement.style.setProperty("--home-search-height", wide ? "0px" : `${height}px`);
}, { immediate: true });

// Preserve each history entry on both normal back navigation and bfcache restores.
useEventListener("pagehide", () => {
  history.replaceState({
    ...history.state,
    xiguaHomeScroll: {
      desktop: desktop.value,
      page: window.scrollY,
      profile: profilePane.value?.scrollTop ?? 0,
      modules: modulePane.value?.scrollTop ?? 0,
    },
  }, "");
});

useEventListener("pageshow", (event) => {
  if (!event.persisted && performance.getEntriesByType("navigation")[0]?.type !== "back_forward") return;
  const position = history.state?.xiguaHomeScroll;
  if (!position || position.desktop !== desktop.value) return;
  // Apply after the browser's own scroll and fragment restoration.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (desktop.value) {
      profilePane.value?.scrollTo({ top: position.profile });
      modulePane.value?.scrollTo({ top: position.modules });
    } else {
      window.scrollTo({ top: position.page });
    }
  }));
});

watch(activeMode, (mode) => {
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", mode === "dark" ? "#0e131b" : "#eef1f5");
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
  padding-bottom: calc(4.75rem + env(safe-area-inset-bottom));
  overflow: hidden;
}

.all {
  position: relative;
  display: grid;
  width: min(100%, 82rem);
  height: 100%;
  min-height: 0;
  margin-inline: auto;
  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  grid-template-rows: minmax(0, 1fr);
  grid-template-areas: "profile modules";
  column-gap: clamp(2rem, 4vw, 4.25rem);
  row-gap: var(--xigua-gap);
}

.all.has-search {
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas: "search search" "profile modules";
}

.search-start {
  position: absolute;
  inset: 0 auto auto 0;
  width: 1px;
  height: 1px;
  pointer-events: none;
}

.search-rail {
  grid-area: search;
  justify-self: center;
  width: min(100%, 48rem);
  align-self: start;
  min-width: 0;
  z-index: 7;
}

.profile-scroll {
  grid-area: profile;
  align-self: start;
}

.module-scroll {
  grid-area: modules;
  padding: 0.25rem 0.35rem 1rem;
  margin: -0.25rem -0.35rem 0;
  scroll-padding-block: 0.7rem;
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

.home-dock {
  position: fixed;
  z-index: 8;
  inset: auto auto calc(0.7rem + env(safe-area-inset-bottom)) 50%;
  transform: translateX(-50%);
  --dock-surface: var(--glass-strong);
  --dock-border: var(--card-border);
  --dock-ink: var(--ink);
  --dock-hover: var(--summary-bg);
  --dock-shadow: var(--card-shadow);
}

@media (min-width: 1024px) {
  .profile-scroll {
    align-self: safe center;
    justify-self: center;
    width: min(100%, 34rem);
    // Keep the avatar shadow inside the scrollport without shifting the profile.
    --shadow-clearance: 1.5rem;
    padding: var(--shadow-clearance);
    margin: calc(-1 * var(--shadow-clearance));
    max-height: calc(100% + var(--shadow-clearance) + var(--shadow-clearance));
  }
}

@media (width < 1024px) {
  :global(html) {
    scroll-padding-block-end: calc(4.5rem + env(safe-area-inset-bottom));
  }

  :is(.profile-scroll, .module-scroll) :deep(:where([id], a, input, select, button, summary, [tabindex])) {
    scroll-margin-block-start: calc(var(--home-search-height, 0px) + max(0.5rem, env(safe-area-inset-top)) + 0.7rem);
  }

  .container {
    position: relative;
    inset: auto;
    height: auto;
    min-height: 100vh;
    min-height: 100svh;
    max-width: 46rem;
    padding-block: max(1rem, env(safe-area-inset-top)) calc(5.5rem + env(safe-area-inset-bottom));
    overflow: visible;
    margin-inline: auto;
  }

  .all,
  .all.has-search {
    height: auto;
    max-height: none;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto;
    grid-template-areas: "profile" "modules";
    gap: 1.35rem;
  }

  .all.has-search {
    grid-template-areas: "search" "profile" "modules";
  }

  .search-rail {
    position: sticky;
    inset-block-start: max(0.5rem, env(safe-area-inset-top));
  }

  .module-scroll {
    padding: 0;
    margin: 0;
  }

  .column-scroll {
    max-height: none;
    overflow: visible;
    overscroll-behavior-y: auto;
    scrollbar-gutter: auto;
  }
}

.search-rail { background: transparent; border-radius: 999px; }
.searching { z-index: 20; }
.searching .search-rail { z-index: 32; }
.search-veil {
  position: fixed; inset: 0; z-index: 30; touch-action: none;
  background: rgb(43 42 48 / 25%);
  -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
}
.veil-enter-active, .veil-leave-active { transition: opacity 240ms var(--ease-out-3); }
.veil-leave-active { pointer-events:none; }
.veil-enter-from, .veil-leave-to { opacity: 0; }
@media (min-width: 1024px) {
  .module-scroll { --edge-top: 0px; --edge-bottom: 0px;
    mask-image: linear-gradient(to bottom, transparent, black var(--edge-top), black calc(100% - var(--edge-bottom)), transparent);
    -webkit-mask-image: linear-gradient(to bottom, transparent, black var(--edge-top), black calc(100% - var(--edge-bottom)), transparent);
  }
  .module-scroll[data-fade-top="true"] { --edge-top: 24px; }
  .module-scroll[data-fade-bottom="true"] { --edge-bottom: 32px; }
}
@media (max-height: 640px) and (min-width: 1024px) {
  .container {
    padding-top: 1rem;
  }
}
</style>
