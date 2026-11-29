<template>
  <nav v-if="siteLinks.length" class="links" aria-labelledby="site-links-title">
    <h2 id="site-links-title" class="line">
      <Icon size="20" aria-hidden="true"><Link /></Icon>
      <span class="title">网站列表</span>
    </h2>
    <ul class="link-all">
      <li v-for="item in siteLinks" :key="item.link">
        <a class="item cards" :href="item.link">
          <Icon size="26" aria-hidden="true">
            <component :is="siteIcon[item.icon] ?? Link" />
          </Icon>
          <span class="name">{{ item.name }}</span>
        </a>
      </li>
    </ul>
  </nav>
</template>

<script setup>
import { Icon } from "@vicons/utils";
import { Blog, ChartLine, ClosedCaptioning, Github, Link, Rss, Tags, Video } from "@vicons/fa";
import siteLinks from "@/assets/siteLinks.json";

const siteIcon = { Blog, ChartLine, ClosedCaptioning, Github, Rss, Tags, Video };
</script>

<style lang="scss" scoped>
.links {
  .line {
    margin: 1.8rem 0.25rem 1rem;
    display: flex;
    align-items: center;
    gap: 0.55rem;
    font-size: 1.13rem;
    font-weight: 650;
    text-shadow: var(--line-shadow);
  }

  .link-all {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.85rem;
    margin: 0;
    padding: 0;
    list-style: none;

    .item {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      min-height: 6.15rem;
      height: 100%;
      padding: 0.7rem;
      text-align: center;

      :deep(.xicon) {
        flex: 0 0 auto;
      }

      &:hover,
      &:focus-visible {
        transform: scale(1.025);
        background: var(--card-hover-bg);
      }

      &:active {
        transform: scale(1);
      }
    }

    li:first-child .item {
      background: var(--highlight-bg);

      &:hover,
      &:focus-visible {
        background: var(--highlight-hover-bg);
      }
    }

    @media (max-width: 560px) {
      gap: 0.65rem;

      .item {
        flex-direction: column;
        min-height: 5.6rem;
        padding-inline: 0.45rem;
      }
    }
  }
}
</style>
