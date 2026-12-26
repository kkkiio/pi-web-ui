# Edit Message

点用户消息上的 Edit，消息在原地变成编辑框；保存后回退到这条消息之前并重新发送修改后的内容。

## Sub-features

- `edit-inline` 每条用户消息的操作栏提供 Edit。点击后原消息在原地变成文本框，初始值为原消息，附带 Cancel 与 Save & Send；底部输入框草稿不受影响。
- `edit-shortcuts` 编辑框内按 Enter 触发 Save & Send，Shift+Enter 换行，Esc 取消编辑并恢复原消息。
- `edit-rewind` 提交时先通过 `navigate_tree` 回退到这条消息之前，确认导航成功后再发送新文本。旧回复从对话移除，新回复按正常流式事件追加。
- `edit-availability` 未通过 `/webui` 捕获命令上下文、agent 正在流式生成，或消息是命令消息时，Edit 按钮禁用；不可用时悬停提示原因。

## How to get to it (user POV)

- 在用户消息右侧操作栏点 Edit（铅笔图标），消息原地变成编辑框。
- 修改后点 Save & Send 或按 Enter；按 Shift+Enter 换行，按 Esc 或点 Cancel 放弃。
- 提交后旧回复消失，从原位置开始生成新回复；底部草稿保持原样。

## Driving it with control-piwebui

按 [control-piwebui README](../../e2e/control/README.md) 准备环境。从仓库根目录在同一 shell 中运行。

```bash
em_browser() { control-piwebui browser "$@"; }
em_proof() {
  em_browser snapshot --path "artifacts/edit-message/$1.txt"
  em_browser screenshot --path "artifacts/edit-message/$1.png"
}
control-piwebui launch --fixture edit-history
em_browser open
em_browser wait --text connected --exact
em_browser fill --role textbox --name "Message Pi" --value "original question"
em_browser click --role button --name Submit --exact
control-piwebui agent wait-idle
em_browser wait --text "Old branch done"
em_browser fill --role textbox --name "Message Pi" --value "kept draft"
em_browser click --role button --name "Edit message"
em_browser wait --role button --name "Save & Send"
em_proof inline-editor-draft-kept
em_browser fill --role textbox --name "Edit message" --value "edited question"
em_browser click --role button --name "Save & Send"
em_browser wait --text "New branch reply"
control-piwebui agent wait-idle
em_proof after-save-new-branch
em_browser count --role button --name "Edit message" --expect 1
control-piwebui stop --purge
```

确认 `inline-editor-draft-kept` 中消息原地变成编辑框，底部草稿仍是 `kept draft`；`after-save-new-branch` 中旧分支回答消失，只剩 `edited question` 与 `New branch reply`，草稿未丢。

其余路径用 `npm run e2e -- edit-message.feature` 覆盖：未激活 `/webui` 时的禁用提示、流式期间禁用、取消导航与刷新后保持。

## Gotchas

- 只能编辑用户消息，assistant、tool 与 system 消息不可编辑。
- 命令消息（例如 `/plan Offline export`）的 Edit 按钮置灰。
- 底部输入框草稿不会被编辑内容替换，也不会在提交后被清空。
- 导航失败时保留原对话、编辑框与草稿，只显示错误提示，不发送新消息。
- 不弹二次确认，也不提供独立的 Session Tree Sidebar 或 Branch / Continue 按钮。
- 使用中文输入法选词时按 Enter 不会提交；`navigateTree` 的获取方式见 `docs/adr/0003-navigate-tree-via-captured-command-context.md`。
