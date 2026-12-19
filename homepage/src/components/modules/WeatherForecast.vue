<template>
  <section class="weather-forecast" :aria-label="period">
    <header class="forecast-heading">
      <span>{{ period }} <small>· 当地时间</small></span>
      <time :datetime="new Date(active.stamp).toISOString()">{{ activeTime }}</time>
    </header>
    <div ref="chart" class="forecast-charts" role="slider" tabindex="0"
      aria-label="预报时段" :aria-valuemin="1" :aria-valuemax="points.length"
      :aria-valuenow="selected + 1" :aria-valuetext="selectedDescription"
      @pointerdown="selectAtPointer" @pointermove="followPointer" @keydown="selectWithKeyboard">
      <WeatherPlot v-for="series in seriesList" :key="series" :series="series"
        :values="values[series]" :selected="selected" />
      <div class="forecast-ticks" aria-hidden="true">
        <span v-for="i in ticks" :key="i"
          :style="{ left: `${(i + 0.5) / points.length * 100}%` }">{{ displayHour(points[i]) }}</span>
      </div>
    </div>
    <p v-if="rainOnly && totalRain !== null" class="forecast-note">
      {{ totalRain === 0 ? '这段时间预计无雨' : `预报累计 ${formatValue(totalRain, ' mm')}` }}
    </p>
  </section>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import WeatherPlot from "./WeatherPlot.vue";

const props = defineProps({
  points: { type: Array, required: true },
  rainOnly: Boolean,
});

const chart = ref(null);
const index = ref(0);
const selected = computed(() => Math.min(index.value, props.points.length - 1));
const active = computed(() => props.points[selected.value]);
const period = computed(() => props.rainOnly ? "未来 24 小时" : "今天剩余时段");
const seriesList = computed(() => props.rainOnly ? ["rainfall"] : ["temperature", "probability"]);
const values = computed(() => Object.fromEntries(seriesList.value.map(series => [
  series, props.points.map(point => point[series]),
])));
const displayHour = point => point.dayEnds ? "24:00" : point.hour;
const activeTime = computed(() => props.rainOnly
  ? `${active.value.shortDate} ${displayHour(active.value)}`
  : displayHour(active.value));
const totalRain = computed(() => props.rainOnly && props.points.length === 24 && values.value.rainfall.every(Number.isFinite)
  ? values.value.rainfall.reduce((sum, value) => sum + value, 0)
  : null);
const ticks = computed(() => {
  const count = Math.min(4, props.points.length);
  return count === 1 ? [0] : Array.from({ length: count }, (_, i) =>
    Math.round(i * (props.points.length - 1) / (count - 1)));
});

const formatValue = (value, unit) => Number.isFinite(value) ? `${Number(value.toFixed(1))}${unit}` : "暂无数据";
const selectedDescription = computed(() => {
  const { rainfall, temperature, probability } = active.value;
  return props.rainOnly
    ? `${activeTime.value}，雨量 ${formatValue(rainfall, ' 毫米')}`
    : `${activeTime.value}，预计气温 ${formatValue(temperature, ' 度')}，降水概率 ${formatValue(probability, '%')}`;
});

watch(() => props.points.length, () => { index.value = selected.value; });

function selectAtPointer(event) {
  const bounds = chart.value.querySelector(".plot-area").getBoundingClientRect();
  index.value = Math.max(0, Math.min(props.points.length - 1,
    Math.floor((event.clientX - bounds.left) / bounds.width * props.points.length)));
}

function followPointer(event) {
  if (event.pointerType === "mouse") selectAtPointer(event);
}

function selectWithKeyboard(event) {
  const steps = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
  if (event.key === "Home") index.value = 0;
  else if (event.key === "End") index.value = props.points.length - 1;
  else if (Object.hasOwn(steps, event.key)) index.value = Math.max(0,
    Math.min(props.points.length - 1, selected.value + steps[event.key]));
  else return;
  event.preventDefault();
}
</script>

<style scoped>
.weather-forecast {
  --weather-axis-width: 2.55rem;
  display: grid;
  gap: 0.6rem;
  margin-top: 0.75rem;
  padding: 0.7rem 0.75rem;
  border: 1px solid var(--control-border);
  border-radius: var(--xigua-radius-inner);
  background: var(--summary-bg);
}
.forecast-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.2rem 0.6rem;
  font-size: 0.8125rem;
  font-weight: 650;
}
.forecast-heading small { color: var(--ink-soft); font-size: 0.6875rem; font-weight: 400; }
.forecast-heading time { color: var(--ink-soft); font-variant-numeric: tabular-nums; }
.forecast-charts {
  display: grid;
  gap: 0.45rem;
  min-width: 0;
  border-radius: 0.25rem;
}
.forecast-charts:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 0.25rem; }
.forecast-ticks {
  position: relative;
  height: 1em;
  margin-inline-start: var(--weather-axis-width);
  color: var(--ink-soft);
  font-size: 0.625rem;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.forecast-ticks span { position: absolute; translate: -50% 0; white-space: nowrap; }
.forecast-ticks span:first-child:not(:only-child) { translate: 0 0; }
.forecast-ticks span:last-child:not(:only-child) { translate: -100% 0; }
.forecast-note { margin: 0; color: var(--ink-soft); font-size: 0.75rem; }
</style>
