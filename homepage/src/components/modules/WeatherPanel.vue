<template>
  <ModuleCard title="城市天气" heading-id="city-weather-title" :icon="CloudSun">
    <div class="weather-content" :aria-busy="!weather && !failed">
      <div v-if="weather" class="xigua-update">
        <div class="weather-summary">
          <span>{{ weather.label || city.label }} · {{ condition.label }}</span>
          <strong><Icon size="16" aria-hidden="true"><component :is="condition.icon" /></Icon> {{ Math.round(weather.temperature_2m) }}°C</strong>
        </div>
        <a class="weather-credit" href="https://open-meteo.com/">数据来源 Open-Meteo</a>
      </div>
      <p v-else-if="failed" class="weather-credit xigua-update" role="status">{{ city.label }}天气暂不可用</p>
      <p v-else class="weather-credit" role="status">正在读取{{ city.label }}天气</p>
    </div>
  </ModuleCard>
</template>

<script setup>
// Compact city/temperature/condition presentation adapted from kasuie/remio-home (MIT).
// License: /licenses/remio-home.txt
import { computed, onMounted, ref } from "vue";
import { Bolt, Cloud, CloudMoon, CloudRain, CloudSun, Moon, Smog, Snowflake, Sun } from "@vicons/fa";
import { Icon } from "@vicons/utils";
import ModuleCard from "./ModuleCard.vue";

const props = defineProps({ city: { type: Object, required: true } });
const weather = ref(null);
const failed = ref(false);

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
    const response = await fetch("/api/weather", { signal: AbortSignal.timeout(4_000) });
    if (response.ok) {
      const current = await response.json();
      if (valid(current)) return current;
    }
  } catch {
    // Fall through to the direct request.
  }
  const api = new URL("https://api.open-meteo.com/v1/forecast");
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

onMounted(async () => {
  try {
    weather.value = await loadWeather();
  } catch {
    failed.value = true;
  }
});
</script>

<style scoped>
.weather-content { min-height: 2.5rem; }
.weather-summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.35rem 0.65rem; }
strong { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 1.05rem; }
.weather-credit { color: var(--ink-soft); font-size: 0.8rem; }
a.weather-credit { text-decoration: underline; text-underline-offset: 0.16em; }
</style>
