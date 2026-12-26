# Plan

用 `/plan <主题>` 和 Pi 一起规划变更。Pi 把逐步确认的需求、设计和验证步骤写进一份 Markdown 文档。你可以边读边评论，批准后 Pi 直接动手。

## Sub-features

- **访谈**。Pi 一次澄清一个决定。等你回答时，它可以继续独立调研。提问和作答方式见 [Ask and answer](./question-answer.md)。
- **规划文档**。右侧 Plan 标签页展示 Markdown 和 Mermaid 图。外部编辑器保存文件后，面板自动刷新。
- **评论**。选中文字后点击 Comment，补充意见后点击 Add to Chat 或按 Enter。可以在输入区移除引用（Remove）或修改意见（Edit），发送后意见留在对话中。
- **审批**。点击 Yes, implement this plan 批准。也可以在 Describe changes… 输入修改意见。Pi 会修订同一份文档并重新请求批准。每张卡片只能回答一次。

## How to get to it (user POV)

在[输入框](./composer.md)输入 `/`，选中 `/plan` 后填写主题并发送。也可以直接输入 `/plan 离线导出`。点击 Plan 面板里的 Copy path 可复制文档路径。通常文件保存在 Pi 按工作目录划分的会话目录下的 `plans/` 中。如果没有可用的会话目录，或目录位于工作区内，文档会放在临时目录。

发送后，对话先显示你的原始需求。Pi 初步调研后为方案起标题，创建文档，右侧自动打开 Plan 面板。文件名由日期和简短的英文名称组成，例如 `2026-12-20-offline-export.md`。同一天用相同名称创建另一份方案时，新文件名会追加 8 位短后缀。

点击对话里的 Plan 卡片可重新打开对应文档。即使标题相同，之前尚未回答的批准卡片也仍然对应原来的文档。

## Driving it with control-piwebui

准备工作见 [control-piwebui README](../../e2e/control/README.md)。从仓库根目录在同一 shell 中运行。

```bash
export PATH="$PWD/e2e/control:$PATH"
plan_browser() { control-piwebui browser "$@"; }
start_plan() {
  control-piwebui launch --fixture "$1"
  plan_browser open
  control-piwebui agent prompt --text "/plan Offline export"
  plan_browser wait --role button --name "Plan Offline export" --exact
  plan_browser wait --text "Export selected files."
  control-piwebui agent wait-idle
}
start_plan plan-kickoff
plan_browser wait --role button --name "New files only"
plan_browser wait --role img --name "Mermaid chart"
control-piwebui doctor --json
git -C "$(control-piwebui doctor --json | jq -r .workspaceDir)" status --porcelain
plans_dir=$(control-piwebui doctor --json | jq -r .plansDir)
printf '\nExternal edit.\n' >> "$plans_dir"/*.md
plan_browser wait --text "External edit."
plan_browser screenshot --path artifacts/plan/brief-mermaid-external-edit.png
control-piwebui stop --purge
```

确认项目干净，图表和追加的段落同时可见。换一个会话，先要求修改，再批准修订稿。

```bash
start_plan plan-approval
plan_browser fill --role textbox --name "Your answer" --value "Only new files"
plan_browser press --key Enter
plan_browser wait --text "Export new files only."
plan_browser snapshot --path artifacts/plan/revised-after-feedback.txt
plan_browser click --role button --name "Yes, implement this plan"
plan_browser wait --text "Starting implementation"
plan_browser screenshot --path artifacts/plan/approved-start-implementation.png
control-piwebui stop --purge
```

运行 `npm run e2e -- plan.feature` 还可检查选区评论、外部编辑器替换文件、刷新后重新打开并批准同名旧方案。

## Gotchas

- 批准前只调研和维护文档是给 Pi 的提示要求，工具仍保留原有权限。
- 在外部修改文档后，若希望 Pi 采用改动，请在对话中指出。批准时不会强制检查版本或重读全文。
- 新会话没有历史文档列表。需要跨会话引用时，可用 Copy path 取得路径。
