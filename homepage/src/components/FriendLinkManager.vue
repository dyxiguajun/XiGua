<template>
  <div ref="manager" class="friend-manager" :aria-busy="pending" :data-deleting="deleting || undefined" data-settings-row-transitions>
    <div class="friend-directory" :data-stacked="Boolean(draft) || undefined"
      :inert="Boolean(draft) || editorLeaving" :aria-hidden="Boolean(draft) || undefined">
      <header v-if="directory || error" class="manager-actions">
        <MotionRow>
          <button class="friend-action primary" type="button" :disabled="pending || checking || !directory || Boolean(draft)" @click="edit(null, $event)">
            新增友链
          </button>
        </MotionRow>
        <MotionRow>
          <button class="friend-action" type="button" :disabled="pending || checking || !directory?.items.length || Boolean(draft)" @click="checkLinks">
            {{ checking ? "正在测试…" : "一键测试链接可达性" }}
          </button>
        </MotionRow>
      </header>

      <p v-if="error" class="error" role="alert">
        {{ error }}
        <button v-if="reloadNeeded" class="friend-action" type="button" :disabled="pending" @click="load">重新载入</button>
      </p>
      <p v-if="directory && !directory.items.length && !draft" class="notice">还没有友情链接。</p>
      <TransitionGroup v-if="directory" tag="ul" name="friend-entry" class="links"
        data-settings-row-transitions @before-leave="prepareSettingsRowExit">
        <li v-for="item in directory.items" :key="item.id" :data-friend-id="item.id" class="friend-entry">
          <MotionRow>
            <div class="cards friend-card">
              <button type="button" class="entry-content" :aria-expanded="activeId === item.id"
                :aria-controls="activeId === item.id ? 'friend-actions-' + item.id : undefined"
                :disabled="pending || checking || Boolean(draft)" @click="toggleActions(item.id)">
                <img v-if="!brokenAvatars.has(item.avatarUrl)" :src="avatarUrl(item.avatarUrl)" alt="" width="36" height="36"
                  referrerpolicy="no-referrer" loading="lazy" @error="brokenAvatars.add(item.avatarUrl)" />
                <span v-else class="avatar-fallback" aria-hidden="true">{{ item.name.slice(0, 1) }}</span>
                <span class="entry-copy">
                  <strong>{{ item.name }}</strong>
                  <span class="address">{{ item.url }}</span>
                  <span class="entry-description">{{ item.description }}</span>
                  <span v-if="item.tags?.length" class="tags">
                    <span v-for="tag in item.tags" :key="tag" class="tag">{{ tag }}</span>
                  </span>
                </span>
              </button>
              <p v-if="results[item.id]" class="check-status" :data-status="results[item.id].status">
                {{ resultLabel(results[item.id]) }}
              </p>
              <Transition name="friend-actions"
                @before-enter="element => element.inert = false" @before-leave="element => element.inert = true">
                <div v-if="activeId === item.id" :id="'friend-actions-' + item.id" class="entry-footer">
                  <div class="row-actions">
                    <template v-if="removeId === item.id">
                      <button class="friend-action" type="button" :disabled="pending" @click="removeId = null">取消</button>
                      <button class="friend-action danger" type="button" :disabled="pending || reloadNeeded" @click="remove(item.id)">确认删除</button>
                    </template>
                    <template v-else>
                      <button class="friend-action" type="button" :disabled="pending || checking || Boolean(draft)" @click="edit(item, $event)">编辑</button>
                      <button class="friend-action danger" type="button" :disabled="pending || checking || Boolean(draft)" @click="removeId = item.id">删除</button>
                    </template>
                  </div>
                </div>
              </Transition>
            </div>
          </MotionRow>
        </li>
      </TransitionGroup>
      <div v-if="deletedFriend" class="friend-notice">
        <span class="notice" role="status">已删除友链。</span>
        <button class="friend-undo" type="button" :disabled="pending || reloadNeeded" @click="undoDelete">撤销…</button>
      </div>
      <p v-else-if="notice" class="notice" role="status">{{ notice }}</p>
    </div>

    <Transition name="friend-editor" :css="motionPreference !== 'reduce'"
      @before-leave="form => form.inert = true" @after-leave="finishEditorExit">
      <form v-if="draft" id="home-friend-editor" ref="editorForm" class="editor" data-settings-row-wave
        :data-collapsing="discarding || undefined" :inert="discarding"
        @invalid.capture="finishEditorEntrance" @submit.prevent="save">
        <MotionRow>
          <label class="friend-field">站点名称<input class="friend-input" v-model.trim="draft.name" maxlength="80" required /></label>
        </MotionRow>
        <MotionRow>
          <label class="friend-field">站点描述<textarea class="friend-input" v-model.trim="draft.description" maxlength="240" rows="2" required /></label>
        </MotionRow>
        <MotionRow>
          <label class="friend-field">站点链接<input class="friend-input" v-model.trim="draft.url" type="url" maxlength="768" placeholder="https://" required /></label>
        </MotionRow>
        <MotionRow>
          <label class="friend-field">头像链接<input class="friend-input" v-model.trim="draft.avatarUrl" type="url" maxlength="768" placeholder="https://" required /></label>
        </MotionRow>

        <MotionRow>
          <fieldset class="tag-field">
            <legend>标签</legend>
            <ul v-if="draft.tags.length" class="tags" aria-label="已选标签">
              <li v-for="tag in draft.tags" :key="tag">
                <button class="tag selected-tag" type="button" :aria-label="'移除 ' + tag" @click="removeTag(tag)">{{ tag }} ×</button>
              </li>
            </ul>
            <div class="presets" aria-label="预设标签">
              <button v-for="tag in presets" :key="tag" class="tag" type="button"
                :aria-pressed="hasTag(tag)" :disabled="!hasTag(tag) && draft.tags.length === maxTags"
                @click="hasTag(tag) ? removeTag(tag) : addTag(tag)">{{ tag }}</button>
            </div>
            <div class="tag-input">
              <input class="friend-input" v-model.trim="customTag" aria-label="自定义标签" placeholder="自定义标签" maxlength="24"
                :disabled="draft.tags.length === maxTags" @keydown.enter.prevent="addTag(customTag, true)" />
              <button class="friend-action" type="button" :disabled="!customTag || draft.tags.length === maxTags" @click="addTag(customTag, true)">添加</button>
            </div>
          </fieldset>
        </MotionRow>

        <p v-if="error" class="error" role="alert">
          {{ error }}
          <button v-if="reloadNeeded" class="friend-action" type="button" :disabled="pending" @click="load">重新载入</button>
        </p>
      </form>
    </Transition>
  </div>
</template>

<script setup>
import MotionRow from "@/components/SettingsMotionRow.vue";
import { playSettingsRow, playSettingsRows } from "@/settingsEntrance.js";
import { animateSettingsRowFall, dropDeletedSettingsRow, prepareSettingsRowExit } from "@/settingsRowMotion.js";
import { usePreferredReducedMotion } from "@vueuse/core";
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from "vue";

const api = new URL("./api/home-auth/friends", window.location.href);
const checkApi = new URL("friends/check", api);
const about = new URL("./About/", window.location.href);
const presets = ["Home Page", "Blog", "Portfolio", "Docs", "Tool", "Community"];
const maxTags = 8;
const directory = ref(null);
const manager = ref(null);
const draft = ref(null);
const editorForm = ref(null);
const editor = defineModel("editor", { type: String, default: null });
const motionPreference = usePreferredReducedMotion();
const discarding = ref(false);
const editorLeaving = ref(false);
const customTag = ref("");
const activeId = ref(null);
const removeId = ref(null);
const deletedFriend = ref(null);
const results = ref({});
const brokenAvatars = reactive(new Set());
const error = ref("");
const notice = ref("");
const pending = ref(false);
const deleting = ref(false);
const checking = ref(false);
const reloadNeeded = ref(false);
const lifetime = new AbortController();
const cannotDiscard = computed(() => pending.value || discarding.value);
const cannotSave = computed(() => cannotDiscard.value || reloadNeeded.value);
const discardDelay = 300;
const deletionReflowDelay = 300;
let editorRows;
let resolveEditorExit;
let discardTimer;
let listTrigger;
let listScrollTop = 0;

function avatarUrl(value) {
  return new URL(value, about).href;
}

async function request(url, body) {
  const options = { cache: "no-store", signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(12000)]) };
  if (body) Object.assign(options, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const response = await fetch(url, options);
  if (!response.ok) {
    const code = response.status;
    reloadNeeded.value = code === 409 || !directory.value;
    throw new Error({
      400: "请检查四项资料、标签和链接。站点链接不可重复。",
      401: "登录已过期，请重新登录后再试。",
      403: "当前会话无法执行此操作。",
      409: "友链已在另一处更新，请重新载入再保存。",
    }[code] ?? "友链服务暂时不可用，请稍后重试。");
  }
  return response.json();
}

function report(cause) {
  if (!lifetime.signal.aborted) error.value = cause instanceof TypeError ? "连接失败，请稍后重试。" : cause.message;
}

async function load() {
  const wasEditing = Boolean(draft.value);
  pending.value = true;
  error.value = "";
  try {
    directory.value = await request(api);
    activeId.value = null;
    removeId.value = null;
    results.value = {};
    reloadNeeded.value = false;
  } catch (cause) {
    reloadNeeded.value = true;
    report(cause);
  } finally {
    pending.value = false;
  }
  if (wasEditing && !reloadNeeded.value) await closeEditor();
}

async function edit(item, event) {
  if (pending.value || draft.value) return;
  listTrigger = event.currentTarget;
  const scrollPane = manager.value.closest(".settings-content");
  listScrollTop = scrollPane.scrollTop;
  customTag.value = "";
  removeId.value = null;
  notice.value = "";
  error.value = "";
  draft.value = item
    ? { ...item, avatarUrl: avatarUrl(item.avatarUrl), tags: [...(item.tags ?? [])] }
    : { name: "", description: "", url: "", avatarUrl: "", tags: [] };
  editor.value = item ? "edit" : "create";
  await nextTick();
  if (!editorForm.value || discarding.value) return;
  scrollPane.scrollTop = 0;
  if (motionPreference.value !== "reduce") editorRows = playSettingsRows(editorForm.value);
}

async function closeEditor(restoreFocus = true) {
  if (!draft.value) return;
  clearTimeout(discardTimer);
  editorRows?.pause();
  const exited = new Promise(resolve => { resolveEditorExit = resolve; });
  editorLeaving.value = true;
  draft.value = null;
  editor.value = null;
  discarding.value = false;
  if (!reloadNeeded.value) error.value = "";
  await nextTick();
  const scrollPane = manager.value?.closest(".settings-content");
  if (scrollPane) scrollPane.scrollTop = listScrollTop;
  await exited;
  await nextTick();
  if (restoreFocus) listTrigger?.focus({ preventScroll: true });
  listTrigger = null;
}

function finishEditorExit() {
  editorRows?.cancel();
  editorRows = undefined;
  editorLeaving.value = false;
  resolveEditorExit?.();
  resolveEditorExit = undefined;
}

function discard(header) {
  if (!draft.value || cannotDiscard.value) return;
  if (motionPreference.value === "reduce") {
    closeEditor();
    return;
  }
  editorRows?.pause();
  const pieces = editorForm.value?.querySelectorAll(":scope > [data-settings-motion-row], :scope > .error") ?? [];
  for (const piece of [...(header?.children ?? []), ...pieces]) animateSettingsRowFall(piece);
  discarding.value = true;
  discardTimer = setTimeout(closeEditor, discardDelay);
}

function finishEditorEntrance() {
  editorRows?.finish();
}

watch(motionPreference, (value) => {
  if (value !== "reduce") return;
  if (discarding.value) closeEditor();
  else editorRows?.cancel();
});

defineExpose({ discard, discarding, cannotDiscard, cannotSave, finishEntrance: finishEditorEntrance });

function toggleActions(id) {
  activeId.value = activeId.value === id ? null : id;
  removeId.value = null;
}

function tagKey(tag) {
  const key = tag.toLowerCase();
  return key === "homepage" ? "home page" : key;
}
const hasTag = tag => draft.value.tags.some(value => tagKey(value) === tagKey(tag));

function addTag(tag, custom = false) {
  if (tag && !hasTag(tag) && draft.value.tags.length < maxTags) draft.value.tags.push(tag);
  if (custom) customTag.value = "";
}

function removeTag(tag) {
  draft.value.tags = draft.value.tags.filter(value => tagKey(value) !== tagKey(tag));
}

async function updateDirectory(update) {
  pending.value = true;
  error.value = "";
  notice.value = "";
  try {
    notice.value = await update();
    return true;
  } catch (cause) {
    report(cause);
  } finally {
    pending.value = false;
  }
}

async function applyChange(action, values, beforeRender) {
  const updated = await request(api, { action, revision: directory.value.revision, ...values });
  if (action === "delete" && !updated.items.some(item => item.id === values.id)) {
    const row = manager.value?.querySelector(`[data-friend-id="${CSS.escape(values.id)}"]`);
    dropDeletedSettingsRow(row);
    if (row && motionPreference.value !== "reduce") {
      row.style.blockSize = `${row.getBoundingClientRect().height}px`;
      row.inert = true;
      await new Promise(resolve => setTimeout(resolve, deletionReflowDelay));
      if (lifetime.signal.aborted) return;
    }
  }
  if (beforeRender) await beforeRender();
  if (lifetime.signal.aborted) return;
  directory.value = updated;
  results.value = {};
  brokenAvatars.clear();
  removeId.value = null;
  if (!directory.value.items.some(item => item.id === activeId.value)) activeId.value = null;
}

function change(action, values, success, beforeRender) {
  return updateDirectory(async () => {
    await applyChange(action, values, beforeRender);
    return success;
  });
}

async function save() {
  if (!draft.value || cannotSave.value) return;
  addTag(customTag.value, true);
  const { id, name, description, url, avatarUrl, tags } = draft.value;
  const existingIds = new Set(directory.value.items.map(item => item.id));
  const saved = await change(id ? "update" : "create", { id, name, description, url, avatarUrl, tags },
    "已更新「关于」页的友链。", () => closeEditor(false));
  if (!saved || !manager.value) return;
  await nextTick();
  const item = directory.value.items.find(item => id ? item.id === id : !existingIds.has(item.id));
  const row = item && manager.value?.querySelector(`[data-friend-id="${CSS.escape(item.id)}"]`);
  if (!row) return;
  if (id && motionPreference.value !== "reduce") {
    const movement = playSettingsRow(row.querySelector("[data-settings-motion-row]"));
    movement.onfinish = () => movement.cancel();
  }
  row.querySelector(".entry-content")?.focus({ preventScroll: true });
  const pane = row.closest(".settings-content");
  const bottom = row.getBoundingClientRect().bottom - pane.getBoundingClientRect().bottom;
  if (bottom > 0) pane.scrollTop += bottom + 12;
}

async function remove(id) {
  if (pending.value) return;
  const index = directory.value.items.findIndex(item => item.id === id);
  const item = directory.value.items[index];
  if (!item) return;
  deleting.value = true;
  const removed = await change("delete", { id }, "").finally(() => { deleting.value = false; });
  if (!removed || !manager.value) return;
  deletedFriend.value = item;
  await nextTick();
  const rows = manager.value?.querySelectorAll(".friend-entry:not([data-settings-row-deleted]) .entry-content");
  const next = rows?.[Math.min(index, rows.length - 1)] ?? manager.value?.querySelector(".manager-actions button");
  next?.focus({ preventScroll: true });
}

async function undoDelete() {
  if (pending.value || reloadNeeded.value || !deletedFriend.value) return;
  const { name, description, url, avatarUrl: avatar, tags } = deletedFriend.value;
  const restored = await change("create", {
    name, description, url, avatarUrl: avatarUrl(avatar), tags: tags ?? [],
  }, "已撤销删除。");
  if (!restored || !manager.value) return;
  deletedFriend.value = null;
  await nextTick();
  const item = directory.value.items.find(item => item.url === url);
  if (item) {
    manager.value?.querySelector(`[data-friend-id="${CSS.escape(item.id)}"] .entry-content`)
      ?.focus({ preventScroll: true });
  }
}

function resultLabel(result) {
  const label = {
    reachable: "可达",
    restricted: "站点限制访问",
    http_error: "站点响应异常",
    unreachable: "连接失败",
    blocked: "目标不可探测",
    redirect_limit: "重定向次数过多",
  }[result.status];
  return result.code ? `${label} · HTTP ${result.code}` : label;
}

async function checkLinks() {
  checking.value = true;
  error.value = "";
  notice.value = "正在测试已保存的站点链接…";
  removeId.value = null;
  try {
    let check = await request(checkApi, {});
    const deadline = Date.now() + 90000;
    while (check.state === "running" && Date.now() < deadline && !lifetime.signal.aborted) {
      await new Promise(resolve => setTimeout(resolve, 900));
      check = await request(checkApi);
    }
    if (check.state !== "finished") throw new Error("测试未完成，请稍后重试。");
    if (check.revision !== directory.value.revision) {
      reloadNeeded.value = true;
      throw new Error("友链列表已更新，请重新载入后再测试。");
    }
    results.value = check.results;
    const reachable = Object.values(check.results).filter(result => result.status === "reachable").length;
    notice.value = `测试完成 · ${reachable}/${directory.value.items.length} 个站点可达。`;
  } catch (cause) {
    report(cause);
    notice.value = "";
  } finally {
    checking.value = false;
  }
}

onMounted(load);
onUnmounted(() => {
  clearTimeout(discardTimer);
  lifetime.abort();
  finishEditorExit();
});
</script>

<style scoped>
.friend-manager, .friend-directory, .editor, .links, .entry-copy { display: grid; gap: .65rem; }
.manager-actions, .manager-actions > [data-settings-motion-row], .row-actions { display: grid; gap: .45rem; }
.row-actions { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.tag-input, .presets, .tags { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; }
.links, .tags { margin: 0; padding: 0; list-style: none; }
.links:empty { display: none; }
.links > .friend-entry[data-settings-row-deleted] { visibility: hidden; }
.editor, .friend-card { min-width: 0; }
.editor { position: relative; z-index: 1; }
.notice, .error, .check-status { margin: 0; }
.friend-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .5rem;
}
.friend-undo {
  min-block-size: var(--settings-size);
  padding: 0 .25rem;
  border: 0;
  background: none;
  color: light-dark(#1859b8, #9ac6ff);
  font: inherit;
  font-size: .82rem;
}
.friend-undo:hover:not(:disabled) { text-decoration: underline; }
.editor[data-collapsing] > * { visibility: hidden; }

.friend-directory { filter: blur(0px); translate: 0; }
.friend-directory[data-stacked] {
  position: absolute;
  inset: 0 0 auto;
  max-block-size: 100%;
  overflow: clip;
  filter: var(--settings-stack-blur);
  opacity: var(--settings-stack-opacity);
  translate: var(--settings-stack-shift);
  pointer-events: none;
}

@media (prefers-reduced-motion: no-preference) {
  .friend-directory {
    transition: translate var(--xigua-motion-panel) var(--settings-ease),
      filter var(--xigua-motion-panel) var(--settings-ease),
      opacity var(--xigua-motion-panel) var(--settings-ease);
  }

  .friend-editor-enter-active,
  .friend-editor-leave-active {
    transition: translate var(--xigua-motion-enter) var(--xigua-ease-out);
  }

  .friend-editor-enter-from { translate: 1.5rem 0; }
  .friend-editor-leave-to { translate: var(--settings-offscreen-distance) 0; }

  .friend-editor-leave-active {
    position: absolute;
    inset: 0 0 auto;
    pointer-events: none;
  }
}
.friend-field { display: grid; gap: .25rem; font-size: .84rem; }
.friend-input {
  box-sizing: border-box;
  min-width: 0;
  width: 100%;
  min-block-size: var(--settings-size);
  padding: .55rem .95rem;
  border: 1px solid var(--settings-divider);
  border-radius: var(--xigua-control-radius);
  background: var(--card-bg);
  color: var(--ink);
  font: inherit;
}
textarea.friend-input { border-radius: var(--xigua-radius-inner); resize: vertical; }
.tag-field { display: grid; gap: .45rem; margin: 0; padding: 0; border: 0; min-width: 0; }
.tag-field legend { margin-bottom: .4rem; font-size: .84rem; }
.tag-input { flex-wrap: nowrap; }
.tag-input input { flex: 1; }
.tag { padding: .17rem .5rem; border: 1px solid var(--panel-edge); border-radius: 999px; background: var(--summary-bg); color: var(--ink); font: inherit; font-size: .75rem; overflow-wrap: anywhere; }
button.tag { min-height: 32px; }
.selected-tag, .tag[aria-pressed="true"] { background: var(--glass-strong); border-color: var(--link-icon-ink); }
.friend-action {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  color: var(--ink);
  font: inherit;
}
.manager-actions .friend-action { justify-content: flex-start; text-align: start; }
.error .friend-action { width: 100%; margin-top: .45rem; }
.primary { font-weight: 650; }
button:not(:disabled) { cursor: pointer; }
button:disabled { opacity: .55; }
.friend-manager[data-deleting] button:disabled { opacity: 1; }
button:focus-visible, input:focus-visible, textarea:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.entry-content {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr);
  gap: .6rem;
  width: 100%;
  padding: .8rem;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
}

.entry-content img, .avatar-fallback { border-radius: 50%; width: 36px; height: 36px; object-fit: cover; display: grid; place-items: center; background: var(--glass-strong); }
.entry-copy { gap: .2rem; overflow-wrap: anywhere; }
.entry-copy strong { font-weight: 650; }
.entry-description, .address, .notice, .error, .check-status { font-size: .82rem; }
.address, .notice { color: var(--ink-soft); }
.error, .danger { color: light-dark(#8c2b35, #ffb9ba); }
.check-status { padding: 0 .8rem .55rem; }
.entry-footer { display: grid; grid-template-rows: 1fr; overflow: clip; clip-path: inset(0); }
.entry-footer .row-actions { min-block-size: 0; padding-inline: .8rem; }
.entry-footer .row-actions > button { margin-block-end: .8rem; }
@media (prefers-reduced-motion: no-preference) {
  .friend-entry-move { transition: transform var(--xigua-motion-panel) var(--xigua-ease-out); }

  .friend-entry-leave-active {
    position: absolute;
    inset-inline: 0;
    pointer-events: none;
    transition: translate var(--xigua-motion-panel) var(--xigua-ease-out);
  }

  .friend-entry-leave-to { translate: var(--settings-offscreen-distance) 0; }
  .friend-entry-leave-active[data-settings-row-deleted] { transition: none; }

  .friend-actions-enter-active,
  .friend-actions-leave-active {
    transition: grid-template-rows var(--xigua-motion-panel) var(--xigua-ease-out),
      clip-path var(--xigua-motion-panel) var(--xigua-ease-out);
  }

  .friend-actions-enter-from,
  .friend-actions-leave-to { grid-template-rows: 0fr; clip-path: inset(0 0 100%); }

  .friend-actions-leave-active { visibility: hidden; }
}
.check-status[data-status="reachable"] { color: light-dark(#21574a, #a4e9cc); }
@media (pointer: coarse) {
  button.tag { min-height: 44px; }
}
</style>
