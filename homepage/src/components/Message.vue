<template>
  <div class="message">
    <div class="logo">
      <img class="logo-img" :src="avatar" alt="" width="384" height="384" />
      <h1 class="name">{{ profile.name }}</h1>
    </div>
    <div class="description cards">
      <div class="content">
        <Icon size="18" class="quote-left" aria-hidden="true"><QuoteLeft /></Icon>
        <div class="text">
          <p>{{ profile.greeting }}</p>
          <p>{{ profile.description }}</p>
        </div>
        <Icon size="18" class="quote-right" aria-hidden="true"><QuoteRight /></Icon>
      </div>
    </div>
  </div>
</template>

<script setup>
import { Icon } from "@vicons/utils";
import { QuoteLeft, QuoteRight } from "@vicons/fa";
import profile from "@/assets/profile.json";
import avatar from "../../../static/assets/xigua-portrait.webp";
</script>

<style lang="scss" scoped>
.message {
  .logo {
    display: flex;
    align-items: center;
    gap: clamp(0.85rem, 2vw, 1.5rem);

    .logo-img {
      display: block;
      flex: 0 0 auto;
      width: clamp(4.25rem, 8.5vw, 7.25rem);
      height: auto;
      aspect-ratio: 1;
      object-fit: cover;
      border: 4px solid var(--logo-border);
      border-radius: 50%;
      background: var(--logo-bg);
      box-shadow: 0 5px 18px #041c215a;
    }

    .name {
      min-width: 0;
      color: var(--name-ink);
      font-family: Pacifico, cursive;
      font-size: clamp(2.7rem, 6vw, 5rem);
      font-weight: 400;
      line-height: 1.35;
      text-shadow: var(--name-shadow);
    }
  }

  .description {
    margin-top: clamp(1.4rem, 4vw, 3.5rem);
    padding: 1.05rem;

    .content {
      display: flex;
      justify-content: space-between;
      gap: 0.65rem;

      :deep(.xicon) {
        flex: 0 0 auto;
      }

      .quote-right {
        align-self: flex-end;
      }

      .text {
        margin: 0.5rem 0;
        margin-right: auto;
        line-height: 1.75;

        p:first-child {
          margin-bottom: 0.25rem;
          font-family: Pacifico, cursive;
          font-size: 1.13rem;
        }
      }
    }
  }
}
</style>
