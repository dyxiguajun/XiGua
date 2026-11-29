<template>
  <nav class="social" aria-label="社交链接">
    <a v-for="item in socialLinks" :key="item.name" :href="item.url" :data-brand="item.icon" :aria-label="item.name" :title="item.name">
      <Icon size="24" aria-hidden="true"><component :is="socialIcon[item.icon] ?? Link" /></Icon>
    </a>
  </nav>
</template>

<script setup>
import { Icon } from "@vicons/utils";
import { Github, Link } from "@vicons/fa";
import BilibiliLogo from "@/components/BilibiliLogo.vue";
import socialLinks from "@/assets/socialLinks.json";

const socialIcon = { Github, Bilibili: BilibiliLogo };
</script>

<style lang="scss" scoped>
.social {
  display: flex;
  gap: 0.4rem;
  margin-top: 0.75rem;

  a {
    display: grid;
    place-items: center;
    width: 2.8rem;
    height: 2.8rem;
    border-radius: 6px;

    &[data-brand="Bilibili"] {
      color: var(--bilibili-ink);
    }

    &:hover,
    &:focus-visible {
      background: var(--social-hover);
    }
  }
}
</style>
