import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { type PiWebUiHarness, startPiWebUi } from "../harness/pi-process";

const { Given, When, Then, After } = createBdd();
let harness: PiWebUiHarness | null = null;

Given("Pi has conversation history ready for {word} compaction", async ({ page }, trigger: string) => {
  harness = await startPiWebUi("compaction", {
    compaction: { keepRecentTokens: 16, reserveTokens: trigger === "automatic" ? 118_000 : undefined },
  });
  await page.goto(harness.pageUrl);
  await expect(page.getByText("connected", { exact: true })).toBeVisible();

  const composer = page.getByRole("textbox", { name: "Message Pi" });
  await composer.fill("Record the first checkpoint.");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByText("The first checkpoint is complete.", { exact: true })).toBeVisible();

  if (trigger === "manual") {
    await composer.fill("Record the second checkpoint.");
    await page.getByRole("button", { name: "Submit", exact: true }).click();
    await expect(page.getByText("The second checkpoint is complete.", { exact: true })).toBeVisible();
    await harness.command("/wait-test-idle");
  }
});

Given("Pi has an empty conversation", async ({ page }) => {
  harness = await startPiWebUi("compaction");
  await page.goto(harness.pageUrl);
  await expect(page.getByText("connected", { exact: true })).toBeVisible();
});

When("I request compaction from the command palette", async ({ page }) => {
  await page.getByRole("button", { name: "Commands", exact: true }).click();
  await page.getByRole("button", { name: /^Compact Compact context/ }).click();
});

When("I send a follow-up that brings the context near capacity", async ({ page }) => {
  await page
    .getByRole("textbox", { name: "Message Pi" })
    .fill(
      `Record the second checkpoint.\n\n${"Validation observation recorded for the next checkpoint. ".repeat(800)}`,
    );
  await page.getByRole("button", { name: "Submit", exact: true }).click();
});

Then("I see one compaction status", async ({ page }) => {
  const progress = page.getByRole("status").filter({ hasText: "Compacting context…" });
  await expect(progress).toHaveCount(1);
  await expect(progress).toBeVisible();
});

Then("the completed compaction has one expandable summary", async ({ page }) => {
  const progress = page.getByRole("status").filter({ hasText: "Compacting context…" });
  const result = page.getByRole("button", { name: /^Compacted from [\d,]+ tokens$/ });
  await expect(result).toHaveCount(1);
  await expect(progress).toBeHidden();
  await expect(result).toHaveAttribute("aria-expanded", "false");
  await result.click();
  await expect(page.getByRole("heading", { name: "Checkpoint summary", exact: true })).toBeVisible();
});

Then("the summary is still available after I refresh", async ({ page }) => {
  await page.reload();
  const result = page.getByRole("button", { name: /^Compacted from [\d,]+ tokens$/ });
  await expect(result).toHaveCount(1);
  await result.click();
  await expect(page.getByRole("heading", { name: "Checkpoint summary", exact: true })).toBeVisible();
});

Then("I see that the session is too small to compact", async ({ page }) => {
  await expect(page.getByRole("alert").filter({ hasText: "Nothing to compact (session too small)" })).toBeVisible();
});

After(async () => {
  await harness?.stop();
  harness = null;
});
