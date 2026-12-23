# Lens

Lens 让用户在 Git 项目的 Pi 对话里核对助手引用的代码。悬停或聚焦引用可以查看附近几行，打开引用可以在右侧面板阅读整份文件。引用也可以指向 Pi 主机上工作区之外的绝对路径。

## Sub-features

- `lens-reference` 识别助手正文和表格里的文件引用，保留引用文字和原有排版。
- `lens-preview` 在引用旁展示带行号的代码，高亮目标位置，默认展示前后各三行。
- `lens-open-file` 在右侧面板打开带语法高亮的完整只读文件，定位到引用位置。
- `lens-choose-file` 在同名文件有多个候选时展示路径，由用户选定。
- `lens-unavailable` 在 Git 项目中说明文件找不到、行号越界，或文件超过完整阅读的大小上限。非 Git 会话中的文件引用按普通内容显示。

## How to get to it (user POV)

- **鼠标** 悬停在助手回复中的文件引用上预览。点击引用或预览里的 `Open file` 打开文件。
- **键盘** 按 Tab 聚焦引用时显示预览，按 Enter 打开文件，按 Esc 关闭预览。
- **触屏** 点按引用，在右侧面板打开文件或选择同名候选。

| 引用写法 | 示例 | 预期定位 |
|---|---|---|
| 单行 | `src/parser.ts:42`、`**parser.ts:42**`、`(parser.ts:42)` | 第 42 行 |
| 连续范围 | `parser.ts:42-48`、`parser.ts:42–48` | 第 42 至 48 行，包含首尾 |
| 同文件多个位置 | `src/parser.ts:12, 42-48, 80` | 三个位置可以分别打开 |
| 本地文件链接 | `[parser](./src/parser.ts#L42-L48)`、`[notes](file:///tmp/lens-notes.txt#L3)` | 按链接目标定位，保留链接文字 |
| 无行号 | 行内代码中的 `parser.ts`，或 `[parser](./src/parser.ts)` | 从第 1 行开始 |
| 无扩展名路径 | `src/parser:42`、`bin/helper` | 自动识别时保持普通文本 |

带行号的引用可写在普通文本、粗体或行内代码中。行号从 1 开始，连续范围从小到大。无行号时，行内代码和本地文件链接可以打开文件。带空格的路径使用本地文件链接，或使用空格只出现在目录分隔符之后的行内代码（例如 `docs/my notes.md:2`）。

自动识别的路径必须以文件扩展名结尾，或者末尾路径段属于特殊文件名：`Dockerfile`、`Makefile`、`justfile`、`Justfile`、`Gemfile`、`Procfile`。只有目录形状但没有扩展名的路径（例如 `src/parser` 或 `bin/helper:8`）不会自动变成引用。只有由字母、数字和 `. _ + ~ - / \` 组成的路径才会自动识别；`@` 开头的标识符（例如 `@jobs.serialized`）、带空格却没有目录分隔符的命令输出（例如 `M .gitignore`）、命令与带空格路径写在一起的行内代码（例如 `git diff docs/my notes.md`）以及含其他特殊符号的命令输出（例如 `?? docs/featuremap/README.md`）保持普通文本。

## Driving it with control-piwebui

按 [control-piwebui README](../../e2e/control/README.md) 准备环境后，在同一个 shell 中运行以下命令。

```bash
lens_browser() { control-piwebui browser "$@"; }
lens_proof() {
  lens_browser snapshot --path "artifacts/lens/$1.txt"
  lens_browser screenshot --path "artifacts/lens/$1.png"
}
start_lens() {
  control-piwebui launch --fixture lens "$@"
  control-piwebui doctor --json
  lens_browser open
  lens_browser wait --text connected --exact
  lens_browser fill --role textbox --name "Message Pi" --value "Show the Lens references."
  lens_browser click --role button --name Submit --exact
  lens_browser wait --role heading --name "Parser references"
  control-piwebui agent wait-idle
}
start_lens
control-piwebui transcript --json
```

**预览和跳转**　回复中有五个链接的名称含有 `parser.ts`。悬停后看到第 39 至 45 行，第 42 行高亮。打开后点击 `80`，右侧同一个标签页应改为高亮第 80 行。

```bash
lens_browser count --role link --name parser.ts --expect 5
lens_browser hover --role link --name src/parser.ts:42 --exact
lens_browser wait --role button --name "Open file"
lens_proof hover
lens_browser click --role button --name "Open file"
lens_browser wait --role region --name src/parser.ts
lens_proof open
lens_browser click --role link --name 80 --exact
lens_browser count --role button --name parser.ts --exact --expect 1
lens_proof later
```

**多行注释**　查看 SQL 第 119 行，确认它沿用第 90 行开始的注释颜色。

```bash
lens_browser click --role link --name src/schema.sql:119
lens_browser wait --role region --name src/schema.sql
lens_proof sql
```

**同名文件和外部引用**　重新打开页面，选择 `test/parser.ts` 后核对第 42 行的 `testLine42`。打开 `notes` 后查看项目外文件的第 3 行。

```bash
lens_browser open
lens_browser click --role link --name parser.ts:42 --exact
lens_browser wait --role group --name "Matching files"
lens_proof choices
lens_browser click --role button --name test/parser.ts
lens_browser wait --role region --name test/parser.ts
lens_proof chosen
lens_browser click --role link --name notes --exact
lens_browser wait --text "Reference outside the repository"
lens_proof notes
```

**不可用状态**　分别检查缺失文件和越界行号。换到非 Git 会话后，表格仍显示路径，文件名和外部引用都没有链接。

```bash
lens_browser hover --role link --name src/missing.ts:1
lens_browser wait --text "File not found"
lens_browser hover --role link --name src/parser.ts:9999
lens_browser wait --text "Line number is outside the file"
control-piwebui stop --purge
start_lens --no-git
lens_browser wait --role cell --name src/parser.ts:42
lens_browser count --role link --name parser.ts --expect 0
lens_browser count --role link --name notes --expect 0
lens_proof plain
control-piwebui stop --purge
```

**补充回归**　运行 `npm run e2e -- lens.feature`，覆盖键盘、触屏、滚动到文件首尾、范围引用、特殊文件名和 SQL 颜色检查。交互截图与快照保存在 `artifacts/lens/`。

## Gotchas

- 用目标行的独有文本和高亮位置一起验证定位。只看到正确文件名，无法证明跳到了正确位置。
- 等预览中的路径和代码出现再截图。快速从一个引用移到另一个时，以最后停留的引用为准。
- 验证重名时使用只含文件名的引用。带目录的路径会直接定位到对应文件。
- 验证项目外绝对路径和非 Git 行为时使用两个独立条件。前者在 Git 会话中读取临时项目外的文件，后者在真正没有 Git 工作树的会话中查看引用。
