import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { createPlans } from "./plans.ts";
import { APPROVAL_TOOL, APPROVE, CREATE_PLAN_TOOL, PLAN_TYPE, type Plan } from "./question-protocol.ts";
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
  type Execute = (
    id: string,
    args: Record<string, string>,
    signal: undefined,
    update: undefined,
    ctx: ExtensionContext,
  ) => Promise<{ details: unknown; content: { text: string }[] }>;
  let execute!: Execute;
  let create!: Execute;
  const sent: { content: string; details: { topic: string } }[] = [];
  const pi = {
    getActiveTools: () => tools,
    setActiveTools: (names: string[]) => {
      tools = names;
    },
    registerTool(tool: { name: string; execute: Execute }) {
      if (tool.name === CREATE_PLAN_TOOL) create = tool.execute;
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
  const draft = async (slug = "offline-export", content = "# Draft") => {
    const result = await create("draft", { title: "离线导出", slug, content }, undefined, undefined, ctx);
    const plan = result.details as Plan;
    assert.ok(result.content[0].text.includes(plan.planId));
    assert.ok(result.content[0].text.includes(plan.path));
    branch.push({ type: "message", message: { role: "toolResult", toolName: CREATE_PLAN_TOOL, details: plan } });
    return plan;
  };
  const standalone = await create(
    "draft",
    { title: "独立创建", slug: "standalone", content: "# Draft" },
    undefined,
    undefined,
    ctx,
  );
  rmSync((standalone.details as Plan).path);
  plans.start("同步 / export", [], "<quote>\n<source>Assistant</source>\n<text>Keep this file.</text>\n</quote>");
  assert.ok(sent[0].content.includes("<text>Keep this file.</text>"));
  assert.ok(sent[0].content.includes(fileURLToPath(new URL("./PLAN.md", import.meta.url))));
  assert.ok(!sent[0].content.includes("You are planning a change"));
  assert.equal(sent[0].details.topic, "同步 / export");
  await assert.rejects(draft("../escape"), /slug/);
  await assert.rejects(draft("valid", "  "), /Markdown/);
  const first = await draft();
  assert.equal(first.title, "离线导出");
  assert.equal(dirname(first.path), join(dir, "plans"));
  assert.match(first.path, /\d{4}-\d{2}-\d{2}-offline-export\.md$/);
  const request = () => execute("call", { planId: first.planId }, undefined, undefined, ctx);
  await assert.rejects(draft(), /already exists/);
  plans.start("Same name", [{ type: "image", data: "abc", mimeType: "image/png" }]);
  assert.ok(Array.isArray(sent[1].content));
  const other = await draft("offline-export", "# Another draft");
  assert.notEqual(first.planId, other.planId);
  assert.notEqual(first.path, other.path);
  assert.equal(plans.read(session, first.planId), "# Draft");
  assert.equal(plans.read(session, other.planId), "# Another draft");
  rmSync(other.path);
  await assert.rejects(execute("call", { planId: other.planId }, undefined, undefined, ctx), /Write the brief/);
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
  await assert.rejects(draft(), /unavailable/);
  assert.deepEqual(tools, ["read"]);
  plans.activate();
  assert.throws(() => plans.read(session, "unknown"), /unavailable/);
  symlinkSync(first.path, other.path);
  assert.throws(() => plans.read(session, other.planId), /Cannot display/);
  const legacy = join(dir, "plans", "2026-01-01-topic-old.md");
  writeFileSync(legacy, "# Restored");
  branch.push({
    type: "custom_message",
    customType: PLAN_TYPE,
    details: { topic: "topic", planId: "old", path: legacy },
  });
  assert.equal(plans.read(session, "old"), "# Restored");
  dir = join(cwd, "sessions");
  plans.start("Temporary", []);
  const second = await draft();
  dir = join(root, "sessions");
  const temporary = dirname(second.path);
  assert.ok(!temporary.startsWith(cwd));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  plans.close();
  assert.equal(plans.read(session, second.planId), "# Draft");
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
  const original = first.path;
  first.path = join(cwd, "2026-01-01-in-project.md");
  assert.throws(() => plans.read(session, first.planId), /Invalid/);
  first.path = join(dirname(original), "wrong.md");
  assert.throws(() => plans.read(session, first.planId), /Invalid/);
});
