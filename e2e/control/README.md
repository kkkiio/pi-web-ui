# control-piwebui

在独立的 Pi 会话里逐步操作 Web UI，随时查看会话记录、保存截图和无障碍树。完整示例见 [Lens](../../docs/featuremap/lens.md)。

## 准备环境

从仓库根目录运行。首次使用先执行 `npm ci` 和 `npx playwright install chromium`。前端有改动时重新构建，在新终端中重新设置 PATH。

```bash
npm run build:web
export PATH="$PWD/e2e/control:$PATH"
```

## 快速试用

```bash
control-piwebui launch --fixture lens
control-piwebui doctor --json
control-piwebui browser open
control-piwebui agent prompt --text "Show the Lens references."
control-piwebui browser wait --role heading --name "Parser references"
control-piwebui browser snapshot --path artifacts/lens/reply.txt
control-piwebui browser screenshot --path artifacts/lens/reply.png
control-piwebui stop
```

## 选择会话

- `launch` 创建临时工作区、Pi 配置、会话目录和浏览器。默认使用 Git，传入 `--no-git` 可验证普通目录。用 `--headed` 查看浏览器窗口。
- 默认操作最近启动的实例。并行验证时，从 `launch --json` 取出 `run`，在每个终端分别设置 `PIWEBUI_CONTROL_RUN` 或对后续命令传入 `--run <dir>`。
- `--fixture` 使用预设回复。使用 `--model` 时需提供对应服务的环境变量，可能产生费用。临时工作区不能限制真实模型访问主机文件，只在可信环境里运行。
- `stop` 保留工作区和日志，`stop --purge` 删除本次运行目录。把需要保留的证据放在仓库的 `artifacts/<feature>/` 下。

## 验证和取证

按 [Feature Map](../../docs/featuremap/) 中的用户操作逐步验证。用 `browser snapshot` 查看角色和可访问名称，重名时使用 `--exact`。没有角色/名称的元素（例如 Diff 行）用 `--selector <css>` 定位。用 `browser wait` 等待可见结果，配对保存动作前后的快照和截图。用 `browser drag` 拖拽分隔线、用 `browser viewport` 切换移动端尺寸。用 `transcript --json` 核对消息和条目 ID。

用 `control-piwebui --help` 查看完整命令。交互验证和 Playwright BDD 各自报告覆盖的路径，未验证的入口单独注明。
