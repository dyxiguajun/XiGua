<template>
  <div class="search-surface cards">
    <form
      class="home-search"
      :action="provider.action"
      method="get"
      role="search"
      aria-label="主页搜索"
      @submit="submit"
    >
      <DropdownMenuRoot>
        <DropdownMenuTrigger as-child><button class="xigua-control provider-trigger" type="button" :aria-label="`搜索引擎：${provider.label}`"><img :src="provider.icon" alt=""><span>{{ provider.label }}</span><span aria-hidden="true">⌄</span></button></DropdownMenuTrigger>
        <DropdownMenuPortal><DropdownMenuContent class="engine-menu" align="start" :side-offset="8" :collision-padding="10" aria-label="搜索引擎">
          <DropdownMenuRadioGroup v-model="selected"><DropdownMenuRadioItem v-for="engine in enabled" :key="engine.id" :value="engine.id" class="engine-option">
            <img :src="engine.icon" alt=""><span>{{engine.label}}</span><DropdownMenuItemIndicator>✓</DropdownMenuItemIndicator>
          </DropdownMenuRadioItem></DropdownMenuRadioGroup>
        </DropdownMenuContent></DropdownMenuPortal>
      </DropdownMenuRoot>
      <input
        ref="field"
        v-model.trim="query"
        class="xigua-control search-field"
        :name="provider.parameter"
        :placeholder="provider.placeholder ?? '输入关键词…'"
        type="search"
        aria-label="搜索关键词"
        aria-keyshortcuts="/"
        autocomplete="off"
        enterkeyhint="search"
        required
      />
      <button class="xigua-control search-submit" type="submit" :disabled="!query">
        <Icon size="15" aria-hidden="true"><Search /></Icon>
        搜索
      </button>
    </form>
  </div>
</template>

<script setup>
// Web provider URLs adapted from Dashy (MIT). See /licenses/dashy.txt.
import { ref } from "vue";
import { useEventListener } from "@vueuse/core";
import { Search } from "@vicons/fa";
import { Icon } from "@vicons/utils";

import { DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuItemIndicator } from 'reka-ui';
import { useEngines } from '@/searchEngines.js';
const emit = defineEmits(['project-search']);
const {enabled,provider,selected}=useEngines();
const query = ref("");
const field = ref(null);

useEventListener("keydown", (event) => {
  if (event.key !== "/" || event.defaultPrevented || event.isComposing
    || event.ctrlKey || event.metaKey || event.altKey || document.querySelector("dialog[open]")
    || event.target.closest?.("input, textarea, select, button, [contenteditable]")) return;

  event.preventDefault();
  field.value?.focus({ preventScroll: true });
});

function submit(event) {
  const trimmed = field.value.value.trim();
  if (!trimmed) {
    event.preventDefault();
    return;
  }
  if (provider.value.id === "projects") {
    event.preventDefault();
    emit("project-search", trimmed);
    return;
  }
  field.value.value = trimmed;
}
</script>

<style scoped>
.search-surface {
  padding: 0.45rem;
  border-radius: var(--xigua-radius-card);
}

:global([data-pinned="true"]) .search-surface,
.search-surface:focus-within {
  background-color: var(--glass-strong);
  border-color: var(--xigua-glass-edge);
}

.home-search {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) max-content;
  gap: 0.35rem;
}
.home-search .xigua-control {
  border: 1px solid var(--card-border);
  color: inherit;
  background: var(--summary-bg);
  font: inherit;
  min-height: var(--xigua-touch-size);
  font-size: 1rem;
}
.provider-trigger,.engine-option {display:flex;align-items:center;gap:.55rem;cursor:pointer}
.provider-trigger {padding-inline:.75rem}
.provider-trigger img,.engine-option img {width:1.35rem;height:1.35rem;object-fit:contain;background:#fff;border-radius:4px;padding:2px}
.engine-menu {z-index:90;min-width:12rem;max-width:calc(100vw - 20px);max-height:var(--reka-dropdown-menu-content-available-height);overflow-y:auto;padding:.35rem;background:var(--glass-fallback);color:var(--ink);border:1px solid var(--card-border);border-radius:1rem;box-shadow:var(--card-shadow)}
.engine-option {min-height:40px;padding:.3rem .6rem;border-radius:.65rem;outline:none}
.engine-option[data-highlighted] {background:var(--highlight-bg);outline:2px solid var(--focus-ring);outline-offset:-2px}
.engine-option [data-state] {margin-left:auto}
.search-field { min-width: 0; padding-inline: 0.65rem; }
.search-field::placeholder { color: var(--ink-soft); }
.home-search .search-submit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding-inline: 0.85rem;
  background: var(--highlight-bg);
  font-weight: 650;
  cursor: pointer;
}
.home-search .search-submit:not(:disabled):hover { background: var(--highlight-hover-bg); }
.home-search .search-submit:disabled { color: var(--ink-soft); background: var(--summary-bg); }

@media(max-width:480px){.provider-trigger span:first-of-type {display:none}.home-search .search-submit{padding-inline:.6rem}}
</style>
