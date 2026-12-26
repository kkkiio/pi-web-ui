# Git Diff

右侧的 Changes 面板按需展开，用来对照工作区的 Git 改动，并直接对具体代码行评论，把意见附到主对话输入框。

## Sub-features

- `single-column` 默认主对话单栏居中，没有左侧栏，也没有悬浮在聊天内容上方的状态窗；连接状态、模型与思维级别、上下文用量、Git 变更入口、Commands、Settings 与右侧面板开关都在顶部 Header。
- `changes-entry` 顶部 Header 显示当前分支与增删统计（如 `main +42 −15`）。点击打开右侧 `Changes` 标签页并刷新 diff；再次点击聚焦已有标签页。
- `git-diff` 改动文件按目录分组，显示 Added / Modified / Deleted 与 `+N −N`，展开文件查看语法高亮的 diff。工具栏提供 Unified / Split、Wrap lines、Collapse all files、Copy diff 与 Refresh tab。
- `git-diff-comment` 悬停代码行出现 Comment 按钮，也可拖选一段行范围。写下批注后点击 Add to Chat 或按 Enter，把文件路径、行号与 diff 片段作为引用卡片加入输入框（Shift+Enter 换行，Esc 取消；引用卡片的 Edit / Remove 见 [Composer](./composer.md)）。
- `git-status-refresh` 连接或重连、会话同步、工具结束与轮次结束时刷新 diff。工作区没有 Git 仓库时面板说明原因，不显示空 diff。
- `panel-layout` 打开面板后与主对话左右并排，拖拽 `Resize right panel` 调整宽度；隐藏后回到单栏并保留已打开的标签页。窄屏保持单栏，面板以整屏 Sheet 打开，关闭后输入框仍可用。

## How to get to it (user POV)

- **默认布局** 打开 Pi Web UI 即是单栏聊天，没有左侧栏和悬浮状态窗。
- **打开** 点击顶部 Git 变更摘要（`main +42 −15`），或点击 Show right panel 后选择 Changes。
- **查看** 在文件列表点目录折叠或展开，点文件展开 diff；用 Unified / Split 切换布局，用 Refresh tab 获取最新改动；拖拽中间的分隔线调整左右栏宽度。
- **评论** 悬停在要评论的代码行上点击 Comment，或拖选多行；在评论框写下意见，点 Add to Chat 或按 Enter。输入框上方出现引用卡片后，可点 Edit 修改批注、点 Remove 移除，再写正文发送。
- **收起** 点击 Hide right panel 回到单栏。窄屏下打开 Changes 会占满屏幕，关闭后回到主对话。

## Driving it with control-piwebui

按 [control-piwebui README](../../e2e/control/README.md) 准备环境。从仓库根目录在同一 shell 中运行。

```bash
gd_browser() { control-piwebui browser "$@"; }
gd_proof() {
  gd_browser snapshot --path "artifacts/git-diff/$1.txt"
  gd_browser screenshot --path "artifacts/git-diff/$1.png"
}
control-piwebui launch --fixture chat-lifecycle
ws=$(control-piwebui doctor --json | jq -r .workspaceDir)
mkdir -p "$ws/src/http"
printf 'export function retryDelay(attempt: number) {\n  return 500;\n}\n' > "$ws/src/http/retry.ts"
git -C "$ws" add src/http/retry.ts
git -C "$ws" commit -qm "Add a fixed retry delay"
printf 'export function retryDelay(attempt: number) {\n  const delay = 500 * 2 ** attempt;\n  return Math.min(delay, 30_000);\n}\n' > "$ws/src/http/retry.ts"
printf 'import { strictEqual } from "node:assert";\nimport { retryDelay } from "./retry";\n\nstrictEqual(retryDelay(2), 2_000);\nstrictEqual(retryDelay(10), 30_000);\n' > "$ws/src/http/retry.test.ts"
gd_browser open
gd_browser wait --text connected --exact
gd_browser count --selector 'aside' --expect 0
gd_browser count --selector '[data-testid="workspace-status-float"]' --expect 0
gd_browser wait --role button --name "Open Changes"
gd_proof single-column-header
gd_browser click --role button --name "Open Changes"
gd_browser wait --role list --name "Changed files"
gd_browser click --role button --name "retry.ts"
gd_proof diff-open
gd_browser hover --selector '[data-line="2"][data-line-type="change-deletion"]'
gd_browser click --role button --name "Comment" --exact
gd_browser fill --role textbox --name "Comment on old line 2" --value "Keep the first retry at 500 ms."
gd_browser click --role button --name "Add to Chat"
gd_browser wait --text "Keep the first retry at 500 ms."
gd_proof diff-comment-attached
gd_browser click --role button --name "Split"
gd_proof diff-split
gd_browser drag --role button --name "Resize right panel" --dx -160
gd_proof panel-resized
gd_browser viewport --width 390 --height 844
gd_proof mobile-sheet
gd_browser click --role button --name "Hide right panel" --exact
gd_browser wait --role textbox --name "Message Pi"
gd_proof mobile-closed
control-piwebui stop --purge
```

确认 `single-column-header` 没有侧栏和悬浮窗，header 显示 `main +7 −1`；`diff-open` 显示 `src/http/` 分组与两个文件；`diff-comment-attached` 的输入框上方出现带文件路径与行号的引用卡片；`panel-resized` 中左栏随拖拽变窄；`mobile-sheet` 中面板以整屏 Sheet 打开；`mobile-closed` 中关闭后输入框仍可见。

其余路径用 `npm run e2e -- workspace-status.feature` 覆盖：隐藏后恢复、Split 区间评论、Unified 切换、评论编辑和发送、窄屏面板宽度与关闭后回到对话。

## Gotchas

- 默认单栏，没有三栏布局、多会话切换列表或分支树侧边栏；Git 变更入口在顶部 Header，没有悬浮状态窗。
- 工作区没有 Git 仓库时面板显示 `No git repository`，不显示空 diff。
- 工作区再次变化后，Changes 顶部提示 diff 已过期，需要用 Refresh tab 手动刷新；正在查看的 diff 不会被静默替换。
- 评论附带的 diff 片段取点击 Add to Chat 时的内容，之后改文件不会修改已附上的引用。引用要等发送消息后 Pi 才能读到。
- 拖拽调整宽度只在桌面端并排模式下可用，移动端 Sheet 没有分隔线。
- Plan 文档标签页与 Lens 只读文件查看器是独立功能，不属于 Git Diff 面板。Git Diff 面板本身只有 `Changes` 一个标签页，没有 Side Chat (BTW)。
