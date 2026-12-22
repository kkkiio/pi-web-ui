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
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { APPROVAL_TOOL, APPROVE, CREATE_PLAN_TOOL, PLAN_TYPE, type Plan, planFromEntry } from "./question-protocol.ts";

type Session = ExtensionContext["sessionManager"];

function findPlan(session: Session, id: unknown) {
  for (const entry of session.getBranch()) {
    const plan = planFromEntry(entry);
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

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const maxBytes = 2_000_000;

function createBrief(session: Session, title: string, slug: string, content: string): Plan {
  if (!title.trim() || !content.trim() || Buffer.byteLength(content) > maxBytes)
    throw new Error("Provide a title and a non-empty Markdown brief up to 2 MB.");
  if (slug.length > 72 || !slugPattern.test(slug))
    throw new Error("Use a short lowercase kebab-case slug, e.g. offline-export.");
  for (const entry of session.getBranch().reverse()) {
    if (planFromEntry(entry)) throw new Error("A brief already exists. Edit that file instead.");
    if (entry.type === "custom_message" && entry.customType === PLAN_TYPE) break;
  }
  const dir = directory(session);
  const stem = `${new Date().toISOString().slice(0, 10)}-${slug}`;
  const planId = randomUUID();
  let path = join(dir, `${stem}.md`);
  try {
    writeFileSync(path, content, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    path = join(dir, `${stem}-${planId.slice(0, 8)}.md`);
    writeFileSync(path, content, { flag: "wx", mode: 0o600 });
  }
  return { planId, title: title.trim(), path };
}

const guidancePath = fileURLToPath(new URL("./PLAN.md", import.meta.url));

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
    return loadBrief(session, findPlan(session, id), observe);
  }
  function loadBrief(session: Session, plan: Plan, onDirectory?: (dir: string) => void) {
    const dir = dirname(plan.path);
    const name = basename(plan.path);
    const root = session.getSessionDir();
    const allowedDir =
      (root && existsSync(root) && dir === join(realpathSync(root), "plans")) ||
      (dirname(dir) === realpathSync(tmpdir()) && /^pi-web-ui-plans-[a-zA-Z0-9]{6}$/.test(basename(dir)));
    if (
      !allowedDir ||
      realpathSync(dir) !== dir ||
      (!name.endsWith(`-${plan.planId}.md`) && !/^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(name))
    )
      throw new Error("Invalid plan path.");
    onDirectory?.(dir);
    if (!existsSync(plan.path)) return null;
    const stat = lstatSync(plan.path);
    if (!stat.isFile() || stat.size > maxBytes) throw new Error("Cannot display this plan.");
    return readFileSync(plan.path, "utf8");
  }
  function start(topic: string, images: { type: "image"; data: string; mimeType: string }[], planContext?: string) {
    const text = `Read and follow the planning workflow in ${guidancePath} before replying.\nTopic: ${topic}${planContext ? `\n\n${planContext}` : ""}`;
    pi.sendMessage(
      {
        customType: PLAN_TYPE,
        details: { topic, planContext },
        display: false,
        content: images.length ? [{ type: "text", text }, ...images] : text,
      },
      { triggerTurn: true },
    );
  }
  let registered = false;
  function register() {
    pi.registerTool({
      name: CREATE_PLAN_TOOL,
      label: "Create plan brief",
      executionMode: "sequential",
      description: `Create the first Markdown brief for a plan. Follow the planning workflow in ${guidancePath} before creating the brief. Choose a concise title in the user's language and a short descriptive English kebab-case slug. Returns the planId and absolute path for future edits and approval.`,
      parameters: Type.Object({
        title: Type.String({ minLength: 1 }),
        slug: Type.String({ pattern: slugPattern.source, maxLength: 72 }),
        content: Type.String({ minLength: 1 }),
      }),
      async execute(_id, { title, slug, content }, _signal, _update, ctx) {
        if (!enabled) throw new Error("Web UI is unavailable.");
        const plan = createBrief(ctx.sessionManager, title, slug, content);
        return {
          content: [{ type: "text", text: `Created ${plan.title}\nplanId: ${plan.planId}\nBrief path: ${plan.path}` }],
          details: plan,
        };
      },
    });
    pi.registerTool({
      name: APPROVAL_TOOL,
      label: "Request plan approval",
      executionMode: "sequential",
      description: `Request approval for a completed plan brief. Follow the planning workflow in ${guidancePath}. Wait for explicit approval in a subsequent user message before implementing.`,
      parameters: Type.Object({ planId: Type.String() }),
      async execute(_id, { planId }, _signal, _update, ctx) {
        if (!enabled) throw new Error("Web UI is unavailable.");
        const session = ctx.sessionManager;
        const plan = findPlan(session, planId);
        if (!loadBrief(session, plan)?.trim()) throw new Error("Write the brief before requesting approval.");
        return {
          content: [{ type: "text", text: `Approval requested for ${plan.title}. Await the user's decision.` }],
          details: {
            sessionId: session.getSessionId(),
            plan,
            questions: [{ approval: true, question: `Implement “${plan.title}”?`, options: [APPROVE] }],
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
    const missing = [CREATE_PLAN_TOOL, APPROVAL_TOOL].filter((name) => !tools.includes(name));
    if (missing.length) pi.setActiveTools([...tools, ...missing]);
  }
  function deactivate() {
    close();
    if (!enabled) return;
    enabled = false;
    pi.setActiveTools(pi.getActiveTools().filter((name) => name !== APPROVAL_TOOL && name !== CREATE_PLAN_TOOL));
  }
  return { activate, deactivate, start, read, close };
}
