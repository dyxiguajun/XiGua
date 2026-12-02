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
      <span class="provider-select">
        <select class="xigua-control" :value="provider.id" aria-label="搜索引擎" @change="selected = $event.target.value">
          <option v-for="option in providers" :key="option.id" :value="option.id">{{ option.label }}</option>
        </select>
        <Icon class="provider-chevron" size="12" aria-hidden="true"><ChevronDown /></Icon>
      </span>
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
import { computed, ref } from "vue";
import { useEventListener, useStorage } from "@vueuse/core";
import { ChevronDown, Search } from "@vicons/fa";
import { Icon } from "@vicons/utils";

const props = defineProps({ searxng: String });
const emit = defineEmits(["project-search"]);

const providers = [
  { id: "duckduckgo", label: "DuckDuckGo", action: "https://duckduckgo.com/", parameter: "q" },
  { id: "google", label: "Google", action: "https://google.com/search", parameter: "q" },
  { id: "github", label: "GitHub", action: "https://github.com/search", parameter: "q" },
  { id: "bilibili", label: "哔哩哔哩", action: "https://search.bilibili.com/all", parameter: "keyword" },
  { id: "blog", label: "站内文章", action: "./blog/", parameter: "q", placeholder: "搜索站内文章…" },
  { id: "projects", label: "站内项目", action: "#projects", parameter: "q", placeholder: "搜索项目或技术标签…" },
];

if (props.searxng) {
  try {
    const url = new URL(props.searxng);
    if (url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash) {
      providers.push({ id: "searxng", label: "SearXNG", action: url.href, parameter: "q" });
    }
  } catch {
    // A malformed optional endpoint leaves the built-in providers available.
  }
}

const selected = useStorage("xigua-search-provider", providers[0].id);
const provider = computed(() => providers.find(({ id }) => id === selected.value) ?? providers[0]);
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
.provider-select { position: relative; display: flex; min-width: 0; }
.home-search .xigua-control {
  border: 1px solid var(--card-border);
  color: inherit;
  background: var(--summary-bg);
  font: inherit;
  min-height: var(--xigua-touch-size);
  font-size: 1rem;
}
.provider-select select {
  width: 100%;
  appearance: none;
  padding-inline: 0.65rem 1.8rem;
  cursor: pointer;
}
.provider-chevron {
  position: absolute;
  inset-inline-end: 0.65rem;
  top: 50%;
  transform: translateY(-50%);
  color: var(--ink-soft);
  pointer-events: none;
}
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

@media (max-width: 480px) {
  .provider-select { max-width: 7.5rem; }
  .provider-select select { text-overflow: ellipsis; }
  .home-search .search-submit { padding-inline: 0.6rem; }
  .search-submit .xicon { display: none; }
}

@media (max-width: 340px) {
  .provider-select { max-width: 6.6rem; }
  .provider-select select { padding-inline: 0.52rem 1.35rem; }
  .provider-chevron { inset-inline-end: 0.45rem; }
  .search-field { padding-inline: 0.45rem; }
}
</style>
