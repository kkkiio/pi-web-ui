import { spawn } from "node:child_process";
import { appendFileSync, closeSync, existsSync, openSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { sleep, writeState } from "./util.mjs";

const runDir = process.argv[2];
const state = JSON.parse(readFileSync(path.join(runDir, "state.json"), "utf8"));
const repo = state.repo;
const piLog = path.join(runDir, "pi.log");

const appendLog = (chunk) => appendFileSync(piLog, chunk);

const piArgs = [
  "--mode",
  "rpc",
  "--model",
  state.fixture ? "faux/faux-1" : state.model,
  "--session-dir",
  state.sessionDir,
  "--name",
  "Pi Web UI Control",
  "--approve",
  "--no-skills",
  "--no-prompt-templates",
  "--no-context-files",
];
if (state.fixture) {
  piArgs.push("--api-key", "faux-key", "--extension", path.join(repo, "e2e/fixtures/faux-provider-extension.ts"));
}
piArgs.push("--extension", path.join(repo, "extensions/mirror-server.ts"));

const piEnv = {
  ...process.env,
  PI_CODING_AGENT_DIR: state.agentDir,
  PI_E2E: "1",
  PI_OFFLINE: "1",
  PI_WEB_UI_E2E_CANCEL_NAVIGATION: "0",
  PI_WEB_UI_HOST: "127.0.0.1",
  PI_WEB_UI_PORT: String(state.port),
  PI_WEB_UI_STATIC_DIR: path.join(repo, "dist"),
  PI_WEBUI_PLANS_DIR: state.plansDir,
};
if (state.fixture) {
  piEnv.PI_WEB_UI_E2E_FIXTURE = state.fixture;
  piEnv.PI_WEB_UI_E2E_EXTERNAL_ARTIFACT = path.join(state.externalDir, "external-skill.md");
}

const pi = spawn(process.env.PI_E2E_BIN || path.join(repo, "node_modules/.bin/pi"), piArgs, {
  cwd: state.workspaceDir,
  env: piEnv,
});
pi.on("error", fail);
pi.stdout.on("data", appendLog);
pi.stderr.on("data", appendLog);

let chrome;
let stopping = false;

async function shutdown() {
  if (stopping) return;
  stopping = true;
  const children = [pi, chrome].filter((child) => child?.pid);
  for (const child of children) child.kill("SIGTERM");
  const running = () => children.filter((child) => child.exitCode === null && child.signalCode === null);
  for (let i = 0; running().length && i < 30; i++) await sleep(100);
  for (const child of running()) child.kill("SIGKILL");
  await Promise.all(running().map((child) => new Promise((resolve) => child.once("exit", resolve))));
  writeFileSync(path.join(runDir, "stopped.json"), "{}");
  process.exit(0);
}

function fail(error) {
  appendLog(String(error));
  writeFileSync(path.join(runDir, "ready.json"), JSON.stringify({ ok: false, error: String(error) }));
  return shutdown();
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
setInterval(() => {
  if (existsSync(path.join(runDir, "stop"))) shutdown();
}, 200);
pi.once("exit", shutdown);

const rpc = (payload, label, timeoutMs) =>
  new Promise((resolve, reject) => {
    const id = `supervisor-${label}`;
    const timer = setTimeout(() => {
      pi.stdout.off("data", onData);
      reject(new Error(`${label} timed out`));
    }, timeoutMs);
    let buffer = "";
    const onData = (chunk) => {
      buffer += chunk.toString();
      for (const line of buffer.split("\n")) {
        let response;
        try {
          response = JSON.parse(line);
        } catch {
          continue;
        }
        if (response.type !== "response" || response.id !== id) continue;
        clearTimeout(timer);
        pi.stdout.off("data", onData);
        if (response.success === false) reject(new Error(response.error || `${label} failed`));
        else resolve();
        return;
      }
    };
    pi.stdout.on("data", onData);
    pi.stdin.write(`${JSON.stringify({ id, ...payload })}\n`);
  });

async function startChromium(runDir, state) {
  const { chromium } = await import("playwright-core");
  const executable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || chromium.executablePath();
  if (!existsSync(executable)) throw new Error("chromium is not installed; run: npx playwright install chromium");

  const logPath = path.join(runDir, "chromium.log");
  const logFd = openSync(logPath, "a");
  const chromeArgs = [
    "--window-size=1440,960",
    "--remote-debugging-port=0",
    `--user-data-dir=${path.join(runDir, "chromium-profile")}`,
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ];
  if (!state.headed) chromeArgs.push("--headless=new");
  chrome = spawn(executable, chromeArgs, { stdio: ["ignore", "ignore", logFd] });
  closeSync(logFd);
  chrome.once("error", fail);
  chrome.once("exit", shutdown);

  const deadline = Date.now() + 20_000;
  const pattern = /^DevTools listening on (ws:\/\/\S+)$/m;
  while (Date.now() < deadline) {
    if (chrome.exitCode !== null) throw new Error(`chromium exited early; log:\n${logPath}`);
    if (existsSync(logPath)) {
      const match = readFileSync(logPath, "utf8").match(pattern);
      if (match) return { chromiumPid: chrome.pid, cdpEndpoint: match[1] };
    }
    await sleep(200);
  }

  throw new Error(`timed out waiting for chromium CDP; log:\n${logPath}`);
}

try {
  await rpc({ type: "prompt", message: "/webui" }, "webui-activation", 20000);
  const deadline = Date.now() + 30000;
  while (!(await fetch(state.url, { signal: AbortSignal.timeout(2000) }).catch(() => null))?.ok) {
    if (Date.now() >= deadline) throw new Error(`timed out waiting for ${state.url}`);
    await sleep(200);
  }
  if (stopping) throw new Error("Run stopped during launch");
  const cdp = await startChromium(runDir, state);
  writeState(runDir, { ...state, supervisorPid: process.pid, piPid: pi.pid, ...cdp });
  writeFileSync(path.join(runDir, "ready.json"), JSON.stringify({ ok: true }));
} catch (error) {
  await fail(error);
}
