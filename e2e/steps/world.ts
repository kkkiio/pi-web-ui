import { expect, type Page } from "@playwright/test";
import { type PiWebUiHarness, startPiWebUi } from "../harness/pi-process";

export type FixtureName =
  | "plan-kickoff"
  | "plan-approval"
  | "qa-question"
  | "qa-batch"
  | "qa-freetext"
  | "image-previews"
  | "nudge"
  | "prompt-draft"
  | "chat-lifecycle"
  | "workspace-artifact"
  | "tool-failure"
  | "tool-call-views"
  | "edit-history"
  | "dil-markdown"
  | "dil-render"
  | "cache-strategy"
  | "deploy-comparison"
  | "export-clarify"
  | "dil-interaction";

/** Shared state for one scenario. Step files read and write this instead of keeping
 * their own copies, because every step file is registered globally. */
export const world = {
  fixture: "chat-lifecycle" as FixtureName,
  workspaceGit: true,
  cancelNavigation: false,
  harness: null as PiWebUiHarness | null,
};

export async function openWebUi(page: Page) {
  world.harness = await startPiWebUi(world.fixture, {
    git: world.workspaceGit,
    cancelNavigation: world.cancelNavigation,
  });
  await page.goto(world.harness.pageUrl);
  await expect(page.getByRole("textbox", { name: "Message Pi", exact: true })).toBeVisible();
}

export async function stopWebUi() {
  await world.harness?.stop();
  world.harness = null;
  world.fixture = "chat-lifecycle";
  world.workspaceGit = true;
  world.cancelNavigation = false;
}
