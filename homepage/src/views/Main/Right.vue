<template>
  <div class="right">
    <Func />
    <Links />
  </div>
</template>

<script setup>
import Func from "@/views/Func/index.vue";
import Links from "@/components/Links.vue";
</script>

<style scoped>
.right {
  min-width: 0;
}
</style>
