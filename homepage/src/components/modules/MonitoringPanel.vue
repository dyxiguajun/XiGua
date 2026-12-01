<template>
  <ModuleCard title="实时监控" heading-id="monitoring-title" :icon="ChartLine">
    <div class="monitor-options" role="group" aria-label="附加卡片">
      <label v-for="card in cards" :key="card.key" class="xigua-control">
        <input v-model="enabled[card.key]" type="checkbox" />
        {{ card.title }}
      </label>
    </div>
  </ModuleCard>

  <ModuleCard
    v-for="card in visible"
    :key="card.key"
    :title="card.title"
    :heading-id="'monitor-' + card.key"
    :icon="card.icon"
    class="monitor-card"
  >
    <template v-if="card.detail" #action><span class="caption">{{ card.detail }}</span></template>
    <ul class="readings" :aria-label="card.title + '最近采样'">
      <li v-for="series in card.series" :key="series.key">
        <span class="reading-label"><i :class="'series-' + series.color" aria-hidden="true" />{{ series.label }}</span>
        <strong>{{ readLatest(card, series.key) }}</strong>
      </li>
    </ul>
    <LineChart
      v-if="card.rows.length"
      :data="card.rows"
      :height="142"
      :title="card.title + '趋势'"
      :is-animation-active="false"
      :margin="{ top: 9, right: 12, bottom: 0, left: 0 }"
      class="monitor-chart"
    >
      <CartesianGrid :vertical="false" stroke-dasharray="3 4" stroke="var(--chart-grid)" />
      <XAxis
        data-key="time"
        type="number"
        :domain="['dataMin', 'dataMax']"
        :tick-count="4"
        :tick-formatter="formatTime"
        :tick-margin="5"
      />
      <YAxis :domain="card.domain" :width="48" :tick-count="3" :tick-formatter="card.format" />
      <Tooltip :formatter="card.format" :label-formatter="formatTime" :cursor="false" />
      <Line
        v-for="series in card.series"
        :key="series.key"
        :data-key="series.key"
        :name="series.label"
        :stroke="'var(--chart-' + series.color + ')'"
        :stroke-width="2"
        :dot="card.rows.length <= 2"
        :is-animation-active="false"
        type="linear"
      />
    </LineChart>
    <p v-else class="caption">{{ card.empty }}</p>
  </ModuleCard>
</template>

<script setup>
import { computed } from "vue";
import { useStorage } from "@vueuse/core";
import { ChartLine, Microchip, NetworkWired, Stopwatch } from "@vicons/fa";
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "vccs";
import ModuleCard from "./ModuleCard.vue";
import { latencyRows, monitoringRows } from "@/monitoring.js";

const props = defineProps({ snapshot: { type: Object, required: true } });
const enabled = useStorage("xigua-admin-monitor-cards", { computer: true, network: true, latency: true }, undefined, { mergeDefaults: true });
const timeFormat = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const formatTime = time => typeof time === "number" && Number.isFinite(time) ? timeFormat.format(time) : "";
const percent = value => Math.round(value) + "%";
const duration = value => Math.round(value) + " ms";
const rate = value => {
  if (value >= 1024 * 1024) return (value / (1024 * 1024)).toFixed(1) + " MiB/s";
  if (value >= 1024) return (value / 1024).toFixed(1) + " KiB/s";
  return Math.round(value) + " B/s";
};

const cards = computed(() => {
  const devices = props.snapshot.devices?.filter(device => device.usageHistory?.length) ?? [];
  const device = [...devices].sort((left, right) =>
    Date.parse(right.usageHistory.at(-1).at) - Date.parse(left.usageHistory.at(-1).at),
  )[0];
  const network = props.snapshot.monitoring?.network;

  return [
    {
      key: "computer", title: "电脑占用", icon: Microchip, detail: device?.name,
      rows: monitoringRows(device?.usageHistory, ["cpuPct", "memoryPct"]),
      series: [{ key: "cpuPct", label: "CPU", color: "primary" }, { key: "memoryPct", label: "内存", color: "secondary" }],
      format: percent, domain: [0, 100], empty: "等待 Windows 客户端上报 CPU 和内存采样。",
    },
    {
      key: "network", title: "服务器网络", icon: NetworkWired, detail: network?.interface,
      rows: monitoringRows(network?.history, ["rxBps", "txBps"]),
      series: [{ key: "rxBps", label: "接收", color: "primary" }, { key: "txBps", label: "发送", color: "secondary" }],
      format: rate, domain: [0, "auto"], empty: "暂无服务器网卡流量采样。",
    },
    {
      key: "latency", title: "服务器延迟", icon: Stopwatch, detail: "Gatus HTTP 探测",
      rows: latencyRows(props.snapshot.services),
      series: [{ key: "origin", label: "内网源站", color: "primary" }, { key: "home", label: "公网主页", color: "secondary" }],
      format: duration, domain: [0, "auto"], empty: "暂无成功的响应时间采样。",
    },
  ];
});
const visible = computed(() => cards.value.filter(card => enabled.value[card.key]));

function readLatest(card, key) {
  const latest = card.rows.findLast(row => Number.isFinite(row[key]));
  return latest ? card.format(latest[key]) : "—";
}
</script>

<style scoped>
.monitor-options, .readings { display: flex; flex-wrap: wrap; gap: 0.45rem; }
.monitor-options label {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding-inline: 0.65rem;
  border: 1px solid var(--card-border);
  background: var(--summary-bg);
  cursor: pointer;
  font-size: 0.875rem;
}
.monitor-options label:focus-within { outline: 2px solid var(--xigua-focus-ring); outline-offset: 2px; }
.monitor-options input { accent-color: var(--ink-soft); }

.monitor-card {
  --chart-primary: #177660;
  --chart-secondary: #845416;
  --chart-grid: color-mix(in srgb, var(--ink) 18%, transparent);
  --vccs-text-color: var(--ink-soft);
}
:global(.dark .monitor-card) { --chart-primary: #7de0c2; --chart-secondary: #ffc781; }
.caption { color: var(--ink-soft); font-size: 0.82rem; }
.readings { list-style: none; margin: 0 0 0.35rem; padding: 0; }
.readings li {
  flex: 1 1 8rem;
  display: grid;
  min-width: 0;
  gap: 0.15rem;
  padding: 0.45rem 0.65rem;
  border-radius: var(--xigua-control-radius);
  background: var(--summary-bg);
  font-variant-numeric: tabular-nums;
}
.reading-label { display: inline-flex; align-items: center; gap: 0.4rem; color: var(--ink-soft); font-size: 0.82rem; }
.reading-label i { inline-size: 0.5rem; block-size: 0.5rem; border-radius: 50%; }
.series-primary { background: var(--chart-primary); }
.series-secondary { background: var(--chart-secondary); }
.readings strong { font-size: 1rem; }
.monitor-chart { min-width: 0; width: 100%; }
</style>
