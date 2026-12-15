import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { type PiWebUiHarness, startPiWebUi } from "../harness/pi-process";

const { Given, When, Then, After } = createBdd();
let harness: PiWebUiHarness | undefined;
const citation = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const preview = (page: Page) => page.getByRole("dialog", { name: "File preview" });
const contents = (page: Page) => page.getByRole("region", { name: "File contents" });

Given("a {word} Pi session with Lens references", async ({ page }, kind: string) => {
  harness = await startPiWebUi("lens", { git: kind === "Git" });
  const cwd = harness.workspaceDir;
  for (const [directory, marker] of [
    ["src", "parseLine"],
    ["test", "testLine"],
  ]) {
    const folder = path.join(cwd, directory);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      path.join(folder, "parser.ts"),
      Array.from({ length: 180 }, (_, index) => {
        const line = index + 1;
        return `export const ${marker}${line} = ${line};`;
      }).join("\n"),
    );
  }
  writeFileSync(
    path.join(cwd, "config.ts"),
    "export const configured = true;\n// Config defaults\n// Final config line\n",
  );
  writeFileSync(
    path.join(cwd, "src/schema.sql"),
    Array.from({ length: 240 }, (_, index) => {
      const line = index + 1;
      if (line === 90) return "/* Start of a multiline comment";
      if (line === 140) return "End of the multiline comment */";
      return `SELECT ${line};`;
    }).join("\n"),
  );
  writeFileSync(path.join(cwd, "src/parser"), "extensionless parser helper\n");
  writeFileSync(path.join(cwd, "Makefile"), "test:\n\tprintf special-make\n");
  writeFileSync(path.join(cwd, "justfile"), "test:\n    printf special-just\n");
  mkdirSync(path.join(cwd, "bin"), { recursive: true });
  writeFileSync(path.join(cwd, "bin/helper"), "extensionless helper\n");
  writeFileSync(path.join(cwd, "../external/lens-notes.txt"), "Heading\nDetails\nReference outside the repository\n");
  await page.goto(harness.pageUrl);
  await expect(page.getByText("connected", { exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Message Pi", exact: true }).fill("Show the Lens references.");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Parser references" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeVisible();
});

When("I hover the parser table reference", async ({ page }) => {
  await citation(page, "src/parser.ts:42").hover();
});

Then("the preview highlights line 42 and shows its neighbors", async ({ page }) => {
  const popup = preview(page);
  await expect(popup.locator("[data-line='42'][data-highlighted]")).toHaveText("export const parseLine42 = 42;");
  await expect(popup.locator("[data-line='39']")).toBeVisible();
  await expect(popup.locator("[data-line='45']")).toBeVisible();
  await popup.getByRole("region", { name: "File contents" }).hover();
  await expect(popup).toBeVisible();
  await page.getByRole("heading", { name: "Parser references" }).hover();
  await expect(popup).toBeHidden();
  await citation(page, "src/parser.ts:42").hover();
  await expect(popup.getByRole("button", { name: "Open file" })).toBeVisible();
  await test.info().attach("Lens preview", { body: await page.screenshot(), contentType: "image/png" });
  await test
    .info()
    .attach("Lens preview accessibility", { body: await popup.ariaSnapshot(), contentType: "text/plain" });
});

When("I open the previewed file", async ({ page }) => {
  await preview(page).getByRole("button", { name: "Open file" }).click();
});

Then("the file view opens at line 42 and I can scroll from the first line to the last", async ({ page }) => {
  const file = page.getByRole("region", { name: "src/parser.ts" });
  await expect(file.locator("[data-line='42'][data-highlighted]")).toHaveText("export const parseLine42 = 42;");
  await test.info().attach("Lens file view", { body: await page.screenshot(), contentType: "image/png" });
  await contents(page).hover();
  await page.mouse.wheel(0, -1000);
  await expect(file.locator("[data-line='1']")).toBeInViewport();
  await page.mouse.wheel(0, 10_000);
  await expect(file.locator("[data-line='180']")).toBeInViewport();
});

When("I open the SQL citation", async ({ page }) => {
  await citation(page, "src/schema.sql:119").click();
});

Then("the full file retains syntax highlighting across the multiline comment", async ({ page }) => {
  const file = page.getByRole("region", { name: "src/schema.sql" });
  await expect(file.locator("[data-line='119'][data-highlighted]")).toBeInViewport();
  await expect(file.locator("[data-line='1']")).toHaveText("SELECT 1;");
  await expect(file.locator("[data-line='240']")).toHaveText("SELECT 240;");
  await expect
    .poll(async () => {
      const colors = await file
        .locator(
          "[data-line='1'] > span:first-child, [data-line='90'] > span:first-child, [data-line='119'] > span:first-child, [data-line='141'] > span:first-child",
        )
        .evaluateAll((tokens) => tokens.map((token) => getComputedStyle(token).color));
      const [keyword, comment, citation, followingKeyword] = colors;
      return colors.length === 4 && keyword !== comment && comment === citation && followingKeyword === keyword;
    })
    .toBe(true);
  await test.info().attach("Lens SQL highlighting", { body: await page.screenshot(), contentType: "image/png" });
});

When("I open the later citation for that file", async ({ page }) => {
  await citation(page, "80").click();
});

Then("the same file view highlights the later citation", async ({ page }) => {
  await expect(page.getByRole("button", { name: "parser.ts", exact: true })).toHaveCount(1);
  await expect(contents(page).locator("[data-line='80'][data-highlighted]")).toBeInViewport();
});

Then("the other local citation forms open their referenced positions", async ({ page }) => {
  for (const [label, first, last] of [
    ["src/parser.ts:12", 12, 12],
    ["42-48", 42, 48],
    ["src/parser.ts:17–23", 17, 23],
    ["Parser range", 42, 48],
    ["config.ts:3", 3, 3],
  ] as const) {
    await citation(page, label).click();
    await expect(contents(page).locator(`[data-line='${first}'][data-highlighted]`)).toBeInViewport();
    await expect(contents(page).locator(`[data-line='${last}'][data-highlighted]`)).toBeInViewport();
  }
});

Then("a unique filename opens directly", async ({ page }) => {
  await citation(page, "config.ts").hover();
  await expect(preview(page).getByText("export const configured = true;", { exact: true })).toBeVisible();
});

Then("I can choose between files with the same name", async ({ page }) => {
  const ambiguous = citation(page, "parser.ts:42");
  await ambiguous.hover();
  const popup = preview(page);
  await expect(popup.getByRole("button", { name: "src/parser.ts" })).toBeVisible();
  await expect(popup.getByRole("button", { name: "test/parser.ts" })).toBeVisible();
  await test.info().attach("Lens matching files", { body: await page.screenshot(), contentType: "image/png" });
  await popup.getByRole("button", { name: "src/parser.ts" }).click();
  await expect(popup.locator("[data-line='42'][data-highlighted]")).toHaveText("export const parseLine42 = 42;");

  await page.reload();
  await ambiguous.click();
  const choices = page.getByRole("group", { name: "Matching files" });
  await choices.getByRole("button", { name: "test/parser.ts" }).click();
  await expect(contents(page).locator("[data-line='42'][data-highlighted]")).toHaveText(
    "export const testLine42 = 42;",
  );
});

Then("the external file link opens at its cited line", async ({ page }) => {
  await citation(page, "notes").click();
  await expect(contents(page).locator("[data-line='3'][data-highlighted]")).toHaveText(
    "Reference outside the repository",
  );
});

Then("citations without file extensions remain ordinary text", async ({ page }) => {
  for (const label of ["src/parser:42", "bin/helper:8", "src/parser"]) {
    await expect(page.getByText(label, { exact: true })).toBeVisible();
    await expect(citation(page, label)).toHaveCount(0);
  }
});

Then("special filenames remain citations", async ({ page }) => {
  await expect(citation(page, "Makefile:1")).toHaveCount(1);
  await expect(citation(page, "justfile")).toHaveCount(1);
});

Then("missing files and stale line numbers have a status", async ({ page }) => {
  await citation(page, "src/missing.ts:1").hover();
  await expect(preview(page).getByRole("status")).toHaveText("File not found");
  await citation(page, "src/parser.ts:9999").hover();
  await expect(preview(page).getByRole("status")).toHaveText("Line number is outside the file");
});

Then("I can preview and open a reference by keyboard", async ({ page }) => {
  const link = citation(page, "src/parser.ts:42");
  for (let index = 0; index < 20; index++) {
    await page.keyboard.press("Tab");
    if (await link.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(link).toBeFocused();
  await expect(preview(page).locator("[data-line='42'][data-highlighted]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview(page)).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(contents(page).locator("[data-line='42'][data-highlighted]")).toBeInViewport();
});

Then("I can open a reference by touch", async ({ browser }) => {
  if (!harness) throw new Error("Pi harness is not running");
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 420, height: 800 } });
  try {
    const page = await context.newPage();
    await page.goto(harness.pageUrl);
    await citation(page, "src/parser.ts:42").tap();
    await expect(contents(page).locator("[data-line='42'][data-highlighted]")).toBeInViewport();
    await test.info().attach("Lens touch file view", { body: await page.screenshot(), contentType: "image/png" });
  } finally {
    await context.close();
  }
});

Then("the assistant's file citations are ordinary text", async ({ page }) => {
  await expect(page.getByRole("cell", { name: "src/parser.ts:42" })).toBeVisible();
  await expect(citation(page, "src/parser.ts:42")).toHaveCount(0);
  await expect(citation(page, "notes")).toHaveCount(0);
});

After(async () => {
  await harness?.stop();
  harness = undefined;
});
