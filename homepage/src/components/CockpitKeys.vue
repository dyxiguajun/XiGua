<template>
  <section ref="manager" class="key-manager" aria-label="Cockpit API 密钥">
    <MotionRow v-if="baseUrl" class="connection">
      <label>客户端 Base URL<input :value="baseUrl" readonly spellcheck="false" @focus="$event.target.select()" /></label>
      <p>公网可用，无需 Tailscale。支持 Chat Completions 和 Responses。已有密钥无需重建，请勿将密钥发往其他网址。</p>
      <button class="key-action" type="button" @click="copyAddress(baseUrl)"><Icon aria-hidden="true"><Copy /></Icon>复制地址</button>
    </MotionRow>
    <MotionRow v-if="privateBaseUrl" as="details" class="backup">
      <summary>私网备用（需连接 Tailscale）</summary>
      <label>私网 Base URL<input :value="privateBaseUrl" readonly spellcheck="false" @focus="$event.target.select()" /></label>
      <button class="key-action" type="button" @click="copyAddress(privateBaseUrl)"><Icon aria-hidden="true"><Copy /></Icon>复制私网地址</button>
    </MotionRow>
    <p v-if="addressMessage" class="notice" role="status">{{ addressMessage }}</p>
    <MotionRow>
      <form data-key-create class="creator" @submit.prevent="change({ action: 'create', label })">
        <label for="cockpit-key-name">密钥名称</label>
        <div class="create-line">
          <input id="cockpit-key-name" ref="labelInput" v-model.trim="label" maxlength="80" required placeholder="例如：Mac 客户端" autocomplete="off" />
          <button class="key-action primary" :disabled="busy || !label || !!token"><Icon aria-hidden="true"><Plus /></Icon>创建密钥</button>
        </div>
      </form>
    </MotionRow>
    <Transition name="key-result" @before-leave="clearLeavingResult">
      <div v-if="token" data-key-result class="result-wrap">
        <div class="result-clip"><section class="result cards">
          <h3>新密钥</h3><p>密钥仅显示一次，请先保存。</p>
          <label>API Key<input :value="token" aria-label="新密钥" readonly autocomplete="off" spellcheck="false" @focus="$event.target.select()" /></label>
          <div :class="{ actions: baseUrl }">
            <button data-key-copy class="key-action primary" type="button" @click="copyConnection(false)"><Icon aria-hidden="true"><Copy /></Icon>复制密钥</button>
            <button v-if="baseUrl" class="key-action" type="button" @click="copyConnection(true)"><Icon aria-hidden="true"><Copy /></Icon>复制调用信息</button>
          </div>
          <button class="key-action" type="button" @click="hideToken">已保存，隐藏密钥</button>
          <p v-if="copyMessage" role="status">{{ copyMessage }}</p>
        </section></div>
      </div>
    </Transition>
    <div v-if="error" class="notice" role="alert">{{ error }} <button class="key-action" type="button" :disabled="busy" @click="load">刷新列表</button></div>
    <MotionRow class="list-heading"><h3>已有密钥</h3><span>{{ loaded ? items.length : '…' }}</span></MotionRow>
    <TransitionGroup name="key-row" tag="ul" class="key-list" @before-leave="prepareSettingsRowExit">
      <li v-for="item in items" :key="item.id" :data-key-slot="item.id">
        <MotionRow :data-key-id="item.id"><article class="key-card cards">
          <button class="summary" type="button" data-key-summary :aria-expanded="expanded === item.id" :aria-controls="'key-actions-' + item.id" @click="toggle(item.id)">
            <span class="key-symbol"><Icon aria-hidden="true"><Key /></Icon></span>
            <span class="key-copy"><strong>{{ item.label }}</strong><small>{{ item.enabled ? '已启用' : '已停用' }}</small></span>
            <Icon class="chevron" aria-hidden="true"><ChevronRight /></Icon>
          </button>
          <div :id="'key-actions-' + item.id" class="reveal" :data-open="expanded === item.id" :inert="expanded !== item.id">
            <div class="clip"><div class="actions card-actions">
              <button v-show="confirmDelete !== item.id" data-key-toggle class="key-action" type="button" :disabled="busy" @click="change({ action: item.enabled ? 'disable' : 'enable', id: item.id })">{{ item.enabled ? '停用' : '启用' }}</button>
              <button v-show="confirmDelete === item.id" data-key-cancel class="key-action" type="button" :disabled="busy" @click="confirmDelete = ''">取消</button>
              <button data-key-delete class="key-action danger" type="button" :disabled="busy" @click="confirmDelete === item.id ? change({ action: 'delete', id: item.id }) : confirmDelete = item.id"><Icon aria-hidden="true"><TrashAlt /></Icon>{{ confirmDelete === item.id ? '确认删除' : '删除' }}</button>
            </div></div>
          </div>
        </article></MotionRow>
      </li>
    </TransitionGroup>
    <p v-if="loaded && !items.length && !error" class="notice">暂无密钥</p>
    <span class="sr-only" role="status">{{ notice }}</span>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { cockpitBaseUrl, cockpitConnectionText, cockpitPrivateBaseUrl } from '../cockpitEndpoint.js';
import { Icon } from '@vicons/utils';
import { ChevronRight, Copy, Key, Plus, TrashAlt } from '@vicons/fa';
import MotionRow from './SettingsMotionRow.vue';
import { animateSettingsRowFall, prepareSettingsRowExit } from '@/settingsRowMotion.js';

const emit = defineEmits(['unauthorized']);
const props = defineProps({ user: { type: Object, required: true } });
const baseUrl = computed(() => cockpitBaseUrl(props.user));
const privateBaseUrl = computed(() => cockpitPrivateBaseUrl(props.user));
const addressMessage = ref('');
const copyMessage = ref('');
const items = ref([]);
const expanded = ref('');
const manager = ref(null);
const labelInput = ref(null);
const revealedId = ref('');
const notice = ref('');
const lifetime = new AbortController();
function toggle(id) {
  expanded.value = expanded.value === id ? '' : id;
  confirmDelete.value = '';
}
function hideToken() {
  token.value = '';
  revealedId.value = '';
  copyMessage.value = '';
  labelInput.value?.focus({ preventScroll: true });
}
function clearLeavingResult(el) {
  el.inert = true;
  const input = el.querySelector('[aria-label="新密钥"]');
  if (input) input.value = '';
}
async function dropKey(id) {
  const card = manager.value?.querySelector('[data-key-id="' + CSS.escape(id) + '"]');
  const slot = card?.closest('[data-key-slot]');
  if (!slot || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Keep the same footprint while the original card leaves the scroll pane.
  slot.style.blockSize = slot.getBoundingClientRect().height + 'px';
  slot.inert = true;
  animateSettingsRowFall(card, { original: true });
  slot.dataset.settingsRowDeleted = '';
  await new Promise(resolve => setTimeout(resolve, 300));
}
const label = ref('');
const token = ref('');
const confirmDelete = ref('');
const error = ref('');
const busy = ref(false);
const loaded = ref(false);

async function copyAddress(address) {
  if (!address) return;
  const name = address === baseUrl.value ? 'Base URL' : '私网备用地址';
  try {
    await navigator.clipboard.writeText(address);
    addressMessage.value = `已复制 ${name}，不含密钥。`;
  } catch {
    addressMessage.value = `请手动选择并复制上方的 ${name}。`;
  }
}

async function copyConnection(includeAddress) {
  const text = cockpitConnectionText(props.user, token.value, includeAddress);
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    copyMessage.value = includeAddress ? '已复制调用信息。' : '已复制密钥，不含地址。';
  } catch {
    copyMessage.value = includeAddress ? '请手动复制客户端 Base URL 和密钥。' : '请手动复制密钥。';
  }
}

async function request(form) {
  const response = await fetch('./api/home-auth/cockpit-keys', {
    signal: lifetime.signal, cache: 'no-store', credentials: 'same-origin', redirect: 'error',
    ...(form && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) }),
  });
  if (response.status === 401) {
    token.value = '';
    items.value = [];
    emit('unauthorized');
    throw new Error('请重新登录管理员账号。');
  }
  if (response.status === 404) throw new Error('该密钥已删除，请刷新列表。');
  if (!response.ok) throw new Error('请求失败，请刷新列表检查密钥状态。');
  return response.json();
}

async function load() {
  busy.value = true;
  error.value = '';
  try {
    items.value = (await request()).items;
    loaded.value = true;
  } catch (err) {
    error.value = err.message;
  } finally {
    busy.value = false;
  }
}

async function change(form) {
  if (busy.value) return;
  notice.value = '';
  busy.value = true;
  error.value = '';
  try {
    const result = await request(form);
    if (form.id === revealedId.value && ['disable', 'delete'].includes(form.action)) {
      token.value = '';
      copyMessage.value = '';
      revealedId.value = '';
    }
    if (form.action === 'create') {
      copyMessage.value = '';
      token.value = result.token;
      revealedId.value = result.id;
      label.value = '';
      const { token: _secret, ...metadata } = result;
      items.value.unshift(metadata);
      await nextTick();
      manager.value?.querySelector('[data-key-copy]')?.focus({ preventScroll: true });
    } else if (form.action === 'delete') {
      const index = items.value.findIndex(item => item.id === form.id);
      await dropKey(form.id);
      if (lifetime.signal.aborted) return;
      if (index >= 0) items.value.splice(index, 1);
      expanded.value = '';
      const focusId = items.value[Math.min(index, items.value.length - 1)]?.id;
      await nextTick();
      const next = focusId && manager.value?.querySelector('[data-key-id="' + CSS.escape(focusId) + '"] [data-key-summary]');
      (next || labelInput.value)?.focus({ preventScroll: true });
      notice.value = '已删除密钥。';
    } else {
      const item = items.value.find(item => item.id === form.id);
      if (item) item.enabled = form.action === 'enable';
    }
    confirmDelete.value = '';
  } catch (err) {
    error.value = err.message;
  } finally {
    busy.value = false;
  }
}

onMounted(load);
onBeforeUnmount(() => lifetime.abort());
</script>

<style scoped>
.key-manager, .creator, .result, .key-copy { display: grid; min-width: 0; }
.key-manager { gap: .65rem; container: cockpit-keys / inline-size; }
.creator, .result label, .connection, .connection label, .backup label { display: grid; gap: .3rem; font-size: .84rem; }
.connection p { color: var(--ink-soft); font-size: .8rem; line-height: 1.55; }
.backup summary { min-height: max(44px, var(--settings-size)); padding-block: .75rem; font-size: .84rem; cursor: pointer; }
.backup label { margin-bottom: .3rem; }
.create-line { display: grid; grid-template-columns: minmax(0, 1fr); gap: .65rem; }
.key-manager input { box-sizing: border-box; width: 100%; min-width: 0; min-height: var(--settings-size); padding: .55rem .95rem; border: 1px solid var(--settings-divider); border-radius: var(--xigua-control-radius); color: var(--ink); background: var(--card-bg); font: inherit; }
h3, p, ul { margin: 0; }
h3 { font-size: .9rem; font-weight: 650; }
.actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
@container cockpit-keys (max-width: 19rem) {
  .result .actions { grid-template-columns: minmax(0, 1fr); }
}
@container cockpit-keys (max-width: 16rem) {
  .actions { grid-template-columns: minmax(0, 1fr); }
}
.list-heading { display: flex; align-items: center; gap: .45rem; }
.list-heading { justify-content: space-between; padding-inline: .25rem; margin-top: .2rem; }
.list-heading span, .notice, .result p, .key-copy small { color: var(--ink-soft); font-size: .8rem; }
.key-action { display: inline-flex; align-items: center; justify-content: center; gap: .35rem; width: 100%; min-width: 0; min-height: max(44px, var(--settings-size)); padding: .65rem .8rem; background: var(--card-bg); border: 1px solid var(--settings-divider); border-radius: var(--xigua-radius-pill, 999px); color: var(--ink); font: inherit; font-size: .875rem; cursor: pointer; }
.primary { font-weight: 650; } .danger { color: light-dark(#8c2b35,#ffb9ba); }
.key-action:disabled { cursor: default; opacity: .55; }
.key-manager input { border-radius: var(--xigua-radius-pill, 999px); }
.key-manager .creator input { font-size: .875rem; min-height: max(44px, var(--settings-size)); padding: .6rem 1.05rem; }
.key-list [data-settings-row-deleted] { visibility: hidden; }
.key-manager :is(button,input,summary):focus-visible { outline: 2px solid var(--focus-ring); outline-offset: -2px; }
.key-list { padding: 0; list-style: none; position: relative; display: grid; }
.key-list li { min-width: 0; padding-bottom: .45rem; }
.key-card, .result { border-radius: var(--xigua-radius-inner); }
.summary { display: grid; width: 100%; grid-template-columns: 2rem minmax(0, 1fr) auto; align-items: center; gap: .65rem; padding: .7rem .8rem; text-align: start; background: transparent; border: 0; color: inherit; border-radius: inherit; font: inherit; cursor: pointer; }
.key-symbol { display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 50%; background: var(--glass-strong); }
.key-copy { gap: .15rem; overflow-wrap: anywhere; } .key-copy strong { font-size: .9rem; font-weight: 650; }
.chevron { font-size: .7rem; color: var(--ink-soft); } .summary[aria-expanded=true] .chevron { rotate: 90deg; }
.reveal, .result-wrap { display: grid; grid-template-rows: 1fr; }
.reveal:not([data-open=true]), .key-result-enter-from, .key-result-leave-to { grid-template-rows: 0fr; }
.clip, .result-clip { min-height: 0; overflow: clip; } .card-actions { padding: 0 .8rem .75rem; }
.result { padding: .8rem; gap: .55rem; } .result input { font-family: monospace; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
@media (prefers-reduced-motion: no-preference) {
  .chevron { transition: rotate var(--xigua-motion-panel) var(--xigua-ease-out); }
  .reveal, .key-result-enter-active, .key-result-leave-active { transition: grid-template-rows var(--xigua-motion-panel) var(--xigua-ease-out); }
  .key-row-move { transition: transform var(--xigua-motion-panel) var(--xigua-ease-out); }
  .key-row-leave-active { position: absolute; inset-inline: 0; pointer-events: none; transition: translate var(--xigua-motion-panel) var(--xigua-ease-out); }
  .key-row-leave-to { translate: var(--settings-offscreen-distance) 0; }
  .key-row-leave-active[data-settings-row-deleted] { transition: none; }
}
</style>
