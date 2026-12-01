<template>
  <div class="right">
    <Func />
    <SearchPanel v-if="homeModules.search" :searxng="homeModules.search.searxng" />
    <WeatherPanel v-if="homeModules.weather" :city="homeModules.weather" />
    <StatusPanel v-if="statusEnabled" :user="user" />
    <Links />
  </div>
</template>

<script setup>
import { defineAsyncComponent } from "vue";
import Func from "@/views/Func/index.vue";
import homeModules from "@/assets/homeModules.json";
import SearchPanel from "@/components/modules/SearchPanel.vue";
import WeatherPanel from "@/components/modules/WeatherPanel.vue";
import Links from "@/components/Links.vue";

defineProps({ user: Object });
const statusEnabled = import.meta.env.VITE_HOME_STATUS === "true";
const StatusPanel = defineAsyncComponent(() => import("@/components/StatusPanel.vue"));
</script>

<style scoped>
.right {
  min-width: 0;
  display: grid;
  gap: 0.85rem;
}
</style>
