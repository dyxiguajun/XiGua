<template>
  <Background />
  <SettingsPanel @session-change="isAdmin = $event?.role === 'admin'" />
  <main id="main" class="container">
    <section class="all" aria-label="西瓜的个人主页">
      <MainLeft />
      <MainRight :is-admin="isAdmin" />
    </section>
  </main>
</template>

<script setup>
import { ref } from "vue";
import MainLeft from "@/views/Main/Left.vue";
import MainRight from "@/views/Main/Right.vue";
import Background from "@/components/Background.vue";
import SettingsPanel from "@/components/SettingsPanel.vue";

const isAdmin = ref(false);
</script>

<style lang="scss" scoped>
.container {
  display: grid;
  align-items: center;
  width: min(100%, 1200px);
  margin-inline: auto;
  padding: 3rem clamp(1rem, 3vw, 2.5rem);
}

.all {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  align-items: center;
  gap: clamp(2.5rem, 6vw, 6rem);
  animation: fade 0.5s ease-out;
}

@media (max-width: 800px) {
  .container {
    max-width: 42rem;
    padding-block: 2.5rem;
  }

  .all {
    grid-template-columns: minmax(0, 1fr);
    gap: 2rem;
  }
}
</style>
