<template>
  <div class="probe-strip" role="group" :aria-label="name + ' · 最近 24 小时探测'">
    <button v-for="(bucket, index) in buckets" :key="bucket.start" type="button" class="probe"
      :data-status="bucket.failed ? 'down' : bucket.ok ? 'up' : 'unknown'"
      :aria-label="details(bucket)" :tabindex="cursor === index ? 0 : -1"
      @pointerenter="show(bucket, $event.currentTarget)"
      @pointerleave="hideUnlessFocused($event.currentTarget)"
      @focus="cursor = index; show(bucket, $event.currentTarget)" @blur="hide"
      @click="show(bucket, $event.currentTarget)" @keydown="onKey(index, $event)" />
  </div>
  <Teleport to="body">
    <div v-if="hovered && activeStrip === name" ref="popup" class="probe-tip" aria-hidden="true"
      :style="{ left: coordinates.x + 'px', top: coordinates.y + 'px' }">
      <strong>{{ name }}</strong><span>{{ details(hovered) }}</span>
    </div>
  </Teleport>
</template>

<script setup>
import { nextTick, ref } from "vue";
import { useEventListener } from "@vueuse/core";

const props = defineProps({ name: { type: String, required: true }, buckets: { type: Array, required: true } });
const activeStrip = defineModel("activeStrip", { type: String });
const cursor = ref(23);
const hovered = ref(null);
const popup = ref(null);
const coordinates = ref({ x: -999, y: -999 });
const format = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
function details(bucket) {
  const range = format.formatRange(new Date(bucket.start), new Date(bucket.end));
  return range + " · " + (bucket.ok || bucket.failed ? bucket.ok + " 次正常，" + bucket.failed + " 次异常" : "无探测记录");
}
async function show(bucket, button) {
  activeStrip.value = props.name;
  hovered.value = bucket;
  await nextTick();
  if (!popup.value || hovered.value !== bucket) return;
  const trigger = button.getBoundingClientRect();
  const { width, height } = popup.value.getBoundingClientRect();
  const x = Math.max(8, Math.min(window.innerWidth - width - 8, trigger.left + (trigger.width - width) / 2));
  const y = trigger.top >= height + 14 ? trigger.top - height - 7 :
    Math.max(8, Math.min(window.innerHeight - height - 8, trigger.bottom + 7));
  coordinates.value = { x, y };
}
function hide() {
  hovered.value = null;
  if (activeStrip.value === props.name) activeStrip.value = undefined;
}
function hideUnlessFocused(button) { if (!button.matches(":focus-visible")) hide(); }
function onKey(index, event) {
  const buttons = event.currentTarget.parentElement.children;
  const keys = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: buttons.length - 1 };
  if (event.key === "Escape") { hide(); return; }
  if (!Object.hasOwn(keys, event.key)) return;
  event.preventDefault();
  buttons[Math.min(buttons.length - 1, Math.max(0, keys[event.key]))]?.focus();
}
useEventListener(window, "resize", hide);
useEventListener(window, "scroll", hide, { capture: true, passive: true });
</script>

<style scoped>
.probe-strip { display:grid; grid-template-columns:repeat(24,minmax(0,1fr)); gap:2px; min-width:0; }
.probe {
  height:1.5rem; min-width:0; padding:0; border:0 solid transparent; border-block-width:.36rem;
  border-radius:2px; cursor:help;
  background: color-mix(in srgb, var(--ink), transparent 73%);
}
.probe[data-status="up"] { background: color-mix(in srgb, var(--ink), transparent 12%); }
.probe[data-status="down"] { background: repeating-linear-gradient(135deg, transparent 0 2px, var(--ink-soft) 2px 3px);
  box-shadow: inset 0 0 0 1px var(--ink-soft); }
.probe, .probe[data-status] { background-clip: padding-box; }
.probe:is(:hover,:focus-visible) { opacity:1; outline:1px solid var(--ink); outline-offset:1px; }
.probe-tip {
  position:fixed; z-index:50; pointer-events:none; display:grid; gap:.15rem;
  max-width:min(18rem,calc(100vw - 16px)); padding:.42rem .6rem; border:1px solid var(--card-border);
  background:var(--glass-fallback, var(--glass-strong)); color:var(--ink); border-radius:.55rem;
  box-shadow:var(--card-shadow); font-size:.82rem; line-height:1.3;
}
</style>
