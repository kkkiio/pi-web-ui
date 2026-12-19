import assert from "node:assert/strict";
import { test } from "node:test";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { ANSWER_TYPE, QUESTION_TOOL } from "./question-protocol.ts";
import { createQuestions } from "./questions.ts";

test("an answer uses the original question and can be delivered only once per question", () => {
  const sent: unknown[] = [];
  const questions = createQuestions({
    registerTool() {},
    sendMessage(message: unknown) {
      sent.push(message);
    },
  } as unknown as ExtensionAPI);
  const entries: unknown[] = [
    {
      type: "message",
      message: {
        role: "toolResult",
        toolName: QUESTION_TOOL,
        toolCallId: "id",
        details: { sessionId: "session", questions: [{ question: "Where?" }, { question: "When?" }] },
      },
    },
  ];
  const ctx = {
    sessionManager: { getSessionId: () => "session", getBranch: () => [...entries] },
  } as unknown as ExtensionContext;
  questions.activate();
  const reply = { toolCallId: "id", questionIndex: 1, answer: "Today" };
  assert.throws(() => questions.submit(ctx, { ...reply, questionIndex: 2 }));
  questions.submit(ctx, reply);
  assert.deepEqual(sent, [
    { customType: ANSWER_TYPE, content: "Question: When?\nAnswer: Today", display: true, details: reply },
  ]);
  assert.throws(() => questions.submit(ctx, { ...reply, answer: "Tomorrow" }));
  entries.push({ type: "custom_message", customType: ANSWER_TYPE, details: reply });
  questions.pending.clear();
  assert.throws(() => questions.submit(ctx, reply));
  questions.submit(ctx, { ...reply, questionIndex: 0, answer: "Here" });
  assert.equal(sent.length, 2);
});
