<template>
  <figure class="hitokoto cards" aria-label="随机格言">
    <blockquote>{{ maxim.text }}</blockquote>
    <figcaption><cite>《{{ maxim.source }}》</cite></figcaption>
  </figure>
</template>

<script setup>
import { useSessionStorage } from "@vueuse/core";
import maxims from "@/assets/maxims.json";

const previous = useSessionStorage("xigua-last-maxim", -1);
const excludePrevious = maxims.length > 1 && Number.isInteger(previous.value)
  && previous.value >= 0 && previous.value < maxims.length;
const draw = Math.floor(Math.random() * (maxims.length - (excludePrevious ? 1 : 0)));
const index = excludePrevious && draw >= previous.value ? draw + 1 : draw;
const maxim = maxims[index];
previous.value = index;
</script>

<style lang="scss" scoped>
.hitokoto {
  display: flex;
  flex-direction: column;
  justify-content: space-evenly;
  gap: 0.2rem;
  margin: 0;
  padding: 1.1rem;
  line-height: 1.5;
  font-size: 0.86rem;
  color: var(--ink-soft);

  blockquote {
    margin: 0;
  }

  figcaption {
    align-self: flex-end;
    font-weight: 650;
    text-align: end;
  }

  cite {
    font-style: normal;
  }
}
</style>
