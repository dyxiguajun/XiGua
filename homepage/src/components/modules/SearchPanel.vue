<template>
  <FocusScope as-child :loop="active" :trapped="active && !menu" @mount-auto-focus.prevent @unmount-auto-focus.prevent>
  <div class="search-surface" :class="{ raised: active }" @click="activate" @keydown.esc="onEscape">
    <form
      class="home-search"
      :action="provider.action"
      method="get"
      role="search"
      aria-label="主页搜索"
      @submit="submit"
    >
      <DropdownMenuRoot v-model:open="menu" :modal="false" @update:open="value => value && activate()">
        <DropdownMenuTrigger as-child><button class="xigua-control provider-trigger" type="button" :aria-label="`搜索引擎：${provider.label}`"><img :src="provider.icon" alt=""></button></DropdownMenuTrigger>
        <DropdownMenuPortal><DropdownMenuContent class="engine-menu" align="start" update-position-strategy="always" :side-offset="10" :collision-padding="10" aria-label="搜索引擎">
          <DropdownMenuRadioGroup v-model="selected" class="engine-grid"><DropdownMenuRadioItem v-for="engine in enabled" :key="engine.id" :value="engine.id" class="engine-option" :aria-label="engine.label" :title="engine.label" :text-value="engine.label">
            <img :src="engine.icon" alt=""><span class="engine-tip" aria-hidden="true">{{engine.label}}</span><DropdownMenuItemIndicator class="selected-dot" />
          </DropdownMenuRadioItem></DropdownMenuRadioGroup>
        </DropdownMenuContent></DropdownMenuPortal>
      </DropdownMenuRoot>
      <input
        ref="field"
        @focus="onFocus"
        role="combobox" aria-autocomplete="list" aria-controls="bing-options"
        :aria-expanded="!!options.length" :aria-activedescendant="cursor < 0 ? undefined : `bing-opt-${cursor}`"
        @compositionstart="composing=true" @compositionend="composing=false"
        @keydown="navigate"
        v-model.trim="query"
        class="xigua-control search-field"
        :name="provider.parameter"
        :placeholder="provider.placeholder ?? '输入关键词…'"
        type="search"
        aria-label="搜索关键词"
        aria-keyshortcuts="/"
        autocomplete="off"
        enterkeyhint="search"
        required
      />
      <button class="xigua-control search-submit" type="submit" :disabled="!query">
        <Icon size="15" aria-hidden="true"><Search /></Icon>
        搜索
      </button>
    <button v-if="active" type="button" class="glass-close" aria-label="关闭搜索" @click.stop="close">×</button>
    </form>
    <div v-if="active && provider.id==='bing' && !menu" class="suggestions" v-show="options.length || !onlineSuggestions">
      <button v-if="!onlineSuggestions" type="button" class="opt-in" @click="onlineSuggestions=true;field.focus()">启用必应联想 · 输入时会向 Bing 发送关键词</button>
      <ul v-else id="bing-options" role="listbox" aria-label="必应联想"><li v-for="(word,i) in options" :key="word" role="option" :id="`bing-opt-${i}`" :aria-selected="cursor===i" @pointerdown.prevent @click.stop="choose(word)">{{word}}</li></ul>
    </div>
  </div>
  </FocusScope>
</template>

<script setup>
// Web provider URLs adapted from Dashy (MIT). See /licenses/dashy.txt.
import { nextTick, ref, watch } from "vue";
import { useEventListener } from "@vueuse/core";
import { Search } from "@vicons/fa";
import { Icon } from "@vicons/utils";

import { FocusScope, DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuItemIndicator } from 'reka-ui';
import { useEngines } from '@/searchEngines.js';
const emit = defineEmits(['project-search']);
const {enabled,provider,selected,onlineSuggestions}=useEngines();
const query = ref("");
const field = ref(null);
const composing = ref(false);
const options = ref([]);
const cursor = ref(-1);

const active = defineModel('active', { type: Boolean, default: false });
const menu = ref(false);
watch([query, active, onlineSuggestions, composing, menu, () => provider.value.id], ([text, opened, enabled, ime, picking, id], _, cleanup) => {
  options.value = [];
  cursor.value = -1;
  if (!opened || !enabled || ime || picking || id !== 'bing' || !text || text.length > 64) return;
  const controller = new AbortController();
  const timer = setTimeout(async () => {
    try {
      const encoded=encodeURIComponent(text).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16));
      const response=await fetch('./api/search/suggest', {method:'POST', cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', signal:controller.signal, headers:{'X-Xigua-Suggest':encoded}});
      if (!response.ok) return;
      const data=await response.json();
      if (!controller.signal.aborted) options.value=[...new Set((data.AS?.Results ?? []).flatMap(group => group.Suggests ?? []).map(item=>item.Txt).filter(word=>typeof word==='string' && word.length<=150))].slice(0,6);
    } catch { /* Enter still submits the original query. */ }
  },280);
  cleanup(() => { clearTimeout(timer); controller.abort(); });
}, {flush:'sync'});
async function choose(word) {
  query.value = word;
  options.value = [];
  await nextTick();
  field.value.form.requestSubmit();
}
function navigate(event) {
  if (event.isComposing || composing.value || event.keyCode === 229 || !options.value.length) return;
  if (event.key === 'Escape') {event.stopPropagation();event.preventDefault();options.value=[];cursor.value=-1;}
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    cursor.value = (cursor.value + (event.key==='ArrowDown' ? 1 : cursor.value<0 ? 0 : -1) + options.value.length) % options.value.length;
  }
  if (event.key === 'Enter' && cursor.value>=0) {event.preventDefault();choose(options.value[cursor.value]);}
}
let restoring = false;
let returnTo = null;
function activate() {
  if (active.value || restoring) return;
  returnTo = document.activeElement;
  active.value = true;
}
function onFocus() { if (!restoring) activate(); }
async function close() {
  if (!active.value) return;
  restoring = true;
  menu.value = false;
  active.value = false;
  await nextTick();
  const target = returnTo?.isConnected && returnTo !== document.body ? returnTo : field.value;
  target?.focus({ preventScroll: true });
  restoring = false;
}
function onEscape(event) {
  if (!menu.value && active.value) { event.stopPropagation(); close(); }
}
defineExpose({ close });
useEventListener("keydown", (event) => {
  if (event.key !== "/" || event.defaultPrevented || event.isComposing
    || event.ctrlKey || event.metaKey || event.altKey || document.querySelector("dialog[open]")
    || event.target.closest?.("input, textarea, select, button, [contenteditable]")) return;

  event.preventDefault();
  activate();
  field.value?.focus({ preventScroll: true });
});

function submit(event) {
  const trimmed = field.value.value.trim();
  if (!trimmed) {
    event.preventDefault();
    return;
  }
  if (provider.value.id === "projects") {
    event.preventDefault();
    close().then(() => emit("project-search", trimmed));
    return;
  }
  field.value.value = trimmed;
}
</script>

<style scoped>
.search-surface { border-radius:999px; padding:5px; background:var(--pearl-face); border:1px solid var(--pearl-rim); box-shadow:var(--pearl-shadow); position:relative; isolation:isolate; transition:transform 300ms var(--ease-out-3),box-shadow 240ms ease; transform-origin:50% 0; }
.search-surface::before { content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;backdrop-filter:blur(16px) saturate(112%);-webkit-backdrop-filter:blur(16px) saturate(112%); }
.search-surface.raised { transform:translateY(clamp(16px,9vh,88px)) scale(1.035); }
.home-search { display:flex;align-items:center;gap:.45rem;color:var(--ink); }
.home-search button {cursor:pointer;color:inherit;font:inherit;border:0;border-radius:999px;min-height:44px;}
.provider-trigger {width:48px;display:grid;place-items:center;background:var(--pearl-inset);flex:none;}
.provider-trigger img,.engine-option img {width:23px;height:23px;object-fit:contain;}
.search-field {flex:1;min-width:0;background:transparent;border:0;color:inherit;font:inherit;padding:.45rem clamp(1rem, 1.4vw, 1.4rem);outline-offset:-2px;}
.search-field::placeholder {color:var(--ink-soft);}
.search-submit {padding:0 1.15rem;display:flex;align-items:center;gap:.45rem;background:var(--pearl-inset);box-shadow:inset 0 1px #ffffff80;}
.search-submit:disabled {opacity:.65;cursor:default;}
.glass-close {background:transparent;width:44px;font-size:1.35rem!important;}
.engine-menu {z-index:100;padding:8px;max-width:calc(100vw - 20px);border:1px solid var(--pearl-rim);border-radius:1.55rem;background:var(--pearl-face);color:var(--ink);box-shadow:var(--pearl-shadow);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);transform-origin:var(--reka-dropdown-menu-content-transform-origin);}
.engine-menu[data-state=open] {animation:open-menu 160ms var(--ease-out-3);}
@keyframes open-menu {from {opacity:0; transform:translateY(-5px) scale(.96);}}
.engine-grid {display:grid;grid-template-columns:repeat(4,44px);gap:4px;}
.engine-option {position:relative;display:grid;place-items:center;width:44px;height:44px;border-radius:50%;cursor:pointer;color:var(--ink);}
.engine-option[data-highlighted],.engine-option[data-state=checked] {background:var(--pearl-inset);box-shadow:inset 0 1px #ffffff99,0 1px 5px #1112;outline:1px solid var(--pearl-rim);}
.selected-dot {position:absolute;bottom:3px;width:4px;height:4px;border-radius:50%;background:currentColor;}
.engine-tip {display:none;position:absolute;bottom:100%;left:50%;transform:translateX(-50%);white-space:nowrap;z-index:2;background:var(--glass-fallback);padding:.15rem .5rem;border-radius:.5rem;font-size:.74rem;box-shadow:var(--card-shadow);}
.engine-option[data-highlighted] .engine-tip {display:block;}
@media (max-width:600px){.search-surface.raised{transform:translateY(16px) scale(1.015)}.home-search{gap:.15rem}.search-submit{padding:0 .7rem}}
@media (prefers-reduced-motion:reduce){.search-surface.raised{transform:none}.engine-menu[data-state=open]{animation:none}}
.suggestions{position:absolute;inset:calc(100% + .6rem) 0 auto;background:var(--pearl-face);border:1px solid var(--pearl-rim);border-radius:1.45rem;color:var(--ink);box-shadow:var(--pearl-shadow);backdrop-filter:blur(16px);max-height:40dvh;overflow:auto}
.suggestions ul{list-style:none;padding:.35rem;margin:0}.suggestions li,.opt-in{padding:.52rem 1.2rem;cursor:pointer;font:inherit}.suggestions li{border-radius:1rem}.suggestions li[aria-selected=true],.suggestions li:hover{background:var(--pearl-inset)}.opt-in{background:none;color:inherit;border:0;text-align:start}
</style>
