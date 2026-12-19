<template>
  <div class="home-settings" :style="{ '--settings-ease': settingsEase }">
    <button
      ref="trigger"
      class="settings-toggle settings-control"
      type="button"
      aria-label="设置"
      aria-haspopup="dialog"
      aria-controls="home-settings"
      :aria-expanded="modalOpen"
      title="设置"
      @pointerenter="nudgeGear"
      @click="openSettings"
    >
      <Icon class="settings-gear" size="20" aria-hidden="true"><Cog /></Icon>
    </button>

    <dialog
      id="home-settings"
      ref="panel"
      class="settings"
      :data-expanded="expanded"
      :aria-labelledby="friendEditorOpen ? 'settings-friend-editor-title' : `settings-${settingsPage}-title`"
      @click.self="closeOnBackdrop"
      @keydown.tab.capture="finishRowEntrances"
      @cancel.prevent="cancelSettings"
      @close="restoreSettings"
    >
      <div ref="surface" class="settings-stack" @click.self="closeOnBackdrop">
        <div ref="homeSurface" class="settings-surface settings-home"
          :data-stacked="settingsPage !== 'home' || undefined"
          :inert="settingsPage !== 'home'" :aria-hidden="settingsPage !== 'home' || undefined">
          <MotionRow>
            <header class="settings-header">
              <h2 id="settings-home-title">设置</h2>
              <button class="close-button" type="button" aria-label="关闭设置" autofocus @click="requestClose">
                <Icon size="18" aria-hidden="true"><Times /></Icon>
              </button>
            </header>
          </MotionRow>
          <div class="settings-content" @click.self="closeOnBackdrop">
            <fieldset class="theme-options" aria-label="外观">
              <MotionRow>
                <div class="theme-picker" :style="{ '--theme-index': themeIndex }">
                  <label v-for="choice in themeChoices" :key="choice.value">
                    <input v-model="theme" type="radio" name="theme" :value="choice.value" />
                    <span class="theme-option">
                      <Icon size="15" aria-hidden="true"><component :is="choice.icon" /></Icon>
                      {{ choice.label }}
                    </span>
                  </label>
                </div>
              </MotionRow>
              <MotionRow>
                <div class="material-option">
                  <span>Liquid Glass</span>
                  <lg-switch v-if="glassControls" ref="glassToggle" class="material-glass-toggle"
                    aria-label="Liquid Glass" :checked.prop="liquidGlass" @change="liquidGlass = $event.target.checked" />
                  <input v-else ref="nativeToggle" v-model="liquidGlass" class="material-switch"
                    type="checkbox" role="switch" aria-label="Liquid Glass" />
                </div>
              </MotionRow>
              <MotionRow>
                <label class="material-option" for="about-lite">
                  <span>
                    <span id="about-lite-label">低性能模式</span>
                    <small id="about-lite-help">仅影响关于页，用平面动画替代 3D</small>
                  </span>
                  <span id="about-lite-state" aria-hidden="true">{{ aboutLite ? '开' : '关' }}</span>
                  <input id="about-lite" v-model="aboutLite" class="material-switch" type="checkbox" role="switch"
                    autocomplete="off" aria-labelledby="about-lite-label" aria-describedby="about-lite-help about-lite-status" />
                </label>
                <p id="about-lite-status" role="status">
                  <template v-if="aboutOverride">
                    未能保存设置。<a :href="aboutHref">以{{ aboutLite ? '低性能' : '标准' }}模式打开关于页</a>
                  </template>
                </p>
              </MotionRow>
            </fieldset>

            <nav class="settings-pages" aria-label="详细设置">
              <MotionRow v-for="page in detailPages" :key="page.id">
                <button :data-settings-page="page.id"
                  class="settings-page-link" type="button" @click="changeSettingsPage(page.id)">
                  <Icon class="settings-page-icon" size="17" aria-hidden="true"><component :is="page.icon" /></Icon>
                  <span class="settings-page-label">{{ page.name }}</span>
                  <Icon class="settings-page-arrow" size="13" aria-hidden="true"><ChevronRight /></Icon>
                </button>
              </MotionRow>
            </nav>

            <section class="account" aria-label="账号" :aria-busy="busy" data-settings-row-transitions>
              <Transition name="settings-row-slide" @before-leave="prepareSettingsRowExit">
                <MotionRow v-if="user" key="signed-in" data-logout-piece>
                  <span>管理员 · {{ user.username }}</span>
                </MotionRow>
                <form v-else-if="showLogin" key="login-form" @submit.prevent="signIn">
                  <MotionRow>
                    <label>
                      管理员账号
                      <input ref="usernameField" v-model.trim="username" autocomplete="username" maxlength="128" required />
                    </label>
                  </MotionRow>
                  <MotionRow>
                    <label>
                      密码
                      <input v-model="password" type="password" autocomplete="current-password" maxlength="256" required />
                    </label>
                  </MotionRow>
                  <MotionRow>
                    <div class="form-actions">
                      <button type="button" class="action" :disabled="busy" @click="cancelLogin">取消</button>
                      <button type="submit" class="action primary" :disabled="busy" :aria-busy="busy">登录</button>
                    </div>
                  </MotionRow>
                </form>
                <MotionRow v-else key="login-button">
                  <button type="button" class="action login-button" :disabled="!enabled || busy" @click="openLogin">登录</button>
                </MotionRow>
              </Transition>
              <p v-if="message" class="account-message" role="status">{{ message }}</p>
            </section>
            <TransitionGroup tag="nav" name="settings-row-slide" class="settings-pages settings-admin-pages"
              :aria-label="adminPages.length ? '管理工具' : undefined" :aria-hidden="!adminPages.length || undefined"
              data-settings-row-transitions @before-leave="prepareSettingsRowExit">
              <MotionRow v-for="page in adminPages" :key="page.id" data-logout-piece>
                <button :data-settings-page="page.id"
                  class="settings-page-link" type="button" @click="changeSettingsPage(page.id)">
                  <Icon class="settings-page-icon" size="17" aria-hidden="true"><component :is="page.icon" /></Icon>
                  <span class="settings-page-label">{{ page.name }}</span>
                  <Icon class="settings-page-arrow" size="13" aria-hidden="true"><ChevronRight /></Icon>
                </button>
              </MotionRow>
            </TransitionGroup>
            <div class="account-footer" data-settings-row-transitions>
              <Transition name="settings-row-slide" @before-leave="prepareSettingsRowExit">
                <MotionRow v-if="user" data-logout-piece>
                  <button type="button" class="action logout-button" :disabled="busy" @click="signOut">退出登录</button>
                </MotionRow>
              </Transition>
            </div>
          </div>
        </div>
        <Transition name="settings-detail" :css="motionPreference !== 'reduce'"
          @before-leave="startDetailExit" @after-leave="finishDetailExit">
          <div v-if="settingsPage !== 'home'" :key="settingsPage" ref="detailSurface" class="settings-surface settings-detail">
            <MotionRow class="settings-detail-heading">
              <header class="settings-header detail-heading" :data-friend-stacked="friendEditorOpen || undefined"
                :inert="friendEditorOpen" :aria-hidden="friendEditorOpen || undefined">
                <button class="back-button" type="button"
                  aria-label="返回设置" @click="changeSettingsPage('home')">
                  <Icon size="18" aria-hidden="true"><ChevronRight /></Icon>
                </button>
                <h2 :id="`settings-${settingsPage}-title`" ref="pageTitle" tabindex="-1">
                  {{ activePage?.name }}
                </h2>
              </header>
              <Transition name="friend-editor-heading" :css="motionPreference !== 'reduce'"
                @before-leave="heading => heading.inert = true">
                <header v-if="friendEditorOpen" ref="detailHeader" class="settings-header friend-editor-heading"
                  :data-friend-collapsing="friendManager?.discarding || undefined">
                  <button class="back-button" type="button" aria-label="不保存并返回友链管理"
                    :disabled="friendManager?.cannotDiscard" @click="backFromDetail">
                    <Icon size="18" aria-hidden="true"><ChevronRight /></Icon>
                  </button>
                  <h2 id="settings-friend-editor-title" ref="friendEditorTitle" tabindex="-1">
                    {{ friendEditor === "edit" ? "编辑友链" : "新增友链" }}
                  </h2>
                  <button class="settings-save-button" type="submit" form="home-friend-editor"
                    :disabled="friendManager?.cannotSave">保存</button>
                </header>
              </Transition>
            </MotionRow>
            <div class="settings-content-frame"
              :data-fade-top="!detailEdges.top || undefined"
              :data-fade-bottom="settingsPage !== 'engines' && settingsPage !== 'friends' && !detailEdges.bottom || undefined">
              <div :key="settingsPage" ref="detailContent" class="settings-content" @click.self="closeOnBackdrop">
                <CockpitKeys v-if="settingsPage === 'cockpit-keys' && user?.role === 'admin' && modalOpen" :user="user" @unauthorized="updateAccount('session')" />
                <EngineSettings v-if="settingsPage === 'engines'" />
                <FriendLinkManager v-if="settingsPage === 'friends' && user?.role === 'admin' && modalOpen"
                  ref="friendManager" v-model:editor="friendEditor" />
                <MotionRow v-if="activePage?.field">
                  <a class="settings-page-link" :href="user[activePage.field]"
                    target="_blank" rel="noopener noreferrer">
                    <Icon class="settings-page-icon" size="17" aria-hidden="true"><component :is="activePage.icon" /></Icon>
                    <span class="settings-page-label">打开{{ activePage.name }}</span>
                    <Icon size="13" aria-hidden="true"><ExternalLinkAlt /></Icon>
                  </a>
                </MotionRow>

                <section v-if="settingsPage === 'wallpaper'" class="wallpaper" aria-labelledby="settings-wallpaper-title">
                  <MotionRow>
                    <button type="button" class="wallpaper-control wallpaper-refresh" :disabled="wallpaper?.pending"
                      :aria-busy="Boolean(wallpaper?.pending)" @click="emit('wallpaper-refresh')">
                      <Icon size="14" aria-hidden="true"><SyncAlt /></Icon>
                      换一张
                    </button>
                  </MotionRow>
                  <div class="wallpaper-credit">
                    <MotionRow>
                      <p v-if="wallpaper?.pending || !wallpaper?.image" role="status">
                        {{ wallpaper?.pending ? '正在加载壁纸…' : '正在准备壁纸…' }}
                      </p>
                      <template v-else>
                        <a v-if="wallpaper.image.source" class="wallpaper-control wallpaper-credit-title" :href="wallpaper.image.source"
                          target="_blank" rel="noopener noreferrer">
                          <span>{{ wallpaper.image.title }}</span>
                          <Icon size="11" aria-hidden="true"><ExternalLinkAlt /></Icon>
                        </a>
                        <p v-else>{{ wallpaper.image.title }}</p>
                      </template>
                    </MotionRow>
                    <template v-if="!wallpaper?.pending && wallpaper?.image">
                      <MotionRow v-if="wallpaper.image.author || wallpaper.image.pool === 'local'">
                        <p class="wallpaper-credit-meta">
                          {{ [wallpaper.image.author, wallpaper.image.pool === 'local' && '本地备用'].filter(Boolean).join(' · ') }}
                        </p>
                      </MotionRow>
                      <MotionRow v-if="wallpaper.image.license">
                        <div class="wallpaper-credit-links">
                          <a class="wallpaper-control" :href="wallpaper.image.licenseUrl" target="_blank" rel="noopener noreferrer">{{ wallpaper.image.license }}</a>
                          <a class="wallpaper-control" :href="creditsUrl" target="_blank" rel="noopener">完整署名</a>
                        </div>
                      </MotionRow>
                    </template>
                  </div>
                  <fieldset class="wallpaper-group">
                    <legend><MotionRow as="span">启用的壁纸 API</MotionRow></legend>
                    <div class="wallpaper-sources">
                      <MotionRow v-for="source in wallpaperSources" :key="source.id" class="wallpaper-source-row">
                        <button class="wallpaper-control wallpaper-source"
                          type="button" :data-wallpaper-source="source.id" :aria-pressed="enabledWallpapers.includes(source.id)"
                          @click="toggleWallpaperSource(source.id)">
                          <span>{{ source.label }}</span>
                          <span class="wallpaper-source-state" aria-hidden="true">
                            <Icon size="11"><Check /></Icon>
                          </span>
                        </button>
                      </MotionRow>
                    </div>
                  </fieldset>
                  <fieldset v-if="museumEnabled && enabledWallpapers.includes('museum')" class="wallpaper-group">
                    <legend><MotionRow as="span">艺术馆藏分类</MotionRow></legend>
                    <MotionRow>
                      <div class="wallpaper-categories">
                        <button v-for="category in museumCategories" :key="category" class="wallpaper-control" type="button"
                          :aria-pressed="museumCategory === category" @click="museumCategory = category">{{ category }}</button>
                      </div>
                    </MotionRow>
                  </fieldset>
                </section>

                <WallpaperReview
                  v-if="settingsPage === 'wallpaper' && user?.role === 'admin' && modalOpen"
                  v-model="allowSensitive"
                  @review-change="emit('wallpaper-review-change')"
                />
              </div>
            </div>
          </div>
        </Transition>
      </div>
    </dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useIntervalFn, usePreferredReducedMotion, useResizeObserver, useScroll } from "@vueuse/core";
import { Icon } from "@vicons/utils";
import { Check, ChevronRight, Cog, Desktop, ExternalLinkAlt, Image, Key, Link, Moon, Search, Sun, SyncAlt, Times } from "@vicons/fa";

import CockpitKeys from "@/components/CockpitKeys.vue";
import EngineSettings from "@/components/EngineSettings.vue";
import FriendLinkManager from "@/components/FriendLinkManager.vue";
import MotionRow from "@/components/SettingsMotionRow.vue";
import { playSettingsRows } from "@/settingsEntrance.js";
import { dropDeletedSettingsRow, prepareSettingsRowExit } from "@/settingsRowMotion.js";
import WallpaperReview from "@/components/WallpaperReview.vue";
import { availableConsoleTools } from "@/components/consoleTools.js";
import { useAboutMode } from "@/aboutTransition.js";

import { museumCategories, museumEnabled, wallpaperSources } from "@/wallpapers.js";

defineProps({ wallpaper: Object });
const enabledWallpapers = defineModel("enabledWallpapers", { type: Array, required: true });
const museumCategory = defineModel("museumCategory", { type: String, required: true });
const emit = defineEmits(["session-change", "wallpaper-refresh", "wallpaper-review-change"]);
const creditsUrl = `${import.meta.env.BASE_URL}licenses/wallpapers.txt`;

function toggleWallpaperSource(id) {
  enabledWallpapers.value = enabledWallpapers.value.includes(id)
    ? enabledWallpapers.value.filter(source => source !== id)
    : [...enabledWallpapers.value, id];
}

const themeChoices = [
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
  { value: "auto", label: "跟随系统", icon: Desktop },
];
const theme = defineModel("theme", { type: String, required: true });
const themeIndex = computed(() => Math.max(0, themeChoices.findIndex(choice => choice.value === theme.value)));
const { aboutLite, aboutHref, aboutOverride } = useAboutMode();
const liquidGlass = defineModel("liquidGlass", { type: Boolean, required: true });
const glassControls = ref(false);
const glassToggle = ref(null);
const nativeToggle = ref(null);
let glassLoading;

function loadGlassSwitch() {
  glassLoading ??= import("../../../xigua/static/vendor/liquidglass/components.js").then(async () => {
    const focused = document.activeElement === nativeToggle.value;
    glassControls.value = true;
    if (focused) {
      await nextTick();
      glassToggle.value?.querySelector("input")?.focus();
    }
  }).catch(() => { glassLoading = undefined; });
}

const allowSensitive = defineModel("allowSensitive", { type: Boolean, required: true });

const trigger = ref(null);
const panel = ref(null);
const surface = ref(null);
const homeSurface = ref(null);
const detailSurface = ref(null);
const detailContent = ref(null);
const detailHeader = ref(null);
const pageTitle = ref(null);
const friendEditorTitle = ref(null);
const settingsPage = ref("home");
const friendManager = ref(null);
const friendEditor = ref(null);
const friendEditorOpen = computed(() => settingsPage.value === "friends" && Boolean(friendEditor.value));
watch(friendEditorOpen, (open) => {
  if (settingsPage.value === "friends") {
    (open ? friendEditorTitle : pageTitle).value?.focus({ preventScroll: true });
  }
}, { flush: "post" });
const detailPages = [
  { id: "engines", name: "搜索引擎", icon: Search },
  { id: "wallpaper", name: "背景", icon: Image },
];
const friendsPage = { id: "friends", name: "管理友链", icon: Link };
const settingsEase = "cubic-bezier(0.23, 1, 0.32, 1)";
const { arrivedState: detailEdges, measure: measureDetailScroll } = useScroll(detailContent, { offset: { top: 2, bottom: 2 } });
useResizeObserver(() => [detailContent.value, detailContent.value?.firstElementChild], measureDetailScroll);
const modalOpen = ref(false);
const expanded = ref(false);
const motionPreference = usePreferredReducedMotion();
let gearAngle = 0;
let gearAnimation;
let homeRows;
let detailRows;
let panelExit;
const exitingRows = new WeakMap();
watch(motionPreference, (preference) => {
  if (preference === "reduce") {
    gearAnimation?.cancel();
    homeRows?.cancel();
    detailRows?.cancel();
    panelExit?.finish();
  }
});
const panelDuration = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--xigua-motion-enter")) || 360;

const usernameField = ref(null);
const enabled = ref(false);
const user = ref(null);
const busy = ref(false);
const showLogin = ref(false);
const username = ref("");
const password = ref("");
const message = ref("");
const adminPages = computed(() => user.value?.role === "admin"
  ? [friendsPage, { id: "cockpit-keys", name: "Cockpit API 密钥", icon: Key }, ...availableConsoleTools(user.value)]
  : []);
const activePage = computed(() => [...detailPages, ...adminPages.value].find(page => page.id === settingsPage.value));

async function requestSession(endpoint, body) {
  const options = { cache: "no-store" };
  if (body) {
    options.method = "POST";
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body);
  }
  const response = await fetch(`./api/home-auth/${endpoint}`, options);
  if (response.status === 401) throw new Error("账号或密码有误。");
  if (response.status === 429) throw new Error("登录尝试过于频繁，请稍后再试。");
  if (!response.ok) throw new Error("管理员登录暂时不可用，请稍后再试。");
  return response.json();
}

async function updateAccount(endpoint, body) {
  busy.value = true;
  message.value = "";
  let nextControl;
  try {
    const session = await requestSession(endpoint, body);
    if (endpoint === "logout" && user.value && !session.user && expanded.value && settingsPage.value === "home") {
      for (const row of homeSurface.value.querySelectorAll("[data-logout-piece]")) dropDeletedSettingsRow(row);
    }
    enabled.value = session.enabled;
    user.value = session.user;
    if (session.user?.role !== "admin") allowSensitive.value = false;
    emit("session-change", session.user);
    if (settingsPage.value !== "home" && !activePage.value) await changeSettingsPage("home");
    if (endpoint === "login") {
      showLogin.value = false;
      nextControl = () => settingsEntry("friends");
    }
    if (endpoint === "logout") nextControl = loginButton;
  } catch (error) {
    if (endpoint === "session" || endpoint === "logout") allowSensitive.value = false;
    message.value = error instanceof TypeError
      ? "登录服务连接失败，请稍后再试。"
      : error.message;
  } finally {
    busy.value = false;
  }
  if (nextControl) await focusAccountControl(nextControl);
}

useIntervalFn(() => {
  if (allowSensitive.value && !busy.value) updateAccount("session");
}, 30_000);

onMounted(() => {
  if (import.meta.env.VITE_HOME_AUTH === "true") updateAccount("session");
});

function nudgeGear(event) {
  if (event.pointerType !== "mouse" || motionPreference.value === "reduce" || gearAnimation?.playState === "running") return;
  const gear = trigger.value.querySelector('.settings-gear');
  gearAnimation = gear.animate([
    { rotate: `${gearAngle}deg`, easing: "cubic-bezier(0.22, 0.65, 0.35, 1)" },
    { rotate: `${gearAngle + 15}deg`, offset: 0.45, easing: "cubic-bezier(0.25, 0.75, 0.3, 1.25)" },
    { rotate: `${gearAngle}deg` },
  ], { duration: 410 });
}

function turnGear() {
  if (motionPreference.value === "reduce") return;
  const gear = trigger.value.querySelector('.settings-gear');
  const current = Number.parseFloat(getComputedStyle(gear).rotate) || 0;
  gearAnimation?.cancel();
  gearAngle += 120;
  gear.style.rotate = `${gearAngle}deg`;
  gearAnimation = gear.animate([{ rotate: `${current}deg` }, { rotate: gear.style.rotate }], {
    duration: panelDuration, easing: "cubic-bezier(0.25, 0.72, 0.28, 1)",
  });
}

function settingsEntry(page) {
  return homeSurface.value?.querySelector(`[data-settings-page="${page}"]`);
}

function loginButton() {
  return homeSurface.value?.querySelector(".login-button");
}

async function focusAccountControl(findControl) {
  await nextTick();
  if (!expanded.value || settingsPage.value !== "home") return;
  const control = findControl();
  if (!control) return;
  // Focusing a translated row can scroll the overflow container horizontally.
  control.focus({ preventScroll: true });
  const pane = control.closest(".settings-content");
  const bounds = control.getBoundingClientRect();
  const viewport = pane.getBoundingClientRect();
  if (bounds.bottom > viewport.bottom) pane.scrollTop += bounds.bottom - viewport.bottom + 12;
  else if (bounds.top < viewport.top) pane.scrollTop -= viewport.top - bounds.top + 12;
}

function startDetailExit(detail) {
  detail.inert = true;
  if (detailRows) {
    detailRows.pause();
    exitingRows.set(detail, detailRows);
    detailRows = undefined;
  }
}

function finishDetailExit(detail) {
  exitingRows.get(detail)?.cancel();
  exitingRows.delete(detail);
}

async function changeSettingsPage(next) {
  if (!expanded.value || next === settingsPage.value) return;
  const previous = settingsPage.value;
  settingsPage.value = next;
  if (previous === "friends") friendEditor.value = null;
  await nextTick();
  if (!expanded.value || settingsPage.value !== next) return;
  if (next === "home") settingsEntry(previous)?.focus({ preventScroll: true });
  else {
    detailRows = playRowEntrance(detailSurface.value);
    pageTitle.value?.focus({ preventScroll: true });
  }
}

function backFromDetail() {
  if (friendEditorOpen.value) friendManager.value?.discard(detailHeader.value);
  else changeSettingsPage("home");
}

function cancelSettings() {
  if (friendEditorOpen.value) backFromDetail();
  else requestClose();
}

function playRowEntrance(pane) {
  if (pane && motionPreference.value !== "reduce") {
    return playSettingsRows(pane);
  }
}

function finishRowEntrances() {
  if (!expanded.value) return;
  if (settingsPage.value === "friends") friendManager.value?.finishEntrance();
  const rows = settingsPage.value === "home" ? homeRows : detailRows;
  rows?.finish();
}

function clearRowEntrances() {
  homeRows?.cancel();
  detailRows?.cancel();
  homeRows = detailRows = undefined;
}

onBeforeUnmount(clearRowEntrances);

function openSettings() {
  loadGlassSwitch();
  if (panel.value.open || modalOpen.value) return;
  turnGear();
  panel.value.showModal();
  modalOpen.value = true;
  expanded.value = true;
  homeRows = playRowEntrance(homeSurface.value);
  if (import.meta.env.VITE_HOME_AUTH === "true" && !busy.value) updateAccount("session");
}

async function requestClose() {
  if (!expanded.value) return;
  expanded.value = false;
  turnGear();
  const dialog = panel.value;
  if (motionPreference.value !== "reduce") {
    homeRows?.pause();
    detailRows?.pause();
    panelExit = surface.value.animate([{ translate: "0px" }, { translate: "var(--settings-offscreen-distance)" }], {
      id: "settings-panel-exit",
      duration: panelDuration,
      easing: settingsEase,
      fill: "forwards",
    });
    await panelExit.finished.catch(() => {});
  }
  dialog.close();
  panelExit?.cancel();
  panelExit = undefined;
}

function closeOnBackdrop(event) {
  if (settingsPage.value === "friends" && event.clientX >= document.documentElement.clientWidth / 3) return;
  const { left, right, top, bottom } = panel.value.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
    requestClose();
  }
}

function dismissLogin() {
  showLogin.value = false;
  password.value = "";
  message.value = "";
}

function cancelLogin() {
  dismissLogin();
  return focusAccountControl(loginButton);
}

function restoreSettings() {
  clearRowEntrances();
  modalOpen.value = false;
  settingsPage.value = "home";
  friendEditor.value = null;
  dismissLogin();
  username.value = "";
  trigger.value.focus({ preventScroll: true });
}

async function openLogin() {
  showLogin.value = true;
  await focusAccountControl(() => usernameField.value);
}

function signIn() {
  const credentials = { username: username.value, password: password.value };
  password.value = "";
  return updateAccount("login", credentials);
}

function signOut() {
  if (!busy.value) return updateAccount("logout", {});
}
</script>

<style scoped src="../style/settings-panel.css"></style>

<style scoped>
#about-lite-help,
#about-lite-status {
  display: block;
  font-size: 0.8125rem;
  font-weight: 400;
  line-height: 1.5;
}

/* Match the adjacent glass toggle without creating a second animated lens. */
@media (forced-colors: none) {
  .theme-options:has(.material-glass-toggle) #about-lite {
    inline-size: 64px;
    block-size: 28px;
    border: none;
    background: color-mix(in srgb, var(--ink-soft) 25%, var(--glass-strong));
  }
  .theme-options:has(.material-glass-toggle) #about-lite:checked {
    background: var(--liquid-switch, var(--focus-ring));
  }
  .theme-options:has(.material-glass-toggle) #about-lite::before {
    inline-size: 34px;
    block-size: 24px;
    inset-inline-start: 2px;
    border-radius: 999px;
  }
  .theme-options:has(.material-glass-toggle) #about-lite:checked::before { inset-inline-start: 28px; }
}
#about-lite-state { flex: none; margin-inline-start: auto; }
#about-lite-help { color: var(--ink-soft); }
#about-lite-status { padding-inline: 0.25rem; }
#about-lite-status a {
  display: inline-flex;
  align-items: center;
  min-height: var(--xigua-touch-size);
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
</style>
