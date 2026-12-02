const entries = [
  ["experience", "主页产品体验", "高清插画馆藏、居中搜索与引擎管理"],
  ["homepage", "个人主页", "首页搜索、滚动与界面"],
  ["ai-farm", "AI Farm 私有工作台", "等待真实 Windows 数据的授权预览。"],
  ["progress", "Progress 开发版", "等待独立的 Progress 功能预览。"],
  ["mac-data", "macOS 数据采集", "等待通过授权验证的 Mac 数据入口。"],
  ["ui-lab", "UI Lab", "共享主题与控件样例。"],
];

const list = document.querySelector("#previews");
const template = document.querySelector("#preview-card");
const format = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });

function previewUrl(record) {
  if (!Number.isInteger(record.port) || record.port < 1 || record.port > 65535
    || typeof record.path !== "string" || !/^\/(?![\/\\])/.test(record.path)
    || record.path.includes("\\")) return null;
  const origin = new URL(location.href);
  origin.port = record.port;
  const url = new URL(record.path, origin);
  return url.origin === origin.origin ? url : null;
}

async function load(id) {
  try {
    const response = await fetch(`/dev/${id}.json`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

function render([, name, missing], record) {
  const card = template.content.cloneNode(true);
  const input = record && typeof record === "object" ? record : {};
  const url = previewUrl(input);
  const date = new Date(input.updatedAt);
  card.querySelector("h2").textContent = name;
  card.querySelector(".state").textContent = url ? "可验收" : "接入中";
  card.querySelector(".description").textContent = typeof input.description === "string" ? input.description : missing;

  if (url) {
    const link = card.querySelector("a");
    link.href = url;
    link.hidden = false;
    if (/^[a-f0-9]{7,40}$/.test(input.commit)) card.querySelector("code").textContent = input.commit.slice(0, 12);
    if (Number.isFinite(date.getTime())) {
      const time = card.querySelector("time");
      time.dateTime = date.toISOString();
      time.textContent = format.format(date);
    }
  }
  return card;
}

const records = await Promise.all(entries.map(([id]) => load(id)));
list.replaceChildren(...entries.map((entry, i) => render(entry, records[i])));
list.setAttribute("aria-busy", "false");
