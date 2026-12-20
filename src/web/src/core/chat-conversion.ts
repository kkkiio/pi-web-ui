import { collectDilViewStates } from "../../../../extensions/dil-view-state.ts";
import { NUDGE_TEXT } from "../../../../extensions/feedback-protocol.ts";
import {
  ANSWER_TYPE,
  PLAN_TYPE,
  planFromEntry,
  readAnswer,
  readQuestions,
} from "../../../../extensions/question-protocol.ts";
import { MAX_IMAGE_DIM, VALID_IMAGE_MIME_TYPES } from "./constants";
import type { ChatItem, PiMessage, PromptImage, SessionEntry, SessionTreeNode, Usage, UsageTotals } from "./types";

export function nudgeItem(id: string, entryId?: string): ChatItem {
  return { kind: "system", id, entryId, text: "You nudged Pi", nudge: true };
}

export function syncToItems(
  entries: SessionEntry[],
  nextId: (prefix: string) => string,
  previousItems: ChatItem[],
): ChatItem[] {
  const items: ChatItem[] = [];
  const liveMessages = new Map<string, Array<Extract<ChatItem, { kind: "message" }>>>();
  const previousTools = new Map<string, Extract<ChatItem, { kind: "tool" }>>();
  for (const item of previousItems) {
    if (item.kind === "tool") previousTools.set(item.id, item);
    if (item.kind === "message" && item.timestamp !== undefined) {
      const key = `${item.role}:${item.timestamp}`;
      const messages = liveMessages.get(key) ?? [];
      messages.push(item);
      liveMessages.set(key, messages);
    }
  }
  const tools = new Map<string, ChatItem & { kind: "tool" }>();
  const planCalls = new Set<string>();
  const viewStates = collectDilViewStates(entries);

  for (const entry of entries) {
    if (entry.type === "compaction" && typeof entry.summary === "string") {
      items.push({
        kind: "compaction",
        id: entry.id ?? nextId("compaction"),
        entryId: entry.id,
        summary: entry.summary,
        tokensBefore: entry.tokensBefore,
        usage: entry.usage,
      });
      continue;
    }
    const plan = planFromEntry(entry);
    if (plan) {
      if (entry.message?.toolCallId) planCalls.add(entry.message.toolCallId);
      items.push({ kind: "system", id: plan.planId, entryId: entry.id, text: plan.title, plan });
      continue;
    }
    if (entry.type === "custom_message" && entry.customType === PLAN_TYPE) {
      const request = entry.details as { topic?: unknown; planContext?: unknown } | undefined;
      if (typeof request?.topic === "string") {
        const text = [`/plan ${request.topic}`, typeof request.planContext === "string" ? request.planContext : null]
          .filter(Boolean)
          .join("\n\n");
        items.push({
          kind: "message",
          id: entry.id ?? nextId("plan"),
          role: "user",
          text,
          images: extractImages(entry.content),
        });
      }
      continue;
    }
    if (entry.type === "custom_message" && entry.customType === ANSWER_TYPE) {
      const a = readAnswer(entry.details);
      if (a)
        items.push({
          kind: "system",
          id: entry.id ?? nextId("answer"),
          entryId: entry.id,
          text: a.answer,
          answerQuestion:
            readQuestions(tools.get(a.toolCallId)?.outputDetails)?.questions[a.questionIndex]?.question ?? "",
        });
    }
    if (entry.type !== "message" || !entry.message) continue;
    const message = entry.message;
    const previous = liveMessages.get(`${message.role}:${message.timestamp}`);
    const previousIndex = previous?.findIndex((item) => item.entryId === entry.id || !item.entryId) ?? -1;
    const prior = previousIndex >= 0 ? previous?.splice(previousIndex, 1)[0] : undefined;

    if (message.role === "user") {
      const text = extractText(message.content);
      const images = extractImages(message.content);
      if (text === NUDGE_TEXT && !images.length) {
        items.push(nudgeItem(entry.id ?? nextId("nudge"), entry.id));
        continue;
      }
      if (text || images.length > 0) {
        items.push({
          kind: "message",
          id: message.id || prior?.id || entry.id || nextId("user"),
          role: "user",
          text,
          images,
          timestamp: message.timestamp,
          entryId: entry.id,
        });
      }
    } else if (message.role === "assistant") {
      const text = extractText(message.content);
      const reasoning = extractThinking(message.content);
      const toolCalls = extractToolCalls(message.content);
      if (text || reasoning) {
        items.push({
          kind: "message",
          id: message.id || prior?.id || entry.id || nextId("assistant"),
          role: "assistant",
          text,
          reasoning,
          copyable: toolCalls.length === 0,
          timestamp: message.timestamp,
          cost: message.usage?.cost?.total,
          entryId: entry.id,
          viewState: entry.id ? viewStates.get(entry.id) : undefined,
        });
      }

      for (const call of toolCalls) {
        const tool: ChatItem & { kind: "tool" } = {
          kind: "tool",
          id: call.id || nextId("tool"),
          name: call.name || "tool",
          input: call.arguments,
          state: "input-available",
          open: call.id ? previousTools.get(call.id)?.open : undefined,
          entryId: entry.id,
          relatedEntryIds: entry.id ? [entry.id] : [],
        };
        tools.set(tool.id, tool);
        items.push(tool);
      }
    } else if (message.role === "toolResult" && message.toolCallId) {
      const tool = tools.get(message.toolCallId);
      if (tool) {
        const { text, images } = parseToolOutput(message.content);
        tool.outputDetails = message.details;
        if (tool.name === "bash") {
          tool.durationMs = message.durationMs;
          tool.exitCode = previousTools.get(tool.id)?.exitCode;
        }
        tool.outputImages = images;
        if (entry.id && !tool.relatedEntryIds?.includes(entry.id)) {
          tool.relatedEntryIds = [...(tool.relatedEntryIds ?? []), entry.id];
        }
        if (message.isError) {
          tool.state = "output-error";
          tool.errorText = text;
        } else {
          tool.state = "output-available";
          tool.output = text;
        }
      }
    }
  }

  return planCalls.size ? items.filter((item) => item.kind !== "tool" || !planCalls.has(item.id)) : items;
}

export function extractText(content: PiMessage["content"]): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

  return content
    .filter((block): block is { type: "text"; text?: string } => block.type === "text")
    .map((block) => block.text || "")
    .filter(Boolean)
    .join("\n");
}

export function extractThinking(content: PiMessage["content"]): string {
  if (!Array.isArray(content)) return "";

  return content
    .filter((block): block is { type: "thinking"; thinking?: string } => block.type === "thinking")
    .map((block) => block.thinking || "")
    .filter(Boolean)
    .join("\n");
}

export function extractImages(content: unknown): PromptImage[] {
  if (!Array.isArray(content)) return [];
  return content
    .filter(
      (
        block,
      ): block is {
        type: "image";
        data?: string;
        mimeType?: string;
        source?: { data?: string; media_type?: string };
      } => isContentBlock(block, "image"),
    )
    .map((block) => ({
      data: block.source?.data || block.data || "",
      mimeType: block.source?.media_type || block.mimeType || "image/png",
    }))
    .filter(
      (image) =>
        typeof image.data === "string" &&
        image.data.length > 0 &&
        typeof image.mimeType === "string" &&
        /^image\/[\w.+-]+$/i.test(image.mimeType),
    );
}

export function extractToolCalls(content: PiMessage["content"]) {
  if (!Array.isArray(content)) return [];
  return content.filter(
    (
      block,
    ): block is {
      type: "toolCall";
      id?: string;
      name?: string;
      arguments?: unknown;
    } => block.type === "toolCall",
  );
}

export function findLastUsage(entries: Array<{ type: string; message?: PiMessage }>): Usage | null {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const usage = entries[i].message?.usage;
    if (usage) return usage;
  }
  return null;
}

export function createUsageTotals(): UsageTotals {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 };
}

/** Accumulate one usage reading into the running four-bucket totals, as the Pi TUI footer does. */
export function addUsageToTotals(totals: UsageTotals, usage?: Usage | null): UsageTotals {
  if (!usage) return totals;
  return {
    input: totals.input + (usage.input || 0),
    output: totals.output + (usage.output || 0),
    cacheRead: totals.cacheRead + (usage.cacheRead || 0),
    cacheWrite: totals.cacheWrite + (usage.cacheWrite || 0),
    cost: totals.cost + (usage.cost?.total || 0),
  };
}

function entryUsage(entry: SessionEntry): Usage | null {
  return entry.message?.usage ?? entry.usage ?? null;
}

/** Sum every usage reading in the session tree, including tool results, compaction and branch summaries.
 *
 * The whole tree is walked rather than the active branch so rewinding or switching branches keeps the
 * session-wide billing totals, matching the Pi TUI footer which sums every session entry.
 */
export function sumUsageTotals(tree: SessionTreeNode[]): UsageTotals {
  let totals = createUsageTotals();
  const seen = new Set<string>();
  const stack = [...tree];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node?.entry) continue;
    const id = node.entry.id;
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    totals = addUsageToTotals(totals, entryUsage(node.entry));
    if (node.children?.length) stack.push(...node.children);
  }
  return totals;
}

export async function processPromptFiles(files: unknown[] | undefined): Promise<PromptImage[]> {
  if (!files?.length) return [];
  const images: PromptImage[] = [];
  for (const filePart of files) {
    const file = filePart instanceof File ? filePart : getFileFromPart(filePart);
    if (!file) {
      const converted = getImageFromFilePart(filePart);
      if (converted) images.push(converted);
      continue;
    }
    if (!file.type.startsWith("image/")) continue;
    try {
      images.push(await processImageFile(file));
    } catch (err) {
      console.error("[pi-web-ui] Image processing failed:", err);
    }
  }
  return images;
}

function getFileFromPart(part: unknown): File | null {
  if (typeof part !== "object" || part === null) return null;
  const maybeFile = (part as { file?: unknown }).file;
  return maybeFile instanceof File ? maybeFile : null;
}

function getImageFromFilePart(part: unknown): PromptImage | null {
  if (typeof part !== "object" || part === null) return null;
  const value = part as { mediaType?: string; mimeType?: string; url?: string };
  const mimeType = value.mediaType || value.mimeType || "";
  if (!mimeType.startsWith("image/") || !value.url?.startsWith("data:")) return null;
  const [, data = ""] = value.url.split(",");
  return data ? { data, mimeType } : null;
}

function processImageFile(file: File): Promise<PromptImage> {
  return new Promise((resolve, reject) => {
    const mimeType = VALID_IMAGE_MIME_TYPES.includes(file.type) ? file.type : "image/png";
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > MAX_IMAGE_DIM || height > MAX_IMAGE_DIM) {
          const scale = MAX_IMAGE_DIM / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Failed to create canvas"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outputMime = mimeType === "image/jpeg" ? "image/jpeg" : "image/png";
        const dataUrl = canvas.toDataURL(outputMime, outputMime === "image/jpeg" ? 0.85 : undefined);
        const base64 = dataUrl.split(",")[1];
        if (!base64) {
          reject(new Error("Failed to encode image"));
          return;
        }
        resolve({ data: base64, mimeType: outputMime });
      };
      img.onerror = () => reject(new Error("Failed to decode image"));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function parseToolOutput(result: unknown): { text: string; images: PromptImage[] } {
  if (typeof result === "object" && result !== null && "content" in result && Array.isArray(result.content)) {
    return parseToolOutput(result.content);
  }

  if (Array.isArray(result)) {
    const text = result
      .filter((block) => !isContentBlock(block, "image"))
      .map((block) => (isContentBlock(block, "text") ? String(block.text || "") : JSON.stringify(block, null, 2)))
      .join("\n");
    return { text, images: extractImages(result) };
  }

  return { text: result ? (typeof result === "string" ? result : JSON.stringify(result, null, 2)) : "", images: [] };
}

function isContentBlock<T extends string>(value: unknown, type: T): value is Record<string, unknown> & { type: T } {
  return typeof value === "object" && value !== null && "type" in value && value.type === type;
}
