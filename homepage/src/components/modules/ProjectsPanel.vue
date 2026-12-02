<template>
  <ModuleCard id="projects" tabindex="-1" heading-id="projects-title" title="项目作品" :icon="CodeBranch">
    <template v-if="query" #action>
      <button type="button" class="clear xigua-control" @click="emit('clear-search')">清除筛选</button>
    </template>
    <p v-if="query" class="subline" role="status">“{{ query }}” · {{ visible.length }} 个项目</p>
    <p v-if="!visible.length" class="subline">没有找到匹配的项目。</p>
    <section v-for="group in groups" :key="group.name" class="project-group">
      <h3>{{ group.name }}</h3>
      <ul class="project-grid">
        <li v-for="project in group.items" :key="project.id">
          <button
            type="button"
            class="project-card xigua-control"
            aria-haspopup="dialog"
            :aria-label="`查看项目：${project.name}`"
            @click="showProject(project, $event.currentTarget)"
          >
            <strong>{{ project.name }}</strong>
            <span>{{ project.tags.slice(0, 2).join(" · ") || project.year }}</span>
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
import { groupProjects, projectTourItems, searchProjects } from "@/projects.js";
import ModuleCard from "./ModuleCard.vue";
import ProjectTour from "./ProjectTour.vue";

const props = defineProps({ query: { type: String, default: "" } });
const emit = defineEmits(["clear-search"]);
const groups = computed(() => groupProjects(searchProjects(projects, props.query)));
const visible = computed(() => groups.value.flatMap(({ items }) => items));
const tour = ref(null);

function showProject(project, trigger) {
  const queue = projectTourItems(visible.value, project, Boolean(props.query));
  const index = queue.findIndex(({ id }) => id === project.id);
  tour.value.open(queue, index, trigger);
}
</script>

<style scoped>
.subline { color: var(--ink-soft); font-size: 0.87rem; margin-bottom: 0.5rem; overflow-wrap: anywhere; }
.project-group + .project-group { margin-top: var(--xigua-gap); }
.project-group h3 { margin: 0 0 0.35rem; font-size: 0.85rem; color: var(--ink-soft); }
.project-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.45rem; list-style: none; margin: 0; padding: 0; }
.project-card, .clear {
  border: 1px solid var(--card-border);
  color: inherit;
  background: var(--summary-bg);
  font: inherit;
  cursor: pointer;
  transition: background-color var(--xigua-motion-fast) var(--xigua-ease-flow),
    transform var(--xigua-motion-fast) var(--xigua-ease-out);
}
.project-card {
  display: grid;
  align-content: center;
  justify-items: start;
  width: 100%;
  height: 100%;
  min-height: 3.5rem;
  gap: 0.25rem;
  padding: 0.55rem 0.75rem;
  border-radius: var(--xigua-radius-inner);
  text-align: start;
  overflow-wrap: anywhere;
}
.project-card strong { font-size: 0.9rem; }
.project-card span { color: var(--ink-soft); font-size: 0.77rem; }
.project-card:hover, .clear:hover { background: var(--card-hover-bg); }
.project-card:active { transform: scale(0.98); }
.clear { padding-inline: 0.65rem; font-size: 0.84rem; }
@media (prefers-reduced-motion: reduce) { .project-card:active { transform: none; } }
</style>
