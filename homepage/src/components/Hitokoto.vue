<template>
  <figure class="hitokoto cards">
    <blockquote>{{ profile.quote }}</blockquote>
    <figcaption>「{{ profile.author }}」</figcaption>
  </figure>
</template>

<script setup>
import profile from "@/assets/profile.json";
</script>

<style lang="scss" scoped>
.hitokoto {
  display: flex;
  flex-direction: column;
  justify-content: space-evenly;
  gap: 0.65rem;
  margin: 0;
  padding: 1.1rem;
  line-height: 1.6;

  blockquote {
    margin: 0;
  }

  figcaption {
    align-self: flex-end;
    font-weight: 650;
  }
}
</style>
