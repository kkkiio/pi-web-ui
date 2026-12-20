import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { prepareLensWorkspace } from "../fixtures/lens-workspace.mts";
import {
  die,
  freePort,
  isAlive,
  purgeRun,
  readLogTail,
  readState,
  repoRoot,
  resolveRunDir,
  waitForFile,
  writePointer,
  writeState,
} from "./util.mjs";

export async function cmdLaunch(args) {
  const fixture = args.fixture ?? null;
  const model = args.model ?? null;
  if (!fixture && !model) die("launch requires --fixture <name> or --model <id>");
  if (fixture && model) die("--fixture and --model are mutually exclusive");

  const repo = repoRoot();
  const distIndex = path.join(repo, "dist", "index.html");
  if (!existsSync(distIndex)) die('dist is not built; run "npm run build:web" first');
  if (fixture) {
    const fixtureFile = path.join(repo, "e2e", "fixtures", "responses", `${fixture}.ts`);
    if (!existsSync(fixtureFile)) die(`unknown fixture: ${fixture}`);
  }

  const runDir = mkdtempSync(path.join(tmpdir(), "piwebui-control-"));
  for (const name of ["workspace", "external", "agent", "sessions"]) {
    mkdirSync(path.join(runDir, name), { recursive: true });
  }
  const workspaceDir = path.join(runDir, "workspace");
  const git = !args["no-git"];
  if (git) initGit(workspaceDir);
  if (fixture === "lens") prepareLensWorkspace(workspaceDir);

  const port = await freePort();
  const state = {
    version: 2,
    runDir,
    repo,
    port,
    url: `http://127.0.0.1:${port}`,
    workspaceDir,
    sessionDir: path.join(runDir, "sessions"),
    agentDir: path.join(runDir, "agent"),
    externalDir: path.join(runDir, "external"),
    plansDir: path.join(runDir, "sessions", "plans"),
    fixture,
    model,
    git,
    headed: args.headed === true,
    startedAt: new Date().toISOString(),
  };
  writeState(runDir, state);

  const supervisorPath = path.join(repo, "e2e", "control", "supervisor.mjs");
  const supervisor = spawn(process.execPath, [supervisorPath, runDir], { detached: true, stdio: "ignore" });
  supervisor.unref();
  const ready = await waitForFile(
    path.join(runDir, "ready.json"),
    60000,
    () => supervisor.exitCode !== null || supervisor.signalCode !== null,
  );
  if (!ready?.ok) {
    writeFileSync(path.join(runDir, "stop"), "");
    die(`launch failed in ${runDir}: ${ready?.error ?? readLogTail(runDir, "pi.log")}`);
  }
  const liveState = readState(runDir);
  writePointer(runDir);

  const summary = {
    run: runDir,
    url: state.url,
    fixture: state.fixture,
    model: state.model,
    workspaceDir,
    plansDir: state.plansDir,
    piPid: liveState.piPid,
  };
  if (args.json) console.log(JSON.stringify(summary, null, 2));
  else {
    console.log(`run:         ${summary.run}`);
    console.log(`url:         ${summary.url}`);
    console.log(`fixture:     ${summary.fixture ?? "-"}`);
    console.log(`workspace:   ${summary.workspaceDir}`);
    console.log(`plansDir:    ${summary.plansDir}`);
    console.log("ready; drive it with: control-piwebui browser open");
  }
}

function initGit(workspaceDir) {
  execFileSync("git", ["init", "-b", "main"], { cwd: workspaceDir, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "pi-web-ui-control@example.test"], { cwd: workspaceDir });
  execFileSync("git", ["config", "user.name", "Pi Web UI Control"], { cwd: workspaceDir });
  execFileSync("git", ["commit", "--allow-empty", "-m", "control baseline"], {
    cwd: workspaceDir,
    stdio: "ignore",
  });
}

export async function cmdDoctor(args) {
  const runDir = resolveRunDir(args);
  const state = readState(runDir);
  let httpOk = false;
  try {
    httpOk = (await fetch(state.url, { signal: AbortSignal.timeout(3000) })).ok;
  } catch {}
  const packageJson = JSON.parse(readFileSync(path.join(state.repo, "package.json"), "utf8"));
  const report = {
    healthy: isAlive(state.supervisorPid) && isAlive(state.piPid) && isAlive(state.chromiumPid) && httpOk,
    version: packageJson.version,
    url: state.url,
    fixture: state.fixture,
    model: state.model,
    runDir,
    workspaceDir: state.workspaceDir,
    externalDir: state.externalDir,
    sessionDir: state.sessionDir,
    plansDir: state.plansDir,
    piPid: state.piPid,
    chromiumPid: state.chromiumPid,
    piAlive: isAlive(state.piPid),
    chromiumAlive: isAlive(state.chromiumPid),
    supervisorAlive: isAlive(state.supervisorPid),
    cdpEndpoint: state.cdpEndpoint,
    startedAt: state.startedAt,
  };
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const [key, value] of Object.entries(report)) {
      if (key === "cdpEndpoint") continue;
      console.log(`${key.padEnd(16)} ${value}`);
    }
  }
  process.exitCode = report.healthy ? 0 : 1;
}

export async function cmdStop(args) {
  const runDir = resolveRunDir(args);
  writeFileSync(path.join(runDir, "stop"), "");
  const stopped = await waitForFile(path.join(runDir, "stopped.json"), 10000);
  if (!stopped) die(`supervisor did not confirm shutdown: ${runDir}`);
  if (args.purge) {
    purgeRun(runDir);
    console.log(`stopped and purged run ${runDir}`);
  } else {
    console.log(`stopped run ${runDir}`);
    console.log("run directory and logs kept; artifacts live outside the run directory");
  }
}
