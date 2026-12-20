import { randomUUID } from "node:crypto";
import {
  existsSync,
  type FSWatcher,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  watch,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, sep } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { APPROVAL_TOOL, APPROVE, PLAN_TYPE, type Plan, readPlan } from "./question-protocol.ts";

type Session = ExtensionContext["sessionManager"];

function findPlan(session: Session, id: unknown) {
  for (const entry of session.getBranch()) {
    if (entry.type !== "custom_message" || entry.customType !== PLAN_TYPE) continue;
    const plan = readPlan(entry.details);
    if (plan && plan.planId === id) return plan;
  }
  throw new Error("Plan unavailable on this branch.");
}

function directory(session: Session) {
  const root = session.getSessionDir();
  if (root) {
    const cwd = realpathSync(session.getCwd());
    const dir = join(existsSync(root) ? realpathSync(root) : root, "plans");
    const rel = relative(cwd, dir);
    if (rel === ".." || rel.startsWith(`..${sep}`)) {
      mkdirSync(dir, { recursive: true });
      if (realpathSync(dir) !== dir) throw new Error("Invalid plans directory.");
      return dir;
    }
  }
  return realpathSync(mkdtempSync(join(tmpdir(), "pi-web-ui-plans-")));
}

export function createPlans(pi: ExtensionAPI, changed: () => void) {
  const watchers = new Map<string, FSWatcher>();
  let enabled = false;
  function close() {
    for (const watcher of watchers.values()) watcher.close();
    watchers.clear();
  }
  function observe(dir: string) {
    if (watchers.has(dir)) return;
    const watcher = watch(dir, { persistent: false }, changed);
    watcher.on("error", () => {
      watcher.close();
      watchers.delete(dir);
    });
    watchers.set(dir, watcher);
  }
  function read(session: Session, id: unknown) {
    return loadBrief(findPlan(session, id), observe);
  }
  function loadBrief(plan: Plan, onDirectory?: (dir: string) => void) {
    const dir = dirname(plan.path);
    if (realpathSync(dir) !== dir || !basename(plan.path).endsWith(`-${plan.planId}.md`))
      throw new Error("Invalid plan path.");
    onDirectory?.(dir);
    if (!existsSync(plan.path)) return null;
    const stat = lstatSync(plan.path);
    if (!stat.isFile() || stat.size > 2_000_000) throw new Error("Cannot display this plan.");
    return readFileSync(plan.path, "utf8");
  }
  function start(
    session: Session,
    topic: string,
    images: { type: "image"; data: string; mimeType: string }[],
    planContext?: string,
  ) {
    const planId = randomUUID();
    const slug = topic
      .normalize("NFC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .slice(0, 56);
    const path = join(directory(session), `${new Date().toISOString().slice(0, 10)}-${slug}-${planId}.md`);
    const instructions = readFileSync(new URL("./PLAN.md", import.meta.url), "utf8");
    const text = `${instructions}\nplanId: ${planId}\nBrief path: ${path}\nTopic: ${topic}${planContext ? `\n\n${planContext}` : ""}`;
    pi.sendMessage(
      {
        customType: PLAN_TYPE,
        details: { planId, topic, path } satisfies Plan,
        display: false,
        content: images.length ? [{ type: "text", text }, ...images] : text,
      },
      { triggerTurn: true },
    );
  }
  let registered = false;
  function register() {
    pi.registerTool({
      name: APPROVAL_TOOL,
      label: "Request plan approval",
      executionMode: "sequential",
      description:
        "Request approval for a completed /plan brief. Wait for explicit approval in a subsequent user message before implementing.",
      parameters: Type.Object({ planId: Type.String() }),
      async execute(_id, { planId }, _signal, _update, ctx) {
        if (!enabled) throw new Error("Web UI is unavailable.");
        const session = ctx.sessionManager;
        const plan = findPlan(session, planId);
        if (!loadBrief(plan)?.trim()) throw new Error("Write the brief before requesting approval.");
        return {
          content: [{ type: "text", text: `Approval requested for ${plan.topic}. Await the user's decision.` }],
          details: {
            sessionId: session.getSessionId(),
            plan,
            questions: [{ approval: true, question: `Implement “${plan.topic}”?`, options: [APPROVE] }],
          },
        };
      },
    });
    registered = true;
  }
  function activate() {
    enabled = true;
    if (!registered) register();
    const tools = pi.getActiveTools();
    if (!tools.includes(APPROVAL_TOOL)) pi.setActiveTools([...tools, APPROVAL_TOOL]);
  }
  function deactivate() {
    close();
    if (!enabled) return;
    enabled = false;
    pi.setActiveTools(pi.getActiveTools().filter((name) => name !== APPROVAL_TOOL));
  }
  return { activate, deactivate, start, read, close };
}
