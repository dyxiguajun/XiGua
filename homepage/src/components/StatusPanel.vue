<template>
  <ModuleCard class="status-panel" heading-id="status-title" title="西瓜的设备状态" :icon="Heartbeat">
    <p v-if="failed" class="secondary xigua-update" role="status">暂时无法读取活动状态</p>
    <p v-else-if="!snapshot" class="secondary" role="status">正在读取活动状态</p>
    <TransitionGroup v-else class="device-list" tag="ul" name="xigua-row" appear>
      <li v-for="device in snapshot.devices" :key="device.id || device.name" class="device-row">
        <Icon class="device-icon" size="17" aria-hidden="true"><component :is="deviceIcon(device.name)" /></Icon>
        <div class="device-body">
          <div class="device-heading">
            <div class="device-identity">
              <strong>{{ device.name }}</strong>
              <span v-if="device.status === 'recent' && device.battery !== undefined" class="battery secondary">
                <Icon size="15" aria-hidden="true"><component :is="batteryIcon(device.battery)" /></Icon>
                <span class="visually-hidden">电量</span>
                {{ device.battery }}%
                <Icon v-if="device.charging" size="10" aria-hidden="true"><Bolt /></Icon>
                <span v-if="device.charging" class="visually-hidden">充电中</span>
              </span>
            </div>
            <span class="signal" :data-status="device.status">
              <Icon size="12" aria-hidden="true"><component :is="statusIcons[device.status] || QuestionCircle" /></Icon>
              {{ deviceStates[device.status] ?? deviceStates.unknown }}
            </span>
          </div>
          <div v-if="device.status === 'recent'" class="device-meta secondary">
            <span v-if="device.idle || device.activity">{{ device.idle ? "空闲" : device.activity }}</span>
            <span v-if="device.updatedMinutes > 0">{{ device.updatedMinutes }} 分钟前更新</span>
          </div>
          <div v-if="device.media" class="music">
            <span class="music-label"><Icon size="13" aria-hidden="true"><Music /></Icon>{{ musicSummary(device.media) }}</span>
            <progress
              v-if="device.media.durationMs > 0 && device.media.positionMs !== undefined"
              :max="device.media.durationMs"
              :value="Math.min(device.media.positionMs, device.media.durationMs)"
              :aria-label="`《${device.media.title}》的播放进度`"
            />
          </div>
        </div>
      </li>
      <li v-if="!snapshot.devices.length" key="empty" class="secondary">暂无活动上报</li>
    </TransitionGroup>

    <h3>服务状态</h3>
    <ul v-if="snapshot || networkStatus" class="service-list xigua-update">
      <li v-for="service in snapshot?.services ?? []" :key="service.name" class="service-row">
        <span class="service-name">{{ service.name }}</span>
        <ProbeStrip v-if="service.history24h?.length" v-model:active-strip="activeProbe"
          :buckets="service.history24h" :name="service.name" />
        <span v-else class="history-label">暂无探测记录</span>
        <span class="signal" :data-status="service.status">
          <Icon size="12" aria-hidden="true"><component :is="statusIcons[service.status] || QuestionCircle" /></Icon>
          {{ serviceStates[service.status] ?? serviceStates.unknown }}
        </span>
      </li>
      <li v-if="networkStatus" class="service-row network-row">
        <span class="service-name">XiGua Network</span>
        <span class="history-label network-readings">
          <span v-if="networkStatus.cpuPct !== undefined">CPU {{ networkStatus.cpuPct }}%</span>
          <span v-if="networkStatus.memoryPct !== undefined">内存 {{ networkStatus.memoryPct }}%</span>
          <span v-if="networkStatus.uptimeSeconds !== undefined">NAS 运行 {{ formatUptime(networkStatus.uptimeSeconds) }}</span>
          <time v-if="networkStatus.checkedAt" :datetime="networkStatus.checkedAt" :title="localTime(networkStatus.checkedAt)">
            检查于 {{ statusTime.format(new Date(networkStatus.checkedAt)) }}
          </time>
        </span>
        <span class="signal" :data-status="networkStatus.status">
          <Icon size="12" aria-hidden="true"><component :is="statusIcons[networkStatus.status] || QuestionCircle" /></Icon>
          {{ serviceStates[networkStatus.status] }}
        </span>
      </li>
    </ul>
    <p v-if="!snapshot" class="secondary" role="status">{{ failed ? "暂时无法读取其他服务状态" : "正在读取服务状态" }}</p>

    <ConsoleLinks v-if="isAdmin && adminSnapshot" :user="user" />

    <details v-if="isAdmin && adminSnapshot" class="admin-details">
      <summary>管理员详情</summary>
      <ul class="admin-results">
        <li v-for="service in adminSnapshot.services" :key="service.name">
          <strong>{{ service.name }}</strong>
          <span>{{ serviceStates[service.status] }}{{ service.durationMs !== undefined ? ` · ${service.durationMs} ms` : "" }}</span>
          <time v-if="service.checkedAt" :datetime="service.checkedAt">{{ localTime(service.checkedAt) }}</time>
          <span v-if="service.httpStatus">HTTP {{ service.httpStatus }}</span>
          <span v-if="service.error">{{ service.error }}</span>
          <div v-if="service.history?.filter((check) => check.durationMs != null).length >= 2" class="latency">
            <span class="history-label">响应时间</span>
            <Sparkline
              :data="service.history"
              :name-key="checkLabel"
              :data-key="latencyValue"
              :value-formatter="formatLatency"
              :height="26"
              color="var(--ink-soft)"
              curve="linear"
              :title="`${service.name}响应时间趋势，单位毫秒`"
            ><Tooltip /></Sparkline>
          </div>
        </li>
        <li v-for="device in adminSnapshot.devices" :key="device.id || device.name">
          <strong>{{ device.device || device.name }}</strong>
          <span>{{ deviceSummary(device) }}</span>
          <span v-if="device.updatedAt">最后上报 <time :datetime="device.updatedAt">{{ localTime(device.updatedAt) }}</time></span>
          <p v-if="device.heartbeat" class="device-diagnostic">
            已有 {{ device.heartbeat.ageSeconds }} 秒未上报（离线阈值 {{ device.heartbeat.expiresAfterSeconds }} 秒），
            <time :datetime="device.heartbeat.offlineSince">{{ localTime(device.heartbeat.offlineSince) }}</time> 起判为离线。
            {{ device.lastPauseReason ? "设备最后报告：" + pauseReasons[device.lastPauseReason] + "。" : "NAS 无法从心跳判断设备停止上报的原因。" }}
          </p>
          <span v-else-if="device.lastPauseReason">{{ pauseReasons[device.lastPauseReason] }}</span>
          <span v-if="device.application">前台程序 · {{ device.application }}</span>
          <span v-if="device.windowTitle">{{ device.windowTitle }}</span>
          <span v-if="device.media">{{ musicSummary(device.media) }}</span>
        </li>
      </ul>
    </details>
  </ModuleCard>
  <MonitoringPanel v-if="isAdmin && adminSnapshot" :snapshot="adminSnapshot" />
</template>

<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { useEventListener, useIntervalFn } from "@vueuse/core";

import { Icon } from "@vicons/utils";
import {
  BatteryEmpty, BatteryFull, BatteryHalf, BatteryQuarter, BatteryThreeQuarters, Bolt, CheckCircle,
  Desktop, Heartbeat, Microchip, MinusCircle, MobileAlt, Music, PauseCircle, QuestionCircle, TimesCircle,
} from "@vicons/fa";
import { Sparkline, Tooltip } from "vccs";
import ProbeStrip from "@/components/modules/ProbeStrip.vue";
import ModuleCard from "@/components/modules/ModuleCard.vue";
import MonitoringPanel from "@/components/modules/MonitoringPanel.vue";
import ConsoleLinks from "@/components/ConsoleLinks.vue";

const props = defineProps({ user: Object });
const isAdmin = computed(() => props.user?.role === "admin");
const snapshot = ref(null);
const adminSnapshot = ref(null);
const networkStatus = ref(null);
const failed = ref(false);
const activeProbe = ref();
const serviceStates = { up: "正常", down: "异常", unknown: "状态未知" };
const deviceStates = { recent: "在线", stale: "离线", paused: "已暂停", unknown: "暂无状态" };
const pauseReasons = { memory_pressure: "可用内存不足，采集已暂停", manual: "手动暂停采集" };
const mediaStates = { playing: "正在播放", paused: "已暂停", stopped: "已停止", changing: "切换中" };
const statusIcons = { up: CheckCircle, down: TimesCircle, recent: CheckCircle, stale: MinusCircle, paused: PauseCircle };
const batteryIcons = [BatteryEmpty, BatteryQuarter, BatteryHalf, BatteryThreeQuarters, BatteryFull];
let adminRequest = 0;
let refreshing = false;

function deviceIcon(name) {
  if (/手机|iphone|android/i.test(name)) return MobileAlt;
  return /电脑|mac|desktop|windows/i.test(name) ? Desktop : Microchip;
}

const batteryIcon = (level) => batteryIcons[Math.min(4, Math.floor((level + 12) / 25))];

function deviceSummary(device) {
  if (device.status !== "recent") return deviceStates[device.status] ?? deviceStates.unknown;
  const details = [];
  if (device.idle) details.push("空闲");
  if (device.activity) details.push(device.activity);
  if (device.battery !== undefined) details.push(`${device.battery}%${device.charging ? " · 充电中" : ""}`);
  if (device.updatedMinutes > 0) details.push(`${device.updatedMinutes} 分钟前更新`);
  if (!details.length || device.id) details.push(deviceStates.recent);
  return details.join(" · ");
}

function musicSummary(media) {
  return [mediaStates[media.status], media.title, media.artist, media.album].filter(Boolean).join(" · ");
}

const dateFormat = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "medium" });
const statusTime = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const localTime = (stamp) => dateFormat.format(new Date(stamp));
const checkLabel = (check) => localTime(check.at);
const latencyValue = (check) => check.durationMs ?? null;
const formatLatency = (value) => `${value} ms`;

function formatUptime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours >= 24 ? `${Math.floor(hours / 24)} 天 ${hours % 24} 小时`
    : hours ? `${hours} 小时 ${minutes % 60} 分` : `${minutes} 分钟`;
}

async function refreshNetworkStatus() {
  try {
    const response = await fetch("./api/network-status", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error("Network status is unavailable");
    const value = await response.json();
    const time = typeof value?.checkedAt === "string" ? Date.parse(value.checkedAt) : NaN;
    const age = Date.now() - time;
    const checkedAt = Number.isFinite(time) ? new Date(time).toISOString() : undefined;
    const fresh = age >= -30_000 && age < 180_000;
    if (!fresh || (value.status !== "up" && value.status !== "down")) {
      networkStatus.value = { status: "unknown", checkedAt };
      return;
    }
    const percentage = (value) => Number.isInteger(value) && value >= 0 && value <= 100 ? value : undefined;
    networkStatus.value = {
      status: value.status,
      checkedAt,
      cpuPct: percentage(value.cpuPct),
      memoryPct: percentage(value.memoryPct),
      uptimeSeconds: Number.isSafeInteger(value.uptimeSeconds) && value.uptimeSeconds > 0 ? value.uptimeSeconds : undefined,
    };
  } catch {
    networkStatus.value = { status: "unknown" };
  }
}

async function readStatus(path) {
  const response = await fetch(path, { cache: "no-store", signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("Status is unavailable");
  const value = await response.json();
  if (!Array.isArray(value?.services) || !Array.isArray(value?.devices)) throw new Error("Invalid status response");
  return value;
}

async function refreshAdmin() {
  const request = ++adminRequest;
  if (!isAdmin.value) {
    adminSnapshot.value = null;
    return;
  }
  try {
    const value = await readStatus("./api/status/admin");
    if (request === adminRequest) adminSnapshot.value = value;
  } catch {
    if (request === adminRequest) adminSnapshot.value = null;
  }
}

async function refresh() {
  if (document.hidden || refreshing) return;
  refreshing = true;
  void refreshAdmin();
  const networkRefresh = refreshNetworkStatus();
  try {
    snapshot.value = await readStatus("./api/status");
    failed.value = false;
  } catch {
    snapshot.value = null;
    failed.value = true;
  } finally {
    await networkRefresh;
    refreshing = false;
  }
}

watch(isAdmin, refreshAdmin);
onMounted(refresh);
useEventListener(document, "visibilitychange", refresh);
useIntervalFn(refresh, 30_000);
</script>

<style scoped>
.status-panel {
  --status-up: #444;
  --status-down: #b9534a;
}
:global(.dark .status-panel) {
  --status-up: #e3e3e3;
  --status-down: #e3877e;
}
h3 { display: flex; align-items: baseline; justify-content: space-between; gap: 0.4rem; margin: 0.75rem 0 0.4rem; font-size: 1rem; }
.secondary { margin: 0; color: var(--ink); opacity: 0.82; }
ul { margin: 0; padding: 0; list-style: none; }
.service-list { display: grid; gap: 0.45rem; }
.service-row { display: grid; grid-template-columns: minmax(5.25rem, 1fr) minmax(2rem, 2.75fr) auto; gap: 0.55rem; align-items: center; font-size: 0.9375rem; }
.service-name { overflow-wrap: anywhere; }
.signal { display: inline-flex; align-items: center; gap: 0.3rem; white-space: nowrap; font-size: 0.875rem; }
.signal :deep(.xicon) { color: var(--ink-soft); }
.signal[data-status="up"] :deep(.xicon), .signal[data-status="recent"] :deep(.xicon) { color: var(--status-up); }
.signal[data-status="down"] :deep(.xicon) { color: var(--status-down); }
.history-label { color: var(--ink-soft); font-size: 0.8125rem; font-weight: 400; }
.network-row { align-items: start; }
.network-readings { display: flex; flex-wrap: wrap; gap: 0.2rem 0.55rem; }
.device-list, .admin-results { display: grid; gap: 0.4rem; }
.device-row { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 0.55rem; }
.device-icon { margin-top: 0.1rem; color: var(--ink-soft); }
.device-heading { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 0.65rem; }
.device-identity { display: flex; align-items: center; gap: 0.65rem; }
.device-identity strong { min-width: 0; font-size: 1rem; overflow-wrap: anywhere; }
.device-meta, .music, .admin-results li { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.65rem; overflow-wrap: anywhere; }
.device-meta, .music { margin-top: 0.2rem; font-size: 0.875rem; }
.device-meta:empty { display: none; }
.battery, .music-label { display: inline-flex; align-items: center; gap: 0.35rem; }
.battery { flex: none; font-size: 0.875rem; white-space: nowrap; }
.music-label { min-width: 0; }
.music progress { width: clamp(4.5rem, 28%, 7rem); height: 0.55rem; accent-color: var(--ink-soft); }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.latency { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 0.65rem; width: 100%; }
.device-diagnostic { flex-basis: 100%; margin: 0; color: var(--ink-soft); line-height: 1.5; }
.admin-details { margin-top: 0.75rem; }
summary { cursor: pointer; }
.admin-results { margin-top: 0.55rem; font-size: 0.9375rem; }
</style>
