import { previewUrl } from "./preview-url.js";

let motionRuntime = null;
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  import("/assets/xigua-art/motion.js").then(mod => {
    motionRuntime = mod;
    mod.mountNullWave(document.getElementById("previews"), { axis: "y", distance: 18 });
  }).catch(() => {});
}

if (location.hostname === "dev.dyxiguajun.dpdns.org" && location.protocol === "https:") {
  try {
    if (document.cookie.split(";").some(pair => pair.trim() === "__Secure-xg-glass=1")) {
      document.documentElement.setAttribute("data-dev-glass", "");
    }
  } catch { /* Cookie access is optional. */ }
}

const sections = {
  "home-previews": [
    ["homepage-search", "个人主页 · 搜索与布局", "屏顶搜索、独立滚动与灰阶玻璃"],
    ["homepage-search-alignment", "主页 · 搜索居中与滚动回弹", "搜索文字居中，滚动释放速度决定回弹幅度。"],
    ["homepage-rba-settings", "主页 · 壁纸与设置", "RBA 高清壁纸与新版设置面板。"],
    ["homepage-about-lite", "About 轻量模式", "标准 3D 与低渲染负载页面独立对照。"],
    ["homepage", "个人主页", "首页搜索、滚动与界面"],
    ["homepage-integration", "主页功能合并版", "保留公网排版，验收引擎、联想和馆藏分类。"],
  ],
  "site-previews": [
    ["ai-farm", "AI Farm 私有工作台", "等待工作台的部署记录。"],
    ["progress", "Progress 开发版", "等待独立的 Progress 功能预览。"],
  ],
  "lab-previews": [
    ["ui-lab", "UI Lab", "共享主题与控件样例。"],
    ["experience", "主页产品体验", "高清插画馆藏、居中搜索与引擎管理"],
    ["mac-data", "macOS 数据采集", "等待通过授权验证的 Mac 数据入口。"],
    ["ai-farm-plan", "AI Farm 项目企划", "当前能力、跨设备协作和近期验收。"],
  ],
};

const template = document.querySelector("#preview-card");
const filters = document.querySelector("#filters");
const search = document.querySelector("#search");
const readyOnly = document.querySelector("#ready");
const summary = document.querySelector('[role="status"]');
const retryAll = document.querySelector("#retry-all");
const empty = document.querySelector("#empty");
const format = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
const items = [];

const groupOrder = ["all", "home-previews", "site-previews", "lab-previews"];

function filter(animated = false) {
  const group = filters.querySelector('[name="group"]:checked').value;
  const catBox = filters.querySelector(".categories");
  if (catBox) catBox.dataset.catIdx = String(Math.max(0, groupOrder.indexOf(group)));
  const query = search.value.trim().toLowerCase();
  let shown = 0, ready = 0, loading = 0, staggerIndex = 0;
  for (const { slot, card, section, keywords } of items) {
    const state = card.dataset.state;
    const hide = (group !== "all" && group !== section.id) || (readyOnly.checked && state !== "ready")
      || !keywords.includes(query);
    if (!hide) shown++;
    if (state === "ready") ready++;
    if (state === "loading") loading++;
    if (animated && motionRuntime) {
      motionRuntime.transitionSlotVisibility(slot, !hide, { staggerIndex: !hide ? staggerIndex++ : 0 });
    } else {
      slot.hidden = hide;
      delete slot.dataset.xgSlotHidden;
    }
  }
  for (const section of document.querySelectorAll("#previews section")) {
    section.hidden = !section.querySelector('.preview-slot:not([hidden]):not([data-xg-slot-hidden="true"])');
  }
  summary.textContent = `显示 ${shown} 项 · 共 ${ready} 项可验收` + (loading ? ` · ${loading} 项读取中` : "");
  retryAll.hidden = ready + loading === items.length;
  empty.hidden = shown > 0;
  if (!shown) empty.querySelector("p").textContent = loading ? "仍在读取记录，可以先查看全部项目。" : "没有匹配的预览项目。";
}

async function load(id) {
  try {
    const response = await fetch(`/dev/${id}.json`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (response.status === 404 || response.status === 204) return {};
    if (!response.ok) return { error: "请检查连接后重试" };
    const record = await response.json();
    if (!record || typeof record !== "object" || Array.isArray(record)) return { error: "记录格式异常" };
    const url = previewUrl(record, location.href);
    const invalid = !url && ("port" in record || "path" in record);
    return { record, url, error: invalid ? "预览地址无效" : "" };
  } catch (error) {
    return { error: error.name === "TimeoutError" ? "请求超时" : "无法读取记录" };
  }
}

async function refresh(item) {
  const { card, id, name, missing } = item;
  const retry = card.querySelector(".retry");
  const state = card.querySelector(".state");
  const hint = card.querySelector(".metadata span");
  card.setAttribute("aria-busy", "true");
  card.dataset.state = "loading";
  state.textContent = "读取中";
  hint.textContent = "";
  retry.setAttribute("aria-disabled", "true");

  const { record = {}, url, error } = await load(id);
  const description = typeof record.description === "string" ? record.description : missing;
  const commit = typeof record.commit === "string" && /^[a-f0-9]{7,40}$/.test(record.commit) ? record.commit : "";
  card.querySelector(".description").textContent = description;
  item.keywords = `${id} ${name} ${description} ${url ? commit : ""}`.toLowerCase();
  card.dataset.state = url ? "ready" : error ? "error" : "waiting";
  state.textContent = url ? "可验收" : error ? "读取失败" : "接入中";
  const destination = document.querySelector(`[data-destination="${id}"]`);
  const hadFocus = document.activeElement === retry;
  const link = card.querySelector("a");
  if (url) {
    link.href = url;
    link.setAttribute("aria-label", `打开预览：${name}`);
    link.hidden = false;
    retry.hidden = true;
    if (destination) {
      destination.href = url;
      destination.removeAttribute("aria-disabled");
      destination.removeAttribute("title");
    }
    card.querySelector("code").textContent = commit.slice(0, 12);
    const value = record.updatedAt;
    const date = new Date(typeof value === "string" || typeof value === "number" ? value : NaN);
    if (Number.isFinite(date.getTime())) {
      const time = card.querySelector("time");
      time.dateTime = date.toISOString();
      time.textContent = format.format(date);
    }
  } else {
    hint.textContent = error || "暂无部署记录";
    if (destination) destination.title = hint.textContent;
    retry.hidden = false;
    retry.removeAttribute("aria-disabled");
  }
  card.setAttribute("aria-busy", "false");
  filter(false);
  if (hadFocus) (item.slot.hidden ? search : url ? link : retry).focus();
}

// Mount all slots in directory order before any deployment record can resolve.
for (const [sectionId, entries] of Object.entries(sections)) {
  const section = document.getElementById(sectionId);
  for (const [id, name, missing] of entries) {
    const slot = template.content.firstElementChild.cloneNode(true);
    const card = slot.querySelector(".preview");
    card.querySelector("h3").textContent = name;
    card.querySelector(".description").textContent = missing;
    section.append(slot);
    const item = { id, name, missing, section, slot, card, keywords: `${id} ${name} ${missing}`.toLowerCase() };
    items.push(item);
    const retry = card.querySelector(".retry");
    retry.setAttribute("aria-label", `重新读取${name}的记录`);
    retry.addEventListener("click", () => {
      if (card.dataset.state === "loading") return;
      refresh(item);
      filter(false);
    });
  }
}

filters.addEventListener("input", () => filter(true));
document.addEventListener("keydown", event => {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === "/" && !event.target.closest("input, textarea, select, [contenteditable]")) {
    event.preventDefault();
    search.focus();
  } else if (event.key === "Escape" && document.activeElement === search) {
    event.preventDefault();
    if (search.value) { search.value = ""; filter(true); }
    else search.blur();
  }
});
document.querySelector("#reset").addEventListener("click", () => {
  filters.querySelector('[value="all"]').checked = true;
  search.value = "";
  readyOnly.checked = false;
  filter(true);
  search.focus();
});
retryAll.addEventListener("click", () => {
  for (const item of items) {
    if (item.card.matches('[data-state="error"], [data-state="waiting"]')) refresh(item);
  }
  summary.focus({ preventScroll: true });
  filter(false);
});
filters.hidden = false;
filter(false);
items.forEach(refresh);
