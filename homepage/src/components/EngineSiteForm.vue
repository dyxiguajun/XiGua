<template>
  <div class="engine-editor">
    <div class="engine-editor-clip">
      <form :id="id" class="engine-site-form" :aria-label="engine ? `编辑 ${engine.label}` : '添加站点'"
        @submit.prevent="save" @keydown.esc.stop.prevent="emit('cancel')">
        <MotionRow>
          <label class="engine-field">
            站点名称
            <input v-model.trim="name" required maxlength="48" />
          </label>
        </MotionRow>
        <MotionRow>
          <div class="engine-address-field">
            <div class="engine-address-label">
              <label :for="`${id}-address`">搜索网址</label>
              <TooltipProvider :delay-duration="140" disable-hoverable-content>
                <TooltipRoot>
                  <TooltipTrigger as-child>
                    <button class="engine-url-help" type="button" aria-label="搜索网址格式"><span aria-hidden="true">?</span></button>
                  </TooltipTrigger>
                  <TooltipPortal to="#home-settings">
                    <TooltipContent as-child side="top" align="start" :side-offset="7" :collision-padding="16">
                      <div class="engine-url-tooltip">{{ urlHint }}<TooltipArrow class="engine-url-arrow" /></div>
                    </TooltipContent>
                  </TooltipPortal>
                </TooltipRoot>
              </TooltipProvider>
            </div>
            <input :id="`${id}-address`" v-model.trim="address" inputmode="url" required maxlength="2048"
              placeholder="https://example.com/search?q={query}" :aria-describedby="`${id}-hint`" />
            <span :id="`${id}-hint`" class="engine-field-hint">{{ urlHint }}</span>
          </div>
        </MotionRow>
        <p v-if="formError" class="engine-error" role="alert">{{ formError }}</p>
        <MotionRow>
          <div class="engine-form-actions">
            <button class="engine-form-action" type="button" @click="emit('cancel')">取消</button>
            <button class="engine-form-action save-site" type="submit">保存站点</button>
          </div>
        </MotionRow>
      </form>
    </div>
  </div>
</template>

<script setup>
import MotionRow from "@/components/SettingsMotionRow.vue";
import { ref } from "vue";
import { TooltipArrow, TooltipContent, TooltipPortal, TooltipProvider, TooltipRoot, TooltipTrigger } from "reka-ui";
import { searchSiteAddress, useSearchEngines } from "@/searchEngines.js";

const props = defineProps({ id: { type: String, required: true }, engine: Object });
const emit = defineEmits(["save", "cancel"]);
const { saveSearchSite } = useSearchEngines();
const name = ref(props.engine?.label ?? "");
const address = ref(props.engine ? searchSiteAddress(props.engine) : "");
const formError = ref("");
const urlHint = "用 {query} 代替搜索词，例如 https://example.com/search?q={query}。";
const errors = {
  invalid: "请输入含 {query} 参数值的 HTTP 或 HTTPS 搜索网址。",
  duplicate: "这个搜索网址已添加。",
  missing: "找不到这个站点。",
};

function save() {
  const result = saveSearchSite(props.engine?.id, name.value, address.value);
  if (result.error) {
    formError.value = errors[result.error];
    return;
  }
  emit("save", result);
}
</script>

<style scoped>
.engine-editor { display: grid; grid-template-rows: 1fr; }
.engine-editor-clip { min-height: 0; overflow: hidden; }
.engine-editor-transition-enter-active,
.engine-editor-transition-leave-active {
  transition: grid-template-rows var(--xigua-motion-panel) var(--xigua-ease-flow),
    opacity var(--xigua-motion-fast) var(--xigua-ease-out),
    transform var(--xigua-motion-panel) var(--xigua-ease-flow);
}
.engine-editor-transition-leave-active { pointer-events: none; }
.engine-editor-transition-enter-from { grid-template-rows: 0fr; opacity: 0; transform: translateX(1.5rem); }
.engine-editor-transition-leave-to { grid-template-rows: 0fr; opacity: 0; transform: translateX(var(--settings-offscreen-distance)); }

.engine-site-form {
  display: grid;
  gap: 0.75rem;
  margin-block: 0.4rem 0.65rem;
  padding: 0.85rem;
  border: 1px solid var(--control-border);
  border-radius: var(--xigua-radius-inner);
  background: var(--summary-bg);
  font-size: 0.875rem;
}

.engine-field, .engine-address-field { display: grid; gap: 0.3rem; }
.engine-address-label { display: flex; align-items: center; justify-self: start; gap: 0.2rem; }
.engine-field-hint { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.engine-site-form input, .engine-form-action {
  min-height: var(--xigua-touch-size);
  padding: 0.45rem 0.7rem;
  border: 1px solid var(--control-border);
  border-radius: var(--xigua-control-radius);
  background: var(--card-bg);
  color: inherit;
  font: inherit;
}
.engine-site-form input { width: 100%; min-width: 0; }
.engine-site-form .engine-url-help {
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ink-soft);
}
.engine-url-help span {
  display: grid;
  place-items: center;
  width: 1rem;
  height: 1rem;
  border: 1px solid var(--control-border);
  border-radius: 50%;
  font-size: 0.6875rem;
  font-weight: 700;
  line-height: 1;
}
@media (hover: hover) {
  .engine-url-help { opacity: 0; transition: opacity var(--xigua-motion-fast) var(--xigua-ease-out); }
  .engine-address-label:is(:hover, :focus-within) .engine-url-help { opacity: 1; }
}
.engine-form-action:hover { background: var(--highlight-hover-bg); }
.engine-site-form :is(input, button):focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 1px; }
.engine-error { margin: 0; color: var(--button-danger); }

.engine-form-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.55rem; margin-block-start: 0.15rem; }
.engine-form-action { min-height: 3rem; }
.save-site { background: var(--highlight-bg); font-weight: 650; }

.engine-url-tooltip {
  z-index: 12;
  max-width: min(15rem, calc(100vw - 2rem));
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--panel-edge);
  border-radius: 0.65rem;
  background: var(--glass-fallback);
  box-shadow: var(--panel-shadow);
  color: var(--ink);
  font-size: 0.8125rem;
  overflow-wrap: anywhere;
  pointer-events: none;
}
.engine-url-arrow { fill: var(--glass-fallback); }
</style>
