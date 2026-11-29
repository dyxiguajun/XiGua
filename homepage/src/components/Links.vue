<template>
  <nav v-if="siteLinks.length" class="links" aria-labelledby="site-links-title">
    <h2 id="site-links-title" class="line">
      <Icon size="19" aria-hidden="true"><Link /></Icon>
      常用链接
    </h2>
    <ul class="link-all">
      <li v-for="item in siteLinks" :key="item.link">
        <a class="item cards" :href="item.link">
          <span class="tile-icon" :data-brand="item.icon" aria-hidden="true">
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
import { BookOpen, ChartLine, ClosedCaptioning, Github, Link, Rss, Tag } from "@vicons/fa";
import BilibiliLogo from "@/components/BilibiliLogo.vue";
import siteLinks from "@/assets/siteLinks.json";

const siteIcon = { Bilibili: BilibiliLogo, BookOpen, ChartLine, ClosedCaptioning, Github, Rss, Tag };
</script>

<style lang="scss" scoped>
.links {
  .line {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 1.45rem 0.2rem 0.7rem;
    font-size: 1.08rem;
    font-weight: 700;
    text-shadow: var(--line-shadow);
  }

  .link-all {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.7rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .item {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-height: 5.25rem;
    height: 100%;
    padding: 0.65rem;
    border-radius: 0.65rem;
    font-weight: 600;

    &:hover,
    &:focus-visible {
      transform: translateY(-2px);
      background: var(--card-hover-bg);
    }

    &:active {
      transform: translateY(0);
    }
  }

  li:first-child .item {
    background: var(--highlight-bg);

    &:hover,
    &:focus-visible {
      background: var(--highlight-hover-bg);
    }
  }

  .tile-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 2.1rem;
    height: 2.1rem;
    border-radius: 0.5rem;
    background: color-mix(in srgb, currentColor 8%, transparent);

    &[data-brand="Bilibili"] {
      color: var(--bilibili-ink);
    }
  }

  .name {
    min-width: 0;
    font-size: 0.94rem;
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
      padding-inline: 0.35rem;
      text-align: center;
    }

    .name {
      font-size: 0.875rem;
    }
  }

  @media (max-width: 360px) {
    .link-all {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
}
</style>
