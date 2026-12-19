/**
 * Shared helpers for the control-piwebui verification CLI: argument parsing,
 * run-state storage, process utilities, and bounded polling.
 *
 * A run is a directory under the OS temp dir holding state.json, pi logs,
 * chromium logs, and the disposable workspace/session/plans directories.
 * Every command resolves the active run via --run, the
 * PIWEBUI_CONTROL_RUN environment variable, or the current-run pointer file.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = () => path.resolve(here, "../..");

export function die(message, code = 1) {
  console.error(`error: ${message}`);
  process.exit(code);
}

const flags = new Set(["exact", "full-page", "headed", "help", "hidden", "json", "no-git", "purge", "aria"]);

export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (flags.has(key)) {
        out[key] = true;
      } else if (next !== undefined && !next.startsWith("--")) {
        out[key] = next;
        i++;
      } else {
        die(`--${key} needs a value`);
      }
    } else {
      out._.push(arg);
    }
  }
  return out;
}

export const pointerFile = () => path.join(tmpdir(), "piwebui-control-v2-current.json");
export const stateFile = (runDir) => path.join(runDir, "state.json");

export function writePointer(runDir) {
  writeFileSync(pointerFile(), JSON.stringify({ runDir }));
}

export function readState(runDir) {
  return JSON.parse(readFileSync(stateFile(runDir), "utf8"));
}

export function writeState(runDir, state) {
  writeFileSync(stateFile(runDir), JSON.stringify(state, null, 2));
}

export function resolveRunDir(args) {
  let runDir = args.run || process.env.PIWEBUI_CONTROL_RUN;
  if (!runDir) {
    if (!existsSync(pointerFile())) die("no active run; start one with: control-piwebui launch");
    runDir = JSON.parse(readFileSync(pointerFile(), "utf8")).runDir;
  }
  runDir = path.resolve(runDir);
  if (!/^piwebui-control-[a-z0-9]{6}$/i.test(path.basename(runDir)) || !existsSync(stateFile(runDir)))
    die(`not a run directory: ${runDir}`);
  const state = readState(runDir);
  if (state.version !== 2 || state.runDir !== runDir || state.repo !== repoRoot()) die(`invalid run: ${runDir}`);
  if (
    args._[0] !== "stop" &&
    args._[0] !== "doctor" &&
    (!isAlive(state.supervisorPid) ||
      existsSync(path.join(runDir, "stop")) ||
      existsSync(path.join(runDir, "stopped.json")))
  )
    die("run is stopped");
  return runDir;
}

export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("unable to allocate a port")));
        return;
      }
      server.close(() => resolve(address.port));
    });
  });
}

export function isAlive(pid) {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitForFile(file, timeoutMs, onTick) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(file)) {
      try {
        return JSON.parse(readFileSync(file, "utf8"));
      } catch {}
    }
    if (onTick?.()) return null;
    await sleep(100);
  }
  return null;
}

export function ensureDirFor(file) {
  mkdirSync(path.dirname(file), { recursive: true });
}

export function purgeRun(runDir) {
  if (existsSync(runDir)) rmSync(runDir, { recursive: true, force: true });
}

export function readLogTail(runDir, name, bytes = 4000) {
  const file = path.join(runDir, name);
  if (!existsSync(file)) return "";
  const data = readFileSync(file);
  return data.subarray(Math.max(0, data.length - bytes)).toString("utf8");
}
