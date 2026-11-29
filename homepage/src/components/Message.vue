<template>
  <div class="message">
    <div class="logo">
      <div class="logo-img" aria-hidden="true">{{ profile.mark }}</div>
      <h1 class="name">
        <span class="bg">{{ profile.name }}</span>
        <span class="sm">{{ profile.author }}</span>
      </h1>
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
</script>

<style lang="scss" scoped>
.message {
  .logo {
    display: flex;
    align-items: center;
    gap: clamp(0.85rem, 2vw, 1.5rem);

    .logo-img {
      display: grid;
      flex: 0 0 auto;
      place-items: center;
      width: clamp(4.25rem, 8.5vw, 7.25rem);
      aspect-ratio: 1;
      border: 4px solid #f5fff4;
      border-radius: 50%;
      color: #f5fff4;
      background: radial-gradient(circle at 32% 25%, #526d52, #203d32 62%, #122b24);
      box-shadow: 0 6px 26px #041c2190, inset 0 0 0 3px #e8fff74d;
      font-size: clamp(1.9rem, 4vw, 3.15rem);
      font-weight: 750;
    }

    .name {
      display: flex;
      align-items: baseline;
      gap: 0.55rem;
      min-width: 0;
      color: #fff;
      line-height: 1.35;
      text-shadow: 0 3px 16px #1117;

      .bg {
        font-family: Pacifico, cursive;
        font-size: clamp(2.7rem, 6vw, 5rem);
        font-weight: 400;
      }

      .sm {
        font-size: clamp(0.9rem, 1.75vw, 1.35rem);
        white-space: nowrap;
      }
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

@media (max-width: 400px) {
  .message .logo .name {
    flex-wrap: wrap;
    row-gap: 0;
  }
}
</style>
