# Ask and answer

Agent 可以在工作中提问。用户可以立即作答，也可以等 Agent 停下来后再回答。

## Sub-features

- 选择推荐项、其他选项，或输入自己的答案。推荐项不会自动发送。
- 一批问题可以分开回答。每题只接受一次提交，多个窗口显示同一份答案。
- 回答后原卡片保留问题和勾选标记。回答时的右侧气泡显示原问题和答案。想更正时直接发送新消息。
- 回退或分叉后，旧分支的未答问题仅供阅读。

## How to get to it (user POV)

执行 `/webui` 后，问题会出现在主对话中。直接点击选项，或在 `Your answer` 中输入文字并按 Enter。没有选项的问题只显示输入框。未回答的问题不会阻止 Agent 继续调研。

## Driving it with control-piwebui

按 [README](../../e2e/control/README.md) 准备环境。在同一个 shell 中执行。

```bash
qa_browser() { control-piwebui browser "$@"; }
qa_start() {
  control-piwebui launch --fixture "$1"
  qa_browser open
  control-piwebui agent prompt --text "Plan an export."
}
qa_proof() {
  qa_browser snapshot --path "artifacts/question-answer/$1.txt"
  qa_browser screenshot --path "artifacts/question-answer/$1.png"
}
```

**工作中回答**　确认问题可见时 Agent 仍在工作。选择第一项后，等待回复确认所选范围，查看回答摘要。

```bash
qa_start qa-question
qa_browser wait --role button --name "New files only"
qa_proof question-while-working
control-piwebui agent state
qa_browser click --role button --name "New files only"
qa_browser wait --text "Noted your answer: New files only"
qa_browser wait --role group --name "Your answer"
qa_proof answer-while-working
control-piwebui transcript --json
control-piwebui stop --purge
```

**逐题回答**　等 Agent 空闲后再选择文件范围。回答第二题后重新打开页面，两份答案应都可见。

```bash
qa_start qa-batch
qa_browser wait --text "I checked the export directory."
control-piwebui agent wait-idle
qa_browser click --role button --name "All files"
qa_browser wait --text "Noted your answer: All files"
qa_browser fill --role textbox --name "Your answer" --value Downloads
qa_browser press --key Enter
qa_browser wait --text "Noted your answer: Downloads"
qa_browser open
qa_browser wait --text "Noted your answer: Downloads" --exact
qa_proof batch-answers-after-reload
control-piwebui stop --purge
```

**自由输入**　只有目的地问题。输入后，Agent 应立即回复。

```bash
qa_start qa-freetext
qa_browser wait --text "I checked the export directory."
qa_browser fill --role textbox --name "Your answer" --value Desktop
qa_browser press --key Enter
qa_browser wait --text "Noted your answer: Desktop"
qa_proof freetext-answer
control-piwebui stop --purge
```

## Gotchas

- 若取证时 Agent 已空闲，重新开始工作中作答的场景。
- 多窗口并发、刷新和回退可用 `npm run e2e -- question-answer.feature` 回归。
- 在终端里核对问题和选项可读，直接打字回复。浏览器验证不覆盖终端。
