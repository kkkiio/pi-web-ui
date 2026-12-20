import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { world } from "./world";

const { Given, When, Then } = createBdd();
const answers = (page: Page) => page.getByRole("group", { name: "Your answer", exact: true });
const option = (page: Page) => page.getByRole("button", { name: "New files only", exact: true });
const destination = (page: Page) => page.getByRole("region", { name: "Where should the export go?" });
const scope = (page: Page) => page.getByRole("region", { name: "Which files should we export?" });
Given("Pi asks about the export while working", () => {
  world.fixture = "qa-question";
});
Given("Pi asks about both the export scope and destination", () => {
  world.fixture = "qa-batch";
});
Given("Pi asks only for an export destination", () => {
  world.fixture = "qa-freetext";
});
Then("I can see the recommended export choice while Pi is working", async ({ page }) => {
  await expect(option(page)).toContainText("Recommended");
  await expect(page.getByRole("button", { name: /^Running / })).toBeVisible();
});
When("I choose the recommended export option", async ({ page }) => {
  await option(page).click();
});
Then("my chosen export option is read-only", async ({ page }) => {
  await expect(
    answers(page).filter({ hasText: "Which files should we export?" }).getByText("New files only", { exact: true }),
  ).toBeVisible();
  await expect(scope(page).getByRole("button")).toHaveCount(0);
  await expect(answers(page)).toBeVisible();
});
When("I enter {string} as the export destination", async ({ page }, answer: string) => {
  await destination(page).getByRole("textbox").fill(answer);
  await destination(page).getByRole("button", { name: "Send answer" }).click();
});
When("I answer the export question from two windows at once", async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(option(other)).toBeVisible();
  await Promise.all([page, other].map((p) => option(p).evaluate((button) => (button as HTMLButtonElement).click())));
});
Then("both windows show the same single answer", async ({ context }) => {
  for (const page of context.pages()) {
    await expect(
      answers(page).filter({ hasText: "Which files should we export?" }).getByText("New files only", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Noted your answer: New files only", { exact: true })).toBeVisible();
    await expect(answers(page)).toHaveCount(1);
  }
});
Then("both answers remain visible", async ({ page }) => {
  await expect(answers(page).filter({ hasText: "Which files should we export?" })).toContainText("New files only");
  await expect(answers(page).filter({ hasText: "Where should the export go?" })).toContainText("Downloads");
  await expect(answers(page)).toHaveCount(2);
});
When("I rewind to the discussion of the export directory", async ({ page }) => {
  await expect(destination(page).getByRole("textbox")).toBeVisible();
  await page.getByRole("textbox", { name: "Message Pi" }).fill("Another request");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  const edit = page.getByRole("button", { name: "Edit message", exact: true });
  await expect(edit).toHaveCount(2);
  await edit.last().click();
  await page.getByRole("textbox", { name: "Edit message", exact: true }).fill("Changed request");
  await page.getByRole("button", { name: "Save & Send" }).click();
  await expect(page.getByText("Changed request", { exact: true })).toBeVisible();
});
Then("the previous question is read-only", async ({ page }) => {
  await expect(page.getByRole("textbox", { name: "Your answer" })).toHaveCount(0);
  await expect(page.getByText("Where should the export go?", { exact: true })).toBeVisible();
});
