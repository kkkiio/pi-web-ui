import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { createPlans } from "./plans.ts";
import { APPROVAL_TOOL, APPROVE, type Plan } from "./question-protocol.ts";
import { createQuestions } from "./questions.ts";

test("plans stay on their branch and approval refers to the requested document", async (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "brief-")));
  const cwd = join(root, "project");
  mkdirSync(cwd);
  let dir = join(root, "sessions");
  let tools = ["read"];
  const branch: unknown[] = [{ type: "message" }];
  const ctx = {
    sessionManager: {
      getSessionId: () => "session",
      getSessionDir: () => dir,
      getCwd: () => cwd,
      getBranch: () => [...branch],
    },
  } as unknown as ExtensionContext;
  const session = ctx.sessionManager;
  let execute!: (
    id: string,
    args: { planId: string },
    signal: undefined,
    update: undefined,
    ctx: ExtensionContext,
  ) => Promise<{ details: unknown }>;
  const sent: { content: string; details: Plan }[] = [];
  const pi = {
    getActiveTools: () => tools,
    setActiveTools: (names: string[]) => {
      tools = names;
    },
    registerTool(tool: { name: string; execute: typeof execute }) {
      if (tool.name === APPROVAL_TOOL) execute = tool.execute;
    },
    sendMessage(m: (typeof sent)[number]) {
      sent.push(m);
      branch.push({ type: "custom_message", ...m });
    },
  } as unknown as ExtensionAPI;
  let notify = () => {};
  const plans = createPlans(pi, () => notify());
  t.after(() => {
    plans.deactivate();
    rmSync(root, { recursive: true, force: true });
  });
  plans.deactivate();
  plans.activate();
  assert.ok(tools.includes(APPROVAL_TOOL));
  const questions = createQuestions(pi);
  questions.activate();
  plans.start(
    session,
    "同步 / export",
    [],
    "<quote>\n<source>Assistant</source>\n<text>Keep this file.</text>\n</quote>",
  );
  assert.ok(sent[0].content.includes("<text>Keep this file.</text>"));
  assert.equal(sent[0].details.topic, "同步 / export");
  const first = sent[0].details;
  assert.equal(dirname(first.path), join(dir, "plans"));
  assert.ok(sent[0].content.includes(first.path));
  const request = () => execute("call", { planId: first.planId }, undefined, undefined, ctx);
  await assert.rejects(request(), /Write the brief/);
  writeFileSync(first.path, "# Draft");
  plans.start(session, first.topic, [{ type: "image", data: "abc", mimeType: "image/png" }]);
  assert.notEqual(sent[1].details.path, first.path);
  assert.ok(Array.isArray(sent[1].content));
  assert.equal(plans.read(session, first.planId), "# Draft");
  const { details } = await request();
  for (const toolCallId of ["change", "approve"]) {
    branch.push({ type: "message", message: { role: "toolResult", toolName: APPROVAL_TOOL, toolCallId, details } });
    const reply = { toolCallId, questionIndex: 0, answer: "Adjust scope" };
    assert.throws(() => questions.submit(ctx, reply), /Choose/);
    const action = toolCallId === "change" ? "request_changes" : "approve";
    questions.submit(ctx, { ...reply, action });
    const message = sent[sent.length - 1];
    assert.ok(message.content.includes(first.path));
    assert.ok(message.content.includes(action === "approve" ? "Approved. Implement" : "Feedback: Adjust scope"));
    assert.deepEqual(message.details, {
      ...reply,
      answer: action === "approve" ? APPROVE : reply.answer,
      action,
      planId: first.planId,
    });
    assert.throws(() => questions.submit(ctx, { ...reply, action }));
  }
  plans.deactivate();
  await assert.rejects(request(), /unavailable/);
  plans.activate();
  assert.throws(() => plans.read(session, "unknown"), /unavailable/);
  symlinkSync(first.path, sent[1].details.path);
  assert.throws(() => plans.read(session, sent[1].details.planId), /Cannot display/);
  dir = join(cwd, "sessions");
  plans.start(session, "Temporary", []);
  const second = sent[sent.length - 1].details;
  const temporary = dirname(second.path);
  assert.ok(!temporary.startsWith(cwd));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  plans.close();
  assert.equal(plans.read(session, second.planId), null);
  await request();
  const changed = new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("No update for displayed brief")), 3000);
    notify = () => {
      clearTimeout(timeout);
      resolve();
    };
  });
  writeFileSync(second.path, "# Updated");
  await changed;
  assert.equal(plans.read(session, second.planId), "# Updated");
  first.path = join(dirname(first.path), "wrong.md");
  assert.throws(() => plans.read(session, first.planId), /Invalid/);
});
