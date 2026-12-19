<template>
  <section class="cards module-card" :aria-labelledby="headingId">
    <div class="module-header">
      <h2 :id="headingId">
        <Icon v-if="icon" size="17" aria-hidden="true"><component :is="icon" /></Icon>
        {{ title }}
      </h2>
      <slot name="action" />
    </div>
    <slot />
  </section>
</template>

<script setup>
import { Icon } from "@vicons/utils";

defineProps({
  headingId: { type: String, required: true },
  title: { type: String, required: true },
  icon: Object,
});
</script>

<style scoped>
.module-card { padding: var(--home-card-padding); }
.module-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  margin-bottom: 0.6rem;
}
h2 {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 1.125rem;
}
:deep(.xicon) { color: var(--xigua-icon-ink); flex: none; }
</style>
