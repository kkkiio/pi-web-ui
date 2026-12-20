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
import { createFeedback } from "./feedback.ts";
import { createDilPrompt, type DilPromptController } from "./system-prompt.ts";

test("the agent receives DIL and progress guidance only while Web UI is active", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "pi-web-ui-prompt-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const faux = fauxProvider();
  faux.setResponses([fauxAssistantMessage("OK"), fauxAssistantMessage("OK"), fauxAssistantMessage("OK")]);
  let feedback: ReturnType<typeof createFeedback> | undefined;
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
            feedback = createFeedback(pi);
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
  });

  try {
    assert.ok(dilPrompt && feedback);
    assert.equal(dilPrompt.active, false);
    await session.prompt("Hello");
    const before = getCurrentSystemPrompt(session.messages);
    feedback.activate();
    dilPrompt.activate();
    assert.ok(dilPrompt.active);
    await session.prompt("Hello");
    const after = getCurrentSystemPrompt(session.messages);
    feedback.deactivate();
    dilPrompt.deactivate();
    assert.equal(dilPrompt.active, false);
    await session.prompt("Hello");
    const stopped = getCurrentSystemPrompt(session.messages);
    assert.equal(faux.getPendingResponseCount(), 0);

    for (const guidance of [DIL_SYSTEM_PROMPT, "Keep the user informed during longer tasks"]) {
      assert.ok(!before.includes(guidance));
      assert.ok(after.includes(guidance));
      assert.ok(!stopped.includes(guidance));
    }
  } finally {
    session.dispose();
  }
});
