<template>
  <div class="left xigua-enter">
    <Message />
    <SocialLinks />
    <ArticlesPanel v-if="homeModules.articles" class="reading-module" />
  </div>
</template>

<script setup>
import Message from "@/components/Message.vue";
import ArticlesPanel from "@/components/modules/ArticlesPanel.vue";
import homeModules from "@/assets/homeModules.json";
import SocialLinks from "@/components/SocialLinks.vue";
</script>

<style scoped>
.left {
  min-width: 0;
}
.reading-module { margin-top: 1rem; }
</style>
