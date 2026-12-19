<template>
  <div class="search-surface cards" role="search" aria-label="主页搜索">
    <DropdownMenuRoot v-model:open="engineOpen" :modal="false">
      <DropdownMenuTrigger as-child>
        <button ref="engineTrigger" class="provider-trigger" type="button"
          :aria-label="`搜索引擎：${provider.label}`" :data-returning="logoFlight?.returning || undefined">
          <SearchEngineIcon class="trigger-logo" :engine="provider" />
          <svg class="engine-chevron" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <path d="m5 8 5 5 5-5" pathLength="1" />
          </svg>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        as-child align="start" :side-offset="15" :collision-padding="12"
        aria-label="搜索引擎" @placed="startOpeningFlight" @close-auto-focus="restoreMenuFocus"
      >
        <div class="engine-menu cards">
          <DropdownMenuRadioGroup as-child :model-value="provider.id" @update:model-value="chooseProvider">
            <div ref="engineList" class="engine-list" :data-moving="Boolean(highlightAnimation)">
              <span ref="movingHighlight" class="engine-highlight" aria-hidden="true" />
              <DropdownMenuRadioItem v-for="option in providers" :key="option.id" :value="option.id" class="engine-item"
                :data-engine="option.id" :data-flying="logoFlight?.engine.id === option.id || undefined"
                @select="animateProviderSelection($event, option.id)">
                <SearchEngineIcon class="option-logo" :engine="option" />
                <span class="engine-label">{{ option.label }}</span>
                <DropdownMenuItemIndicator class="engine-indicator" aria-hidden="true">
                  <Icon size="12"><Check /></Icon>
                </DropdownMenuItemIndicator>
              </DropdownMenuRadioItem>
            </div>
          </DropdownMenuRadioGroup>
        </div>
      </DropdownMenuContent>
    </DropdownMenuRoot>
    <div ref="autocompleteMount" class="search-widget" />
    <div ref="panelMount" class="search-results" />
  </div>
  <Teleport to="body">
    <span ref="flyingLogo" class="flying-logo" aria-hidden="true">
      <SearchEngineIcon :engine="logoFlight?.engine ?? provider" />
    </span>
  </Teleport>
</template>

<script setup>
// Search UI and keyboard interaction: Algolia Autocomplete and Reka UI (MIT).
// Web engine actions are adapted from Dashy (MIT). See /licenses/dashy.txt.
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { usePreferredReducedMotion } from "@vueuse/core";
import { autocomplete } from "@algolia/autocomplete-js";
import "@algolia/autocomplete-theme-classic";
import { Check } from "@vicons/fa";
import { Icon } from "@vicons/utils";
import {
  DropdownMenuContent, DropdownMenuItemIndicator, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuRoot, DropdownMenuTrigger,
} from "reka-ui";
import SearchEngineIcon from "@/components/SearchEngineIcon.vue";
import { useSearchEngines } from "@/searchEngines.js";
import { loadSuggestions } from "@/searchSuggestions.js";
import { findOfficialSite } from "@/searchOfficialSites.js";
import { suggestionLimit } from "@/searchResultLayout.js";
import icons from "../../../../xigua/static/icons.svg?url&no-inline";

const props = defineProps({ active: Boolean, administrator: Boolean, availableHeight: { type: Number, required: true } });
const emit = defineEmits(["activate", "project-search"]);
const { selected, provider, providers } = useSearchEngines();
const engineOpen = ref(false);
const engineTrigger = ref(null);
const engineList = ref(null);
const movingHighlight = ref(null);
const flyingLogo = ref(null);
const highlightAnimation = shallowRef(null);
const logoFlight = shallowRef(null);
const motionPreference = usePreferredReducedMotion();
const engineEasing = "cubic-bezier(0.25, 0.72, 0.28, 1)";
let openingFlightPlayed = false;
const autocompleteMount = ref(null);
const panelMount = ref(null);
let search;
let query = "";
let searchState;
let pending;
let field;
let composing = false;
let refocusAfterSelection = false;
const preferences = "./api/home-auth/search-provider";
const preferenceEnabled = import.meta.env.VITE_HOME_AUTH === "true";
let preferenceVersion = 0;
let saving = Promise.resolve();

function focus() {
  if (field === document.activeElement) requestFocusedSuggestions();
  else field?.focus({ preventScroll: true });
}

function activateField() {
  engineOpen.value = false;
  emit("activate");
}

function requestFocusedSuggestions() {
  if (field && field === document.activeElement && query.trim() && !composing) {
    // Autocomplete's refresh() preserves the closed state. Replay input to let the results open it.
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

function clearPanel() {
  search?.setActiveItemId(null);
  search?.setCollections([]);
  search?.setIsOpen(false);
}

function closeSuggestions() {
  pending?.abort();
  clearPanel();
  if (!composing) search?.setQuery(query);
}

function dismiss() {
  engineOpen.value = false;
  closeSuggestions();
}

function escapePopup() {
  if (!searchState?.isOpen) return false;
  closeSuggestions();
  return true;
}

defineExpose({ focus, dismiss, escapePopup });

function chooseProvider(id) {
  const engine = providers.value.find(option => option.id === id);
  if (!engine) return;
  selected.value = id;
  preferenceVersion++;
  if (engine.custom || !preferenceEnabled || !props.administrator) return;
  saving = saving.then(() => fetch(preferences, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: id }),
    signal: AbortSignal.timeout(4000),
  })).catch(() => {});
}

function optionBox(option) {
  return {
    left: `${option.offsetLeft}px`, top: `${option.offsetTop}px`,
    width: `${option.offsetWidth}px`, height: `${option.offsetHeight}px`,
  };
}

async function animateProviderSelection(event, id) {
  const previous = engineList.value?.querySelector('[aria-checked="true"]');
  const target = engineList.value?.querySelector(`[data-engine="${CSS.escape(id)}"]`);
  const moving = highlightAnimation.value;
  if (moving && previous === target) {
    event.preventDefault();
    return;
  }
  if (motionPreference.value === "reduce" || !previous || !target || previous === target) {
    refocusAfterSelection = true;
    return;
  }

  event.preventDefault();
  const highlight = movingHighlight.value;
  const { left, top, width, height } = moving ? getComputedStyle(highlight) : optionBox(previous);
  moving?.cancel();
  const animation = highlight.animate([{ left, top, width, height }, optionBox(target)], {
    duration: 260, easing: engineEasing, fill: "forwards",
  });
  highlightAnimation.value = animation;
  try {
    await animation.finished;
  } catch {
    return;
  }
  if (highlightAnimation.value !== animation) return;
  refocusAfterSelection = true;
  engineOpen.value = false;
}

function stopLogoFlight() {
  logoFlight.value?.animation.cancel();
  logoFlight.value = null;
}

function playLogoFlight(returning) {
  const list = engineList.value;
  const option = list?.querySelector('[aria-checked="true"]');
  const optionLogo = option?.querySelector('.option-logo');
  const triggerLogo = engineTrigger.value?.querySelector('.trigger-logo');
  const flyer = flyingLogo.value;
  if (motionPreference.value === "reduce" || !optionLogo || !triggerLogo || !flyer) return false;

  const listBounds = list.getBoundingClientRect();
  if (listBounds.bottom <= 0 || listBounds.top >= window.innerHeight) return false;
  if (!returning) {
    list.scrollTop = Math.max(option.offsetTop + option.offsetHeight - list.clientHeight,
      Math.min(list.scrollTop, option.offsetTop));
  }
  const menuBox = optionLogo.getBoundingClientRect();
  const buttonBox = triggerLogo.getBoundingClientRect();
  const engine = provider.value;
  const start = logoFlight.value?.engine.id === engine.id ? flyer.getBoundingClientRect() : returning ? menuBox : buttonBox;
  const end = returning ? buttonBox : menuBox;
  if (menuBox.bottom <= listBounds.top || menuBox.top >= listBounds.bottom) return false;

  stopLogoFlight();
  const x1 = start.left + start.width / 2;
  const y1 = start.top + start.height / 2;
  const x2 = end.left + end.width / 2;
  const y2 = end.top + end.height / 2;
  const bend = Math.min(30, Math.abs(y2 - y1) * 0.22);
  const frame = (x, y, scale) => ({ transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`, visibility: "visible" });
  const animation = flyer.animate([
    frame(x1, y1, start.width / flyer.offsetWidth),
    frame((x1 + x2) / 2 + bend, (y1 + y2) / 2 - bend / 3, 1.12),
    frame(x2, y2, end.width / flyer.offsetWidth),
  ], { duration: 280, easing: engineEasing, fill: "forwards" });
  logoFlight.value = { animation, engine, returning };
  animation.onfinish = () => {
    if (logoFlight.value?.animation === animation) stopLogoFlight();
  };
  return true;
}

function startOpeningFlight() {
  if (engineOpen.value && !openingFlightPlayed) openingFlightPlayed = playLogoFlight(false);
}

watch(engineOpen, async (open) => {
  if (open) {
    refocusAfterSelection = false;
    await nextTick();
    startOpeningFlight();
    return;
  }
  openingFlightPlayed = false;
  highlightAnimation.value?.cancel();
  highlightAnimation.value = null;
  if (!playLogoFlight(true)) stopLogoFlight();
});

watch(motionPreference, (preference) => {
  if (preference !== "reduce") return;
  stopLogoFlight();
  highlightAnimation.value?.finish();
});

function restoreMenuFocus(event) {
  if (!refocusAfterSelection) return;
  refocusAfterSelection = false;
  event.preventDefault();
  emit("activate");
  focus();
}

watch(() => props.administrator, async (admin) => {
  if (!preferenceEnabled || !admin) return;
  const version = ++preferenceVersion;
  try {
    await saving;
    const response = await fetch(preferences, { signal: AbortSignal.timeout(4000) });
    if (!response.ok || !props.administrator) return;
    const { provider: saved } = await response.json();
    if (version === preferenceVersion && !provider.value.custom && providers.value.some(option => option.id === saved)) selected.value = saved;
  } catch {
    // The browser preference remains available when the server is unreachable.
  }
}, { immediate: true });

watch([() => provider.value.id, () => provider.value.action, () => provider.value.parameter, engineOpen],
  ([id, action, parameter, open], [previousId, previousAction, previousParameter]) => {
    if (open || id !== previousId || action !== previousAction || parameter !== previousParameter) closeSuggestions();
    if (!open && props.active) requestFocusedSuggestions();
  },
);

watch(() => props.availableHeight, (height, previousHeight) => {
  if (!props.active || engineOpen.value || !query.trim() || pending?.signal.aborted) return;
  const officialVisible = Boolean(officialSite(provider.value, query));
  const limit = suggestionLimit(height, officialVisible);
  const previousLimit = suggestionLimit(previousHeight, officialVisible);
  if (limit === previousLimit) return;
  if (limit < previousLimit) clearPanel();
  requestFocusedSuggestions();
});

function officialSite(engine, value) {
  if (!engine.custom && !engine.searchOverridden && engine.id !== "blog" && engine.id !== "projects") return findOfficialSite(value);
}

function moveWithTab(event) {
  if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey ||
      event.isComposing || composing || !searchState?.isOpen) return false;
  const { activeItemId, collections } = searchState;
  const count = collections.reduce((total, { items }) => total + items.length, 0);
  const next = (activeItemId ?? -1) + (event.shiftKey ? -1 : 1);
  if (next < 0 || next >= count) return false;
  event.preventDefault();
  search.setActiveItemId(next);
  return true;
}

function submit(text, href) {
  const value = text.trim();
  if (!value || composing) return;
  if (provider.value.id === "projects" && !provider.value.searchOverridden) {
    emit("project-search", value);
    return;
  }
  const target = new URL(href ?? provider.value.action, document.baseURI);
  if (!href) target.searchParams.set(provider.value.parameter, value);
  location.assign(target);
}

onMounted(() => {
  search = autocomplete({
    container: autocompleteMount.value,
    panelContainer: panelMount.value,
    detachedMediaQuery: "none",
    panelPlacement: "full-width",
    placeholder: "搜索",
    ignoreCompositionEvents: true,
    insights: false,
    translations: { submitButtonTitle: "搜索" },
    getRootProps: ({ props }) => ({ ...props, "aria-label": "搜索关键词", "aria-labelledby": undefined }),
    getInputProps: ({ props }) => ({
      ...props,
      "aria-label": "搜索关键词",
      "aria-labelledby": undefined,
      "aria-keyshortcuts": "/",
      enterkeyhint: "search",
      onClick(event) {
        activateField();
        props.onClick(event);
      },
      onChange(event) {
        if (!composing && !event.isComposing) {
          activateField();
          if (event.currentTarget.value !== query) clearPanel();
        }
        props.onChange(event);
      },
      onKeyDown(event) {
        if (!moveWithTab(event)) props.onKeyDown(event);
      },
      onCompositionStart() {
        composing = true;
        closeSuggestions();
      },
      onCompositionEnd(event) {
        composing = false;
        activateField();
        props.onCompositionEnd(event);
      },
    }),
    onSubmit: ({ state }) => submit(state.query),
    onStateChange: ({ state }) => {
      query = state.query;
      searchState = state;
      if (!query.trim()) pending?.abort();
    },
    getListProps: ({ props }) => ({
      ...props,
      "aria-labelledby": undefined,
      "aria-label": props.id.endsWith("-official-list") ? "官网直达" : "搜索联想",
    }),
    shouldPanelOpen: ({ state }) =>
      props.active && !engineOpen.value && !composing && !pending?.signal.aborted &&
      state.collections.some(({ items }) => items.length),
    render({ elements, render, html }, root) {
      render(html`
        <div class="search-result-stack">
          ${elements.official && html`<div class="search-result-surface official-results">${elements.official}</div>`}
          ${elements.suggestions && html`<div class="search-result-surface suggestion-results">${elements.suggestions}</div>`}
        </div>
      `, root);
    },
    getSources({ query: value }) {
      pending?.abort();
      const text = value.trim();
      if (!text || engineOpen.value || composing) return [];
      pending = new AbortController();
      const { signal } = pending;
      const engine = provider.value;
      const { id } = engine;
      const official = officialSite(engine, text);
      const suggestions = {
        sourceId: "suggestions",
        async getItems() {
          if (engine.searchOverridden || !suggestionLimit(props.availableHeight, Boolean(official))) return [];
          const items = await loadSuggestions(id, text, signal);
          return items.slice(0, suggestionLimit(props.availableHeight, Boolean(official)));
        },
        getItemInputValue: ({ item }) => item.text,
        onSelect: ({ item }) => submit(item.text, item.href),
        templates: {
          item: ({ item, html }) => html`
            <span class="search-result-row">
              <svg class="search-result-icon" aria-hidden="true"><use href=${icons + "#search"} /></svg>
              <span class="search-result-text">${item.text}</span>
            </span>
          `,
        },
      };
      if (!official) return [suggestions];
      return [{
        sourceId: "official",
        getItems: () => [official],
        getItemInputValue: ({ state }) => state.query,
        getItemUrl: ({ item }) => item.url,
        templates: {
          item: ({ item, html }) => {
            const icon = item.host === "github.com" ? "github" : "link";
            return html`
              <a class="search-result-row official-link" href=${item.url} tabindex="-1">
                <span class="official-icon">
                  <svg class="search-result-icon" aria-hidden="true"><use href=${icons + "#" + icon} /></svg>
                </span>
                <span class="official-label">
                  <strong class="search-result-text">${item.name}</strong>
                  <span class="search-result-text official-domain">${item.host}</span>
                </span>
                <span class="official-kind">官网</span>
                <svg class="search-result-icon official-arrow" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 18 18 6M8 6h10v10" fill="none" stroke="currentColor" stroke-width="1.75"
                    stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </a>
            `;
          },
        },
      }, suggestions];
    },
  });

  field = autocompleteMount.value.querySelector("input");
  field.form.append(field.form.querySelector(".aa-InputWrapperPrefix"));
  field.addEventListener("keydown", (event) => {
    if (props.active || event.key !== "Enter" || field.value.trim() || event.isComposing) return;
    event.preventDefault();
    emit("activate");
  });
});

onBeforeUnmount(() => {
  highlightAnimation.value?.cancel();
  stopLogoFlight();
  pending?.abort();
  search?.destroy();
});
</script>

<style scoped>
.search-surface {
  --search-provider-width: var(--xigua-touch-size);
  --search-control-gap: 0.5rem;
  position: relative;
  display: flex;
  align-items: center;
  min-width: 0;
  padding: 0.35rem;
  border-color: var(--panel-edge);
  border-radius: 2rem;
  background-color: var(--glass-strong);
  background-image: var(--search-lighting);
}

@media (width < 1024px) {
  .search-surface {
    min-block-size: var(--home-toolbar-control-size);
    padding: 0.3rem;
  }
}

.provider-trigger {
  display: grid;
  flex: none;
  place-items: center;
  inline-size: var(--search-provider-width);
  block-size: var(--search-provider-width);
  padding: 0;
  border: 1px solid var(--control-border);
  border-radius: 50%;
  background-color: var(--summary-bg);
  color: inherit;
  cursor: pointer;
  transition: background-color var(--xigua-motion-fast), transform var(--xigua-motion-fast);
}

.provider-trigger:is(:hover, [data-state="open"]) { background-color: var(--highlight-hover-bg); }
.provider-trigger:active { transform: scale(0.96); }
.provider-trigger > * { grid-area: 1 / 1; }
.provider-trigger:is([data-state="open"], [data-returning]) .trigger-logo { visibility: hidden; }
.engine-chevron {
  width: 1.2rem;
  height: 1.2rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  transition: stroke-dashoffset var(--xigua-motion-panel) var(--xigua-ease-flow);
}
.provider-trigger[data-state="open"] .engine-chevron { stroke-dashoffset: 0; }
.flying-logo {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 20;
  translate: -50% -50%;
  pointer-events: none;
  visibility: hidden;
  color: var(--ink);
}
.provider-trigger:focus-visible, .search-widget :deep(button:focus-visible) {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
}

.engine-menu {
  --engine-clip: inset(0 0 91% round var(--card-radius));
  z-index: 11;
  width: min(20rem, calc(100vw - 1.5rem));
  padding: 0.5rem;
  border-color: var(--panel-edge);
  background-color: var(--glass-strong);
  background-image: var(--panel-lighting);
  box-shadow: var(--panel-shadow);
  color: var(--ink);
  animation: engine-pop-in var(--xigua-motion-panel) var(--xigua-ease-flow);
}

.engine-menu[data-side="top"] { --engine-clip: inset(91% 0 0 round var(--card-radius)); }
.engine-menu[data-state="closed"] {
  pointer-events: none;
  animation: engine-pop-out var(--xigua-motion-panel) var(--xigua-ease-flow) forwards;
}

.engine-list {
  position: relative;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.2rem;
  max-height: min(24rem, var(--reka-dropdown-menu-content-available-height));
  overflow: auto;
}

.engine-item {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 1.2rem minmax(0, 1fr) 0.8rem;
  gap: 0.4rem;
  align-items: center;
  min-height: var(--xigua-touch-size);
  padding: 0.4rem 0.5rem;
  border-radius: 0.9rem;
  color: inherit;
  font-size: 0.86rem;
  text-align: start;
  line-height: 1.25;
  cursor: pointer;
  outline: none;
  transition: background-color var(--xigua-motion-fast) var(--xigua-ease-out);
}

.engine-label { min-width: 0; overflow-wrap: anywhere; }
.engine-item[data-highlighted]:not([data-state="checked"]) { background-color: color-mix(in srgb, var(--highlight-bg) 50%, transparent); }
@media (hover: hover) {
  .engine-item:hover:not([data-state="checked"]) { background-color: color-mix(in srgb, var(--highlight-bg) 50%, transparent); }
}
.engine-item:focus-visible { box-shadow: inset 0 0 0 1px var(--focus-ring); }
.engine-item[data-state="checked"] { font-weight: 670; }
.engine-item[data-flying] .option-logo { visibility: hidden; }
.engine-list[data-moving="false"] .engine-item[data-state="checked"]::before {
  position: absolute;
  z-index: -1;
  inset: 0;
  border-radius: inherit;
  background-color: var(--highlight-bg);
  content: "";
}
.engine-highlight {
  position: absolute;
  visibility: hidden;
  border-radius: 0.9rem;
  background-color: var(--highlight-bg);
  pointer-events: none;
}
.engine-list[data-moving="true"] .engine-highlight { visibility: visible; }
.engine-indicator { display: grid; place-items: center; }

.search-widget {
  flex: 1;
  min-width: 0;
  margin-inline-start: var(--search-control-gap);
}

.search-widget, .search-results {
  --aa-font-size: 16px;
  --aa-search-input-height: var(--xigua-touch-size);
  --aa-spacing: 11px;
  --aa-text-color-rgb: var(--home-text-rgb);
  --aa-muted-color-rgb: var(--home-muted-rgb);
  --aa-primary-color-rgb: var(--home-text-rgb);
  --aa-primary-color-alpha: 0.2;
  --aa-selected-color-rgb: var(--home-text-rgb);
  --aa-selected-color-alpha: 0.13;
}

.search-widget :deep(.aa-Form), .search-widget :deep(.aa-Form:focus-within) {
  border: 0;
  border-radius: var(--xigua-radius-pill);
  background-color: var(--search-field-bg);
  box-shadow: var(--search-field-shadow);
}

.search-widget :deep(.aa-Input) {
  /* Center the text against both controls and keep the narrow field readable. */
  --search-control-offset: calc(
    var(--search-provider-width) + var(--search-control-gap) - var(--aa-search-input-height)
  );
  --search-input-inset: clamp(
    0px, calc((100% - 2.25em - var(--search-control-offset)) / 2), var(--search-field-padding)
  );
  padding-inline: var(--search-input-inset) calc(var(--search-input-inset) + var(--search-control-offset));
  text-align: center;
}
.search-widget :deep(.aa-Input:focus-visible) {
  outline: none;
}
.search-widget :deep(.aa-InputWrapperPrefix) {
  order: 4;
  flex-basis: var(--aa-search-input-height);
  justify-content: center;
}
.search-widget :deep(.aa-InputWrapperSuffix), .search-widget :deep(.aa-Input::-webkit-search-cancel-button) {
  display: none !important;
}
.search-widget :deep(.aa-Label) { border-radius: 50%; }
.search-widget :deep(.aa-SubmitButton) {
  display: grid;
  place-items: center;
  width: var(--aa-search-input-height);
  height: var(--aa-search-input-height);
  padding: 0;
  border-radius: 50%;
  color: var(--ink);
  cursor: pointer;
}
.search-widget :deep(.aa-SubmitButton:hover) { background-color: var(--highlight-hover-bg); }
.search-widget :deep(.aa-SubmitIcon) { width: 1.4375rem; height: 1.4375rem; color: currentColor; }

.search-results :deep(.aa-Panel) {
  top: calc(100% + 10px) !important;
  margin: 0;
  overflow: visible;
  color: var(--ink);
  background: transparent;
  box-shadow: none;
}

.search-results :deep(.search-result-stack) {
  display: grid;
  gap: 10px;
}

.search-results :deep(.search-result-surface) {
  padding: 5px;
  border: 1px solid color-mix(in srgb, var(--panel-edge) 66%, transparent);
  border-radius: 1.1rem;
  background-color: var(--glass-strong);
  background-image: var(--panel-lighting);
  -webkit-backdrop-filter: var(--panel-blur);
  backdrop-filter: var(--panel-blur);
  box-shadow: var(--panel-shadow);
  animation: search-expand var(--xigua-motion-fast) var(--xigua-ease-out);
}

.search-results :deep(.aa-List) { display: grid; gap: 3px; }

.search-results :deep(.aa-Item) {
  block-size: 44px;
  min-height: 0;
  padding: 0;
  border-radius: 0.75rem;
  transition: background-color var(--xigua-motion-fast);
}

.search-results :deep(.aa-Item[aria-selected="true"]) {
  background-color: var(--highlight-hover-bg);
  box-shadow: inset 0 0 0 1px var(--control-border);
}

.search-results :deep(.search-result-row) {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  block-size: 100%;
  min-width: 0;
  padding-inline: 0.8rem;
}

.search-results :deep(.search-result-text) {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.25;
}

.search-results :deep(.search-result-icon) {
  flex: none;
  inline-size: 0.95rem;
  block-size: 0.95rem;
  color: var(--ink-soft);
  fill: currentColor;
}

.search-results :deep(.official-link) {
  color: inherit;
  text-decoration: none;
}

.search-results :deep(.official-icon) {
  display: grid;
  flex: none;
  place-items: center;
  inline-size: 1.85rem;
  block-size: 1.85rem;
  border-radius: 0.55rem;
  background-color: var(--highlight-bg);
}

.search-results :deep(.official-icon .search-result-icon) {
  inline-size: 1.1rem;
  block-size: 1.1rem;
  color: inherit;
}

.search-results :deep(.official-label) {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 2px;
}

.search-results :deep(.official-domain),
.search-results :deep(.official-kind) {
  color: var(--ink-soft);
  font-size: 0.78rem;
}

.search-results :deep(.official-kind) { white-space: nowrap; }
.search-results :deep(.official-arrow) { transition: transform var(--xigua-motion-fast); }
.search-results :deep(.aa-Item[aria-selected="true"] .official-arrow) { transform: translate(2px, -2px); }

@keyframes search-expand {
  from { opacity: 0; transform: translateY(-0.4rem) scale(0.98); }
  to { opacity: 1; transform: none; }
}
@keyframes engine-pop-in {
  from { opacity: 0; clip-path: var(--engine-clip); }
  to { opacity: 1; clip-path: inset(-1.5rem round var(--card-radius)); }
}

@keyframes engine-pop-out {
  from { opacity: 1; clip-path: inset(-1.5rem round var(--card-radius)); }
  to { opacity: 0; clip-path: var(--engine-clip); }
}

@media (width < 420px) {
  .engine-item { padding-inline: 0.45rem; }
}
</style>
