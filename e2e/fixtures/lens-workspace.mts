import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Populate a disposable workspace and its sibling external directory with the cited Lens files. */
export function prepareLensWorkspace(cwd: string) {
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
  writeFileSync(path.join(cwd, ".gitignore"), "node_modules\n");
  mkdirSync(path.join(cwd, "docs/featuremap"), { recursive: true });
  writeFileSync(
    path.join(cwd, "docs/featuremap/README.md"),
    "# Feature Maps\nEntries describe each feature.\n",
  );
  writeFileSync(path.join(cwd, "docs/my notes.md"), "# Notes\nSpaced path citation\n");
  writeFileSync(path.join(cwd, "src/parser"), "extensionless parser helper\n");
  writeFileSync(path.join(cwd, "Makefile"), "test:\n\tprintf special-make\n");
  writeFileSync(path.join(cwd, "justfile"), "test:\n    printf special-just\n");
  mkdirSync(path.join(cwd, "bin"), { recursive: true });
  writeFileSync(path.join(cwd, "bin/helper"), "extensionless helper\n");
  writeFileSync(path.join(cwd, "../external/lens-notes.txt"), "Heading\nDetails\nReference outside the repository\n");
}
