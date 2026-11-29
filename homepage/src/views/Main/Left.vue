<template>
  <div class="left">
    <Message />
    <SocialLinks />
  </div>
</template>

<script setup>
import Message from "@/components/Message.vue";
import SocialLinks from "@/components/SocialLinks.vue";
</script>

<style scoped>
.left {
  min-width: 0;
}
</style>
