<template>
  <div class="engine-settings">
    <ol ref="list" class="engine-list" aria-label="搜索引擎排序" data-settings-row-transitions
      @pointermove="trackDrag" @pointerup="finishDrag($event, true)"
      @pointercancel="finishDrag($event)" @lostpointercapture="finishDrag($event)">
      <TransitionGroup name="settings-row-slide" move-class="engine-row-move">
        <li v-for="engine in rows" :key="engine.id" class="engine-row" :data-engine-id="engine.id"
          :data-dragging="liftedId === engine.id || undefined">
          <MotionRow class="engine-row-motion">
            <div class="engine-row-surface">
              <div class="engine-row-controls">
                <button class="engine-grip" type="button" :aria-label="`调整 ${engine.label} 的顺序`"
                  aria-keyshortcuts="ArrowUp ArrowDown" @pointerdown="startDrag($event, engine.id)"
                  @keydown="moveWithKeyboard($event, engine.id)">
                  <Icon size="16" aria-hidden="true"><GripVertical /></Icon>
                </button>
                <button class="engine-edit" type="button" :aria-label="`编辑 ${engine.label}`"
                  :aria-expanded="editing === engine.id" :aria-controls="editing === engine.id ? `engine-edit-${engine.id}` : undefined"
                  @click="toggleEditor(engine.id)">
                  <SearchEngineIcon :engine="engine" />
                  <span>{{ engine.label }}</span>
                </button>
                <SwitchRoot class="engine-switch" :model-value="enabled.has(engine.id)"
                  :disabled="enabled.has(engine.id) && enabled.size === 1"
                  :aria-label="`启用 ${engine.label}`" @update:model-value="toggle(engine.id)">
                  <span class="engine-switch-track"><SwitchThumb class="engine-switch-thumb" /></span>
                </SwitchRoot>
              </div>
              <Transition name="engine-editor-transition" @after-enter="focusEditor"
                @before-enter="element => element.inert = false" @before-leave="element => element.inert = true">
                <EngineSiteForm v-if="editing === engine.id" :id="`engine-edit-${engine.id}`" :engine="engine"
                  @cancel="finishEditor(engine.id)" @save="finishEditor(engine.id, $event)" />
              </Transition>
            </div>
          </MotionRow>
        </li>
      </TransitionGroup>
    </ol>
    <p class="engine-announcement" role="status">{{ announcement }}</p>

    <MotionRow>
      <button class="add-site" type="button" ref="addButton"
        :aria-expanded="editing === 'add'" :aria-controls="editing === 'add' ? 'engine-add-form' : undefined" @click="toggleEditor('add')">
        <Icon size="14" aria-hidden="true"><Plus /></Icon>
        添加站点
      </button>
    </MotionRow>
    <Transition name="engine-editor-transition" @after-enter="focusEditor"
      @before-enter="element => element.inert = false" @before-leave="element => element.inert = true">
      <EngineSiteForm v-if="editing === 'add'" id="engine-add-form"
        @cancel="finishEditor('add')" @save="finishEditor('add', $event)" />
    </Transition>
  </div>
</template>

<script setup>
import MotionRow from "@/components/SettingsMotionRow.vue";
import { computed, nextTick, onBeforeUnmount, ref } from "vue";
import { GripVertical, Plus } from "@vicons/fa";
import { Icon } from "@vicons/utils";
import { SwitchRoot, SwitchThumb } from "reka-ui";
import EngineSiteForm from "@/components/EngineSiteForm.vue";
import SearchEngineIcon from "@/components/SearchEngineIcon.vue";
import { moveEngineTo, useSearchEngines } from "@/searchEngines.js";

const { ordered, providers, reorder, toggle } = useSearchEngines();
const list = ref(null);
const liftedId = ref(null);
const preview = ref(null);
const announcement = ref("");
const editing = ref(null);
const addButton = ref(null);
const enabled = computed(() => new Set(providers.value.map(engine => engine.id)));
const rows = computed(() => preview.value
  ? moveEngineTo(ordered.value, preview.value.id, preview.value.index)
  : ordered.value);
let gesture;
let scrollFrame;

function startDrag(event, id) {
  if (gesture || !event.isPrimary || event.button !== 0) return;
  event.currentTarget.focus({ preventScroll: true });
  const scrollPane = list.value.closest(".settings-content");
  gesture = { id, pointerId: event.pointerId, startY: event.clientY, y: event.clientY, scrollPane };
  list.value.setPointerCapture(event.pointerId);
  liftedId.value = id;
}

function updateDestination() {
  const top = list.value.getBoundingClientRect().top;
  let index = 0;
  for (const row of list.value.children) {
    if (row.dataset.engineId !== gesture.id && gesture.y >= top + row.offsetTop + row.offsetHeight / 2) index++;
  }
  if (index !== preview.value?.index) preview.value = { id: gesture.id, index };
}

function scrollDuringDrag() {
  scrollFrame = undefined;
  const pane = gesture?.scrollPane;
  if (!pane || !preview.value) return;
  const { top, bottom, height } = pane.getBoundingClientRect();
  const edge = Math.min(34, height / 4);
  const distance = gesture.y < top + edge ? gesture.y - top - edge : Math.max(0, gesture.y - bottom + edge);
  if (!distance) return;
  const before = pane.scrollTop;
  pane.scrollTop += Math.sign(distance) * Math.min(15, Math.max(1, Math.abs(distance) * 0.35));
  if (pane.scrollTop === before) return;
  updateDestination();
  scrollFrame = requestAnimationFrame(scrollDuringDrag);
}

function trackDrag(event) {
  if (gesture?.pointerId !== event.pointerId) return;
  gesture.y = event.clientY;
  if (!preview.value && Math.abs(gesture.y - gesture.startY) < 5) return;
  updateDestination();
  if (scrollFrame === undefined) scrollFrame = requestAnimationFrame(scrollDuringDrag);
}

function finishDrag(event, commit = false) {
  if (gesture?.pointerId !== event.pointerId) return;
  const pending = preview.value;
  gesture = undefined;
  liftedId.value = null;
  preview.value = null;
  cancelAnimationFrame(scrollFrame);
  scrollFrame = undefined;
  if (commit && pending) reorderAndAnnounce(pending.id, pending.index);
}

function reorderAndAnnounce(id, index) {
  const previous = ordered.value;
  reorder(id, index);
  if (ordered.value === previous) return;
  announcement.value = `${ordered.value[index].label}已移到第 ${index + 1} 位`;
}

async function moveWithKeyboard(event, id) {
  if (gesture || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
  event.preventDefault();
  const index = ordered.value.findIndex(engine => engine.id === id);
  reorderAndAnnounce(id, index + (event.key === "ArrowUp" ? -1 : 1));
  await nextTick();
  list.value?.querySelector(`[data-engine-id="${CSS.escape(id)}"] .engine-grip`)?.focus();
}

onBeforeUnmount(() => cancelAnimationFrame(scrollFrame));

function toggleEditor(id) {
  editing.value = editing.value === id ? null : id;
}

function focusEditor(element) {
  const input = element.querySelector("input");
  const pane = element.closest(".settings-content");
  if (!input || !pane) return;
  input.focus({ preventScroll: true });
  const bounds = input.getBoundingClientRect();
  const viewport = pane.getBoundingClientRect();
  if (bounds.bottom > viewport.bottom) pane.scrollTop += bounds.bottom - viewport.bottom + 12;
  else if (bounds.top < viewport.top) pane.scrollTop -= viewport.top - bounds.top + 12;
}

async function finishEditor(id, saved) {
  if (editing.value !== id) return;
  editing.value = null;
  if (saved) announcement.value = `已保存 ${saved.label}`;
  await nextTick();
  const target = saved?.id ?? (id === "add" ? null : id);
  const trigger = target ? list.value?.querySelector(`[data-engine-id="${CSS.escape(target)}"] .engine-edit`) : addButton.value;
  trigger?.focus({ preventScroll: true });
}
</script>

<style scoped>
.engine-settings { --engine-icon-size: 1rem; }

.engine-list {
  position: relative;
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.engine-row {
  --engine-layer-delay: var(--xigua-motion-fast);
  --engine-move-duration: 0s;
  position: relative;
  z-index: 0;
  transition: transform var(--engine-move-duration) var(--xigua-ease-flow),
    z-index 0s var(--engine-layer-delay);
}

.engine-row-surface {
  border-radius: 0.65rem;
  background-color: transparent;
  box-shadow: 0 8px 18px -5px transparent, inset 0 0 0 1px transparent;
  scale: 1;
  transition: scale var(--xigua-motion-fast) var(--xigua-ease-out),
    box-shadow var(--xigua-motion-fast) var(--xigua-ease-out),
    background-color var(--xigua-motion-fast) var(--xigua-ease-out);
}

.engine-row[data-dragging] {
  --engine-layer-delay: 0s;
  z-index: 1;
}

.engine-row[data-dragging] .engine-row-surface {
  background-color: var(--glass-fallback);
  box-shadow: 0 8px 18px -5px rgb(0 0 0 / 34%), inset 0 0 0 1px var(--control-border);
  scale: 1.025;
}

.engine-row-controls {
  display: grid;
  grid-template-columns: 2.75rem minmax(0, 1fr) 2.75rem;
  align-items: center;
  gap: 0.5rem;
  min-height: 3rem;
  padding-inline-end: 0.2rem;
}

.engine-row-motion {
  border-bottom: 1px solid var(--control-border);
  border-radius: 0.25rem;
}

.engine-row:last-child .engine-row-motion { border-bottom-color: transparent; }
.engine-row-move { --engine-move-duration: var(--xigua-motion-fast); }

.engine-edit {
  display: grid;
  grid-template-columns: var(--engine-icon-size) minmax(0, 1fr);
  align-items: center;
  gap: 0.5rem;
  min-height: var(--xigua-touch-size);
  padding: 0;
  border: 0;
  border-radius: 0.55rem;
  background: transparent;
  color: inherit;
  text-align: start;
  font-size: 0.875rem;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.engine-edit:is(:hover, [aria-expanded="true"]) { background: var(--highlight-hover-bg); }

.engine-grip, .engine-switch {
  display: grid;
  place-items: center;
  min-width: 2.75rem;
  min-height: 2.75rem;
  padding: 0;
  border: 0;
  border-radius: 0.55rem;
  background: transparent;
  color: inherit;
}

.engine-grip {
  color: var(--ink-soft);
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.engine-row[data-dragging] .engine-grip { cursor: grabbing; }
.engine-grip:hover { background: var(--highlight-hover-bg); }
.engine-switch { cursor: pointer; }
.engine-switch:disabled { cursor: default; opacity: 0.55; }

.engine-switch-track {
  position: relative;
  width: 2.4rem;
  height: 1.4rem;
  border: 1px solid var(--control-border);
  border-radius: var(--xigua-radius-pill);
  background: var(--summary-bg);
  transition: background-color var(--xigua-motion-fast) var(--xigua-ease-flow);
}

.engine-switch[data-state="checked"] .engine-switch-track {
  background: var(--liquid-switch, var(--focus-ring));
}

.engine-switch-thumb {
  position: absolute;
  top: 0.13rem;
  left: 0.13rem;
  display: block;
  width: 1rem;
  height: 1rem;
  border: 1px solid rgb(0 0 0 / 12%);
  border-radius: 50%;
  background: #f7f8fb;
  transition: transform var(--xigua-motion-fast) var(--xigua-ease-flow);
}

.engine-switch-thumb[data-state="checked"] { transform: translateX(1rem); }

.engine-grip:focus-visible, .engine-edit:focus-visible, .engine-switch:focus-visible, .add-site:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -1px;
}

.add-site {
  min-height: var(--xigua-touch-size);
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--control-border);
  border-radius: var(--xigua-control-radius);
  background: var(--summary-bg);
  color: inherit;
  font: inherit;
}

.add-site {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  width: 100%;
  margin-top: 0.7rem;
}

.add-site:hover { background: var(--highlight-hover-bg); }

.engine-announcement {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
