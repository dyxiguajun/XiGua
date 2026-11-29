<template>
  <button
    class="theme-toggle cards"
    type="button"
    :aria-label="isDark ? '切换到浅色模式' : '切换到深色模式'"
    :title="isDark ? '切换到浅色模式' : '切换到深色模式'"
    @click="toggleDark()"
  >
    <Icon size="20" aria-hidden="true">
      <component :is="isDark ? Sun : Moon" />
    </Icon>
  </button>
</template>

<script setup>
import { useDark, useToggle } from "@vueuse/core";
import { Icon } from "@vicons/utils";
import { Moon, Sun } from "@vicons/fa";

const isDark = useDark({ initialValue: "dark" });
const toggleDark = useToggle(isDark);
</script>

<style lang="scss" scoped>
.theme-toggle {
  position: fixed;
  top: max(1rem, env(safe-area-inset-top));
  right: max(1rem, env(safe-area-inset-right));
  z-index: 10;
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border-radius: 50%;
  color: inherit;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    transform: scale(1.06);
    background: var(--card-hover-bg);
  }
}
</style>
