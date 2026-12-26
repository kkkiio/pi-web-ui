# Composer

输入框把正文、命令和引用分开。写到一半也可以选中对话里的文字，给它加一条批注，最后一起发送。

## Sub-features

- Pi 工作时，点击停止按钮左侧的铃铛（Ask for an update）可提醒 Pi 汇报进度并继续工作。草稿和附件留在输入框中。Pi 接收提醒前铃铛暂时禁用，接收后对话显示 `You nudged Pi`。进度直接显示在对话中。

- 输入 `/` 可选择 `/plan`、`/model`、`/diff`、`/settings`、`/compact`、`/export`、`/stats`、`/expand` 或 `/collapse`。继续输入可按命令名前缀筛选。
- 选择 [Plan](./plan.md) 后，输入框内出现 Plan 标签。点 × 或在正文开头按 Backspace 可以移除标签，保留主题文字。
- 选中助手回复、思考或工具输出中的一段文字。点击 Add to Chat 可直接引用。点击 Add note 可先写批注；在批注框按 Enter 添加，Shift+Enter 换行。
- 引用与批注出现在正文上方的同一张附件卡片里。点 Edit 可修改批注，按 Enter 保存修改；点 Remove 可移除整张卡片。规划文档的引用显示文档标题和章节，悬停可看完整来源。

发送后，对话中每段引用显示为一组 `<quote>`。其中 `<source>` 标明来源，`<text>` 保留原文，有批注时还会显示 `<note>`。输入框中的正文单独显示在引用之后。

## How to get to it (user POV)

在 Message Pi 输入 `/pl`，按 Tab 选中 Plan。填写主题，按 Enter 发送。在回复中选中文字，点击 Add note，写完后点 Add to Chat 或按 Enter。继续在输入框写正文，确认后一起发送。

## Driving it with control-piwebui

准备工作见 [control-piwebui README](../../e2e/control/README.md)。在仓库根目录运行。

```bash
export PATH="$PWD/e2e/control:$PATH"
control-piwebui launch --fixture plan-kickoff
control-piwebui browser open
control-piwebui browser wait --text connected --exact
control-piwebui browser fill --role textbox --name "Message Pi" --value "/"
control-piwebui browser wait --role listbox --name "Slash commands"
control-piwebui browser screenshot --path artifacts/composer/slash-menu.png
control-piwebui browser press --key Tab
control-piwebui browser wait --role button --name "Remove Plan command"
control-piwebui browser screenshot --path artifacts/composer/plan-command-tag.png
control-piwebui browser fill --role textbox --name "Message Pi" --value "Offline export"
control-piwebui browser press --key Enter
control-piwebui browser wait --text "Export selected files."
control-piwebui browser screenshot --path artifacts/composer/plan-created.png
control-piwebui stop --purge
```

运行 `npm run e2e -- slash-commands.feature transcript-quote.feature` 验证小屏点选、附带引用发起规划、修改批注和发送。

## Gotchas

- 菜单打开时用上下键移动，Enter 或 Tab 选择，Esc 收起并保留输入。只有 Plan 需要继续填写主题，其他菜单项会直接执行。
- 点击 Add to Chat 只添加附件。Pi 要等你发送消息后才能读到批注。
