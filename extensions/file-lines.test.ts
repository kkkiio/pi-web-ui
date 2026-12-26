import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { readFileLines, resolveFilePaths, resolveSessionFile } from "./file-lines.ts";

let workspace = "";
let external = "";

function git(...args: string[]) {
  execFileSync("git", args, { cwd: workspace, stdio: "ignore" });
}

before(() => {
  workspace = mkdtempSync(path.join(tmpdir(), "lens-resolve-"));
  external = mkdtempSync(path.join(tmpdir(), "lens-external-"));
  mkdirSync(path.join(workspace, "src"));
  mkdirSync(path.join(workspace, "test"));
  writeFileSync(path.join(workspace, "src/parser.ts"), "one\ntwo\nthree\n");
  writeFileSync(path.join(workspace, "src/parser"), "extensionless\n");
  writeFileSync(path.join(workspace, "test/parser.ts"), "test\n");
  writeFileSync(path.join(workspace, "config.ts"), "configured\n");
  writeFileSync(path.join(external, "notes.txt"), "heading\ndetails\n");
  writeFileSync(
    path.join(workspace, "big.txt"),
    Array.from({ length: 3000 }, (_, index) => `line ${index + 1}`).join("\n") + "\n",
  );
  writeFileSync(path.join(workspace, "wide.txt"), `${"x".repeat(9_000)}\n${"y".repeat(900)}\n`);
  for (let index = 0; index < 101; index++) {
    const folder = path.join(workspace, "many", String(index));
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, "dup.txt"), `${index}\n`);
  }
  writeFileSync(path.join(workspace, "binary.bin"), Buffer.from([0x62, 0x69, 0x6e, 0x00, 0x21]));
  git("init", "-b", "main");
  git("add", ".");
  git("-c", "user.email=test@example.test", "-c", "user.name=Test", "commit", "-m", "init");
});

after(() => {
  execFileSync("rm", ["-rf", workspace, external]);
});

describe("resolveSessionFile", () => {
  it("resolves tracked and untracked files", async (t) => {
    t.assert.equal((await resolveSessionFile(workspace, "src/parser.ts")).kind, "file");
    writeFileSync(path.join(workspace, "untracked.md"), "fresh\n");
    try {
      t.assert.equal((await resolveSessionFile(workspace, "untracked.md")).kind, "file");
    } finally {
      execFileSync("rm", [path.join(workspace, "untracked.md")]);
    }
  });

  it("resolves a bare filename to candidates when several files share it", async (t) => {
    const result = await resolveSessionFile(workspace, "parser.ts");
    t.assert.equal(result.kind, "candidates");
    if (result.kind === "candidates") {
      t.assert.deepEqual(result.candidates.map((candidate) => candidate.label).sort(), [
        "src/parser.ts",
        "test/parser.ts",
      ]);
    }
  });

  it("resolves identifiers and missing paths to missing", async (t) => {
    for (const candidate of ["a.b", "obj.field", "missing/x.ts", "src/parser.t"]) {
      t.assert.equal((await resolveSessionFile(workspace, candidate)).kind, "missing", candidate);
    }
  });

  it("rejects bare filenames shared by more than a hundred files", async (t) => {
    const result = await resolveSessionFile(workspace, "dup.txt");
    t.assert.equal(result.kind, "error");
    if (result.kind === "error") t.assert.equal(result.message, "Use a more specific file path");
  });

  it("resolves extensionless files that exist", async (t) => {
    t.assert.equal((await resolveSessionFile(workspace, "src/parser")).kind, "file");
  });

  it("resolves absolute paths outside the repository", async (t) => {
    const result = await resolveSessionFile(workspace, path.join(external, "notes.txt"));
    t.assert.equal(result.kind, "file");
  });

  it("reports directories as errors without reading them", async (t) => {
    const result = await resolveSessionFile(workspace, "src/");
    t.assert.equal(result.kind, "error");
    if (result.kind === "error") t.assert.equal(result.message, "File is not a regular text file");
    t.assert.equal((await resolveSessionFile(workspace, "src")).kind, "missing");
  });

  it("throws outside a Git project", async (t) => {
    await t.assert.rejects(() => resolveSessionFile(external, "notes.txt"), /Lens requires a Git project/);
  });
});

describe("readFileLines", () => {
  it("reads a whole file with its label", async (t) => {
    const page = await readFileLines(workspace, { path: "src/parser.ts", whole: true });
    t.assert.equal(page.kind, "file");
    if (page.kind === "file") {
      t.assert.deepEqual(page.lines, ["one", "two", "three"]);
      t.assert.equal(page.eof, true);
      t.assert.equal(page.label, "src/parser.ts");
      t.assert.equal(page.start, 1);
    }
  });

  it("reads a page around a target line and reuses it as a checkpoint", async (t) => {
    const first = await readFileLines(workspace, { path: "big.txt", start: 10, count: 3, target: 11 });
    t.assert.equal(first.kind, "file");
    if (first.kind === "file") {
      t.assert.deepEqual(first.lines, ["line 10", "line 11", "line 12"]);
      t.assert.equal(first.start, 10);
    }
    const second = await readFileLines(workspace, { path: "big.txt", start: 2000, count: 2, target: 2000 });
    t.assert.equal(second.kind, "file");
    if (second.kind === "file") t.assert.deepEqual(second.lines, ["line 2000", "line 2001"]);
  });

  it("truncates oversized lines and caps the page size", async (t) => {
    const page = await readFileLines(workspace, { path: "wide.txt", start: 1, count: 200, target: 1 });
    t.assert.equal(page.kind, "file");
    if (page.kind === "file") {
      t.assert.ok(page.lines.length < 200);
      t.assert.ok(page.lines[0].length <= 8_194);
      t.assert.ok(page.lines[0].endsWith("…"));
    }
  });

  it("rejects invalid ranges and paths", async (t) => {
    for (const params of [
      { path: "", start: 1, count: 1 },
      { path: "src/parser.ts", start: 0, count: 1 },
      { path: "src/parser.ts", start: 1, count: 0 },
      { path: "src/parser.ts", start: 1, count: 201 },
      { path: "src/parser.ts", start: 1, count: 1, target: 0 },
    ]) {
      await t.assert.rejects(() => readFileLines(workspace, params), /Invalid file reference/);
    }
  });

  it("surfaces missing files, directories, and ambiguous names", async (t) => {
    await t.assert.rejects(() => readFileLines(workspace, { path: "missing.ts", whole: true }), /File not found/);
    await t.assert.rejects(
      () => readFileLines(workspace, { path: "src/", whole: true }),
      /File is not a regular text file/,
    );
    const ambiguous = await readFileLines(workspace, { path: "parser.ts", whole: true });
    t.assert.equal(ambiguous.kind, "candidates");
  });

  it("reports stale line numbers and binary files", async (t) => {
    await t.assert.rejects(
      () => readFileLines(workspace, { path: "src/parser.ts", start: 99, count: 3, target: 99 }),
      /Line number is outside the file/,
    );
    await t.assert.rejects(
      () => readFileLines(workspace, { path: "binary.bin", whole: true }),
      /File is not UTF-8 text/,
    );
  });
});

describe("resolveFilePaths", () => {
  it("answers every nominated path in one batch", async (t) => {
    const result = await resolveFilePaths(workspace, {
      paths: ["a.b", "src/parser.ts", "src/parser.ts", "config.ts", "missing/x.ts", "parser.ts"],
    });
    t.assert.deepEqual(Object.keys(result).sort(), ["a.b", "config.ts", "missing/x.ts", "parser.ts", "src/parser.ts"]);
    t.assert.equal(result["a.b"].kind, "missing");
    t.assert.equal(result["src/parser.ts"].kind, "file");
    t.assert.equal(result["config.ts"].kind, "file");
    t.assert.equal(result["missing/x.ts"].kind, "missing");
  });

  it("rejects batches that are not bounded path lists", async (t) => {
    await t.assert.rejects(() => resolveFilePaths(workspace, { paths: [] }), /Invalid file reference/);
    await t.assert.rejects(() => resolveFilePaths(workspace, { paths: [""] }), /Invalid file reference/);
    await t.assert.rejects(() => resolveFilePaths(workspace, { paths: ["a.ts", 42] }), /Invalid file reference/);
    await t.assert.rejects(
      () => resolveFilePaths(workspace, { paths: Array.from({ length: 257 }, (_, index) => `f${index}`) }),
      /Invalid file reference/,
    );
  });

  it("sees newly created bare filenames when asked to refresh", async (t) => {
    t.assert.equal((await resolveSessionFile(workspace, "fresh.md")).kind, "missing");
    writeFileSync(path.join(workspace, "fresh.md"), "fresh\n");
    try {
      const stale = await resolveFilePaths(workspace, { paths: ["fresh.md"] });
      t.assert.equal(stale["fresh.md"].kind, "missing");
      const refreshed = await resolveFilePaths(workspace, { paths: ["fresh.md"], refresh: true });
      t.assert.equal(refreshed["fresh.md"].kind, "file");
    } finally {
      execFileSync("rm", [path.join(workspace, "fresh.md")]);
    }
  });

  it("keeps the batch usable outside a Git project", async (t) => {
    const result = await resolveFilePaths(external, { paths: ["notes.txt"] });
    t.assert.equal(result["notes.txt"].kind, "missing");
  });
});
