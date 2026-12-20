import { fauxAssistantMessage, fauxToolCall, type TranscriptContext } from "@earendil-works/pi-ai";
import { approval, draft, lastPrompt } from "./plan-kickoff.ts";

const wait = fauxAssistantMessage("Ready for review.");
function follow(ctx: TranscriptContext) {
  const text = lastPrompt(ctx);
  if (text.includes("Changes requested."))
    return fauxAssistantMessage(
      fauxToolCall("edit", {
        path: text.match(/^Brief path: (.+)$/m)?.[1],
        edits: [{ oldText: "Export selected files.", newText: "Export new files only." }],
      }),
      { stopReason: "toolUse" },
    );
  if (text.includes("Approved. Implement"))
    return fauxAssistantMessage(`Starting implementation for ${text.match(/^Brief path: (.+)$/m)?.[1]}`);
  return draft(ctx);
}
export default [draft, approval, wait, follow, approval, wait, follow, approval, wait, follow];
