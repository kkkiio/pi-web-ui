import { fauxAssistantMessage, fauxToolCall, type TranscriptContext } from "@earendil-works/pi-ai";

export const scope = { question: "Which files should we export?", options: ["New files only", "All files"] };
export const destination = { question: "Where should the export go?" };

export function ask(...questions: { question: string; options?: string[] }[]) {
  return fauxAssistantMessage(fauxToolCall("request_user_input_async", { questions }), { stopReason: "toolUse" });
}

export function acknowledge({ messages }: TranscriptContext) {
  const last = messages.filter((m) => m.role === "user").at(-1);
  const text =
    typeof last?.content === "string"
      ? last.content
      : last?.content
          .filter((b) => b.type === "text")
          .map((b) => b.text)
          .join("");
  const answer = text?.split("Answer: ")[1];
  return fauxAssistantMessage(answer ? `Noted your answer: ${answer}` : "I checked the export directory.");
}

export default [
  ask(scope),
  fauxAssistantMessage(fauxToolCall("bash", { command: "sleep 5 && pwd" }), { stopReason: "toolUse" }),
  acknowledge,
  acknowledge,
];
