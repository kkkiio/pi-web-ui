/**
 * control-piwebui — interactive verification driver for Pi Web UI.
 *
 * Launches an isolated real pi process (faux provider fixture by default,
 * or a real model), activates /webui, and keeps a chromium instance alive
 * with CDP. Every command is a short-lived invocation against that run, so an
 * agent can drive the app the way a user does, one action at a time, and
 * capture evidence along the way.
 *
 * Recipes for what to drive live in docs/featuremap/*.md.
 */
import { cmdAgent, cmdTranscript } from "./agent.mjs";
import { cmdBrowser } from "./browser.mjs";
import { cmdDoctor, cmdLaunch, cmdStop } from "./launch.mjs";
import { die, parseArgs } from "./util.mjs";

const USAGE = `control-piwebui — interactive verification driver for Pi Web UI

Runs:
  control-piwebui launch [--fixture <name>] [--model <id>] [--no-git] [--headed] [--json]
      Start an isolated run: pi + /webui + chromium (CDP). --fixture picks a faux
      provider response script from e2e/fixtures/responses/; --model runs a real
      model instead. --no-git skips the git workspace. --headed shows chromium.
  control-piwebui doctor [--json]
      One read-only check: pi alive, chromium alive, HTTP up, run paths.
      Exit code 1 when unhealthy. --json includes workspaceDir, plansDir, etc.
  control-piwebui stop [--purge]
      Kill exactly the processes this run started. Keeps the run directory
      (logs) unless --purge. Proof artifacts are never touched.

Browser (each command drives the run's single tracked page over CDP):
  control-piwebui browser open                              open the run's Web UI
  control-piwebui browser click  --role <role> --name <name> [--exact] [--timeout <ms>]
  control-piwebui browser hover  --role <role> --name <name> [--exact] [--timeout <ms>]
  control-piwebui browser fill   --role <role> --name <name> --value <text> [--exact]
  control-piwebui browser press  --key <key>                e.g. Tab, Enter, Escape
  control-piwebui browser wait   --text <text> | --role <role> --name <name>
                                  [--hidden] [--exact] [--timeout <ms>]
  control-piwebui browser count  --role <role> --name <name> [--exact] [--expect <n>]
                                  prints count; exit 1 unless it matches --expect
                                  (default expect: at least one)
  control-piwebui browser viewport --width <px> --height <px>
  control-piwebui browser drag   --role <role> --name <name> --dx <px> [--dy <px>]
                                  drag from the element centre (e.g. a resize handle)
  click/hover/fill/wait/count/drag also accept --selector <css> instead of --role/--name
                                  for elements without a role/name pair (e.g. diff lines)
  control-piwebui browser snapshot  [--path <file>]        ARIA snapshot, printed and saved
  control-piwebui browser screenshot [--path <file>] [--full-page]

Agent (same WebSocket the browser client uses):
  control-piwebui agent prompt --text <message>             send as the user; errors when busy
  control-piwebui agent state [--json]                      streaming|idle + model + session
  control-piwebui agent wait-idle [--timeout <seconds>]     poll until the agent is idle
  control-piwebui agent abort
  control-piwebui transcript [--json] [--since <entryId>]   read-only session entries

Shared flags:
  --run <dir>      target a specific run directory (default: latest launched)
  --help           this usage

Never drive a pi or browser instance that this tool did not start.`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args._.length === 0) {
    console.log(USAGE);
    return;
  }
  const [group, ...rest] = args._;
  switch (group) {
    case "launch":
      return cmdLaunch(args);
    case "doctor":
      return cmdDoctor(args);
    case "stop":
      return cmdStop(args);
    case "browser":
      return cmdBrowser(rest, args);
    case "agent":
      return cmdAgent(rest, args);
    case "transcript":
      return cmdTranscript(args);
    default:
      die(`unknown command: ${group}\n\n${USAGE}`);
  }
}

main().catch((error) => {
  die(error?.stack ?? String(error));
});
