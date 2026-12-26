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
      "Missing references: `src/missing.ts:1` stays plain, while `src/parser.ts:9999` has a stale line.",
      "",
      "Extensionless citations still open: `src/parser:1`, `bin/helper:1`, and `src/parser`.",
      "",
      "Identifiers stay plain: `@jobs.serialized`, `a.b`, `obj.field:1`, `user.name:42`, `e.g`, and `example.com`.",
      "",
      "Git output: `M .gitignore` and `?? docs/featuremap/README.md` open the mentioned files.",
      "",
      "Commands: `git diff docs/my notes.md` opens only the cited path.",
      "",
      "Special filenames still open: `Makefile:1` and `justfile`.",
      "",
      "Spaced path citation: `docs/my notes.md:2`.",
      "",
      "Database schema: `src/schema.sql:119`.",
    ].join("\n"),
  ),
];
