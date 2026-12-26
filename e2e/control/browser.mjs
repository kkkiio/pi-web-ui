/**
 * Browser commands over CDP. Each invocation connects to the run's chromium
 * via the recorded DevTools endpoint, performs one action on the single
 * tracked page, and disconnects; the browser process itself stays alive.
 *
 * Commands: open, click, fill, hover, press, wait, count, viewport, drag,
 * snapshot, screenshot.
 * Element targeting prefers ARIA roles and accessible names (--role/--name,
 * --exact for whole-string matching) so recipes stay stable against DOM churn;
 * --selector <css> targets a specific element when no role/name pair exists.
 */
import { writeFileSync } from "node:fs";

import { die, ensureDirFor, readState, resolveRunDir } from "./util.mjs";

async function connect(state) {
  const { chromium } = await import("playwright-core");
  if (!state.cdpEndpoint) die("this run has no chromium; relaunch it");
  return chromium.connectOverCDP(state.cdpEndpoint, { timeout: 8000 });
}

async function pageOf(browser) {
  const context = browser.contexts()[0] ?? (await browser.newContext());
  return context.pages()[0] ?? (await context.newPage());
}

function locatorFor(page, args, kind) {
  if (args.selector !== undefined) return page.locator(String(args.selector));
  const role = args.role;
  const name = args.name;
  if (!role || !name) die(`${kind} requires --selector <css> or --role <role> --name <name>`);
  return page.getByRole(role, { name, exact: args.exact === true });
}

function targetOf(args) {
  return args.selector !== undefined ? `selector ${args.selector}` : `${args.role} "${args.name}"`;
}

const timeoutOf = (args) => (args.timeout ? Number(args.timeout) : 15000);

export async function cmdBrowser(rest, args) {
  const sub = rest[0];
  if (!sub)
    die("usage: control-piwebui browser <open|click|fill|hover|press|wait|count|viewport|drag|snapshot|screenshot> [...]");
  const state = readState(resolveRunDir(args));
  const browser = await connect(state);
  try {
    const page = await pageOf(browser);
    switch (sub) {
      case "open": {
        const url = state.url;
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutOf(args) });
        console.log(`opened ${url}`);
        return;
      }
      case "click": {
        const locator = locatorFor(page, args, "click");
        await locator.click({ timeout: timeoutOf(args) });
        console.log(`clicked ${targetOf(args)}`);
        return;
      }
      case "hover": {
        const locator = locatorFor(page, args, "hover");
        await locator.hover({ timeout: timeoutOf(args) });
        console.log(`hovered ${targetOf(args)}`);
        return;
      }
      case "fill": {
        if (args.value === undefined) die("fill requires --value <text>");
        const locator = locatorFor(page, args, "fill");
        await locator.fill(String(args.value), { timeout: timeoutOf(args) });
        console.log(`filled ${targetOf(args)}`);
        return;
      }
      case "press": {
        if (!args.key) die("press requires --key <key>");
        await page.keyboard.press(String(args.key));
        console.log(`pressed ${args.key}`);
        return;
      }
      case "wait": {
        const visibility = args.hidden ? "hidden" : "visible";
        let locator;
        if (args.text !== undefined) {
          locator = page.getByText(String(args.text), { exact: args.exact === true });
        } else if (args.selector !== undefined || (args.role && args.name)) {
          locator = locatorFor(page, args, "wait");
        } else {
          die("wait requires --text <text>, --selector <css> or --role <role> --name <name>");
        }
        await locator.waitFor({ state: visibility, timeout: timeoutOf(args) });
        console.log(`${visibility}: ${args.text ?? targetOf(args)}`);
        return;
      }
      case "count": {
        const locator = locatorFor(page, args, "count");
        const count = await locator.count();
        const expected = args.expect !== undefined ? Number(args.expect) : null;
        console.log(count);
        if (expected === null) process.exitCode = count > 0 ? 0 : 1;
        else process.exitCode = count === expected ? 0 : 1;
        return;
      }
      case "viewport": {
        const width = Number(args.width);
        const height = Number(args.height);
        if (!width || !height) die("viewport requires --width <px> --height <px>");
        await page.setViewportSize({ width, height });
        console.log(`viewport ${width}x${height}`);
        return;
      }
      case "drag": {
        const dx = Number(args.dx ?? 0);
        const dy = Number(args.dy ?? 0);
        if (!dx && !dy) die("drag requires --dx <px> or --dy <px>");
        const locator = locatorFor(page, args, "drag");
        const box = await locator.boundingBox({ timeout: timeoutOf(args) });
        if (!box) die(`drag target is not visible: ${targetOf(args)}`);
        const startX = box.x + box.width / 2;
        const startY = box.y + box.height / 2;
        await page.mouse.move(startX, startY);
        await page.mouse.down();
        await page.mouse.move(startX + dx, startY + dy, { steps: 10 });
        await page.mouse.up();
        console.log(`dragged ${targetOf(args)} by ${dx},${dy}`);
        return;
      }
      case "snapshot": {
        const snapshot = await page.ariaSnapshot();
        console.log(snapshot);
        if (args.path) {
          ensureDirFor(args.path);
          writeFileSync(args.path, snapshot);
          console.log(`saved ${args.path}`);
        }
        return;
      }
      case "screenshot": {
        if (!args.path) die("screenshot requires --path <file>");
        ensureDirFor(args.path);
        await page.screenshot({ path: args.path, fullPage: args["full-page"] === true });
        console.log(`saved ${args.path}`);
        return;
      }
      default:
        die(`unknown browser command: ${sub}`);
    }
  } finally {
    await browser.close();
  }
}
