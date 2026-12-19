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

test("questions follow Web UI activation and expire on rewind or fork", async () => {
  let active = ["read"];
  const branch: unknown[] = [];
  let sessionId = "original";
  let execute!: (
    id: string,
    args: { questions: { question: string; options?: string[] }[] },
    signal: undefined,
    update: undefined,
    ctx: ExtensionContext,
  ) => Promise<{ details: unknown; content: { text: string }[] }>;
  const ctx = {
    sessionManager: { getSessionId: () => sessionId, getBranch: () => [...branch] },
  } as unknown as ExtensionContext;
  const controller = createQuestions({
    getActiveTools: () => active,
    setActiveTools: (names: string[]) => {
      active = names;
    },
    registerTool(tool: { execute: typeof execute; name: string }) {
      execute = tool.execute;
      active.push(tool.name);
    },
    appendEntry(customType: string) {
      branch.push({ type: "custom", customType });
    },
  } as unknown as ExtensionAPI);
  controller.activate();
  const ask = (question: string) =>
    execute(
      "id",
      { questions: [{ question, options: ["Yes", "No"] }, { question: "Why?" }] },
      undefined,
      undefined,
      ctx,
    );
  await assert.rejects(ask("  "), /Cannot ask/);
  const result = await ask("Ready?");
  assert.match(result.content[0].text, /Ready\?\nYes\nNo/);
  branch.push({
    type: "message",
    message: { role: "toolResult", toolCallId: "id", toolName: QUESTION_TOOL, details: result.details },
  });
  const reply = { toolCallId: "id", questionIndex: 0, answer: "Yes" };
  controller.deactivate();
  assert.deepEqual(active, ["read"]);
  await assert.rejects(ask("Continue?"), /Cannot ask/);
  controller.activate();
  assert.deepEqual(active, ["read", QUESTION_TOOL]);
  sessionId = "fork";
  assert.throws(() => controller.submit(ctx, reply), /no longer/);
  sessionId = "original";
  controller.deactivate();
  controller.resetBranch(ctx);
  controller.activate();
  assert.throws(() => controller.submit(ctx, reply), /no longer/);
});

test("a failed send can be retried without making empty answers valid", () => {
  let attempts = 0;
  const controller = createQuestions({
    registerTool() {},
    sendMessage() {
      if (++attempts === 1) throw new Error("offline");
    },
  } as unknown as ExtensionAPI);
  const message = {
    role: "toolResult",
    toolName: QUESTION_TOOL,
    toolCallId: "q",
    details: { sessionId: "a", questions: [{ question: "Destination?" }] },
  };
  const ctx = {
    sessionManager: { getSessionId: () => "a", getBranch: () => [{ type: "message", message }] },
  } as unknown as ExtensionContext;
  controller.activate();
  const params = { toolCallId: "q", questionIndex: 0, answer: "Here" };
  assert.throws(() => controller.submit(ctx, { ...params, answer: "   " }), /Invalid/);
  assert.throws(() => controller.submit(ctx, params), /offline/);
  controller.submit(ctx, params);
  assert.equal(attempts, 2);
});
