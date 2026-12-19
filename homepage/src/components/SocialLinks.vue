<template>
  <nav class="social" aria-label="社交链接">
    <a v-for="item in socialLinks" :key="item.name" :href="item.url" :aria-label="item.name" :title="item.name">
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
  justify-content: center;
  gap: 0.4rem;
  margin-top: 0.75rem;

  a {
    display: grid;
    place-items: center;
    width: 2.8rem;
    height: 2.8rem;
    border: 1px solid var(--social-edge);
    border-radius: 50%;
    background: var(--card-bg);
    color: var(--link-icon-ink);
    box-shadow: var(--social-shadow);
    transition: background-color var(--xigua-motion-fast) var(--xigua-ease-out);

    &:hover,
    &:focus-visible {
      background: var(--social-hover);
    }
  }

  :deep([data-brand="bilibili"]) {
    // Normalize the glyph's sweep around its center to the GitHub icon.
    transform: scale(0.846);
    transform-origin: center;
  }
}
</style>
