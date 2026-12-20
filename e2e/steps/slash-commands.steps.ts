import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();
const input = (page: Page) => page.getByRole("textbox", { name: "Message Pi" });
const menu = (page: Page) => page.getByRole("listbox", { name: "Slash commands" });
const plan = (page: Page) => page.getByRole("option", { name: /^\/plan/ });
const chip = (page: Page) => page.getByRole("button", { name: "Remove Plan command" });
When("I browse the slash commands and dismiss them", async ({ page }) => {
  await input(page).fill("/");
  await expect(plan(page)).toHaveAttribute("aria-selected", "true");
  await input(page).press("ArrowDown");
  await expect(menu(page).getByRole("option", { name: /^\/model/ })).toHaveAttribute("aria-selected", "true");
  await input(page).press("ArrowUp");
  await expect(plan(page)).toHaveAttribute("aria-selected", "true");
  await input(page).press("Escape");
});
Then("my slash draft is still in the composer", async ({ page }) => {
  await expect(menu(page)).toBeHidden();
  await expect(input(page)).toHaveValue("/");
});
When("I filter to Plan and choose it with Tab", async ({ page }) => {
  await input(page).pressSequentially("pl");
  await expect(menu(page).getByRole("option")).toHaveCount(1);
  await input(page).press("Tab");
  await expect(chip(page)).toBeVisible();
  await expect(input(page)).toBeFocused();
  await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeDisabled();
});
Then("I can write the topic and remove the Plan label without losing text", async ({ page }) => {
  await input(page).fill("Offline export");
  await chip(page).click();
  await expect(input(page)).toHaveValue("Offline export");
  await expect(chip(page)).toBeHidden();
});
When("I choose Plan on a small screen and send the topic", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await input(page).fill("/");
  await expect(plan(page)).toBeInViewport();
  await plan(page).click();
  await expect(chip(page)).toBeVisible();
  await input(page).fill("Offline export");
  await input(page).press("Enter");
  await expect(chip(page)).toBeHidden();
});
When("I choose settings from the composer", async ({ page }) => {
  await input(page).fill("/set");
  await input(page).press("Enter");
});
Then("settings opens and the composer is clear", async ({ page }) => {
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(input(page)).toHaveValue("");
});

When("I attach the scope to a new plan", async ({ page }) => {
  await page.getByText("I checked the export directory.", { exact: true }).waitFor();
  await page.getByRole("region", { name: "Plan brief" }).getByText("Export selected files.").click({ clickCount: 3 });
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await page.getByRole("textbox", { name: "Plan comment" }).fill("Include the destination.");
  await page.getByRole("button", { name: "Add to Chat", exact: true }).click();
  await input(page).fill("/plan");
  await input(page).press("Enter");
  await input(page).fill("Select a destination");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
});
Then("the new plan has its own title and Pi receives the selected scope", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Plan Select a destination", exact: true })).toBeVisible();
  await expect(page.getByRole("log")).toContainText("Include the destination.");
  await expect(page.getByRole("log")).toContainText("Export selected files.");
});
