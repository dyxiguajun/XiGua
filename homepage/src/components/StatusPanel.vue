<template>
  <section class="status-panel cards" aria-labelledby="status-title">
    <h2 id="status-title">西瓜在干嘛</h2>
    <p v-if="failed" class="secondary" role="status">暂时无法读取活动状态</p>
    <p v-else-if="!snapshot" class="secondary" role="status">正在读取活动状态</p>
    <ul v-else-if="snapshot.devices.length" class="device-list">
      <li v-for="device in snapshot.devices" :key="device.id || device.name">
        <span>{{ device.name }}</span>
        <span class="secondary">{{ deviceSummary(device) }}</span>
        <span v-if="device.media" class="music">
          {{ musicSummary(device.media) }}
          <progress
            v-if="device.media.durationMs > 0 && device.media.positionMs !== undefined"
            :max="device.media.durationMs"
            :value="Math.min(device.media.positionMs, device.media.durationMs)"
            :aria-label="`《${device.media.title}》的播放进度`"
          />
        </span>
      </li>
    </ul>
    <p v-else class="secondary">暂无活动上报</p>

    <h3>服务状态</h3>
    <ul v-if="snapshot" class="service-list">
      <li v-for="service in snapshot.services" :key="service.name">
        <span>{{ service.name }}</span>
        <span class="signal" :data-status="service.status">{{ serviceStates[service.status] }}</span>
      </li>
    </ul>
    <p v-else class="secondary" role="status">{{ failed ? "暂时无法读取状态" : "正在读取状态" }}</p>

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
        </li>
        <li v-for="device in adminSnapshot.devices" :key="device.id || device.name">
          <strong>{{ device.device || device.name }}</strong>
          <span>{{ deviceSummary(device) }}</span>
          <time v-if="device.updatedAt" :datetime="device.updatedAt">{{ localTime(device.updatedAt) }}</time>
          <span v-if="device.application">{{ device.application }}</span>
          <span v-if="device.windowTitle">{{ device.windowTitle }}</span>
          <span v-if="device.media">{{ musicSummary(device.media) }}</span>
        </li>
      </ul>
    </details>
  </section>
</template>

<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { useEventListener, useIntervalFn } from "@vueuse/core";

import ConsoleLinks from "@/components/ConsoleLinks.vue";

const props = defineProps({ user: Object });
const isAdmin = computed(() => props.user?.role === "admin");
const snapshot = ref(null);
const adminSnapshot = ref(null);
const failed = ref(false);
const serviceStates = { up: "正常", down: "异常", unknown: "状态未知" };
const deviceStates = { recent: "在线", stale: "离线", paused: "已暂停", unknown: "暂无状态" };
const mediaStates = { playing: "正在播放", paused: "已暂停", stopped: "已停止", changing: "切换中" };
let adminRequest = 0;
let refreshing = false;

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
const localTime = (stamp) => dateFormat.format(new Date(stamp));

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
  try {
    snapshot.value = await readStatus("./api/status");
    failed.value = false;
  } catch {
    snapshot.value = null;
    failed.value = true;
  } finally {
    refreshing = false;
  }
}

watch(isAdmin, refreshAdmin);
onMounted(refresh);
useEventListener(document, "visibilitychange", refresh);
useIntervalFn(refresh, 30_000);
</script>

<style scoped>
.status-panel { margin-top: 0.9rem; padding: 0.9rem 1rem; }
h2 { margin: 0 0 0.6rem; font-size: 1rem; }
h3 { margin: 0.75rem 0 0.35rem; font-size: 0.93rem; }
.secondary { margin: 0; color: var(--ink); opacity: 0.82; }
ul { margin: 0; padding: 0; list-style: none; }
.service-list { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; }
.service-list li { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: baseline; }
.signal { font-size: 0.88rem; }
.signal::before { display: inline-block; width: 0.45rem; height: 0.45rem; margin-inline-end: 0.25rem; border-radius: 50%; background: currentColor; content: ""; vertical-align: 0.08em; }
.signal[data-status="up"]::before { background: #559775; }
.signal[data-status="down"]::before { background: #c66b64; }
.signal[data-status="unknown"]::before { opacity: 0.5; }
.device-list, .admin-results { display: grid; gap: 0.4rem; }
.device-list li, .admin-results li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.25rem 0.6rem; overflow-wrap: anywhere; }
.music { display: flex; align-items: center; flex-wrap: wrap; gap: 0.35rem 0.6rem; width: 100%; font-size: 0.88rem; }
.music progress { width: 5.5rem; height: 0.6rem; }
.admin-details { margin-top: 0.75rem; }
summary { cursor: pointer; }
.admin-results { margin-top: 0.55rem; font-size: 0.88rem; }
</style>
