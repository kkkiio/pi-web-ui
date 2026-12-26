import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { resolveFilePaths, resolveSessionFile } from "./file-lines.ts";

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

  it("keeps the batch usable outside a Git project", async (t) => {
    const result = await resolveFilePaths(external, { paths: ["notes.txt"] });
    t.assert.equal(result["notes.txt"].kind, "missing");
  });
});
