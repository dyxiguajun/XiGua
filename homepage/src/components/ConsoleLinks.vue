<template>
  <nav v-if="links.length" class="console-links" aria-label="管理工具">
    <ul>
      <li v-for="tool in links" :key="tool.field">
        <a class="cards" :href="user[tool.field]" target="_blank" rel="noopener noreferrer">
          <Icon size="16" aria-hidden="true"><component :is="tool.icon" /></Icon>
          {{ tool.name }}
        </a>
      </li>
    </ul>
  </nav>
</template>

<script setup>
import { computed } from "vue";
import { ChartArea, History, ThLarge } from "@vicons/fa";
import { Icon } from "@vicons/utils";

const props = defineProps({ user: Object });
const tools = [
  { field: "activityUrl", name: "活动历史", icon: History },
  { field: "monitoringUrl", name: "NAS 资源监控", icon: ChartArea },
  { field: "dashboardUrl", name: "NAS 控制台", icon: ThLarge },
];

const links = computed(() => props.user?.role === "admin"
  ? tools.filter(({ field }) => props.user[field])
  : []);
</script>

<style scoped>
.console-links {
  margin-top: 0.7rem;
}

ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

a {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.5rem;
  padding: 0.4rem 0.65rem;
  border-color: color-mix(in srgb, var(--ink) 16%, transparent);
  background: color-mix(in srgb, var(--ink) 5%, transparent);
  font-size: 0.875rem;
  font-weight: 600;
}

a:hover,
a:focus-visible {
  background: color-mix(in srgb, var(--ink) 12%, transparent);
}

:deep(.xicon) {
  flex: none;
  color: var(--link-icon-ink);
}
</style>
