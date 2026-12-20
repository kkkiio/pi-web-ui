import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { world } from "./world";

const { Given, When, Then } = createBdd();
const bell = (page: Page) => page.getByRole("button", { name: "Ask for an update" });
Given("Pi checks the project in two steps", () => {
  world.fixture = "nudge";
});
When("I ask for a progress update from two windows", async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(bell(other)).toBeEnabled();
  await Promise.all([page, other].map((p) => bell(p).evaluate((b) => (b as HTMLButtonElement).click())));
  await other.reload();
  for (const p of [page, other]) await expect(p.getByRole("button", { name: "Update requested" })).toBeDisabled();
});
async function checkProgress(page: Page) {
  await expect(page.getByText("You nudged Pi", { exact: true })).toHaveCount(1, { timeout: 12000 });
  await expect(page.getByRole("log").locator("strong", { hasText: "working directory" })).toBeVisible();
}
Then("I see one progress update while Pi continues working", async ({ page }) => {
  await checkProgress(page);
  await expect(bell(page)).toBeEnabled();
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
});
Then("the progress update remains visible", async ({ page }) => {
  await checkProgress(page);
  await expect(bell(page)).toHaveCount(0);
});
