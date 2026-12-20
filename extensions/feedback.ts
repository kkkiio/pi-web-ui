import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { UPDATE_TOOL } from "./feedback-protocol.ts";

export function createFeedback(pi: ExtensionAPI) {
  let registered = false;
  let enabled = false;
  function activate() {
    enabled = true;
    if (!registered) {
      pi.registerTool({
        name: UPDATE_TOOL,
        label: "Send progress update",
        description: "Show a brief Markdown update in chat and return immediately. Continue working after sending.",
        promptGuidelines: [
          "Keep the user informed during longer tasks with brief updates via assistant text or send_message_to_user_async.",
        ],
        parameters: Type.Object({ message: Type.String({ minLength: 1 }) }),
        async execute(_id, { message }) {
          if (!enabled || !message.trim()) throw new Error("Cannot send this update.");
          return { content: [{ type: "text", text: "Update sent." }], details: undefined };
        },
      });
      registered = true;
    }
    const tools = pi.getActiveTools();
    if (!tools.includes(UPDATE_TOOL)) pi.setActiveTools([...tools, UPDATE_TOOL]);
  }
  function deactivate() {
    if (!enabled) return;
    enabled = false;
    pi.setActiveTools(pi.getActiveTools().filter((tool) => tool !== UPDATE_TOOL));
  }
  return { activate, deactivate };
}
