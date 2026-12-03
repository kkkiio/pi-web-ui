import { fauxAssistantMessage, fauxThinking, fauxToolCall } from "@earendil-works/pi-ai";

export default [
  fauxAssistantMessage(
    [
      fauxThinking("**Inspecting the process**\n\nI will inspect the process before reporting the result."),
      fauxToolCall("bash", { command: "sleep 2 && printf 'Process check passed'" }),
    ],
    { stopReason: "toolUse" },
  ),
  fauxAssistantMessage("The process check passed."),
];

export const streamingProcessGroupResponses = [
  fauxAssistantMessage([
    fauxThinking(
      Array.from(
        { length: 28 },
        (_, index) =>
          `**Review checkpoint ${index + 1}**\nCompare the current results with the earlier observations and record any remaining questions before moving to the next check.`,
      ).join("\n\n"),
    ),
    { type: "text", text: "The review is complete." },
  ]),
];
