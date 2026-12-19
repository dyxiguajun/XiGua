<template>
  <ModuleCard id="projects" tabindex="-1" heading-id="projects-title" title="项目作品" :icon="CodeBranch">
    <template v-if="query" #action>
      <button type="button" class="clear xigua-control" @click="emit('clear-search')">清除筛选</button>
    </template>
    <p v-if="query" class="subline" role="status">“{{ query }}” · {{ visible.length }} 个项目</p>
    <p v-if="!visible.length" class="subline">没有找到匹配的项目。</p>
    <section v-if="featured.length" class="featured" aria-labelledby="projects-featured-title">
      <h3 id="projects-featured-title">精选项目</h3>
      <ul class="featured-grid">
        <li v-for="(project, index) in featured" :key="project.id" :class="{ 'featured-lead': index === 0 }">
          <button
            type="button" class="project-card featured-card xigua-control" :data-tone="index"
            aria-haspopup="dialog" :aria-label="`查看项目：${project.name}`"
            @click="showProject(project, $event.currentTarget)"
          >
            <span class="featured-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">
                <path v-if="index === 0" d="M4 6h16v12H4zM7 11h4m2 0h4M7 14h10" />
                <path v-else-if="index === 1" d="m8 6 9 6-9 6zM4 5v14m16-14v14" />
                <path v-else d="M5 7h13m-4-3 4 3-4 3M19 17H6m4-3-4 3 4 3" />
              </svg>
            </span>
            <span class="featured-arrow" aria-hidden="true">↗</span>
            <strong>{{ project.name }}</strong>
            <span class="featured-description">{{ project.description }}</span>
          </button>
        </li>
      </ul>
    </section>
    <section v-for="group in remainingGroups" :key="group.name" class="project-group">
      <h3>{{ group.name }}</h3>
      <ul class="project-grid">
        <li v-for="project in group.items" :key="project.id">
          <button
            type="button"
            class="project-card xigua-control"
            aria-haspopup="dialog"
            :aria-label="`查看项目：${project.name}`"
            :title="project.tags.slice(0, 2).join(' · ') || project.year"
            @click="showProject(project, $event.currentTarget)"
          >
            <strong>{{ project.name }}</strong>
          </button>
        </li>
      </ul>
    </section>
    <ProjectTour ref="tour" />
  </ModuleCard>
</template>

<script setup>
import { computed, ref } from "vue";
import { CodeBranch } from "@vicons/fa";
import projects from "virtual:xigua-projects";
import { featuredProjects, groupProjects, projectTourItems, searchProjects } from "@/projects.js";
import ModuleCard from "./ModuleCard.vue";
import ProjectTour from "./ProjectTour.vue";

const props = defineProps({ query: { type: String, default: "" } });
const emit = defineEmits(["clear-search"]);
const groups = computed(() => groupProjects(searchProjects(projects, props.query)));
const visible = computed(() => groups.value.flatMap(({ items }) => items));
const featured = computed(() => featuredProjects(visible.value, props.query));
const remainingGroups = computed(() => {
  const ids = new Set(featured.value.map(({ id }) => id));
  return groups.value.map(({ name, items }) => ({ name, items: items.filter(({ id }) => !ids.has(id)) }))
    .filter(({ items }) => items.length);
});
const tour = ref(null);

function showProject(project, trigger) {
  const queue = projectTourItems(visible.value, project, Boolean(props.query));
  const index = queue.findIndex(({ id }) => id === project.id);
  tour.value.open(queue, index, trigger);
}
</script>

<style scoped>
.subline { color: var(--ink-soft); font-size: 0.9375rem; margin-bottom: 0.5rem; overflow-wrap: anywhere; }
.project-group + .project-group { margin-top: var(--xigua-gap); }
.project-group h3 { margin: 0 0 0.35rem; font-size: 0.9375rem; color: var(--ink-soft); }
.project-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.45rem; list-style: none; margin: 0; padding: 0; }
.project-card, .clear {
  border: 1px solid var(--control-border);
  color: inherit;
  background: var(--summary-bg);
  font: inherit;
  cursor: pointer;
  transition: background-color var(--xigua-motion-fast) var(--xigua-ease-flow);
}
.project-card {
  display: grid;
  align-content: center;
  justify-items: start;
  width: 100%;
  height: 100%;
  min-height: 2.6rem;
  gap: 0.25rem;
  padding: 0.6875rem;
  border-radius: var(--xigua-radius-inner);
  text-align: start;
  overflow-wrap: anywhere;
}
.project-card strong { font-size: 1rem; }
.project-card:hover, .clear:hover { background: var(--card-hover-bg); }
.clear { padding-inline: 0.65rem; font-size: 0.84rem; }
.featured { margin-block: 0.125rem var(--xigua-gap); }
.featured h3 { margin: 0 0 0.45rem; color: var(--ink-soft); font-size: 0.9375rem; }
.featured-grid {
  container-type: inline-size;
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.45rem;
  list-style: none; padding: 0; margin: 0;
}
.featured-grid > li { min-width: 0; }
.featured-lead { grid-column: 1 / -1; }
.featured-card {
  --feature-surface: #e3eee6; --feature-ink: #193429; --feature-mark: #c0dfcb; --feature-hover: #d3e8db;
  position: relative; display: grid; align-content: start; gap: 0.45rem;
  min-height: 8.75rem; padding: clamp(0.85rem, 2vw, 1.15rem);
  color: var(--feature-ink); background: var(--feature-surface);
  border: 1px solid color-mix(in srgb, var(--feature-ink) 16%, var(--feature-surface));
}
.featured-card[data-tone="1"] { --feature-surface: #e5e9f8; --feature-ink: #273752; --feature-mark: #cdd8f6; --feature-hover: #d6def4; }
.featured-card[data-tone="2"] { --feature-surface: #f5e6e9; --feature-ink: #51303b; --feature-mark: #ebcbd4; --feature-hover: #f0d8df; }
:global(.dark .featured-grid .featured-card) { --feature-surface: #21362d; --feature-ink: #e0f4e7; --feature-mark: #355448; --feature-hover: #2c4439; }
:global(.dark .featured-grid .featured-card[data-tone="1"]) { --feature-surface: #25314a; --feature-ink: #e5edff; --feature-mark: #3c4f72; --feature-hover: #30405f; }
:global(.dark .featured-grid .featured-card[data-tone="2"]) { --feature-surface: #413039; --feature-ink: #ffe7ef; --feature-mark: #674653; --feature-hover: #523c46; }
.featured-lead .featured-card { min-height: 7.15rem; }
.featured-card strong { font-size: clamp(1rem, 0.9rem + 0.5vw, 1.23rem); line-height: 1.18; }
.featured-description { font-size: 0.82rem; line-height: 1.45; }
.featured-mark {
  width: 2.5rem; height: 2.5rem; display: grid; place-items: center;
  background: var(--feature-mark); border-radius: 35% 50% 39% 48%;
}
[data-tone="1"] .featured-mark { border-radius: 0.8rem; }
[data-tone="2"] .featured-mark { border-radius: 50%; }
.featured-mark svg { width: 1.35rem; height: 1.35rem; }
.featured-arrow { position: absolute; top: 0.75rem; inset-inline-end: 0.9rem; font-size: 1.1rem; }
.featured-card:focus-visible { outline: 2px solid var(--feature-ink); outline-offset: -4px; }
@media (hover: hover) { .featured-card:hover { background: var(--feature-hover); } }
@media (prefers-reduced-motion: reduce) { .featured-card { transition: none; } }
@container (max-width: 290px) { .featured-grid > li { grid-column: 1 / -1; } }
</style>
