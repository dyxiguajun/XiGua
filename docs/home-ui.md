# 首页分栏、搜索与共用界面

## 开发基线

正式站点的基线是 `8a22d04`。三条分栏分支上的同一布局改动已通过 `a91b1e8` 进入该历史。以此为基线可保留设备状态、音乐、天气、B 站同步和壁纸质量规则。

### 参考实现

| 参考 | 采用的交互及应用位置 |
| --- | --- |
| [imsyy/home](https://github.com/imsyy/home)、[SNav 搜索源码](https://github.com/imsyy/SNav/tree/f689fad/src/components/SearchInput) | 延续 XiGua 已复用的主页分区。参考 SNav 将输入框和引擎状态分离的做法，跨滚动状态始终保留一个输入框。 |
| [Dashy MinimalSearch](https://github.com/Lissy93/dashy/blob/98fc80b/src/components/MinimalView/MinimalSearch.vue)、[Homepage 搜索](https://gethomepage.dev/widgets/info/search/)、[Startpage](https://github.com/ZehJulianLp/startpage) | 主页搜索优先于天气和工具卡片，保留引擎选择与本地文章入口。沿用已有 Dashy 许可说明。 |
| [Motion 布局动画](https://motion.dev/docs/vue-layout-animations)、[VueUse 观察器](https://vueuse.org/core/useIntersectionObserver/)、[VueUse Motion](https://github.com/vueuse/motion) | 布局位置交给 CSS，滚动观察只切换表面样式；动画使用 opacity、transform，遵循减少动态效果。 |
| [Reka UI Dialog](https://reka-ui.com/docs/components/dialog)、[shadcn-vue](https://github.com/unovue/shadcn-vue) | 保留原生对话框进行焦点约束、Escape 关闭和按键焦点返回。颜色、尺寸和动效从同一份 CSS 读取。 |

## 共用界面

`xigua/static/ui.css` 是共享入口。Vite 同时将它暴露为 `assets/ui.css`，供 AI Farm 等静态功能页使用。另一项目可复制版本固定的此文件或在自己的构建中引入。

- 统一字体为 `--xigua-font-sans`；卡片、内层区域、胶囊分别用 26 px、18 px 和全圆角。触控目标以 44 px 为基准。
- `--xigua-glass` 用于内容容器，`--xigua-glass-strong` 用于置顶搜索及导航。保持日夜文字对比度，语义用色由页面负责。
- `.xigua-dock` 是胶囊导航，`.xigua-control` 提供原有触控及焦点约定。跨页共用 `xigua-theme` 偏好，支持跟随系统。
- 160 ms 用于控件和列表行，280 ms 用于面板和状态变化，360 ms 用于首屏，450 ms 用于壁纸。减少动态效果时取消这些动画。避免在可滚动容器本身做变换。
- Progress 是独立仓库，当前以共享样式作为后续接入约定。本站继续链接已部署 Progress。

## 验收与隔离预览

桌面右栏可单独滚动，搜索占据右栏自己的固定网格行，左栏保持原滚动位置。手机使用文档滚动，搜索以 CSS sticky 吸顶。按 `/` 聚焦搜索，输入或对话框打开时保留原键盘行为。状态链接应滚到搜索栏下方。切换主题、翻滚动位置以及关闭设置，都应保留输入和引擎。

主页的「项目作品」与静态站共用 `xigua.toml` 的 `[[projects]]`。可加 `group`、`source`、`demo` 和 `aliases`。导览复用 [UI Lab f0d6ce9](https://github.com/dyxiguajun/XiGua/commit/f0d6ce9) 的 Embla 策略。未筛选时沿当前组浏览；搜索栏选「站内项目」提交后，导览沿当前结果浏览。按 Escape 后恢复打开卡片的焦点与滚动位置；减少动态效果下切换立即到位。

预览用单独的网页容器和 `deploy/nginx.home-preview.conf`，绑定 NAS 回环端口，通过 Tailscale Serve 提供浏览。可读取正式站已经公开的天气、状态和壁纸目录，博客同步目录只读挂载。预览的会话端点始终返回访客身份。生产发布沿用双方确认的发布入口。
