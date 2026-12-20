import assert from "node:assert/strict";
import { test } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createFeedback } from "./feedback.ts";
import { UPDATE_TOOL } from "./feedback-protocol.ts";

test("progress updates follow Web UI activation and preserve other active tools", async () => {
  let active = ["read"];
  let execute!: (id: string, args: { message: string }) => Promise<unknown>;
  const feedback = createFeedback({
    getActiveTools: () => active,
    setActiveTools: (tools: string[]) => {
      active = tools;
    },
    registerTool(tool: { name: string; execute: typeof execute }) {
      assert.equal(tool.name, UPDATE_TOOL);
      assert.equal(execute, undefined);
      execute = tool.execute;
    },
  } as unknown as ExtensionAPI);
  assert.equal(execute, undefined);
  feedback.activate();
  assert.deepEqual(active, ["read", UPDATE_TOOL]);
  const send = (message: string) => execute("id", { message });
  await assert.rejects(send("   "));
  await send("Checking files.");
  feedback.deactivate();
  assert.deepEqual(active, ["read"]);
  await assert.rejects(send("Offline"));
  feedback.activate();
  assert.deepEqual(active, ["read", UPDATE_TOOL]);
  await send("Checking tests.");
});
