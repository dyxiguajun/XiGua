<template>
  <div class="function">
    <Hitokoto />
    <div class="right cards" aria-label="访客本地时间">
      <span class="date"><span>{{ dateFormat.format(now) }}</span><span>{{ weekdayFormat.format(now) }}</span></span>
      <time :datetime="now.toISOString()">{{ timeFormat.format(now) }}</time>
      <span class="time-label">本地时间</span>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import Hitokoto from "@/components/Hitokoto.vue";

const now = ref(new Date());
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "long",
  day: "numeric",
});
const weekdayFormat = new Intl.DateTimeFormat("zh-CN", { weekday: "long" });
const timeFormat = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

let timeInterval;
onMounted(() => {
  timeInterval = window.setInterval(() => {
    now.value = new Date();
  }, 1000);
});
onBeforeUnmount(() => window.clearInterval(timeInterval));
</script>

<style lang="scss" scoped>
.function {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--xigua-gap);

  .right {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-height: 10rem;
    padding: 1rem;
    text-align: center;
    line-height: 1.4;

    .date {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0 0.3em;
      color: var(--ink-soft);

      span { white-space: nowrap; }
    }

    time {
      font-family: ui-monospace, "SF Mono", Menlo, monospace;
      font-size: clamp(1.34rem, 3.6vw, 2.65rem);
      font-weight: 650;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .time-label {
      color: var(--ink-soft);
      font-size: 0.875rem;
    }
  }
}

@media (max-width: 480px) {
  .function {
    gap: 0.65rem;

    .right {
      min-height: 8rem;
      padding: 0.7rem;
    }
  }
}

@media (max-width: 360px) {
  .function { grid-template-columns: minmax(0, 1fr); }
}
</style>
