# 参与 XiGua

欢迎通过 [Issues](https://github.com/dyxiguajun/XiGua/issues)反馈构建、部署或使用问题。提交前可以先搜索相似问题。描述遇到的现象、预期结果、复现步骤，以及相关的 Python、Node.js 或 Docker 版本。附上精简后的日志或截图，并移除凭据及私有地址。

## 开始修改

从 [README 的本机预览](README.md#在本机预览)开始。初次贡献可以从改进配置示例、修复文档链接或补充能复现具体问题的测试入手。

- `homepage/` 包含 Vue 首页。改导航入口时，编辑 `homepage/src/assets/siteLinks.json`。
- `xigua/` 包含 Python 生成器，`posts/` 包含示例文章。
- `deploy/` 和 `compose.yaml` 包含部署配置。

## 提交前验证

在仓库根目录运行与改动相关的检查。

```sh
python -m pip install -e ".[dev]"
python -m pytest
xigua build
npm --prefix homepage ci --ignore-scripts
npm --prefix homepage run build
```

如果修改了模板或导航，打开构建后的页面并检查链接。修改 Docker 配置时，用 `docker compose config --quiet` 验证。PR 描述里写明解决的问题、改动的行为和跑过的检查，界面变动可附前后截图。
