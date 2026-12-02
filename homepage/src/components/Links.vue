<template>
  <nav v-if="siteLinks.length" class="links cards" aria-labelledby="site-links-title">
    <h2 id="site-links-title" class="line">
      <Icon size="19" aria-hidden="true"><Link /></Icon>
      常用链接
    </h2>
    <ul class="link-all">
      <li v-for="item in siteLinks" :key="item.link">
        <a class="item" :href="item.link">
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
import { BookOpen, ChartLine, ClosedCaptioning, Github, Link, Rss, Tag } from "@vicons/fa";
import BilibiliLogo from "@/components/BilibiliLogo.vue";
import siteLinks from "@/assets/siteLinks.json";

const siteIcon = { Bilibili: BilibiliLogo, BookOpen, ChartLine, ClosedCaptioning, Github, Rss, Tag };
</script>

<style lang="scss" scoped>
.links {
  padding: var(--module-padding, 1rem);

  .line {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0 0 0.55rem;
    font-size: 1rem;
    font-weight: 700;

    .xicon { color: var(--xigua-icon-ink); }
  }

  .link-all {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.35rem 0.7rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .item {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-height: 3rem;
    height: 100%;
    padding: 0.35rem;
    border-radius: 14px;
    transition: transform 180ms var(--flow-spring), background-color 180ms ease;
    font-weight: 600;

    &:hover,
    &:focus-visible {
      transform: translateY(-2px);
      background: var(--card-hover-bg);
    }

    &:active {
      transform: scale(0.96);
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
    font-size: 0.94rem;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  @media (max-width: 360px) {
    .link-all { gap: 0.25rem; }
    .item { gap: 0.35rem; padding-inline: 0; }
    .name { font-size: 0.82rem; }
  }
}
</style>
