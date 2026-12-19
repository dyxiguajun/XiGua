<template>
  <Background
    :mode="activeMode"
    :refresh="wallpaperRefresh"
    :catalogue-revision="wallpaperRevision"
    :allow-sensitive="allowSensitive"
    :enabled-sources="enabledWallpapers"
    :museum-category="museumCategory"
    @wallpaper-change="wallpaper = $event"
  />
  <div ref="aboutScrim" class="about-scrim" aria-hidden="true" />
  <div class="home-toolbar" :inert="leavingForAbout || Boolean(facetReturn)">
    <div v-if="homeModules.search" ref="searchLayer" class="search-layer" :data-open="searchOpen"
      :style="{ '--search-focus-top': searchTop + visualTop + 'px' }">
      <div class="search-shade" aria-hidden="true" @click="closeSearch()" />
      <header
        ref="searchRail"
        class="search-rail"
        :role="searchOpen ? 'dialog' : undefined"
        :aria-modal="searchOpen || undefined"
        :aria-label="searchOpen ? '搜索' : undefined"
        @keydown.capture="searchKeys"
      >
        <SearchPanel
          ref="searchPanel"
          :active="searchOpen"
          :available-height="viewportHeight - searchTop"
          :administrator="homeUser?.role === 'admin'"
          @activate="activateSearch"
          @project-search="findProjects"
        />
      </header>
    </div>
    <div class="settings-slot" :inert="searchOpen">
      <SettingsPanel
        v-model:theme="theme"
        v-model:liquid-glass="liquidGlass"
        v-model:allow-sensitive="sensitiveWallpaper"
        v-model:enabled-wallpapers="enabledWallpapers"
        v-model:museum-category="museumCategory"
        :wallpaper="wallpaper"
        @wallpaper-refresh="wallpaperRefresh += 1"
        @wallpaper-review-change="wallpaperRevision += 1"
        @session-change="homeUser = $event"
      />
    </div>
  </div>
  <main
    id="main"
    class="container"
    :class="{ 'has-search': homeModules.search, 'facet-return-page': fromFacet }"
    :inert="searchOpen || leavingForAbout || Boolean(facetReturn)"
    @click="openAbout"
  >
    <section class="all" aria-label="西瓜的个人主页" @pointerdown.capture="pressCard" @click.capture="rippleCard">
      <div class="scroll-frame profile-scroll-frame" :data-fade-top="!profileEdges.top" :data-fade-bottom="!profileEdges.bottom">
        <div ref="profilePane" class="profile-pane" role="region" aria-label="个人介绍">
          <MainLeft />
        </div>
      </div>
      <div class="scroll-frame module-scroll-frame" :data-fade-top="!moduleEdges.top" :data-fade-bottom="!moduleEdges.bottom">
        <div
          ref="modulePane"
          class="module-scroll"
          :tabindex="desktop ? 0 : undefined"
          role="region"
          aria-label="文章、状态与常用链接"
        >
          <MainRight :user="homeUser" :project-query="projectQuery" @clear-project-search="projectQuery = ''" />
        </div>
      </div>
    </section>
  </main>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from "vue";
import {
  useBreakpoints, useColorMode, useEventListener, useMediaQuery, useResizeObserver, useScroll, useStorage, useWindowSize,
} from "@vueuse/core";
import MainLeft from "@/views/Main/Left.vue";
import MainRight from "@/views/Main/Right.vue";
import Background from "@/components/Background.vue";
import SettingsPanel from "@/components/SettingsPanel.vue";
import SearchPanel from "@/components/modules/SearchPanel.vue";
import homeModules from "@/assets/homeModules.json";
import { useAboutTransition } from "@/aboutTransition.js";
import { useHomeCardFeedback } from "@/homeCardFeedback.js";
import { migrateWallpaperSources, museumCategories, wallpaperSources } from "@/wallpapers.js";
import {
  clampSearchProgress, createSearchSpring, dragSearchPosition, sampleSearchWheelVelocity, searchWheelDelta,
  shouldOpenSearch, wheelDistance, wheelEdgeReleaseTime, wheelIdleTime, wheelReleaseTime,
} from "@/searchMotion.js";

const homeUser = ref(null);
const sensitiveWallpaper = ref(false);
const allowSensitive = computed(() => homeUser.value?.role === "admin" && sensitiveWallpaper.value);
const wallpaper = ref(null);
const wallpaperRefresh = ref(0);
const wallpaperRevision = ref(0);
const enabledWallpapers = useStorage("xigua-enabled-wallpaper-apis",
  wallpaperSources.filter(({ enabled }) => enabled).map(({ id }) => id));
try {
  const key = "xigua-wallpaper-presets-v2";
  if (!localStorage.getItem(key)) {
    enabledWallpapers.value = migrateWallpaperSources(enabledWallpapers.value);
    localStorage.setItem(key, "1");
  }
} catch { /* A private session can use the in-memory defaults. */ }
const museumCategory = useStorage("xigua-wallpaper-museum-category", museumCategories[0]);
const theme = useColorMode({
  storageKey: "xigua-theme",
  initialValue: "auto",
  emitAuto: true,
  disableTransition: false,
});
const activeMode = theme.state;
const liquidGlass = useStorage("xigua-liquid-glass", false);
watchEffect(() => {
  const mode = activeMode.value;
  const root = document.documentElement;
  if (liquidGlass.value) root.dataset.liquidGlass = mode;
  else delete root.dataset.liquidGlass;
  const themeColor = getComputedStyle(root).getPropertyValue("--cover-bg").trim();
  if (themeColor) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeColor);
}, { flush: "post" });
watch(liquidGlass, async (enabled, _, onCleanup) => {
  if (!enabled) return;
  let cancelled = false;
  let dispose;
  onCleanup(() => { cancelled = true; dispose?.(); });
  const runtime = await import("../../xigua/static/liquid-appearance.js").catch(() => null);
  if (!cancelled) dispose = runtime?.mountHomeGlass();
}, { immediate: true, flush: "post" });
const desktop = useBreakpoints({ desktop: 1024 }).greaterOrEqual("desktop");
const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
const { pressCard, rippleCard, clearCardMotion } = useHomeCardFeedback(reducedMotion);
const { aboutScrim, leavingForAbout, fromFacet, facetReturn, openAbout } = useAboutTransition(reducedMotion, clearCardMotion);
const { height: viewportHeight } = useWindowSize({ type: "visual" });
const searchTop = computed(() => Math.round(Math.min(desktop.value ? 156 : 180,
  Math.max(48, viewportHeight.value * (desktop.value ? 0.16 : 0.21)))));
const viewport = window.visualViewport;
const viewportOffset = ref(viewport?.offsetTop ?? 0);
const visualTop = computed(() => desktop.value ? 0 : viewportOffset.value);
useEventListener(viewport, ["scroll", "resize"], () => { viewportOffset.value = viewport.offsetTop; });
const searchLayer = ref(null);
const searchRail = ref(null);
const profilePane = ref(null);
const modulePane = ref(null);
const profileEdges = useScrollEdges(profilePane);
const moduleEdges = useScrollEdges(modulePane);
const projectQuery = ref("");
const searchPanel = ref(null);
const searchOpen = ref(false);
let wheelSequenceAt = -Infinity;
let wheelSequenceOwner = "page";
let wheelEnd;
let wheelVelocity = 0;
let searchPosition = 0;
let searchFrame;
let searchTarget = 0;
let searchOrigin;

function useScrollEdges(pane) {
  const { arrivedState, measure } = useScroll(pane, { offset: { top: 2, bottom: 2 } });
  useResizeObserver(() => [pane.value, pane.value?.firstElementChild], measure);
  return arrivedState;
}

function paintSearch(position) {
  if (position === searchPosition) return;
  searchPosition = position;
  const progress = clampSearchProgress(position);
  searchLayer.value?.style.setProperty("--search-progress", progress);
  searchLayer.value?.style.setProperty("--search-rebound", position - progress);
  searchLayer.value?.toggleAttribute("data-visible", progress > 0);
  if (liquidGlass.value && searchRail.value) {
    document.dispatchEvent(new CustomEvent("liquid-glass:geometry", { detail: searchRail.value }));
  }
}

function positionMobileSearchAnchor() {
  if (desktop.value || !searchLayer.value) return;
  const { top, left, width, height } = searchLayer.value.getBoundingClientRect();
  const style = searchLayer.value.style;
  style.setProperty("--search-anchor-top", `${Math.max(-height, top)}px`);
  style.setProperty("--search-anchor-center", `${left + width / 2}px`);
  style.setProperty("--search-anchor-width", `${width}px`);
}

useResizeObserver(searchLayer, positionMobileSearchAnchor);
useEventListener(window, "scroll", () => {
  if (searchOpen.value || searchPosition !== 0) positionMobileSearchAnchor();
}, { passive: true });

function settleSearch(target, { velocity, finish } = {}) {
  cancelAnimationFrame(searchFrame);
  searchTarget = target;
  const start = searchPosition;
  const complete = () => {
    paintSearch(target);
    finish?.();
  };
  if ((start === target && !velocity) || reducedMotion.value) {
    complete();
    return;
  }
  const spring = velocity === undefined ? null : createSearchSpring(start, target, velocity);
  const startTime = performance.now();
  const duration = 140 + 140 * Math.abs(target - start);
  function advance(now) {
    if (reducedMotion.value) return complete();
    const elapsed = Math.max(0, now - startTime);
    if (spring) {
      const sample = spring(elapsed);
      if (sample.done) return complete();
      paintSearch(sample.position);
    } else {
      if (elapsed >= duration) return complete();
      paintSearch(start + (target - start) * (1 - (1 - elapsed / duration) ** 3));
    }
    searchFrame = requestAnimationFrame(advance);
  }
  searchFrame = requestAnimationFrame(advance);
}

function stopWheelTracking() {
  clearTimeout(wheelEnd);
  wheelEnd = undefined;
  wheelVelocity = 0;
}

function activateSearch() {
  wheelSequenceOwner = "search";
  if (searchOpen.value && wheelEnd === undefined && searchTarget === 1) return;
  if (!searchOpen.value) {
    positionMobileSearchAnchor();
    searchOrigin = document.activeElement;
    searchOpen.value = true;
  }
  stopWheelTracking();
  settleSearch(1);
}

function openSearch() {
  activateSearch();
  void nextTick(() => {
    if (!searchOpen.value) return;
    searchPanel.value?.focus();
  });
}

function deactivateSearch({ restoreFocus = true, fromWheel = false } = {}) {
  if (!searchOpen.value) return;
  searchOpen.value = false;
  searchPanel.value?.dismiss();
  const origin = searchOrigin;
  searchOrigin = undefined;
  if (!desktop.value) {
    const active = document.activeElement;
    if (active instanceof HTMLElement && searchRail.value?.contains(active)) active.blur();
    if (searchRail.value?.contains(origin)) return;
  }
  if (!restoreFocus) return;
  if (origin instanceof HTMLElement && origin.isConnected && origin !== document.body &&
      !(fromWheel && searchRail.value?.contains(origin))) {
    void nextTick(() => {
      if (!searchOpen.value) origin.focus({ preventScroll: true });
    });
  } else if (fromWheel) {
    const active = document.activeElement;
    if (active instanceof HTMLElement && searchRail.value?.contains(active)) active.blur();
  } else if (desktop.value) searchPanel.value?.focus();
}

function closeSearch(restoreFocus = true) {
  wheelSequenceOwner = "page";
  stopWheelTracking();
  deactivateSearch({ restoreFocus });
  settleSearch(0);
}

function releaseSearchWheel() {
  const velocity = wheelVelocity;
  stopWheelTracking();
  const opens = shouldOpenSearch(searchPosition, searchOpen.value);
  settleSearch(opens ? 1 : 0, {
    velocity,
    finish() {
      if (opens) {
        if (!searchOpen.value) openSearch();
      } else {
        deactivateSearch({ fromWheel: true });
      }
    },
  });
}

function searchKeys(event) {
  if (!searchOpen.value || event.isComposing || event.keyCode === 229) return;
  if (event.key === "Escape" && !searchRail.value.querySelector('[role="menu"][data-state="open"]')) {
    event.preventDefault();
    event.stopPropagation();
    if (!searchPanel.value?.escapePopup()) closeSearch();
  }
  if (event.key !== "Tab" || event.defaultPrevented) return;
  const controls = [...searchRail.value.querySelectorAll(
    'input, button:not(:disabled), [tabindex="0"]',
  )].filter(element => element.tabIndex >= 0 && element.getClientRects().length);
  const first = controls.at(0);
  const last = controls.at(-1);
  if (event.shiftKey ? event.target !== first : event.target !== last) return;
  event.preventDefault();
  (event.shiftKey ? last : first)?.focus();
}

useEventListener(window, "wheel", (event) => {
  const deltaMode = event.deltaMode;
  const { deltaX, deltaY } = event;
  if (!desktop.value || leavingForAbout.value || facetReturn.value ||
      event.defaultPrevented || event.ctrlKey || deltaY === 0 ||
      Math.abs(deltaX) >= Math.abs(deltaY) || document.querySelector("dialog[open]") ||
      searchRail.value?.querySelector('[role="menu"][data-state="open"]')) return;
  const pane = modulePane.value;
  const rightHalf = event.clientX >= window.innerWidth / 2;
  const overPane = pane && event.target instanceof Node && pane.contains(event.target);
  const elapsed = event.timeStamp - wheelSequenceAt;
  wheelSequenceAt = event.timeStamp;
  // Keep the same target through the entire gesture, including its momentum tail.
  if (elapsed >= wheelIdleTime) {
    const atTop = (pane?.scrollTop ?? 0) <= 1;
    const searchActive = searchOpen.value && searchTarget === 1;
    wheelSequenceOwner = homeModules.search && (searchActive || ((rightHalf || overPane) && atTop && deltaY < 0))
      ? "search" : "page";
  }
  if (wheelSequenceOwner === "page") {
    if (searchTarget === 1 || wheelEnd !== undefined) {
      stopWheelTracking();
      settleSearch(0);
    }
    deactivateSearch({ fromWheel: true });
    // Forward wheel input from the right-side gutters and leave native pane scrolling intact.
    if (pane && event.cancelable && rightHalf && !overPane) {
      event.preventDefault();
      pane.scrollBy({ top: wheelDistance(deltaY, deltaMode, pane.clientHeight), behavior: "instant" });
    }
    return;
  }

  if (event.cancelable) event.preventDefault();
  cancelAnimationFrame(searchFrame);
  const step = searchWheelDelta(deltaY, deltaMode, viewportHeight.value);
  const previous = searchPosition;
  const next = reducedMotion.value ? clampSearchProgress(previous + step) : dragSearchPosition(previous, step);
  const edge = previous > 1 ? 1 : 0;
  const pulledBackToEdge = ((previous > 1 && step < 0) || (previous < 0 && step > 0)) &&
    Math.abs(next - edge) < 0.005;
  const position = pulledBackToEdge ? edge : next;
  const atRest = pulledBackToEdge || (step < 0 && position === 0);
  wheelVelocity = atRest ? 0 : sampleSearchWheelVelocity(position - previous, elapsed, wheelVelocity);
  paintSearch(position);
  if (position <= 0 && step < 0) deactivateSearch({ fromWheel: true });
  clearTimeout(wheelEnd);
  const idle = position <= 0 || position >= 1 ? wheelEdgeReleaseTime : wheelReleaseTime;
  wheelEnd = setTimeout(releaseSearchWheel, idle);
}, { passive: false });

useEventListener("keydown", (event) => {
  if (!homeModules.search || event.defaultPrevented || event.isComposing) return;
  if (event.key === "Escape" && !searchOpen.value && (searchPosition !== 0 || wheelEnd !== undefined) &&
      !document.querySelector("dialog[open]")) {
    event.preventDefault();
    closeSearch(false);
    return;
  }
  // Closing a dialog restores focus to its button. The shortcut should still work
  // there, but must never steal a typed slash from a field or an open menu.
  if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey ||
      document.querySelector('dialog[open], [role="menu"][data-state="open"]') ||
      event.target.closest?.('input, textarea, select, [contenteditable], [role="textbox"]')) return;
  event.preventDefault();
  openSearch();
});

onBeforeUnmount(() => {
  stopWheelTracking();
  cancelAnimationFrame(searchFrame);
  clearCardMotion();
});

async function findProjects(query) {
  projectQuery.value = query;
  closeSearch(false);
  await nextTick();
  const results = document.getElementById("projects");
  results?.focus({ preventScroll: true });
  results?.scrollIntoView({ block: "start", behavior: "instant" });
}

// Preserve each history entry on both normal back navigation and bfcache restores.
useEventListener("pagehide", () => {
  history.replaceState({
    ...history.state,
    xiguaHomeScroll: {
      desktop: desktop.value,
      page: window.scrollY,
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
      modulePane.value?.scrollTo({ top: position.modules });
    } else {
      window.scrollTo({ top: position.page });
    }
  }));
});
</script>

<style scoped>
.about-scrim { position: fixed; z-index: 0; inset: 0; background: #050507; opacity: 0; pointer-events: none; }

.container {
  position: fixed;
  inset: 0;
  display: grid;
  width: 100%;
  height: 100dvh;
  padding: max(1.25rem, env(safe-area-inset-top)) clamp(1.75rem, 5vw, 5rem) 0;
  overflow: hidden;
}

.all {
  display: grid;
  width: min(100%, 81rem);
  min-height: 0;
  margin-inline: auto;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.14fr);
  column-gap: clamp(2.25rem, 5.7vw, 6rem);
}

.all :deep(:where(.cards, .project-card)) { position: relative; }

@media (hover: hover) {
  .all :deep(:where(.cards, .project-card)::after) {
    position: absolute;
    inset: 0;
    pointer-events: none;
    border-radius: inherit;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 13%, transparent),
      0 0 10px color-mix(in srgb, var(--ink) 8%, transparent);
    opacity: 0;
    transition: opacity var(--xigua-motion-fast) var(--xigua-ease-out);
    content: "";
  }

  .all :deep(:where(.cards, .project-card):hover:not(:has(:where(.cards, .project-card):hover))::after) { opacity: 1; }
}

.all :deep(.home-card-ripple) {
  position: absolute;
  z-index: 1;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  border-radius: inherit;
}

.all :deep(.home-card-ripple > span) {
  position: absolute;
  border: 1px solid color-mix(in srgb, var(--ink) 27%, transparent);
  border-radius: 50%;
  box-shadow: 0 0 7px color-mix(in srgb, var(--ink) 14%, transparent);
}

.scroll-frame {
  display: grid;
  min-width: 0;
  min-height: 0;
}

.profile-pane {
  display: grid;
  align-content: safe center;
  justify-items: center;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  scrollbar-width: thin;
  padding: 0.5rem 0.55rem;
}

.profile-pane > :deep(.left) { width: min(100%, 31rem); }

.module-scroll {
  min-width: 0;
  min-height: 0;
  padding: 0.5rem 0.55rem 2.5rem;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scroll-padding-block: 0.7rem;
}

.module-scroll:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
  border-radius: 1rem;
}

@media (width >= 1024px) {
  .container.has-search { padding-top: calc(var(--home-bar-top) + 4.9rem); }

  .module-scroll {
    --module-shadow-gutter: 1.75rem;
    margin-inline: calc(-1 * var(--module-shadow-gutter));
    padding-inline: calc(0.55rem + var(--module-shadow-gutter));
    scrollbar-width: none;
  }

  .module-scroll::-webkit-scrollbar { display: none; }

  :global(html[data-facet-return] .module-scroll) { overflow-y: hidden; }
  .scroll-frame { position: relative; }
  .profile-pane, .module-scroll { scroll-padding-block: 1.5rem 2rem; }

  /* Blur across the clipped edge while the cards keep sampling the wallpaper. */
  .scroll-frame::before, .scroll-frame::after {
    --edge-mask: var(--edge-gradient),
      linear-gradient(to right, transparent, black 0.55rem, black calc(100% - 0.55rem), transparent);
    position: absolute;
    z-index: 1;
    inset-inline: 0;
    content: "";
    pointer-events: none;
    opacity: 0;
    transition: opacity var(--xigua-motion-fast) var(--xigua-ease-out);
    -webkit-backdrop-filter: blur(12px);
    backdrop-filter: blur(12px);
    -webkit-mask-image: var(--edge-mask);
    mask-image: var(--edge-mask);
    -webkit-mask-composite: source-in;
    mask-composite: intersect;
  }

  .scroll-frame::before {
    --edge-gradient: linear-gradient(to bottom, transparent, black 0.75rem, transparent);
    inset-block-start: -0.75rem;
    height: 2.25rem;
  }

  .scroll-frame::after {
    --edge-gradient: linear-gradient(to top, black, transparent);
    inset-block-end: 0;
    height: 2rem;
  }

  .scroll-frame[data-fade-top="true"]::before,
  .scroll-frame[data-fade-bottom="true"]::after { opacity: 1; }
}

.home-toolbar { display: contents; }

.search-layer {
  --search-progress: 0;
  --search-rebound: 0;
}

.search-rail {
  --search-rest-width: min(35rem, calc(100% - 9rem));
  --search-active-width: min(48rem, calc(100% - 2rem));
  --search-active-top: max(var(--home-bar-top), var(--search-focus-top));
  --search-travel: calc(var(--search-active-top) - var(--home-bar-top));
  position: fixed;
  z-index: 10;
  top: calc(var(--home-bar-top) + var(--search-travel) * var(--search-progress));
  left: 50%;
  width: calc(var(--search-rest-width) + (var(--search-active-width) - var(--search-rest-width)) * var(--search-progress));
  transform: translate(-50%, clamp(-14px, calc(var(--search-travel) * var(--search-rebound)), 18px));
}

.search-rail :deep(.search-results) { opacity: var(--search-progress); }

.search-shade {
  --search-current-blur: blur(calc(var(--search-overlay-blur-radius) * var(--search-progress)));
  position: fixed;
  z-index: 9;
  inset: 0;
  opacity: var(--search-progress);
  visibility: hidden;
  pointer-events: none;
  background: var(--search-overlay);
  -webkit-backdrop-filter: var(--search-current-blur);
  backdrop-filter: var(--search-current-blur);
}

.search-layer[data-visible] .search-shade { visibility: visible; pointer-events: auto; }

@media (width < 1024px) {
  :global(html) { scroll-padding-block-start: 0.75rem; }

  .home-toolbar {
    --home-toolbar-control-size: 3.5rem;
    position: relative;
    z-index: 10;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.6rem;
    width: 100%;
    max-width: 43rem;
    margin-inline: auto;
    padding-block-start: var(--home-bar-top);
    padding-inline: max(1.05rem, env(safe-area-inset-left)) max(1.05rem, env(safe-area-inset-right));
  }

  .settings-slot { grid-column: 2; grid-row: 1; }

  .search-layer {
    --search-mobile-top: calc(var(--search-anchor-top, var(--home-bar-top))
      + (var(--search-focus-top) - var(--search-anchor-top, var(--home-bar-top))) * var(--search-progress));
    min-block-size: var(--home-toolbar-control-size);
  }

  .search-rail {
    position: relative;
    inset: auto;
    width: 100%;
    transform: none;
  }

  .search-layer:is([data-open="true"], [data-visible]) .search-rail {
    position: fixed;
    top: var(--search-mobile-top);
    left: calc(var(--search-anchor-center, 50%) + (50% - var(--search-anchor-center, 50%)) * var(--search-progress));
    width: calc(var(--search-anchor-width, 100%) + (min(41rem, calc(100% - 2.1rem))
      - var(--search-anchor-width, 100%)) * var(--search-progress));
    transform: translateX(-50%);
  }

  .search-shade {
    --search-current-blur: blur(var(--search-overlay-blur-radius));
    inset-block-end: calc(-1 * var(--mobile-background-bleed));
    touch-action: none;
  }

  .search-layer[data-open="true"] .search-shade { visibility: visible; pointer-events: auto; }

  .container {
    position: relative;
    height: auto;
    min-height: 100svh;
    max-width: 43rem;
    padding: 0.8rem 0.85rem 1.65rem;
    overflow: visible;
    margin-inline: auto;
  }

  .all { grid-template-columns: minmax(0, 1fr); gap: 1.15rem; }
  .profile-pane, .module-scroll { overflow: visible; padding: 0.35rem 0.2rem; }
  .profile-pane > :deep(.left) { width: 100%; }
}
</style>
