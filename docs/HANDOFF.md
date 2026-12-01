# XiGua 跨设备交接

更新于 2026-12-01。这是临时开发策划。任务完成后，将仍适用的使用说明和验收方法并入相应的长期文档，再删除此页。

## 从这里开始

```bash
git clone --branch codex/xigua-handoff https://github.com/dyxiguajun/XiGua.git
cd XiGua
python3 -m venv .venv
.venv/bin/python -m pip install -e '.[dev]'
.venv/bin/python -m pytest
npm --prefix homepage ci --ignore-scripts
node --test homepage/tests/wallpapers.test.js
npm --prefix homepage run build
```

推荐 Node.js 24、Python 3.13。Vue 开发预览用 `npm --prefix homepage run dev`。测试博客构建用 `.venv/bin/xigua build`。NAS 模式的首页通过 `VITE_HOME_STATUS=true` 和 `VITE_HOME_AUTH=true` 启用状态和登录区。单独运行 Vite 可看页面布局，验证这两个功能时须接入本地测试接口或隔离的 Compose 实例。

## 已发布到 NAS

- 正式站运行交接提交 3eca645。已在公开站点检查桌面与窄屏字标、头像阴影、状态图、天气、博客与 RSS。管理员访问控制在正式站检查了访客拒绝，在隔离 Compose 验证了登录、监控与壁纸审核。
- 发布已有 B 站同步服务的站点时，保留 compose.bilibili.yaml。它把同步产出以只读方式挂载给网页容器。发布后核对 RSS 和搜索索引是否来自同步服务当前产出。
- Windows 设备已在真实 NAS 上报前台程序和资源采样。Android 真机暂停与权限撤销仍待验证。

## 当前状态和续开发顺序

1. **首页状态图表。** 已上线。公开卡片展示 Gatus 每个公开服务最近最多 10 次探测，设备复用 Font Awesome 图标。管理员详情通过 vue-charts 显示响应时间趋势。公开 Chrome 桌面与窄视口验证了真实探测、键盘导航和访客权限。管理员数据已在隔离服务验证，正式管理员会话的完整界面可在有权限的设备上复核。入口见 [StatusPanel.vue](../homepage/src/components/StatusPanel.vue) 和 [home_status.py](../deploy/home_status.py)。
2. **首页壁纸。** 已上线。LoliAPI 与维基共享资源用于管理员候选审核，公开轮换使用已审核图片和固定版本的「望海」，俄勒冈海岸作为本地回退。扩充时优先找提供真实横竖屏场景壁纸、可核对逐图授权、可在浏览器实际获取的来源。先抽查构图并测试跨域和失败回退。入口见 [wallpapers.js](../homepage/src/wallpapers.js) 和 [壁纸署名](../homepage/public/licenses/wallpapers.txt)。新来源从 [九类壁纸源 Reference](wallpaper-sources.md) 开始复查。
3. **博客和 RSS。** B 站公开图文单向同步到博客，RSS 入口和订阅页已上线。修改同步前先读 [B 站同步说明](bilibili-sync.md)。验证现有文章、订阅页、RSS XML 和图片可用。
4. **私有活动与监控。** 继续复用 ActivityWatch、Syncthing、Homepage 和 Beszel。 [数字生活文档](digital-life.md) 给出本地配置方式。Android 可读取官方客户端导出的历史文件，生产自动上传须先验证暂停和撤销权限后的行为。

## 发布前检查

- `main` 推送会触发 GitHub Pages。交接分支用于跨设备继续开发。NAS 发布依照仓库已有 Compose 配置，先在隔离环境验证，再按变更范围更新服务。
- GitHub 仓库公开。凭据、设备密钥、私有地址、活动数据库、真实测试样本和运行日志只能从授权设备单独获取。
- 保留公开接口与管理员接口的权限边界。前端、接口测试和构建通过后，分别记下真实部署、模拟视口和物理设备的验收结果。
