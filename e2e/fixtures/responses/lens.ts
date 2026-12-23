import path from "node:path";
import { pathToFileURL } from "node:url";
import { fauxAssistantMessage } from "@earendil-works/pi-ai";

const external = path.join(
  path.dirname(process.env.PI_WEB_UI_E2E_EXTERNAL_ARTIFACT ?? "/tmp/external.md"),
  "lens-notes.txt",
);

export default [
  fauxAssistantMessage(
    [
      "## Parser references",
      "",
      "| Step | Source |",
      "| --- | --- |",
      "| Parse | `src/parser.ts:42` |",
      "",
      "Check **parser.ts:42**, (config.ts:3), or `config.ts`.",
      "",
      "Positions: `src/parser.ts:12, 42-48, 80`. Expanded: `src/parser.ts:17–23`.",
      "",
      `[Parser range](./src/parser.ts#L42-L48) and [notes](${pathToFileURL(external).href}#L3).`,
      "",
      "`src/missing.ts:1` and `src/parser.ts:9999`.",
      "",
      "False positives stay plain: `src/parser:42`, `bin/helper:8`, and `src/parser`.",
      "",
      "Git output stays plain: `@jobs.serialized`, `M .gitignore`, and `?? docs/featuremap/README.md`.",
      "",
      "Commands stay plain: `git diff docs/my notes.md`.",
      "",
      "Special filenames still open: `Makefile:1` and `justfile`.",
      "",
      "Spaced path citation: `docs/my notes.md:2`.",
      "",
      "Database schema: `src/schema.sql:119`.",
    ].join("\n"),
  ),
];
