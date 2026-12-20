import { fauxAssistantMessage, fauxToolCall, type TranscriptContext } from "@earendil-works/pi-ai";
import { ask, scope } from "./qa-question.ts";
export function lastPrompt({ messages }: TranscriptContext) {
  const m = messages.filter((m) => m.role === "user").at(-1);
  return typeof m?.content === "string"
    ? m.content
    : (m?.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("") ?? "");
}
export function draft(ctx: TranscriptContext) {
  const path = lastPrompt(ctx).match(/^Brief path: (.+)$/m)?.[1];
  return fauxAssistantMessage(
    fauxToolCall("write", {
      path,
      content:
        "# Offline export\n\n## Scope\n\nExport selected files.\n\n```mermaid\nflowchart LR\nA[Select] --> B[Export]\n```\n",
    }),
    { stopReason: "toolUse" },
  );
}
export function approval(ctx: TranscriptContext) {
  const message = ctx.messages
    .filter((m) => m.role === "user")
    .map((m) => JSON.stringify(m.content))
    .reverse()
    .find((t) => t.includes("planId: "));
  return fauxAssistantMessage(
    fauxToolCall("request_plan_approval", { planId: message?.match(/planId: ([a-f0-9-]+)/)?.[1] }),
    { stopReason: "toolUse" },
  );
}
export default [
  draft,
  ask(scope),
  fauxAssistantMessage("I checked the export directory."),
  (ctx: TranscriptContext) => fauxAssistantMessage(lastPrompt(ctx)),
];
