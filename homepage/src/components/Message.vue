<template>
  <div class="message">
    <a class="logo" :href="aboutHref" data-about-link :aria-label="`${profile.name}，打开 Facet`">
      <span class="logo-portrait">
        <img class="logo-img" :src="avatar" alt="" width="384" height="384" />
        <span class="logo-portrait-glow" aria-hidden="true"></span>
      </span>
      <h1 class="name">
        <span class="name-neon" aria-hidden="true">{{ profile.name }}</span>
        {{ profile.name }}
      </h1>
    </a>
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
import { useAboutMode } from "@/aboutTransition.js";

const { aboutHref } = useAboutMode();
</script>

<style lang="scss" scoped>
$logo-neon-palette: #57ffcd, #34bdff, #825aff, #ed69ef, #57ffcd;

.logo-portrait-glow {
  inset: -3px;
  border-radius: 50%;
  background: conic-gradient(from 30deg, #{$logo-neon-palette});
  box-shadow: 0 0 5px #a1ceffed, 0 0 15px #7c79ffb3;
  animation: logo-neon-orbit 8s linear infinite paused;
}

.logo-portrait-glow, .name-neon {
  position: absolute;
  z-index: -1;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--xigua-motion-panel) var(--xigua-ease-out);
}

.message {
  .logo {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: clamp(0.85rem, 2vw, 1.5rem);
    width: fit-content;
    margin-inline: auto;
    border-radius: var(--xigua-radius-inner);

    .logo-portrait, .name {
      position: relative;
      isolation: isolate;
    }

    .logo-portrait {
      display: block;
      flex: 0 0 auto;
      width: clamp(4.25rem, 8.5vw, 7.25rem);
    }

    .name-neon {
      inset: -0.25em;
      padding: 0.25em;
      color: transparent;
      background: conic-gradient(from var(--logo-neon-angle, 30deg), #{$logo-neon-palette});
      background-clip: text;
      -webkit-text-stroke: clamp(3px, 0.45vw, 6px) transparent;
      text-shadow: none;
      filter: drop-shadow(0 0 3px #a1ceffed) drop-shadow(0 0 7px #7c79ffb3);
      animation: logo-neon-colors 8s linear infinite paused;
    }

    .logo-img {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 1;
      object-fit: cover;
      border: 4px solid var(--logo-border);
      border-radius: 50%;
      background: var(--logo-bg);
      box-shadow: var(--logo-shadow);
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
    margin-top: clamp(1.25rem, 3.4vw, 2.75rem);
    padding: clamp(1.05rem, 2vw, 1.45rem);
    background-image: var(--profile-lighting);

    .content {
      display: flex;
      justify-content: space-between;
      gap: 0.65rem;

      :deep(.xicon) {
        flex: 0 0 auto;
        color: var(--quote-ink);
      }

      .quote-right {
        align-self: flex-end;
      }

      .text {
        margin: 0.5rem 0;
        margin-right: auto;
        font-size: 1.0625rem;
        line-height: 1.75;

        p:first-child {
          margin-bottom: 0.25rem;
          font-family: Pacifico, cursive;
          font-size: 1.1875rem;
        }
      }
    }
  }
}

@media (hover: hover) and (pointer: fine) {
  .message .logo:hover {
    .logo-portrait-glow, .name-neon {
      opacity: 1;
      animation-play-state: running;
    }
  }
}

@property --logo-neon-angle {
  syntax: "<angle>";
  inherits: false;
  initial-value: 30deg;
}

@keyframes logo-neon-orbit {
  to { transform: rotate(1turn); }
}

@keyframes logo-neon-colors {
  to { --logo-neon-angle: 390deg; }
}
</style>
