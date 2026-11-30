<template>
  <div class="right">
    <Func />
    <WeatherPanel v-if="homeModules.weather" :city="homeModules.weather" />
    <StatusPanel v-if="statusEnabled" :user="user" />
    <Links />
  </div>
</template>

<script setup>
import Func from "@/views/Func/index.vue";
import homeModules from "@/assets/homeModules.json";
import WeatherPanel from "@/components/modules/WeatherPanel.vue";
import Links from "@/components/Links.vue";
import StatusPanel from "@/components/StatusPanel.vue";

defineProps({ user: Object });
const statusEnabled = import.meta.env.VITE_HOME_STATUS === "true";
</script>

<style scoped>
.right {
  min-width: 0;
  display: grid;
  gap: 0.85rem;
}
</style>
