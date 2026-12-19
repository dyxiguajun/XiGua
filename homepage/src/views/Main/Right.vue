<template>
  <div class="right xigua-enter">
    <Func />
    <WeatherPanel v-if="homeModules.weather" :city="homeModules.weather" />
    <StatusPanel v-if="statusEnabled" :user="user" />
    <ProjectsPanel :query="projectQuery" @clear-search="emit('clear-project-search')" />
    <Links />
    <ArticlesPanel v-if="homeModules.articles" />
  </div>
</template>

<script setup>
import { defineAsyncComponent } from "vue";
import Func from "@/views/Func/index.vue";
import homeModules from "@/assets/homeModules.json";
import ArticlesPanel from "@/components/modules/ArticlesPanel.vue";
import WeatherPanel from "@/components/modules/WeatherPanel.vue";
import ProjectsPanel from "@/components/modules/ProjectsPanel.vue";
import Links from "@/components/Links.vue";

defineProps({ user: Object, projectQuery: String });
const emit = defineEmits(["clear-project-search"]);
const statusEnabled = import.meta.env.VITE_HOME_STATUS === "true";
const StatusPanel = defineAsyncComponent(() => import("@/components/StatusPanel.vue"));
</script>

<style scoped>
.right {
  min-width: 0;
  display: grid;
  gap: var(--xigua-gap);
  --xigua-enter-delay: 45ms;
}
</style>
