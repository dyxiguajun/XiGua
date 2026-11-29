<template>
  <div class="right">
    <Func />
    <StatusPanel v-if="statusEnabled" :is-admin="isAdmin" />
    <Links />
  </div>
</template>

<script setup>
import Func from "@/views/Func/index.vue";
import Links from "@/components/Links.vue";
import StatusPanel from "@/components/StatusPanel.vue";

defineProps({ isAdmin: Boolean });
const statusEnabled = import.meta.env.VITE_HOME_STATUS === "true";
</script>

<style scoped>
.right {
  min-width: 0;
}
</style>
