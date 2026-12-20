import { execFileSync } from "node:child_process";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { world } from "./world";

const { Given, When, Then } = createBdd();
const approve = (page: Page) => page.getByRole("button", { name: "Yes, implement this plan" });
const panel = (page: Page) => page.getByRole("region", { name: "Plan brief" });
async function copyPath(page: Page) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await panel(page).getByRole("button", { name: "Copy path" }).click();
  await expect(panel(page).getByText("Copied")).toBeVisible();
  return page.evaluate(() => navigator.clipboard.readText());
}
let first: string;
Given("Pi is ready to discuss an export plan", () => {
  world.fixture = "plan-kickoff";
});
Given("Pi is ready to request plan approval", () => {
  world.fixture = "plan-approval";
});
Then("I can read the export brief and its diagram outside my project", async ({ page }) => {
  await expect(panel(page).getByRole("heading", { name: "Offline export" })).toBeVisible();
  await expect(panel(page).getByRole("img", { name: "Mermaid chart" })).toBeVisible();
  first = await copyPath(page);
  expect(first).toMatch(/\d{4}-\d{2}-\d{2}-offline-export\.md$/);
  expect(readFileSync(first, "utf8")).toContain("Export selected files.");
  expect(execFileSync("git", ["status", "--porcelain"], { cwd: world.harness?.workspaceDir, encoding: "utf8" })).toBe(
    "",
  );
});
When("I replace the brief from an external editor", () => {
  writeFileSync(`${first}.tmp`, "# Offline export\n\n## Scope\n\nOnly new records.");
  renameSync(`${first}.tmp`, first);
});
Then("I see the new scope without reloading", async ({ page }) => {
  await expect(panel(page).getByText("Only new records.")).toBeVisible();
});
When("I comment on the new scope and send it to Pi", async ({ page }) => {
  await panel(page).getByText("Only new records.").click({ clickCount: 3 });
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await page.getByRole("textbox", { name: "Plan comment" }).fill("Also include edits.");
  await page.getByRole("button", { name: "Add to Chat", exact: true }).click();
  await expect(page.getByRole("group", { name: "Quoted selections" })).toContainText("Plan · Offline export · Scope");
  await page.getByRole("textbox", { name: "Message Pi" }).fill("Please revise.");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
});
Then("Pi receives the quoted scope and my comment", async ({ page }) => {
  await expect(
    page
      .getByRole("log")
      .getByText(/Also include edits/)
      .last(),
  ).toBeVisible();
  await world.harness?.waitForSessionText("Only new records.");
});
When("I request an export revision", async ({ page }) => {
  await expect(approve(page)).toBeVisible();
  first = await copyPath(page);
  await page.getByPlaceholder("Describe changes…").fill("New files only");
  await page.getByPlaceholder("Describe changes…").press("Enter");
});
Then("the revised brief and a fresh approval request appear", async ({ page }) => {
  await expect(panel(page)).toContainText("Export new files only.");
  await expect(
    page.getByRole("group", { name: "Your answer" }).getByText("New files only", { exact: true }),
  ).toBeVisible();
  await expect(approve(page)).toBeEnabled();
});
When("I approve the first available plan", async ({ page }) => {
  await approve(page).first().click();
  await expect(
    page
      .getByRole("group", { name: "Your answer" })
      .filter({ hasText: "Implement “Offline export”?" })
      .getByText("Yes, implement this plan", { exact: true }),
  ).toBeVisible();
});
Then("Pi starts the revised plan", async ({ page }) => {
  await expect(page.getByRole("log")).toContainText(`Starting implementation for ${first}`);
});
When("I start another plan with the same title", async ({ page }) => {
  await expect(approve(page)).toBeVisible();
  first = await copyPath(page);
  await page.getByRole("textbox", { name: "Message Pi" }).fill("/plan Offline export");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(approve(page)).toHaveCount(2);
  await expect(page.getByText("Ready for review.", { exact: true })).toHaveCount(2);
});
Then("I can reopen the first document", async ({ page }) => {
  const next = await copyPath(page);
  expect(next).not.toBe(first);
  expect(next).toMatch(/offline-export-[a-f0-9]{8}\.md$/);
  await page.getByRole("button", { name: "Plan Offline export" }).first().click();
  expect(await copyPath(page)).toBe(first);
});
Then("only the first plan is approved", async ({ page }) => {
  await expect(page.getByRole("log")).toContainText(`Starting implementation for ${first}`);
  await expect(approve(page)).toHaveCount(1);
});
