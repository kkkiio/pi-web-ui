export const QUESTION_TOOL = "request_user_input_async";
export const ANSWER_TYPE = "pi-web-ui:answer";
export const QUESTION_BOUNDARY = "pi-web-ui:question-boundary";

export type Question = { question: string; approval?: boolean; options?: string[] };
export type QuestionSet = { sessionId: string; questions: Question[] };
export type Answer = { toolCallId: string; questionIndex: number; answer: string };

export function questionKey(toolCallId: string, index: number) {
  return JSON.stringify([toolCallId, index]);
}

export function readQuestions(value: unknown): QuestionSet | undefined {
  const set = value as Partial<QuestionSet> | undefined;
  if (typeof set?.sessionId !== "string" || !Array.isArray(set.questions) || !set.questions.length) return;
  if (
    !set.questions.every(
      (q) =>
        typeof q?.question === "string" &&
        q.question.trim() &&
        (q.options === undefined ||
          (Array.isArray(q.options) && q.options.every((o: unknown) => typeof o === "string" && o.trim()))),
    )
  )
    return;
  return { sessionId: set.sessionId, questions: set.questions };
}

export function readAnswer(value: unknown): Answer | undefined {
  const a = value as Partial<Answer> | undefined;
  if (
    typeof a?.toolCallId !== "string" ||
    typeof a.questionIndex !== "number" ||
    !Number.isSafeInteger(a.questionIndex) ||
    a.questionIndex < 0 ||
    typeof a.answer !== "string" ||
    !a.answer.trim()
  )
    return;
  return { toolCallId: a.toolCallId, questionIndex: a.questionIndex, answer: a.answer.trim() };
}

export const PLAN_TYPE = "pi-web-ui:plan";
export const APPROVAL_TOOL = "request_plan_approval";
export const APPROVE = "Yes, implement this plan";
export type Plan = { planId: string; topic: string; path: string };
export function isQuestionTool(name: string) {
  return name === QUESTION_TOOL || name === APPROVAL_TOOL;
}
export function readPlan(value: unknown): Plan | undefined {
  const p = value as Partial<Plan> | undefined;
  if (typeof p?.planId === "string" && typeof p.topic === "string" && typeof p.path === "string")
    return { planId: p.planId, topic: p.topic, path: p.path };
}
