<template>
  <Icon v-if="engine.custom" class="engine-icon" aria-hidden="true"><Globe /></Icon>
  <span
    v-else-if="engine.monochrome"
    class="engine-icon monochrome"
    :style="{ '--engine-icon': maskSource }"
    aria-hidden="true"
  />
  <img v-else class="engine-icon" :src="engine.icon" alt="" />
</template>

<script setup>
import { computed } from "vue";
import { Globe } from "@vicons/fa";
import { Icon } from "@vicons/utils";

const props = defineProps({ engine: { type: Object, required: true } });
// A relative URL in the mask would resolve against the built stylesheet.
const maskSource = computed(() => `url("${new URL(props.engine.icon, document.baseURI).href}")`);
</script>

<style scoped>
.engine-icon {
  display: block;
  flex: none;
  width: var(--engine-icon-size, 1.2rem);
  height: var(--engine-icon-size, 1.2rem);
  object-fit: contain;
}

.monochrome {
  background-color: currentColor;
  -webkit-mask: var(--engine-icon) center / contain no-repeat;
  mask: var(--engine-icon) center / contain no-repeat;
}
</style>
