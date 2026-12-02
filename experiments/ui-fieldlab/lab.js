const works = [
  [
    "Fuse.js",
    "组件",
    "krisk/Fuse",
    "用一个索引搜索标题、主题和复用建议。当前页面直接运行 Fuse 7.1.0。",
  ],
  [
    "Open Props",
    "组件",
    "argyleink/open-props",
    "将圆角、缓动曲线与阴影统一为 CSS 变量。这些卡片直接使用 1.7.16 的设计令牌。",
  ],
  [
    "Anthony Fu",
    "个人站",
    "antfu/antfu.me",
    "用文章和项目作为探索入口。可以先复用栏目层级，再决定动效的密度。",
  ],
  [
    "無名主页",
    "个人站",
    "imsyy/home",
    "背景摄影建立氛围，前景玻璃卡片承载导航。适合与 XiGua 现有壁纸切换一起验收。",
  ],
  [
    "Motion",
    "动效",
    "motiondivision/motion",
    "适合搜索框在两个布局之间共享位置的动画。当前实验通过单个 sticky 输入框保留焦点。",
  ],
  [
    "Barba",
    "动效",
    "barbajs/barba",
    "适合多页面过渡。接入时需要复测浏览器返回、焦点和文档标题。",
  ],
  [
    "Lenis",
    "动效",
    "darkroomengineering/lenis",
    "适合叙事页面的平滑滚动。嵌套滚动区和触屏手势需要单独验收。",
  ],
  [
    "Floating UI",
    "组件",
    "floating-ui/floating-ui",
    "让候选菜单在吸顶后自动避开视口边缘，适用于后续搜索建议层。",
  ],
  [
    "Quartz",
    "个人站",
    "jackyzha0/quartz",
    "个人知识花园用双向链接引导下一次阅读，适合文章之间的相关内容卡。",
  ],
  [
    "Starlight",
    "组件",
    "withastro/starlight",
    "参考文档导航的键盘入口和搜索反馈，把引导放在用户需要的位置。",
  ],
  [
    "daisyUI",
    "组件",
    "saadeghi/daisyui",
    "用语义配色连接不同卡片，切换主题时同时检查表单、提示和弹层。",
  ],
  [
    "Vaul",
    "组件",
    "emilkowalski/vaul",
    "适合移动端抽屉。主页已有 Vue 技术栈，可参考手势体验并评估接入成本。",
  ],
].map(([name, group, repo, note]) => ({ name, group, repo, note }));
const byId = (id) => document.getElementById(id);
const query = byId("query");
const detail = byId("detail");
const fuse = new Fuse(works, {
  keys: ["name", "group", "note", "repo"],
  threshold: 0.32,
  ignoreLocation: true,
});
let group = "全部";
let carousel;
let opener;
function openWork(results, startIndex, trigger) {
  opener = trigger;
  const slides = results.map((work) => {
    const slide = document.createElement("article");
    for (const [tag, value] of [
      ["small", work.group],
      ["h2", work.name],
      ["p", work.note],
    ]) {
      const part = document.createElement(tag);
      part.textContent = value;
      slide.append(part);
    }
    return slide;
  });
  byId("slides").replaceChildren(...slides);
  detail.showModal();
  carousel = EmblaCarousel(byId("viewport"), {
    startIndex,
    loop: false,
    breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
  });
  function update() {
    const index = carousel.selectedScrollSnap();
    slides.forEach((slide, i) => (slide.inert = i !== index));
    byId("source").href = `https://github.com/${results[index].repo}`;
    byId("position").textContent =
      `${index + 1} / ${results.length} · ${results[index].name}`;
    byId("prev").disabled = !carousel.canScrollPrev();
    byId("next").disabled = !carousel.canScrollNext();
  }
  carousel.on("select", update);
  update();
}
byId("prev").onclick = () => carousel.scrollPrev();
byId("next").onclick = () => carousel.scrollNext();
detail.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    if (event.key === "ArrowLeft") carousel.scrollPrev();
    else carousel.scrollNext();
  }
});
detail.addEventListener("close", () => {
  carousel.destroy();
  opener.focus({ preventScroll: true });
});
function render() {
  const text = query.value.trim();
  const matches = text ? fuse.search(text).map((hit) => hit.item) : works;
  const results = matches.filter(
    (work) => group === "全部" || work.group === group,
  );
  byId("count").textContent = `${results.length} 件作品`;
  byId("cards").replaceChildren(
    ...results.map((work) => {
      const card = document.createElement("button");
      card.className = "card";
      for (const [tag, value] of [
        ["small", work.group],
        ["strong", work.name],
        ["span", work.note.split("。")[0]],
      ]) {
        const part = document.createElement(tag);
        part.textContent = value;
        card.append(part);
      }
      card.onclick = () => openWork(results, results.indexOf(work), card);
      return card;
    }),
  );
  if (!results.length)
    byId("cards").textContent =
      "没有匹配的作品。试试其他关键词或选择「全部」。";
}
for (const label of ["全部", "个人站", "动效", "组件"]) {
  const button = document.createElement("button");
  button.textContent = label;
  button.setAttribute("aria-pressed", String(label === group));
  button.onclick = () => {
    group = label;
    for (const peer of button.parentNode.children)
      peer.setAttribute("aria-pressed", String(peer === button));
    render();
  };
  byId("filters").append(button);
}
query.addEventListener("input", render);
document.addEventListener("keydown", (event) => {
  if (
    !detail.open &&
    (event.ctrlKey || event.metaKey) &&
    event.key.toLowerCase() === "k"
  ) {
    event.preventDefault();
    query.focus();
    query.select();
  }
});
byId("theme").onclick = () => {
  const dark = document.documentElement.toggleAttribute("data-dark");
  byId("theme").setAttribute("aria-pressed", String(dark));
};
const dock = document.querySelector(".dock");
function pin() {
  dock.classList.toggle("pinned", dock.getBoundingClientRect().top <= 9);
}
addEventListener("scroll", pin, { passive: true });
pin();
render();
