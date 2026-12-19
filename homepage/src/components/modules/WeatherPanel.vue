<template>
  <ModuleCard title="城市天气" heading-id="city-weather-title" :icon="CloudSun">
    <template #action>
      <fieldset class="weather-views" aria-label="天气视图" :style="{ '--view-index': viewIndex }">
        <label v-for="option in views" :key="option.value">
          <input v-model="view" type="radio" name="weather-view" :value="option.value" />
          <span>{{ option.label }}</span>
        </label>
      </fieldset>
    </template>
    <div class="weather-content" :aria-busy="!weather && !failed">
      <div v-if="weather" class="xigua-update">
        <div class="weather-summary">
          <span>{{ weather.label || city.label }} · {{ condition.label }}</span>
          <a class="weather-reading" href="https://open-meteo.com/" title="数据来源 Open-Meteo" :aria-label="`${Math.round(weather.temperature_2m)}°C，数据来源 Open-Meteo`"><Icon size="16" aria-hidden="true"><component :is="condition.icon" /></Icon> {{ Math.round(weather.temperature_2m) }}°C</a>
        </div>
      </div>
      <p v-else-if="failed" class="weather-credit xigua-update" role="status">{{ city.label }}天气暂不可用</p>
      <p v-else class="weather-credit" role="status">正在读取{{ city.label }}天气</p>
    </div>
    <div class="forecast-viewport" :style="{ '--forecast-height': forecastHeight }">
      <div ref="forecastContent" class="forecast-content">
        <Transition name="forecast-swap" :css="preferredMotion !== 'reduce'"
          @before-enter="element => element.inert = false" @before-leave="element => element.inert = true">
          <div v-if="view !== 'compact'" :key="`${view}:${forecastState}`" class="forecast-view">
            <WeatherForecast v-if="forecastState === 'ready'" :points="forecastPoints" :rain-only="view === 'rain'" />
            <p v-else-if="forecastState === 'loading'" class="forecast-status" role="status">正在读取逐时预报</p>
            <div v-else-if="forecastState === 'failed'" class="forecast-status" role="status">
              <span>逐时预报暂不可用</span>
              <button type="button" @click="refreshForecast(true)">重试</button>
            </div>
            <p v-else class="forecast-status" role="status">这段时间暂无逐时预报</p>
          </div>
        </Transition>
      </div>
    </div>
  </ModuleCard>
</template>

<script setup>
// Compact city/temperature/condition presentation adapted from kasuie/remio-home (MIT).
// License: /licenses/remio-home.txt
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { useNow, usePreferredReducedMotion, useResizeObserver } from "@vueuse/core";
import { Bolt, Cloud, CloudMoon, CloudRain, CloudSun, Moon, Smog, Snowflake, Sun } from "@vicons/fa";
import { Icon } from "@vicons/utils";
import ModuleCard from "./ModuleCard.vue";
import WeatherForecast from "./WeatherForecast.vue";
import { forecastWindow, readHourlyForecast } from "@/weatherForecast.js";

const props = defineProps({ city: { type: Object, required: true } });
const weather = ref(null);
const failed = ref(false);
const forecastApi = "https://api.open-meteo.com/v1/forecast";
const views = [
  { value: "compact", label: "极简" },
  { value: "hourly", label: "逐时" },
  { value: "rain", label: "雨量" },
];
const view = ref("compact");
const viewIndex = computed(() => views.findIndex(option => option.value === view.value));
const forecast = shallowRef(null);
const forecastLoading = ref(false);
const forecastFailed = ref(false);
const forecastLifetime = new AbortController();
const now = useNow({ interval: 60_000 });
const forecastPoints = computed(() => forecastWindow(forecast.value, now.value.getTime(), view.value === "hourly"));
const forecastState = computed(() => {
  if (forecastPoints.value.length) return "ready";
  if (forecastLoading.value) return "loading";
  return forecastFailed.value ? "failed" : "empty";
});
const preferredMotion = usePreferredReducedMotion();
const forecastContent = ref(null);
const forecastHeight = ref();
useResizeObserver(forecastContent, ([entry]) => {
  forecastHeight.value = `${entry.contentRect.height}px`;
});
let refreshAfter = 0;

const condition = computed(() => {
  const code = weather.value.weather_code;
  const day = weather.value.is_day === 1;
  if (code === 0) return { label: "晴朗", icon: day ? Sun : Moon };
  if (code <= 2) return { label: "局部多云", icon: day ? CloudSun : CloudMoon };
  if (code === 3) return { label: "阴天", icon: Cloud };
  if (code === 45 || code === 48) return { label: "有雾", icon: Smog };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: "降雪", icon: Snowflake };
  if (code >= 95 && code <= 99) return { label: "雷雨", icon: Bolt };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { label: "降雨", icon: CloudRain };
  return { label: "天气未知", icon: Cloud };
});

const valid = (current) =>
  Number.isFinite(current?.temperature_2m) && Number.isInteger(current?.weather_code);

// Prefer the same-origin server cache, which also covers visitors whose
// network or extensions block Open-Meteo. Fall back to a direct request
// (e.g. GitHub Pages and local development have no server endpoint).
const loadWeather = async () => {
  try {
    const response = await fetch("./api/weather", { signal: AbortSignal.timeout(4_000) });
    if (response.ok) {
      const current = await response.json();
      if (valid(current)) return current;
    }
  } catch {
    // Fall through to the direct request.
  }
  const api = new URL(forecastApi);
  api.search = new URLSearchParams({
    latitude: props.city.latitude,
    longitude: props.city.longitude,
    current: "temperature_2m,weather_code,is_day",
  });
  const response = await fetch(api, { signal: AbortSignal.timeout(6_000), referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error();
  const { current } = await response.json();
  if (!valid(current)) throw new Error();
  return current;
};

async function refreshForecast(force = false) {
  if (view.value === "compact" || forecastLoading.value || (!force && Date.now() < refreshAfter)) return;
  forecastLoading.value = true;
  forecastFailed.value = false;
  const api = new URL(forecastApi);
  api.search = new URLSearchParams({
    latitude: props.city.latitude,
    longitude: props.city.longitude,
    timezone: "auto",
    timeformat: "unixtime",
    hourly: "temperature_2m,precipitation_probability,rain,showers",
    forecast_hours: "25",
  });
  try {
    const response = await fetch(api, {
      referrerPolicy: "no-referrer",
      signal: AbortSignal.any([forecastLifetime.signal, AbortSignal.timeout(6_000)]),
    });
    if (!response.ok) throw new Error("Hourly forecast unavailable");
    const result = readHourlyForecast(await response.json());
    if (!result) throw new Error("Invalid hourly forecast");
    forecast.value = result;
    refreshAfter = Date.now() + 10 * 60_000;
  } catch {
    if (!forecastLifetime.signal.aborted) {
      forecastFailed.value = true;
      refreshAfter = Date.now() + 60_000;
    }
  } finally {
    forecastLoading.value = false;
  }
}

watch([view, now], () => { void refreshForecast(); });
onBeforeUnmount(() => forecastLifetime.abort());

onMounted(async () => {
  try {
    weather.value = await loadWeather();
  } catch {
    failed.value = true;
  }
});
</script>

<style scoped>
.weather-views {
  --view-padding: 0.16rem;
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  margin: 0 0 0 auto;
  padding: var(--view-padding);
  min-width: 0;
  border: 1px solid var(--control-border);
  border-radius: var(--xigua-radius-pill);
  background: var(--summary-bg);
}
.weather-views::before {
  position: absolute;
  z-index: -1;
  inset: var(--view-padding) auto var(--view-padding) var(--view-padding);
  width: calc((100% - 2 * var(--view-padding)) / 3);
  border: 1px solid var(--panel-edge);
  border-radius: inherit;
  background: var(--glass-strong);
  box-shadow: 0 1px 3px rgb(0 0 0 / 12%);
  transform: translateX(calc(100% * var(--view-index)));
  transition: transform var(--xigua-motion-panel) var(--xigua-ease-flow);
  content: "";
}
.weather-views label {
  position: relative;
  display: grid;
  min-width: 2.55rem;
  min-height: 2.25rem;
  place-items: center;
  border-radius: var(--xigua-radius-pill);
  color: var(--ink-soft);
  font-size: 0.75rem;
  white-space: nowrap;
  cursor: pointer;
}
.weather-views input { position: absolute; inline-size: 1px; block-size: 1px; opacity: 0; }
.weather-views label:has(input:checked) { color: var(--ink); font-weight: 700; }
.weather-views label:has(input:focus-visible) { outline: 2px solid var(--focus-ring); outline-offset: 1px; }
.weather-summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.35rem 0.65rem; }
.weather-reading { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 1.125rem; font-weight: 700; }
.weather-credit { color: var(--ink-soft); font-size: 0.875rem; }
.forecast-viewport {
  height: var(--forecast-height, auto);
  overflow: clip;
  overflow-clip-margin: 4px;
  transition: height var(--xigua-motion-panel) var(--xigua-ease-flow);
}
.forecast-content { position: relative; }
.forecast-view { display: flow-root; }
.forecast-swap-enter-active, .forecast-swap-leave-active {
  transition: opacity var(--xigua-motion-fast) var(--xigua-ease-out);
}
.forecast-swap-leave-active {
  position: absolute;
  inset: 0 0 auto;
  pointer-events: none;
}
.forecast-swap-enter-from, .forecast-swap-leave-to { opacity: 0; }
.forecast-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem;
  margin: 0.75rem 0 0;
  color: var(--ink-soft);
  font-size: 0.8125rem;
}
.forecast-status button {
  min-height: 2rem;
  padding-inline: 0.65rem;
  border: 1px solid var(--control-border);
  border-radius: var(--xigua-radius-pill);
  background: var(--summary-bg);
  color: var(--ink);
  cursor: pointer;
}
</style>
