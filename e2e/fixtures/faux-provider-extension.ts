import { fauxAssistantMessage, fauxProvider } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import cacheStrategyResponses from "./responses/cache-strategy.ts";
import chatLifecycleResponses from "./responses/chat-lifecycle.ts";
import deployComparisonResponses from "./responses/deploy-comparison.ts";
import dilHeavyResponses from "./responses/dil-heavy.ts";
import dilInteractionResponses from "./responses/dil-interaction.ts";
import dilListResponses from "./responses/dil-list.ts";
import dilMarkdownResponses from "./responses/dil-markdown.ts";
import dilRenderResponses from "./responses/dil-render.ts";
import dilSvgResponses from "./responses/dil-svg.ts";
import duplicateArtifactResponses from "./responses/duplicate-artifact.ts";
import editHistoryResponses from "./responses/edit-history.ts";
import exportClarifyResponses from "./responses/export-clarify.ts";
import externalArtifactResponses from "./responses/external-artifact.ts";
import imageResponses from "./responses/image-previews.ts";
import lensResponses from "./responses/lens.ts";
import nudge from "./responses/nudge.ts";
import planapproval from "./responses/plan-approval.ts";
import plankickoff from "./responses/plan-kickoff.ts";
import processGroupResponses, {
  realisticProcessGroupResponses,
  streamingProcessGroupResponses,
} from "./responses/process-group.ts";
import promptDraftResponses from "./responses/prompt-draft.ts";
import qabatch from "./responses/qa-batch.ts";
import qafreetext from "./responses/qa-freetext.ts";
import qaquestion from "./responses/qa-question.ts";
import reportExportResponses from "./responses/report-export.ts";
import toolCallViewsResponses from "./responses/tool-call-views.ts";
import toolFailureResponses from "./responses/tool-failure.ts";
import transcriptQuoteResponses from "./responses/transcript-quote.ts";
import workspaceArtifactResponses from "./responses/workspace-artifact.ts";

const responsesByName = {
  "plan-approval": planapproval,
  "plan-kickoff": plankickoff,
  "qa-freetext": qafreetext,
  "qa-batch": qabatch,
  "qa-question": qaquestion,
  "image-previews": imageResponses,
  lens: lensResponses,
  nudge,
  "prompt-draft": promptDraftResponses,
  "process-group": processGroupResponses,
  compaction: [
    fauxAssistantMessage("The first checkpoint is complete."),
    fauxAssistantMessage("The second checkpoint is complete."),
    fauxAssistantMessage(
      "## Checkpoint summary\n\nThe first and second checkpoints are complete. Continue from the latest result and carry forward the decisions already recorded.",
    ),
  ],
  "streaming-process-group": streamingProcessGroupResponses,
  "realistic-process-group": realisticProcessGroupResponses,
  "report-export": reportExportResponses,
  "cache-strategy": cacheStrategyResponses,
  "deploy-comparison": deployComparisonResponses,
  "export-clarify": exportClarifyResponses,
  "transcript-quote": transcriptQuoteResponses,
  "edit-history": editHistoryResponses,
  "chat-lifecycle": chatLifecycleResponses,
  "dil-render": dilRenderResponses,
  "dil-interaction": dilInteractionResponses,
  "dil-svg": dilSvgResponses,
  "dil-list": dilListResponses,
  "dil-markdown": dilMarkdownResponses,
  "dil-heavy": dilHeavyResponses,
  "duplicate-artifact": duplicateArtifactResponses,
  "external-artifact": externalArtifactResponses,
  "tool-failure": toolFailureResponses,
  "tool-call-views": toolCallViewsResponses,
  "workspace-artifact": workspaceArtifactResponses,
};

export default function (pi: ExtensionAPI) {
  let initialTools: string[] = [];
  let initialPrompt = "";
  let initialName: string | undefined;
  pi.on("session_start", (_event, ctx) => {
    initialTools = pi.getActiveTools();
    initialPrompt = ctx.getSystemPrompt();
    initialName = pi.getSessionName();
  });
  pi.registerCommand("assert-terminal-unchanged", {
    handler: async (_args, ctx) => {
      if (
        JSON.stringify(pi.getActiveTools()) !== JSON.stringify(initialTools) ||
        ctx.getSystemPrompt() !== initialPrompt ||
        pi.getSessionName() !== initialName
      ) {
        throw new Error("Web UI changed the terminal session before activation.");
      }
    },
  });
  pi.registerCommand("assert-dil-prompt", {
    handler: async (args, ctx) => {
      const expected = (args ?? "").trim() === "active";
      const present = ctx.getSystemPrompt().includes("<dil>");
      if (present !== expected) {
        throw new Error(`DIL prompt section is ${present ? "present" : "absent"}; expected ${args}`);
      }
    },
  });
  pi.registerCommand("new-test-session", {
    handler: async (_args, ctx) => {
      await ctx.newSession();
    },
  });
  pi.registerCommand("reload-test-session", {
    handler: async (_args, ctx) => {
      await ctx.reload();
    },
  });
  pi.registerCommand("rewind-test-first-assistant", {
    handler: async (_args, ctx) => {
      const entry = ctx.sessionManager
        .getBranch()
        .find((candidate) => candidate.type === "message" && candidate.message.role === "assistant");
      if (!entry) throw new Error("No assistant message to rewind to");
      const result = await ctx.navigateTree(entry.id);
      if (result.cancelled) throw new Error("Pi cancelled the rewind");
    },
  });
  pi.registerCommand("wait-test-idle", {
    handler: async (_args, ctx) => {
      await ctx.waitForIdle();
    },
  });
  const fixtureName = process.env.PI_WEB_UI_E2E_FIXTURE || "chat-lifecycle";
  const faux = fauxProvider({
    provider: "faux",
    models: [{ id: "faux-1", name: "Faux E2E", reasoning: false }],
    tokenSize: fixtureName === "process-group" ? { min: 8, max: 8 } : { min: 64, max: 64 },
    ...(fixtureName === "process-group" && { tokensPerSecond: 6 }),
    ...(fixtureName === "streaming-process-group" && { tokenSize: { min: 12, max: 12 }, tokensPerSecond: 75 }),
    ...(fixtureName === "realistic-process-group" && { tokenSize: { min: 10, max: 10 }, tokensPerSecond: 25 }),
    ...(fixtureName === "compaction" && { tokenSize: { min: 8, max: 8 }, tokensPerSecond: 14 }),
  });
  const fixture = responsesByName[fixtureName as keyof typeof responsesByName] || chatLifecycleResponses;
  const responses = typeof fixture === "function" ? fixture(pi) : fixture;

  faux.setResponses([...responses, ...chatLifecycleResponses]);
  pi.registerProvider(faux.provider);
  pi.on("session_before_tree", () =>
    process.env.PI_WEB_UI_E2E_CANCEL_NAVIGATION === "1" ? { cancel: true } : undefined,
  );
  pi.on("session_shutdown", () => {
    pi.unregisterProvider("faux");
  });
}
