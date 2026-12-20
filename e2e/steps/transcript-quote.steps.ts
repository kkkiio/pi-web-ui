import { execFileSync } from "node:child_process";
import { copyFileSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Locator } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { type PiWebUiHarness, startPiWebUi } from "../harness/pi-process";
import { saveReadmeImage } from "../harness/readme-image";

const { Given, When, Then, After } = createBdd();
let harness: PiWebUiHarness | null = null;
const partial = "preserve the original request";
const feedback = "Please explain this precisely.";
function persistedPrompt() {
  if (!harness) throw new Error("Pi harness is not running");
  const directory = path.resolve(harness.workspaceDir, "../sessions");
  const entries = readdirSync(directory, { recursive: true })
    .filter((name) => String(name).endsWith(".jsonl"))
    .flatMap((name) =>
      readFileSync(path.join(directory, String(name)), "utf8")
        .trim()
        .split("\n"),
    )
    .map((line) => JSON.parse(line));
  const users = entries.filter((entry) => entry.type === "message" && entry.message?.role === "user");
  return users
    .at(-1)
    ?.message.content.map((part: { text?: string }) => part.text || "")
    .join("");
}

/**
 * Expanding a row grows the transcript, and the conversation keeps itself pinned to the
 * bottom with a smooth scroll (`resize="smooth"` in conversation.tsx). Any scroll dismisses
 * a quote action, so selecting text while that animation runs loses the action mid-click.
 *
 * A person never hits this: `use-stick-to-bottom` pauses its animation while the mouse is
 * down on a selection (`isSelecting()` checks `mouseDown`), and people let the transcript
 * settle before dragging anyway. A scripted selection has no mouse down, so the animation
 * keeps scrolling underneath it. Wait until the transcript is at rest, then select.
 */
async function waitForTranscriptAtRest(locator: Locator) {
  const scroller = locator.page().locator(".conversation-scroll");
  let previous: number | null = null;
  let stable = 0;
  for (let attempt = 0; attempt < 60 && stable < 3; attempt++) {
    const current = await scroller.evaluate((element) => Math.round(element.scrollTop));
    stable = current === previous ? stable + 1 : 0;
    previous = current;
    await locator.page().waitForTimeout(50);
  }
}

async function selectText(locator: Locator, text: string) {
  await locator.scrollIntoViewIfNeeded();
  // Scrolling the target into view emits its own scroll event, so let it settle before the
  // selection exists; otherwise the delayed event dismisses the action right after it renders.
  await waitForTranscriptAtRest(locator);
  await locator.evaluate((element, selectedText) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    const fullText = nodes.map((node) => node.data).join("");
    const needle = fullText.includes(selectedText) ? selectedText : selectedText.replaceAll("\n", "");
    const start = fullText.indexOf(needle);
    if (start < 0) throw new Error(`Selection not found: ${selectedText}`);
    const range = document.createRange();
    let offset = 0;
    for (const node of nodes) {
      const end = offset + node.length;
      if (start >= offset && start < end) range.setStart(node, start - offset);
      if (start + needle.length > offset && start + needle.length <= end) {
        range.setEnd(node, start + needle.length - offset);
        break;
      }
      offset = end;
    }
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  }, text);
}

Given("a transcript with prose, reasoning and tool output", async ({ page }) => {
  harness = await startPiWebUi("transcript-quote");
  await page.goto(harness.pageUrl);
  await page.getByRole("textbox", { name: "Message Pi", exact: true }).fill("Inspect the request.");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByText("Explain the selected sentence before changing code.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeVisible();
  // Restore the persisted transcript so later selections cannot race the end-of-turn sync.
  await page.reload();
  await expect(page.getByText("Explain the selected sentence before changing code.", { exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Message Pi", exact: true }).fill(feedback);
});

When("I quote a partial assistant sentence", async ({ page }) => {
  await selectText(page.getByText("The retry policy must preserve the original request.", { exact: true }), partial);
  await page.getByRole("button", { name: "Add to Chat", exact: true }).click();
});
Then("the draft is preserved and focused", async ({ page }) => {
  await expect(page.getByRole("textbox", { name: "Message Pi", exact: true })).toHaveValue(feedback);
  await expect(page.getByRole("textbox", { name: "Message Pi", exact: true })).toBeFocused();
  await expect(page.getByRole("group", { name: "Quoted selections" })).toContainText(partial);
});
When("I add reasoning and multiline tool output quotes", async ({ page }) => {
  await page.getByRole("button", { name: "Thinking", exact: true }).click();
  await page.getByRole("button", { name: /Thought for/ }).click();
  await selectText(
    page.getByText("Inspect the exact failure before making changes.", { exact: true }),
    "exact failure",
  );
  await page.getByRole("button", { name: "Add to Chat", exact: true }).click();
  await page.getByRole("button", { name: "1 tool call", exact: true }).click();
  await page.getByRole("button", { name: /bash/ }).click();
  await selectText(page.locator('[data-quote-source="bash output"] code'), "first output line\nsecond output line");
  await page.getByRole("button", { name: "Add to Chat", exact: true }).click();
});
Then("all three quotes are attached", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Remove quote", exact: true })).toHaveCount(3);
  await expect(page.getByRole("group", { name: "Quoted selections" })).toContainText("Assistant reasoning");
  await expect(page.getByRole("group", { name: "Quoted selections" })).toContainText("bash output");
});
When("I submit the quoted feedback", async ({ page }) => {
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByRole("group", { name: "Quoted selections" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Message Pi", exact: true })).toHaveValue("");
});
Then("Pi receives the exact quotes and feedback after reload", async ({ page }) => {
  await expect(page.getByText("Hello, Pi Web UI received your message.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("log").getByText(feedback, { exact: true })).toBeVisible();
  const sent = persistedPrompt();
  expect(sent).toContain(`<quote>\n<source>Assistant</source>\n<text>${partial}</text>\n</quote>`);
  expect(sent).toContain("<source>Assistant reasoning</source>\n<text>exact failure</text>");
  expect(sent).toContain("<source>bash output</source>\n<text>\nfirst output line\nsecond output line\n</text>");
});
When("I remove the attached quote", async ({ page }) => {
  await page.getByRole("button", { name: "Remove quote", exact: true }).click();
});
Then("the draft is preserved without quotes", async ({ page }) => {
  await expect(page.getByRole("group", { name: "Quoted selections" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Message Pi", exact: true })).toHaveValue(feedback);
});
When("I select text outside the transcript", async ({ page }) => {
  await selectText(page.locator("header").getByText("connected", { exact: true }), "connected");
});
Then("no quote action is shown", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Add to Chat", exact: true })).toHaveCount(0);
});
When("I dismiss a transcript selection with Escape", async ({ page }) => {
  await selectText(page.getByText("The retry policy must preserve the original request.", { exact: true }), partial);
  await expect(page.getByRole("button", { name: "Add to Chat", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
});
When("I use a mobile viewport and attach a quote", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("textbox", { name: "Message Pi", exact: true }).fill("");
  await selectText(page.getByText("The retry policy must preserve the original request.", { exact: true }), partial);
  const action = page.getByRole("button", { name: "Add to Chat", exact: true });
  await expect(action).toBeInViewport();
  await action.click();
});
Then("the quote and composer controls fit the viewport", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Remove quote", exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeInViewport();
  await expect(page.getByRole("textbox", { name: "Message Pi", exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
When("I send only the quote", async ({ page }) => {
  await page.getByRole("button", { name: "Submit", exact: true }).click();
});
Then("Pi receives the quote without feedback", async ({ page }) => {
  await expect(page.getByRole("log").getByText(`<text>${partial}</text>`, { exact: false })).toBeVisible();
  expect(persistedPrompt()).toBe(`<quote>\n<source>Assistant</source>\n<text>${partial}</text>\n</quote>`);
});
Given("Pi is ready to discuss report exports", async ({ page }) => {
  harness = await startPiWebUi("report-export", { sessionName: "Preview report exports" });
  for (const name of ["export.mjs", "export.test.mjs"]) {
    copyFileSync(path.resolve(__dirname, "../fixtures/report-export", name), path.join(harness.workspaceDir, name));
  }
  execFileSync("git", ["add", "export.mjs", "export.test.mjs"], { cwd: harness.workspaceDir });
  execFileSync("git", ["commit", "-m", "Add report export command"], { cwd: harness.workspaceDir });
  await page.goto(harness.pageUrl);
  await expect(page.getByText("connected", { exact: true })).toBeVisible();
});

When("I ask Pi for an export preview", async ({ page }) => {
  await page
    .getByRole("textbox", { name: "Message Pi" })
    .fill("Can we add `--dry-run` to the export command? I want to see which files it would write.");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByText(/The export command already builds/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeVisible();
});

When("I quote the proposed behavior and clarify the output paths", async ({ page }) => {
  const quote = "I’d print those paths in dry-run mode";
  await selectText(page.getByText(/The export command already builds/), quote);
  await page.getByRole("button", { name: "Add to Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message Pi" }).fill("Make them relative to the output directory, please.");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
});

Then("the transcript shows the verified dry-run result", async ({ page }) => {
  if (!harness) throw new Error("Pi harness is not running");
  const result = page.getByText("The test confirms the path is relative and the output directory stays empty.", {
    exact: true,
  });
  await expect(result).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeVisible();
  expect(persistedPrompt()).toContain("<text>I’d print those paths in dry-run mode</text>");
  const testOutput = execFileSync(process.execPath, ["--test", "--test-reporter=tap", "export.test.mjs"], {
    cwd: harness.workspaceDir,
    encoding: "utf8",
  });
  expect(testOutput).toContain("# pass 1");

  await page.reload();
  await expect(page.getByRole("button", { name: "3 tool calls", exact: true })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(page.getByRole("button", { name: "Open Changes" })).toContainText(/main.*\+\d+/);
  await expect(result).toBeInViewport();
});

When("I open Changes to review the edit", async ({ page }) => {
  // The side-by-side layout needs an xl viewport; widen the panel so diff lines do not wrap.
  await page.setViewportSize({ width: 1280, height: 780 });
  await page.evaluate(() => localStorage.setItem("pi-web-ui-right-panel-width", "600"));
  await page.reload();
  await page.getByRole("button", { name: "Open Changes" }).click();
});

Then("Git Diff shows the dry-run change", async ({ page }) => {
  const panel = page.locator("aside");
  await expect(panel.getByText("export.mjs", { exact: true }).first()).toBeVisible();
  await expect(panel.getByText('if (process.argv.includes("--dry-run")) {').first()).toBeVisible();
  await expect(
    page.getByText("The test confirms the path is relative and the output directory stays empty."),
  ).toBeVisible();
  await saveReadmeImage(page, "git-diff");
});

After(async () => {
  await harness?.stop();
  harness = null;
});

When("I attach a note to an assistant sentence", async ({ page }) => {
  await selectText(page.getByText("The retry policy must preserve the original request.", { exact: true }), partial);
  await page.getByRole("button", { name: "Add note" }).click({ position: { x: 1, y: 16 } });
  const dialog = page.getByRole("dialog", { name: "Add note" });
  await expect(dialog).toContainText(partial);
  await dialog.getByRole("textbox", { name: "Note" }).fill("Include the headers.");
  await dialog.getByRole("button", { name: "Add to Chat" }).filter({ hasText: "Add to Chat" }).click();
  await expect(page.getByRole("group", { name: "Quoted selections" })).toContainText("Include the headers.");
});
When("I edit the note on its card", async ({ page }) => {
  await page.getByRole("button", { name: "Edit comment on Assistant" }).click();
  await page
    .getByRole("textbox", { name: "Comment on Assistant" })
    .fill("Keep the original headers for Request<T> && retry.");
  await page.getByRole("button", { name: "Done editing comment" }).click();
  await expect(page.getByRole("textbox", { name: "Message Pi" })).toHaveValue(feedback);
});
Then("Pi receives the selection, revised note and separate message", async ({ page }) => {
  await expect(page.getByText("Hello, Pi Web UI received your message.", { exact: true })).toBeVisible();
  expect(persistedPrompt()).toBe(
    `<quote>\n<source>Assistant</source>\n<text>${partial}</text>\n<note>Keep the original headers for Request<T> && retry.</note>\n</quote>\n\n${feedback}`,
  );
});
