/**
 * Agent commands over the Web UI WebSocket (the same transport the browser
 * client uses): prompt, state, wait-idle, abort, and the transcript reader.
 *
 * transcript is read-only observation: it prints session entries via the
 * get_messages request, so assertions can target entry ids and content
 * without touching app state.
 */
import WebSocket from "ws";

import { die, readState, resolveRunDir, sleep } from "./util.mjs";

function request(state, method, params = {}, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${state.port}/ws`);
    const id = `control-${method}-${Date.now()}`;
    const timer = setTimeout(() => {
      try {
        ws.terminate();
      } catch {}
      reject(new Error(`${method} timed out`));
    }, timeoutMs);
    ws.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    ws.on("open", () => ws.send(JSON.stringify({ type: "req", id, method, params })));
    ws.on("message", (data) => {
      let message;
      try {
        message = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (message.type !== "res" || message.id !== id) return;
      clearTimeout(timer);
      ws.close();
      if (message.ok === false) reject(new Error(message.error || `${method} failed`));
      else resolve(message.result);
    });
  });
}

export async function cmdAgent(rest, args) {
  const sub = rest[0];
  if (!sub) die("usage: control-piwebui agent <prompt --text|state|wait-idle|abort> [...]");
  const state = readState(resolveRunDir(args));
  switch (sub) {
    case "prompt": {
      if (args.text === undefined) die("prompt requires --text <message>");
      await request(state, "prompt", { message: String(args.text) });
      console.log("sent");
      return;
    }
    case "state": {
      const result = await request(state, "get_state");
      if (args.json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }
      const phase = result.isStreaming ? "streaming" : "idle";
      const model = typeof result.model === "string" ? result.model : (result.model?.name ?? result.model?.id ?? "-");
      console.log(`${phase}  model=${model}  session=${result.sessionName ?? "-"}`);
      return;
    }
    case "wait-idle": {
      const timeoutMs = args.timeout ? Number(args.timeout) * 1000 : 120_000;
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const result = await request(state, "get_state");
        if (!result.isStreaming) {
          console.log("idle");
          return;
        }
        if (Date.now() > deadline) die(`agent still streaming after ${timeoutMs / 1000}s`);
        await sleep(500);
      }
    }
    case "abort": {
      await request(state, "abort");
      console.log("aborted");
      return;
    }
    default:
      die(`unknown agent command: ${sub}`);
  }
}

export async function cmdTranscript(args) {
  const state = readState(resolveRunDir(args));
  const { entries } = await request(state, "get_messages");
  let list = entries;
  if (args.since) {
    const index = entries.findIndex((entry) => entry.id === args.since);
    if (index === -1) {
      console.error(`warning: entry ${args.since} not found; showing all entries`);
    } else {
      list = entries.slice(index + 1);
    }
  }
  if (args.json) {
    console.log(JSON.stringify(list, null, 2));
    return;
  }
  for (const entry of list) {
    const role = entry.message?.role ? ` ${entry.message.role}` : "";
    const text = previewOf(entry);
    console.log(`[${entry.id}] ${entry.type}${role} ${text}`);
  }
}

function previewOf(entry) {
  const message = entry.message;
  if (!message) return "";
  const blocks = Array.isArray(message.content) ? message.content : [];
  const text = blocks
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
}
