<template>
  <div class="home-settings">
    <button
      ref="trigger"
      class="settings-toggle settings-control cards"
      type="button"
      aria-label="设置"
      aria-haspopup="dialog"
      aria-controls="home-settings"
      :aria-expanded="modalOpen"
      title="设置"
      @click="openSettings"
    >
      <Icon size="20" aria-hidden="true"><Cog /></Icon>
    </button>

    <dialog
      id="home-settings"
      ref="panel"
      class="settings"
      :data-expanded="expanded"
      aria-labelledby="settings-title"
      @click.self="closeOnBackdrop"
      @cancel.prevent="requestClose"
      @close="restoreSettings"
    >
      <div ref="surface" class="settings-surface">
        <button
          class="settings-control close-button"
          type="button"
          aria-label="关闭设置"
          autofocus
          @click="requestClose"
        >
          <span class="close-cog" aria-hidden="true"><Icon size="20"><Cog /></Icon></span>
          <span class="close-cross" aria-hidden="true"><Icon size="18"><Times /></Icon></span>
        </button>
        <div class="settings-content">
          <h2 id="settings-title">设置</h2>

          <fieldset class="theme-options">
            <legend>外观</legend>
            <div class="options">
              <label v-for="choice in themeChoices" :key="choice.value">
                <input v-model="theme" type="radio" name="theme" :value="choice.value" />
                <span class="theme-option">
                  <Icon size="15" aria-hidden="true"><component :is="choice.icon" /></Icon>
                  {{ choice.label }}
                </span>
              </label>
            </div>
          </fieldset>

          <section class="wallpaper" aria-labelledby="wallpaper-title">
            <div class="wallpaper-row">
              <h3 id="wallpaper-title">背景</h3>
              <button type="button" class="action" :disabled="wallpaper?.pending" @click="emit('wallpaper-refresh')">
                换一张
              </button>
            </div>
            <p class="wallpaper-credit" role="status">
              <template v-if="wallpaper?.pending">正在加载壁纸…</template>
              <template v-else-if="wallpaper?.image">
                <a v-if="wallpaper.image.source" :href="wallpaper.image.source" target="_blank" rel="noopener noreferrer">{{ wallpaper.image.title }}</a>
                <template v-else>{{ wallpaper.image.title }}</template>
                <template v-if="wallpaper.image.pool === 'local'"> · 本地备用</template>
                <template v-if="wallpaper.image.author"> · {{ wallpaper.image.author }}</template>
                <template v-if="wallpaper.image.license">
                  · <a :href="wallpaper.image.licenseUrl" target="_blank" rel="noopener noreferrer">{{ wallpaper.image.license }}</a>
                  · <a :href="creditsUrl" target="_blank" rel="noopener">完整署名</a>
                </template>
              </template>
              <template v-else>俄勒冈海岸</template>
            </p>
          </section>

          <WallpaperReview
            v-if="user?.role === 'admin' && modalOpen"
            v-model="allowSensitive"
            @review-change="emit('wallpaper-review-change')"
          />

          <section class="account" aria-labelledby="account-title" :aria-busy="busy">
            <h3 id="account-title">账号</h3>
            <template v-if="user">
              <div class="account-row">
                <span>管理员 · {{ user.username }}</span>
                <button type="button" class="action" :disabled="busy" @click="signOut">退出登录</button>
              </div>
              <ConsoleLinks :user="user" />
            </template>
            <form v-else-if="showLogin" @submit.prevent="signIn">
              <label>
                管理员账号
                <input ref="usernameField" v-model.trim="username" autocomplete="username" maxlength="128" required />
              </label>
              <label>
                密码
                <input v-model="password" type="password" autocomplete="current-password" maxlength="256" required />
              </label>
              <div class="form-actions">
                <button type="button" class="action" :disabled="busy" @click="dismissLogin">取消</button>
                <button type="submit" class="action primary" :disabled="busy">登录</button>
              </div>
            </form>
            <button v-else-if="enabled" type="button" class="action guest" :disabled="busy" @click="openLogin">
              <span>访客账号</span>
              <span class="guest-link">登录管理员账号 <Icon size="10" aria-hidden="true"><ChevronRight /></Icon></span>
            </button>
            <p v-else>访客账号</p>
            <p v-if="message" class="account-message" role="status">{{ message }}</p>
          </section>
        </div>
      </div>
    </dialog>
  </div>
</template>

<script setup>
import { nextTick, onMounted, ref } from "vue";
import { useAnimate, useIntervalFn, usePreferredReducedMotion } from "@vueuse/core";
import { Icon } from "@vicons/utils";
import { ChevronRight, Cog, Desktop, Moon, Sun, Times } from "@vicons/fa";

import ConsoleLinks from "@/components/ConsoleLinks.vue";
import WallpaperReview from "@/components/WallpaperReview.vue";

defineProps({ wallpaper: Object });
const emit = defineEmits(["session-change", "wallpaper-refresh", "wallpaper-review-change"]);
const creditsUrl = `${import.meta.env.BASE_URL}licenses/wallpapers.txt`;

const themeChoices = [
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
  { value: "auto", label: "跟随系统", icon: Desktop },
];
const theme = defineModel("theme", { type: String, required: true });
const allowSensitive = defineModel("allowSensitive", { type: Boolean, required: true });

const trigger = ref(null);
const panel = ref(null);
const surface = ref(null);
const modalOpen = ref(false);
const expanded = ref(false);
const motionPreference = usePreferredReducedMotion();
const { animate: surfaceAnimation } = useAnimate(surface, {
  clipPath: [
    "inset(0 0 calc(100% - var(--settings-size)) calc(100% - var(--settings-size)) round calc(var(--settings-size) / 2))",
    "inset(0 0 0 0 round var(--settings-radius))",
  ],
}, {
  duration: 300,
  easing: "cubic-bezier(0.25, 0.72, 0.28, 1)",
  fill: "both",
  immediate: false,
});

const usernameField = ref(null);
const enabled = ref(false);
const user = ref(null);
const busy = ref(false);
const showLogin = ref(false);
const username = ref("");
const password = ref("");
const message = ref("");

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
  try {
    const session = await requestSession(endpoint, body);
    enabled.value = session.enabled;
    user.value = session.user;
    if (session.user?.role !== "admin") allowSensitive.value = false;
    emit("session-change", session.user);
    if (endpoint === "login") showLogin.value = false;
  } catch (error) {
    if (endpoint === "session" || endpoint === "logout") allowSensitive.value = false;
    message.value = error instanceof TypeError
      ? "登录服务连接失败，请稍后再试。"
      : error.message;
  } finally {
    busy.value = false;
  }
}

useIntervalFn(() => {
  if (allowSensitive.value && !busy.value) updateAccount("session");
}, 30_000);

onMounted(() => {
  if (import.meta.env.VITE_HOME_AUTH === "true") updateAccount("session");
});

function openSettings() {
  if (panel.value.open) return;
  panel.value.showModal();
  modalOpen.value = true;
  expanded.value = true;
  const animation = surfaceAnimation.value;
  if (animation) {
    animation.playbackRate = 1;
    animation.currentTime = 0;
    if (motionPreference.value === "reduce") animation.finish();
    else animation.play();
  }
  if (import.meta.env.VITE_HOME_AUTH === "true" && !busy.value) updateAccount("session");
}

async function requestClose() {
  if (!expanded.value) return;
  expanded.value = false;
  const dialog = panel.value;
  const animation = surfaceAnimation.value;
  if (animation && motionPreference.value !== "reduce") {
    animation.reverse();
    await animation.finished.catch(() => {});
  }
  dialog.close();
}

function closeOnBackdrop(event) {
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

function restoreSettings() {
  modalOpen.value = false;
  dismissLogin();
  username.value = "";
  trigger.value.focus({ preventScroll: true });
}

async function openLogin() {
  showLogin.value = true;
  await nextTick();
  usernameField.value?.focus();
}

function signIn() {
  const credentials = { username: username.value, password: password.value };
  password.value = "";
  return updateAccount("login", credentials);
}

function signOut() {
  return updateAccount("logout", {});
}
</script>

<style scoped>
.home-settings {
  --settings-size: 2.75rem;
  --settings-radius: var(--card-radius);
  --settings-top: max(1rem, env(safe-area-inset-top));
  --settings-right: max(1rem, env(safe-area-inset-right));
  --settings-divider: color-mix(in srgb, var(--ink) 15%, transparent);
  --settings-hover: color-mix(in srgb, var(--ink) 9%, var(--summary-bg));
  display: contents;
}

.settings-control {
  display: grid;
  place-items: center;
  width: var(--settings-size);
  height: var(--settings-size);
  padding: 0;
  border-radius: 50%;
  background: var(--summary-bg);
}

.settings-toggle {
  position: fixed;
  top: var(--settings-top);
  right: var(--settings-right);
  z-index: 10;
  color: var(--xigua-icon-ink);
  background: var(--glass-strong);
  box-shadow: var(--card-shadow);

  &:active {
    transform: scale(0.94);
  }
}

.settings-toggle[aria-expanded="true"] {
  opacity: 0;
}

.settings {
  position: fixed;
  inset: var(--settings-top) var(--settings-right) auto auto;
  width: min(22rem, calc(100% - var(--settings-right) - max(1rem, env(safe-area-inset-left))));
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  overflow: visible;
  border: 0;
  background: transparent;
  color: var(--ink);
  filter: drop-shadow(0 10px 18px #0003);
}

.settings-surface {
  position: relative;
  max-height: calc(100dvh - var(--settings-top) - max(1rem, env(safe-area-inset-bottom)));
  overflow: auto;
  overscroll-behavior: contain;
  padding: 1rem;
  border: 1px solid var(--card-border);
  border-radius: var(--settings-radius);
  background: var(--glass-strong);
  -webkit-backdrop-filter: blur(28px) saturate(1.5);
  backdrop-filter: blur(28px) saturate(1.5);
  box-shadow: var(--card-shadow);
}

.settings::backdrop {
  background: transparent;
  transition: background-color 300ms ease;
}

.settings[data-expanded="true"]::backdrop {
  background: #10282b48;
}

@starting-style {
  .settings[data-expanded="true"]::backdrop {
    background: transparent;
  }
}

.close-button {
  position: absolute;
  top: -1px;
  right: -1px;
  border: 0;
  background: transparent;
}

.close-button > span {
  display: grid;
  grid-area: 1 / 1;
  transition: opacity 180ms ease, transform 240ms ease;
}

.close-cross,
.settings[data-expanded="true"] .close-cog {
  opacity: 0;
  transform: rotate(-55deg) scale(0.65);
}

.settings[data-expanded="true"] .close-cross {
  opacity: 1;
  transform: none;
}

.settings-content {
  opacity: 0;
  transform: translateY(-0.25rem);
  transition: opacity 120ms ease, transform 140ms ease;
}

.settings[data-expanded="true"] .settings-content {
  opacity: 1;
  transform: none;
  transition: opacity 180ms 65ms ease, transform 220ms 45ms ease;
}

.settings h2 {
  padding-right: var(--settings-size);
  font-size: 1.125rem;
  line-height: 1.35;
}

.settings h3,
.settings legend {
  margin: 0 0 0.55rem;
  padding: 0;
  font-size: 0.875rem;
  font-weight: 650;
}

.home-settings button {
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.home-settings button:disabled {
  opacity: 0.55;
  cursor: wait;
}

.home-settings button:hover:not(:disabled) {
  background: var(--settings-hover);
}

.home-settings button:focus-visible,
.account input:focus-visible,
.options input:focus-visible + .theme-option {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

.home-settings .close-button:focus-visible {
  outline-offset: -5px;
}

.theme-options {
  min-width: 0;
  margin: 1rem 0;
  padding: 0;
  border: 0;
}

.options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.375rem;
}

.options label {
  position: relative;
  cursor: pointer;
}

.options input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.theme-option,
.action,
.account form input {
  border: 1px solid var(--settings-divider);
  border-radius: var(--xigua-control-radius);
  background: var(--card-bg);
  color: inherit;
}

.theme-option {
  display: grid;
  min-height: 3.5rem;
  place-content: center;
  justify-items: center;
  gap: 0.3rem;
  padding: 0.4rem 0.15rem;
  font-size: 0.8125rem;
  text-align: center;
}

.options label:hover .theme-option {
  background: var(--settings-hover);
}

.options input:checked + .theme-option {
  border-color: var(--focus-ring);
  background: var(--highlight-bg);
  font-weight: 650;
}

.account,
.wallpaper {
  padding-top: 0.85rem;
  border-top: 1px solid var(--settings-divider);
  font-size: 0.875rem;
}

.wallpaper {
  padding-bottom: 0.85rem;
}

.wallpaper-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.wallpaper-row h3 {
  margin: 0;
}

.wallpaper-credit {
  margin-top: 0.4rem;
  color: var(--ink-soft);
  font-size: 0.8125rem;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.wallpaper-credit a {
  text-decoration: underline;
  text-underline-offset: 0.15em;
}

.account-row,
.form-actions,
.guest,
.guest-link {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.account-row,
.guest {
  justify-content: space-between;
}

.action {
  min-height: 2.5rem;
  padding: 0.45rem 0.65rem;
}

.guest {
  width: 100%;
  text-align: start;
}

.guest-link {
  color: var(--ink-soft);
}

.account form,
.account form label {
  display: grid;
  gap: 0.4rem;
}

.account form {
  gap: 0.75rem;
}

.account form input {
  width: 100%;
  padding: 0.55rem;
  font: inherit;
}

.form-actions {
  justify-content: end;
}

.primary {
  background: var(--highlight-bg);
  font-weight: 650;
}

.account-message {
  margin-top: 0.6rem;
  color: var(--ink-soft);
}
</style>
