const states = { acquire: "待获取", verify: "待验证" };
const categories = {
  "llm-api": "AI API", "cloud-compute": "云计算", storage: "存储", license: "软件许可",
  education: "教育", network: "网络", security: "安全", "cloud-platform": "云平台",
};
const freeTypes = { perpetual: "长期免费", "renewing-quota": "周期额度", trial: "试用", "trial-credit": "试用额度", credits: "赠送额度" };
const yesNo = (value) => value === true ? "是" : value === false ? "否" : value === "conditional" ? "视条款而定" : "未核实";
const day = (stamp) => stamp?.slice(0, 10) ?? "未注明";
const pageSize = 12;

export function radarUI({ get, el, line, request, actionButton, note, registered, prepareRegistration }) {
  let snapshot, selected, loading;
  let page = 0;

  function officialLink(url, title) {
    if (!url) return null;
    const link = el("a", title);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  }

  async function setState(candidate, state) {
    await request("/api/radar/queue", { id: candidate.id, state });
    await load();
    note(state === "remove" ? "已移出候选待办。" : "已加入" + states[state] + "。");
  }

  function row(candidate, queueState) {
    const article = el("article", null, "resource radar-row");
    const title = el("div");
    title.append(el("h3", candidate.name),
      el("p", [categories[candidate.category] ?? candidate.category, freeTypes[candidate.freeType] ?? candidate.freeType,
        queueState].filter(Boolean).join(" · "), "meta"));
    const button = actionButton("查看详情", () => {
      selected = candidate.id;
      renderDetail();
      get("radar-detail").focus({ preventScroll: true });
      get("radar-detail").scrollIntoView({ block: "nearest" });
    });
    button.setAttribute("aria-label", "查看 " + candidate.name + " 详情");
    article.append(title, button);
    return article;
  }

  function renderDetail() {
    const panel = get("radar-detail");
    const queued = snapshot.queue.find(({ id }) => id === selected);
    const current = snapshot.items.find(({ id }) => id === selected);
    const item = current ?? queued?.candidate;
    panel.hidden = !item;
    if (!item) return;
    const owned = registered().some((resource) => resource.radarId === item.id);
    const header = el("div", null, "section-title");
    header.append(el("h3", item.name), el("span", owned ? "已获取" : queued ? states[queued.state] : "发现", "state"));
    const fields = [
      ["供应商", item.provider || "未注明"],
      ["申请条件", "需银行卡 " + yesNo(item.terms.card) + " · 需手机 " + yesNo(item.terms.phone) + " · 可商用 " + yesNo(item.terms.commercial)],
      ["目录有效期", item.expires ? day(item.expires) : item.noExpiry ? "目录标记为无固定期限" : "未注明"],
      ["目录核验日期", day(item.verifiedAt)],
      ["官方计划限制", item.limits || "目录未提供，请查阅官方条款。"],
      ["补充说明", item.notes],
    ];
    const dl = el("dl", null, "radar-facts");
    for (const [label, value] of fields) if (value) dl.append(el("dt", label), el("dd", value));
    const links = el("div", null, "status-tools");
    const official = officialLink(item.url, "打开官方计划");
    const source = officialLink(item.sourceUrl, "核验来源");
    if (official) links.append(official);
    if (source && item.sourceUrl !== item.url) links.append(source);
    const tools = el("div", null, "status-tools");
    if (!owned) {
      for (const [state, label] of Object.entries(states)) {
        if (queued?.state !== state) tools.append(actionButton("加入" + label, () => setState(item, state)));
      }
      if (queued) {
        tools.append(actionButton("已获得，去登记", () => prepareRegistration(item)),
          actionButton("移出待办", () => setState(item, "remove")));
      }
    }
    const info = [item.sourceName, item.status === "verified" ? "目录已核验" : "目录待核验",
      item.freshness ? ({ fresh: "来源近期更新", stale: "来源待复核", expired: "目录已到期", unknown: "来源新鲜度未知" }[item.freshness]) : null,
      !current ? "已保存的候选快照" : null,
      current && queued && item.hash && queued.candidate.hash !== item.hash ? "来源条款自加入后有变化" : null];
    panel.replaceChildren(header, el("p", item.summary || "", "details"), dl,
      el("p", info.filter(Boolean).join(" · "), "meta"), links, tools);
  }

  function render() {
    if (!snapshot) return;
    const owned = new Set(registered().map(({ radarId }) => radarId).filter(Boolean));
    const queue = snapshot.queue.filter(({ id }) => !owned.has(id));
    const queued = new Map(queue.map((entry) => [entry.id, entry]));
    const keyword = get("radar-search").value.trim().toLowerCase();
    const category = get("radar-category");
    const existingCategory = category.value;
    const options = [...new Set(snapshot.items.map(({ category }) => category).filter(Boolean))].sort();
    const all = el("option", "全部分类");
    all.value = "";
    category.replaceChildren(all, ...options.map((id) => {
      const option = el("option", categories[id] ?? id);
      option.value = id;
      return option;
    }));
    category.value = options.includes(existingCategory) ? existingCategory : "";
    const items = snapshot.items.filter((item) => (!category.value || item.category === category.value) &&
      (!keyword || [item.name, item.provider, item.category, item.summary].some((value) => value.toLowerCase().includes(keyword))));
    const pages = Math.max(1, Math.ceil(items.length / pageSize));
    page = Math.min(page, pages - 1);
    const rows = items.slice(page * pageSize, (page + 1) * pageSize);
    get("radar-items").replaceChildren(...(rows.length ? rows.map((item) => row(item, owned.has(item.id) ? "已获取" : states[queued.get(item.id)?.state])) :
      [line(snapshot.status === "disabled" ? "此预览尚未配置 Radar 来源。" : "没有符合条件的候选。")]));
    get("radar-queue").replaceChildren(...(queue.length ? queue.map(({ candidate, state }) => row(candidate, states[state])) :
      [line("暂无待获取或待验证的候选。")]));
    const label = { connected: "实时目录", stale: "上一次目录快照", unavailable: "目录暂不可用", disabled: "目录未配置" }[snapshot.status];
    get("radar-status").textContent = label + " · " + snapshot.items.length + " 项候选 · " + queue.length + " 项待办" +
      (snapshot.generatedAt ? " · 目录日期 " + day(snapshot.generatedAt) : "");
    get("radar-page").textContent = items.length + " 个结果 · " + (page + 1) + " / " + pages + " 页";
    get("radar-prev").disabled = !page;
    get("radar-next").disabled = page >= pages - 1;
    renderDetail();
  }

  async function load() {
    if (loading) return loading;
    get("radar-refresh").disabled = true;
    loading = (async () => {
      try { snapshot = await request("/api/radar"); render(); }
      finally { loading = null; get("radar-refresh").disabled = false; }
    })();
    return loading;
  }

  get("radar-refresh").addEventListener("click", () => void load().catch((error) => note(error.message)));
  get("radar-search").addEventListener("input", () => { page = 0; render(); });
  get("radar-category").addEventListener("change", () => { page = 0; render(); });
  get("radar-prev").addEventListener("click", () => { page--; render(); });
  get("radar-next").addEventListener("click", () => { page++; render(); });
  return { load, render };
}
