import { fauxAssistantMessage, fauxToolCall, type TranscriptContext } from "@earendil-works/pi-ai";
import { lastPrompt } from "./plan-kickoff.ts";

export default [
  fauxAssistantMessage(fauxToolCall("bash", { command: "sleep 6 && pwd" }), { stopReason: "toolUse" }),
  (ctx: TranscriptContext) =>
    lastPrompt(ctx).includes("<nudge>")
      ? fauxAssistantMessage(
          fauxToolCall("send_message_to_user_async", {
            message: "I’ve checked the **working directory**. I’ll check the Git status next.",
          }),
          { stopReason: "toolUse" },
        )
      : fauxAssistantMessage("No update requested."),
  fauxAssistantMessage(fauxToolCall("bash", { command: "sleep 4 && git status --short" }), { stopReason: "toolUse" }),
  fauxAssistantMessage("The project check is complete."),
];
