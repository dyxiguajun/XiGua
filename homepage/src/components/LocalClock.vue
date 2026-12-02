<template>
  <div class="clock" aria-label="访客本地时间">
    <time :datetime="now.toISOString()">{{ timeFormat.format(now) }}</time>
    <span class="date">{{ dateFormat.format(now) }}</span>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";

const now = ref(new Date());
const dateFormat = new Intl.DateTimeFormat("zh-CN", { dateStyle: "full" });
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

<style scoped>
.clock {
  flex: none;
  text-align: end;
  padding-block-end: 0.2rem;
}

time {
  display: block;
  font-size: clamp(1.85rem, 4vw, 3rem);
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  white-space: nowrap;
}

.date {
  display: block;
  margin-top: 0.35rem;
  font-size: 0.85rem;
}

@media (max-width: 650px) {
  .clock { text-align: start; }
}
</style>
