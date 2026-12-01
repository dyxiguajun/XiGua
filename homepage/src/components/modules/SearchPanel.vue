<template>
  <ModuleCard title="搜索" heading-id="home-search-title" :icon="Search">
    <form
      class="home-search"
      :action="provider.action"
      method="get"
      role="search"
      aria-labelledby="home-search-title"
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
        :placeholder="provider.id === 'blog' ? '搜索站内文章…' : '输入关键词…'"
        type="search"
        aria-label="搜索关键词"
        autocomplete="off"
        required
      />
      <button class="xigua-control search-submit" type="submit" :disabled="!query">搜索</button>
    </form>
  </ModuleCard>
</template>

<script setup>
// Web provider URLs adapted from Dashy (MIT). See /licenses/dashy.txt.
import { computed, ref } from "vue";
import { useStorage } from "@vueuse/core";
import { ChevronDown, Search } from "@vicons/fa";
import { Icon } from "@vicons/utils";
import ModuleCard from "./ModuleCard.vue";

const props = defineProps({ searxng: String });

const providers = [
  { id: "duckduckgo", label: "DuckDuckGo", action: "https://duckduckgo.com/", parameter: "q" },
  { id: "google", label: "Google", action: "https://google.com/search", parameter: "q" },
  { id: "github", label: "GitHub", action: "https://github.com/search", parameter: "q" },
  { id: "bilibili", label: "哔哩哔哩", action: "https://search.bilibili.com/all", parameter: "keyword" },
  { id: "blog", label: "站内文章", action: "./blog/", parameter: "q" },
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

function submit(event) {
  const trimmed = field.value.value.trim();
  if (!trimmed) {
    event.preventDefault();
    return;
  }
  field.value.value = trimmed;
}
</script>

<style scoped>
.home-search {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) max-content;
  gap: 0.45rem;
}
.provider-select { position: relative; display: flex; min-width: 0; }
.home-search .xigua-control {
  border: 1px solid var(--card-border);
  color: inherit;
  background: var(--summary-bg);
  font: inherit;
  font-size: 0.95rem;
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
.search-submit { padding-inline: 0.75rem; cursor: pointer; }
.home-search .search-submit:not(:disabled):hover { background: var(--card-hover-bg); }
.search-submit:disabled { color: var(--ink-soft); }

@media (max-width: 420px) {
  .home-search { grid-template-columns: minmax(0, 1fr) max-content; }
  .provider-select { grid-column: 1 / -1; }
}
</style>