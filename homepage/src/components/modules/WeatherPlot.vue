<template>
  <figure class="weather-plot" :data-series="series" aria-hidden="true">
    <figcaption>
      <span><i />{{ label }}</span>
      <strong>{{ selectedValue }}</strong>
    </figcaption>
    <div class="plot-grid">
      <div class="plot-axis"><span>{{ maximum }}{{ unit }}</span><span>{{ minimum }}{{ unit }}</span></div>
      <div class="plot-area">
        <canvas v-if="isTemperature" ref="canvas" class="plot-line" />
        <div v-else class="plot-bars" :style="{ '--points': values.length }">
          <span v-for="(value, i) in values" :key="i" class="plot-column"
            :data-selected="i === selected || undefined">
            <i v-if="value > 0" :style="{ height: `${value / maximum * 100}%` }" />
          </span>
        </div>
        <span class="plot-marker" :style="{ left: `${(selected + 0.5) / values.length * 100}%` }" />
      </div>
    </div>
  </figure>
</template>

<script setup>
import { computed, ref, watchPostEffect } from "vue";
import { useElementSize, useMutationObserver } from "@vueuse/core";

const props = defineProps({
  series: { type: String, required: true },
  values: { type: Array, required: true },
  selected: { type: Number, required: true },
});

const labels = { temperature: "预计气温", probability: "降水概率", rainfall: "每小时雨量" };
const units = { temperature: "°C", probability: "%", rainfall: " mm" };
const label = computed(() => labels[props.series]);
const unit = computed(() => units[props.series]);
const isTemperature = computed(() => props.series === "temperature");
const validValues = computed(() => props.values.filter(Number.isFinite));
const minimum = computed(() => isTemperature.value && validValues.value.length ? Math.floor(Math.min(...validValues.value)) - 1 : 0);
const maximum = computed(() => {
  if (props.series === "probability") return 100;
  return isTemperature.value ? Math.ceil(Math.max(minimum.value, ...validValues.value)) + 1
    : Math.ceil(Math.max(1, ...validValues.value));
});
const selectedValue = computed(() => {
  const value = props.values[props.selected];
  return Number.isFinite(value) ? `${Number(value.toFixed(1))}${unit.value}` : "暂无数据";
});

const canvas = ref(null);
const { width, height } = useElementSize(canvas);

function drawTemperature() {
  const el = canvas.value;
  const w = width.value;
  const h = height.value;
  if (!el || !w || !h) return;

  const dpr = window.devicePixelRatio || 1;
  el.width = Math.round(w * dpr);
  el.height = Math.round(h * dpr);
  const ctx = el.getContext("2d");
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  ctx.strokeStyle = ctx.fillStyle = getComputedStyle(el).color;
  ctx.lineWidth = 2;
  ctx.lineJoin = ctx.lineCap = "round";
  const coordinates = (value, i) => [
    (i + 0.5) / props.values.length * w,
    (maximum.value - value) / (maximum.value - minimum.value) * h,
  ];

  ctx.beginPath();
  props.values.forEach((value, i) => {
    if (!Number.isFinite(value)) return;
    const [x, y] = coordinates(value, i);
    if (Number.isFinite(props.values[i - 1])) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.stroke();
  props.values.forEach((value, i) => {
    if (!Number.isFinite(value) ||
      (i !== props.selected && (Number.isFinite(props.values[i - 1]) || Number.isFinite(props.values[i + 1])))) return;
    const [x, y] = coordinates(value, i);
    ctx.beginPath();
    ctx.arc(x, y, i === props.selected ? 3.5 : 2.5, 0, 2 * Math.PI);
    ctx.fill();
  });
}

watchPostEffect(drawTemperature);
useMutationObserver(document.documentElement, drawTemperature, {
  attributes: true, attributeFilter: ["class", "data-liquid-glass"],
});
</script>

<style scoped>
.weather-plot {
  --series-color: light-dark(#225d8a, #9ad1f8);
  margin: 0;
}
.weather-plot[data-series="temperature"] { --series-color: light-dark(#99421d, #ffc59e); }
.weather-plot figcaption {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.45rem;
  padding-bottom: 0.3rem;
  font-size: 0.8125rem;
}
.weather-plot figcaption span { display: flex; align-items: center; gap: 0.35rem; }
.weather-plot figcaption i { width: 0.48rem; height: 0.48rem; border-radius: 50%; background: var(--series-color); }
.weather-plot figcaption strong { color: var(--series-color); font-variant-numeric: tabular-nums; }
.plot-grid {
  display: grid;
  grid-template-columns: var(--weather-axis-width) minmax(0, 1fr);
  min-height: 3.2rem;
}
[data-series="rainfall"] .plot-grid { min-height: 6rem; }
.plot-axis {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding-inline-end: 0.4rem;
  color: var(--ink-soft);
  font-size: 0.625rem;
  line-height: 1;
  text-align: end;
  font-variant-numeric: tabular-nums;
}
.plot-area {
  position: relative;
  min-width: 0;
  border-block: 1px solid var(--control-border);
  background: linear-gradient(var(--control-border), var(--control-border)) center / 100% 1px no-repeat;
}
.plot-line, .plot-bars { position: absolute; inset: 0; width: 100%; height: 100%; }
.plot-line { color: var(--series-color); }
.plot-bars { display: grid; grid-template-columns: repeat(var(--points), minmax(0, 1fr)); }
.plot-column { display: flex; align-items: end; justify-content: center; min-width: 0; }
.plot-column i {
  width: min(68%, 1.45rem);
  border-radius: 0.16rem 0.16rem 0 0;
  background: var(--series-color);
  opacity: 0.58;
}
.plot-column[data-selected] i { opacity: 1; }
.plot-marker {
  position: absolute;
  inset-block: 0;
  border-inline-start: 1px solid color-mix(in srgb, var(--series-color) 40%, transparent);
  pointer-events: none;
}
</style>
