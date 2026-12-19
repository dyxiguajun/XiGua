<template>
  <component :is="as" data-settings-motion-row>
    <slot />
  </component>
</template>

<script setup>
defineProps({ as: { type: String, default: "div" } });
</script>

<style scoped>
[data-settings-motion-row] { min-inline-size: 0; }
span[data-settings-motion-row] { display: inline-block; }
</style>
