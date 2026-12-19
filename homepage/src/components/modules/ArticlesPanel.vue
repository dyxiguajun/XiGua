<template>
  <ModuleCard title="最近文章" heading-id="recent-articles-title" :icon="BookOpen">
    <template #action><a class="module-action xigua-control" href="./blog/">全部文章</a></template>
    <ul v-if="posts.length" class="xigua-update">
      <li v-for="post in posts" :key="post.path">
        <a :href="'./' + post.path">{{ post.title }}</a>
        <time :datetime="post.date">{{ post.date }}</time>
      </li>
    </ul>
    <form v-if="!homeModules.search" class="article-search" action="./blog/" method="get" role="search">
      <input class="xigua-control" type="search" name="q" aria-label="搜索文章" placeholder="搜索文章…" required />
      <button class="module-action xigua-control" type="submit">搜索</button>
    </form>
  </ModuleCard>
</template>

<script setup>
import { onMounted, ref } from "vue";
import { BookOpen } from "@vicons/fa";
import ModuleCard from "./ModuleCard.vue";
import homeModules from "@/assets/homeModules.json";

const posts = ref([]);
onMounted(async () => {
  try {
    const response = await fetch("./search-index.json", { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return;
    const index = await response.json();
    if (!Array.isArray(index)) return;
    posts.value = index.filter(({ title, path, date }) =>
      typeof title === "string" && /^blog\/[^/]+\/$/.test(path) && /^\d{4}-\d{2}-\d{2}$/.test(date)).slice(0, 3);
  } catch {
    // The blog link and its search form remain available.
  }
});
</script>

<style scoped>
ul { display: grid; gap: 0.45rem; padding: 0; margin: 0 0 0.65rem; list-style: none; }
li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0.1rem 0.65rem; }
li a { font-size: 1rem; font-weight: 600; overflow-wrap: anywhere; }
li a:hover { text-decoration: underline; text-underline-offset: 0.18em; }
time { font-size: 0.875rem; color: var(--ink-soft); font-variant-numeric: tabular-nums; }
.article-search { display: flex; gap: 0.45rem; margin-top: 0.35rem; }
.article-search input {
  flex: 1;
  min-width: 0;
  padding-inline: 0.6rem;
  border: 1px solid var(--control-border);
  color: inherit;
  background: var(--summary-bg);
  font: inherit;
  font-size: 0.875rem;
}
.module-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding-inline: 0.65rem;
  border: 1px solid var(--control-border);
  color: inherit;
  background: var(--summary-bg);
  font: inherit;
  font-size: 0.875rem;
  cursor: pointer;
}
.module-action:hover { background: var(--card-hover-bg); }
</style>
