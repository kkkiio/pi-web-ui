import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import {
  ANSWER_TYPE,
  APPROVAL_TOOL,
  APPROVE,
  isQuestionTool,
  QUESTION_BOUNDARY,
  QUESTION_TOOL,
  questionKey,
  readAnswer,
  readPlan,
  readQuestions,
} from "./question-protocol.ts";

export function createQuestions(pi: ExtensionAPI) {
  const pending = new Set<string>();
  let registered = false;
  let enabled = false;
  function activate() {
    enabled = true;
    if (registered) {
      const tools = pi.getActiveTools();
      if (!tools.includes(QUESTION_TOOL)) pi.setActiveTools([...tools, QUESTION_TOOL]);
      return;
    }
    pi.registerTool({
      name: QUESTION_TOOL,
      label: "Ask user",
      executionMode: "sequential",
      description:
        "Ask the user one or more independent questions. Returns immediately. Continue independent work. A later user message supplies each answer. Never assume a default. Put the recommended option first or omit options for free text.",
      parameters: Type.Object({
        questions: Type.Array(
          Type.Object({
            question: Type.String({ minLength: 1 }),
            options: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { uniqueItems: true })),
          }),
          { minItems: 1 },
        ),
      }),
      async execute(_id, { questions }, _signal, _update, ctx) {
        const details = readQuestions({ questions, sessionId: ctx.sessionManager.getSessionId() });
        if (!enabled || !details) throw new Error("Cannot ask these questions.");
        return {
          content: [
            {
              type: "text",
              text:
                questions.map((q) => [q.question, ...(q.options ?? [])].join("\n")).join("\n\n") +
                "\nAwaiting user input. Continue independent work.",
            },
          ],
          details,
        };
      },
    });
    registered = true;
  }

  function deactivate() {
    if (!enabled) return;
    enabled = false;
    const tools = pi.getActiveTools();
    if (tools.includes(QUESTION_TOOL)) pi.setActiveTools(tools.filter((name) => name !== QUESTION_TOOL));
  }

  function resetBranch(ctx: ExtensionContext) {
    pending.clear();
    if (
      ctx.sessionManager
        .getBranch()
        .some(
          (entry) =>
            entry.type === "message" &&
            entry.message.role === "toolResult" &&
            isQuestionTool(entry.message.toolName) &&
            readQuestions(entry.message.details)?.sessionId === ctx.sessionManager.getSessionId(),
        )
    ) {
      pi.appendEntry(QUESTION_BOUNDARY, {});
    }
  }

  function submit(ctx: ExtensionContext, params: Record<string, unknown>) {
    const answer = readAnswer(params);
    if (!enabled || !answer) throw new Error("Invalid answer.");
    const { toolCallId, questionIndex } = answer;
    const key = questionKey(toolCallId, questionIndex);
    if (pending.has(key)) throw new Error("Answer already submitted.");
    for (const entry of ctx.sessionManager.getBranch().reverse()) {
      if (entry.type === "custom" && entry.customType === QUESTION_BOUNDARY) break;
      if (entry.type === "custom_message" && entry.customType === ANSWER_TYPE) {
        const prior = readAnswer(entry.details);
        if (prior?.toolCallId === toolCallId && prior.questionIndex === questionIndex)
          throw new Error("Already answered.");
      }
      if (entry.type !== "message" || entry.message.role !== "toolResult" || entry.message.toolCallId !== toolCallId)
        continue;
      const result = entry.message;
      const set = readQuestions(result.details);
      const q = set?.questions[questionIndex];
      if (
        result.isError ||
        !isQuestionTool(result.toolName) ||
        set?.sessionId !== ctx.sessionManager.getSessionId() ||
        !q
      )
        break;
      const plan =
        result.toolName === APPROVAL_TOOL ? readPlan((result.details as { plan?: unknown })?.plan) : undefined;
      const approve = params.action === "approve";
      if (plan && !approve && params.action !== "request_changes") throw new Error("Choose a plan action.");
      if (plan && approve) answer.answer = APPROVE;
      const content = plan
        ? `Plan: ${plan.title}\nBrief path: ${plan.path}\n${approve ? "Approved. Implement this plan now." : `Changes requested. Continue planning. Feedback: ${answer.answer}`}`
        : `Question: ${q.question}\nAnswer: ${answer.answer}`;
      pending.add(key);
      try {
        pi.sendMessage(
          {
            customType: ANSWER_TYPE,
            content,
            details: plan ? { ...answer, planId: plan.planId, action: params.action } : answer,
            display: true,
          },
          { deliverAs: "steer", triggerTurn: true },
        );
      } catch (error) {
        pending.delete(key);
        throw error;
      }
      return;
    }
    throw new Error("This question is no longer available.");
  }
  return { activate, deactivate, resetBranch, submit, pending };
}
