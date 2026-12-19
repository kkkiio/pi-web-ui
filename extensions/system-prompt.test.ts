import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fauxAssistantMessage, fauxProvider } from "@earendil-works/pi-ai";
import { getCurrentSystemPrompt } from "@earendil-works/pi-ai/utils/transcript";
import {
  createAgentSessionFromServices,
  createAgentSessionServices,
  SessionManager,
} from "@earendil-works/pi-coding-agent";
import { DIL_SYSTEM_PROMPT } from "@kkkiio/dil-core/prompt";
import { createDilPrompt, type DilPromptController } from "./system-prompt.ts";

test("the agent receives DIL guidance after Web UI activation", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "pi-web-ui-prompt-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const faux = fauxProvider();
  faux.setResponses([fauxAssistantMessage("OK"), fauxAssistantMessage("OK")]);
  let dilPrompt: DilPromptController | undefined;
  const services = await createAgentSessionServices({
    cwd,
    agentDir: join(cwd, "agent"),
    resourceLoaderOptions: {
      noExtensions: true,
      noSkills: true,
      noPromptTemplates: true,
      noContextFiles: true,
      extensionFactories: [
        {
          name: "web-ui-activation-test",
          factory: (pi) => {
            pi.registerProvider(faux.provider);
            dilPrompt = createDilPrompt(pi);
          },
        },
      ],
    },
  });
  const { session } = await createAgentSessionFromServices({
    services,
    sessionManager: SessionManager.inMemory(cwd),
    model: faux.getModel(),
    noTools: "all",
  });

  try {
    assert.ok(dilPrompt);
    await session.prompt("Hello");
    const before = getCurrentSystemPrompt(session.messages);
    dilPrompt.activate();
    await session.prompt("Hello");
    const after = getCurrentSystemPrompt(session.messages);
    assert.equal(faux.getPendingResponseCount(), 0);

    assert.ok(!before.includes(DIL_SYSTEM_PROMPT));
    assert.ok(after.includes(DIL_SYSTEM_PROMPT));
  } finally {
    session.dispose();
  }
});
