<template>
  <nav v-if="siteLinks.length" class="links" aria-label="常用链接">
    <ul class="link-all">
      <li v-for="item in siteLinks" :key="item.link">
        <a class="item cards" :href="item.link">
          <span class="tile-icon" aria-hidden="true">
            <Icon size="22"><component :is="siteIcon[item.icon] ?? Link" /></Icon>
          </span>
          <span class="name">{{ item.name }}</span>
        </a>
      </li>
    </ul>
  </nav>
</template>

<script setup>
import { Icon } from "@vicons/utils";
import { BookOpen, ChartLine, ClosedCaptioning, Github, Leaf, Link, Rss, Tag } from "@vicons/fa";
import BilibiliLogo from "@/components/BilibiliLogo.vue";
import siteLinks from "@/assets/siteLinks.json";

const siteIcon = { Bilibili: BilibiliLogo, BookOpen, ChartLine, ClosedCaptioning, Github, Leaf, Rss, Tag };
</script>

<style lang="scss" scoped>
.links {
  .link-all {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-auto-rows: 1fr;
    gap: 0.7rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .item {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-height: 4.55rem;
    height: 100%;
    padding: 0.75rem;
    border-radius: var(--card-radius);
    font-weight: 600;

    &:hover,
    &:focus-visible {
      transform: translateY(-2px);
      background-color: var(--card-hover-bg);
    }
  }

  .tile-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 2.1rem;
    height: 2.1rem;
    border-radius: 0.75rem;
    color: var(--link-icon-ink);
    background: var(--tile-tint);
  }

  .name {
    min-width: 0;
    font-size: 1rem;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  @media (max-width: 560px) {
    .link-all {
      gap: 0.55rem;
    }

    .item {
      justify-content: center;
      flex-direction: column;
      padding: 0.55rem;
      text-align: center;
    }

    .name {
      font-size: 0.9375rem;
    }
  }

  @media (max-width: 360px) {
    .link-all {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
}
</style>
