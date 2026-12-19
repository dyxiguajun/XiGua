<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="project-tour cards"
      aria-labelledby="project-tour-title"
      @keydown="onKeydown"
      @close="onClose"
    >
      <header class="tour-header">
        <h2 id="project-tour-title">项目导览</h2>
        <button class="tour-control xigua-control" type="button" autofocus @click="dialog.close()">关闭</button>
      </header>

      <div ref="viewport" class="tour-viewport">
        <div class="tour-slides">
          <article
            v-for="(project, index) in items"
            :key="project.id"
            class="tour-slide"
            :inert="index !== selected"
            :aria-hidden="index !== selected"
          >
            <p class="eyebrow">{{ project.group }}<template v-if="project.year"> · {{ project.year }}</template></p>
            <h3>{{ project.name }}</h3>
            <p>{{ project.description }}</p>
            <ul v-if="project.tags.length" class="tags" aria-label="项目标签">
              <li v-for="tag in project.tags" :key="tag">{{ tag }}</li>
            </ul>
          </article>
        </div>
      </div>

      <footer class="tour-footer">
        <div class="tour-links">
          <a v-if="current?.demo" class="tour-control tour-primary xigua-control" :href="current.demo" target="_blank" rel="noopener noreferrer">打开体验</a>
          <a v-if="current?.source" class="tour-control xigua-control" :href="current.source" target="_blank" rel="noopener noreferrer">查看源码</a>
          <p v-if="current && !current.demo && !current.source" class="eyebrow">暂无公开链接</p>
        </div>
        <div class="tour-navigation" role="group" aria-label="浏览作品">
          <button class="tour-control xigua-control" type="button" :disabled="selected <= 0" @click="move(-1)">上一个</button>
          <output class="position" aria-live="polite" aria-atomic="true">
            {{ selected + 1 }} / {{ items.length }}<span class="visually-hidden"> · {{ current?.name }}</span>
          </output>
          <button class="tour-control xigua-control" type="button" :disabled="selected >= items.length - 1" @click="move(1)">下一个</button>
        </div>
      </footer>
    </dialog>
  </Teleport>
</template>

<script setup>
// Vue adaptation of the accessible Embla tour in UI Lab f0d6ce9.
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from "vue";
import { usePreferredReducedMotion } from "@vueuse/core";
import EmblaCarousel from "embla-carousel";

const dialog = ref(null);
const viewport = ref(null);
const items = shallowRef([]);
const selected = ref(0);
const current = computed(() => items.value[selected.value]);
const motion = usePreferredReducedMotion();
let carousel;
let returnTo;

function savePosition(trigger) {
  const panes = [];
  for (let el = trigger.parentElement; el && el !== document.body; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth) {
      panes.push({ el, top: el.scrollTop, left: el.scrollLeft });
    }
  }
  return { trigger, x: window.scrollX, y: window.scrollY, panes };
}

async function open(queue, index, trigger) {
  if (returnTo || dialog.value.open || index < 0 || index >= queue.length) return;
  returnTo = savePosition(trigger);
  items.value = [...queue];
  selected.value = index;
  await nextTick();
  dialog.value.showModal();
  carousel = EmblaCarousel(viewport.value, {
    startIndex: index,
    loop: false,
    watchDrag: queue.length > 1,
    breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
  });
  carousel.on("select", (api) => {
    selected.value = api.selectedScrollSnap();
  });
}

function move(direction) {
  if (!carousel) return;
  const jump = motion.value === "reduce";
  if (direction < 0) carousel.scrollPrev(jump);
  else carousel.scrollNext(jump);
}

function onKeydown(event) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  move(event.key === "ArrowLeft" ? -1 : 1);
}

function destroyCarousel() {
  carousel?.destroy();
  carousel = undefined;
}

function onClose() {
  destroyCarousel();
  const position = returnTo;
  returnTo = undefined;
  items.value = [];
  if (!position?.trigger.isConnected) return;
  position.trigger.focus({ preventScroll: true });
  for (const { el, top, left } of position.panes) el.scrollTo({ top, left, behavior: "instant" });
  window.scrollTo({ top: position.y, left: position.x, behavior: "instant" });
}

defineExpose({ open });
onBeforeUnmount(destroyCarousel);
</script>

<style scoped>
:global(html:has(.project-tour[open])) { overflow: hidden; scrollbar-gutter: stable; }

.project-tour {
  width: min(35rem, calc(100% - 1.5rem));
  max-block-size: calc(100dvh - 1.5rem);
  padding: clamp(1.05rem, 4vw, 1.5rem);
  overflow: auto;
  overscroll-behavior: contain;
  border-color: var(--panel-edge);
  background-color: color-mix(in srgb, var(--glass-strong) 96%, light-dark(#ffffff, #101620));
  background-image: var(--panel-lighting);
  box-shadow: var(--panel-shadow);
  color: var(--ink);
}

.project-tour[open] { animation: xigua-appear var(--xigua-motion-panel) var(--xigua-ease-out); }
.project-tour::backdrop { background: light-dark(rgb(14 24 34 / 44%), rgb(4 8 14 / 64%)); }

.tour-header, .tour-footer { display: grid; gap: var(--xigua-gap); }
.tour-header { grid-template-columns: 1fr auto; align-items: center; }
.tour-header h2 { font-size: 1.1rem; }
.tour-viewport { overflow: hidden; }
.tour-slides { display: flex; touch-action: pan-y pinch-zoom; }
.tour-slide { flex: 0 0 100%; min-width: 0; padding-block: 1rem; }
.tour-slide h3 { margin-block: 0.35rem 0.55rem; font-size: clamp(1.2rem, 6vw, 1.6rem); overflow-wrap: anywhere; }
.tour-slide p { line-height: 1.55; }
.eyebrow, .position { color: var(--ink-soft); font-size: 0.88rem; }
.tags { display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0.9rem 0 0; padding: 0; list-style: none; }
.tags li { border-radius: var(--xigua-radius-pill); padding: 0.24rem 0.65rem; background: var(--summary-bg); font-size: 0.8rem; }
.tour-footer { padding-top: 0.85rem; border-top: 1px solid var(--card-border); }
.tour-links {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: stretch;
  gap: 0.5rem;
}
.tour-links:has(> a:nth-child(2)) {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
@media (max-width: 21rem) {
  .tour-links:has(> a:nth-child(2)) { grid-template-columns: minmax(0, 1fr); }
}
.tour-navigation { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 0.5rem; }
.tour-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--xigua-touch-size);
  padding-inline: 0.75rem;
  border: 1px solid var(--control-border);
  background: var(--summary-bg);
  color: inherit;
  font: inherit;
  font-size: 0.88rem;
  cursor: pointer;
  text-decoration: none;
  transition: background-color var(--xigua-motion-fast) var(--xigua-ease-flow);
}
.tour-control:hover:not(:disabled) { background: var(--card-hover-bg); }
.tour-primary { background: var(--highlight-bg); }
.tour-primary:hover:not(:disabled) { background: var(--highlight-hover-bg); }
.tour-control:disabled { opacity: 0.5; cursor: default; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .project-tour[open] { animation: none; } }
</style>
