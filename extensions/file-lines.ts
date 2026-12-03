import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { FileLinesResult } from "../src/web/src/core/lens-reference.ts";

const git = promisify(execFile);
const INDEX_TTL = 5_000;
const PAGE_BYTES = 128 * 1024;
const FILE_BYTES = 2 * 1024 * 1024;
const FILE_LINES = 20_000;
const LINE_BYTES = 8 * 1024;
const CHUNK_BYTES = 64 * 1024;
const roots = new Map<string, { expires: number; result: Promise<string> }>();
const indexes = new Map<string, { expires: number; result: Promise<Map<string, string[]>> }>();
const checkpoints = new Map<string, { version: string; line: number; offset: number }[]>();

/**
 * Read a regular UTF-8 file from a Git session, either in full or as a line range.
 * Bare filenames resolve against tracked and unignored files and can return multiple matches.
 * Unavailable repositories, invalid ranges, and unreadable or oversized files surface as request errors.
 */
export async function readFileLines(cwd: string, params: Record<string, unknown>): Promise<FileLinesResult> {
  const { path: requestedPath, target } = params;
  const whole = params.whole === true;
  const start = whole ? 1 : params.start;
  const count = whole ? 1 : params.count;
  if (
    typeof requestedPath !== "string" ||
    !requestedPath ||
    requestedPath.includes("\0") ||
    typeof start !== "number" ||
    !Number.isSafeInteger(start) ||
    start < 1 ||
    start > Number.MAX_SAFE_INTEGER - 200 ||
    typeof count !== "number" ||
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > 200 ||
    (target !== undefined && (typeof target !== "number" || !Number.isSafeInteger(target) || target < 1))
  ) {
    throw new Error("Invalid file reference");
  }

  const now = Date.now();
  let rootEntry = roots.get(cwd);
  if (!rootEntry || rootEntry.expires <= now) {
    if (roots.size >= 32) roots.delete(roots.keys().next().value ?? "");
    rootEntry = {
      expires: now + INDEX_TTL,
      result: git("git", ["rev-parse", "--show-toplevel"], { cwd, timeout: 3_000 }).then(
        ({ stdout }) => stdout.replace(/\r?\n$/, ""),
        () => {
          throw new Error("Lens requires a Git project");
        },
      ),
    };
    roots.set(cwd, rootEntry);
  }
  const root = await rootEntry.result;
  let resolved = requestedPath;

  if (!path.isAbsolute(requestedPath) && !requestedPath.includes("/")) {
    let index = indexes.get(root);
    if (!index || index.expires <= now) {
      if (indexes.size >= 8) indexes.delete(indexes.keys().next().value ?? "");
      index = {
        expires: now + INDEX_TTL,
        result: git("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
          cwd: root,
          maxBuffer: 16 * 1024 * 1024,
          timeout: 5_000,
        }).then(
          ({ stdout }) => {
            const files = new Map<string, string[]>();
            for (const relative of new Set(stdout.split("\0"))) {
              if (!relative) continue;
              const name = path.basename(relative);
              const list = files.get(name) ?? [];
              list.push(relative);
              files.set(name, list);
            }
            return files;
          },
          () => {
            throw new Error("Use a more specific file path");
          },
        ),
      };
      indexes.set(root, index);
    }

    const paths = (await index.result).get(requestedPath) ?? [];
    if (paths.length > 100) throw new Error("Use a more specific file path");
    const matches = await Promise.all(
      paths.map(async (relative) => {
        const absolute = path.join(root, relative);
        return (await stat(absolute).catch(() => null))?.isFile() ? { path: absolute, label: relative } : null;
      }),
    );
    const candidates = matches.filter((value) => value !== null).sort((a, b) => a.label.localeCompare(b.label));
    if (candidates.length > 1) return { kind: "candidates", candidates };
    resolved = candidates[0]?.path ?? "";
  } else if (!path.isAbsolute(requestedPath)) {
    const inSession = path.resolve(cwd, requestedPath);
    const existsInSession = await stat(inSession).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
      throw new Error("File cannot be read");
    });
    resolved = existsInSession ? inSession : path.resolve(root, requestedPath);
  }

  let canonical: string;
  try {
    canonical = await realpath(resolved);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    throw new Error(code === "ENOENT" || code === "ENOTDIR" ? "File not found" : "File cannot be read");
  }

  const file = await open(canonical, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW).catch(() => {
    throw new Error("File cannot be read");
  });
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new Error("File is not a regular text file");
    const version = [info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs].join(":");
    const relative = path.relative(root, canonical);
    const label = relative === ".." || relative.startsWith(`..${path.sep}`) ? canonical : relative;
    const identity = { kind: "file" as const, path: canonical, label, start, version };
    if (whole) {
      if (info.size > FILE_BYTES) throw new Error("File is too large to open");
      const buffer = Buffer.allocUnsafe(info.size);
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset);
        if (!bytesRead) throw new Error("File changed. Refresh to reload.");
        offset += bytesRead;
      }
      const latest = await file.stat();
      if (latest.size !== info.size || latest.mtimeMs !== info.mtimeMs || latest.ctimeMs !== info.ctimeMs) {
        throw new Error("File changed. Refresh to reload.");
      }
      let source: string;
      try {
        if (buffer.includes(0)) throw new Error("Binary file");
        source = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
      } catch {
        throw new Error("File is not UTF-8 text");
      }
      const lines = source ? source.split(/\r?\n/, FILE_LINES + 2) : [];
      if (lines.at(-1) === "") lines.pop();
      if (lines.length > FILE_LINES) throw new Error("File is too large to open");
      return { ...identity, lines, eof: true };
    }
    let points = checkpoints.get(canonical);
    if (!points || points[0]?.version !== version) {
      if (checkpoints.size >= 64) checkpoints.delete(checkpoints.keys().next().value ?? "");
      points = [{ version, offset: 0, line: 1 }];
      checkpoints.set(canonical, points);
    }

    let checkpoint = points[0];
    for (let index = points.length - 1; index > 0; index--) {
      if (points[index].line <= start) {
        checkpoint = points[index];
        break;
      }
    }
    let offset = checkpoint.offset;
    let line = checkpoint.line;
    const lines: string[] = [];
    const chunk = Buffer.allocUnsafe(CHUNK_BYTES);
    const lineBytes = Buffer.allocUnsafe(LINE_BYTES);
    let kept = 0;
    let length = 0;
    let bytes = 0;
    let pageFull = false;

    const finishLine = () => {
      if (line >= start && lines.length < count && !pageFull) {
        const truncated = length > LINE_BYTES;
        let value: string;
        try {
          value = new TextDecoder("utf-8", { fatal: true })
            .decode(lineBytes.subarray(0, kept), { stream: truncated })
            .replace(/\r$/, "");
        } catch {
          throw new Error("File is not UTF-8 text");
        }
        pageFull = bytes + kept > PAGE_BYTES;
        if (!pageFull) {
          lines.push(truncated ? `${value}…` : value);
          bytes += kept;
        }
      }
      kept = 0;
      length = 0;
    };

    const through = Math.max(start + count - 1, target ?? start);
    const deadline = performance.now() + 3_000;
    while (offset < info.size && line <= through) {
      if (performance.now() > deadline) throw new Error("File preview took too long. Try again.");
      const { bytesRead } = await file.read(chunk, 0, Math.min(chunk.length, info.size - offset), offset);
      if (!bytesRead) break;
      if (chunk.subarray(0, bytesRead).includes(0)) throw new Error("File is not UTF-8 text");
      let cursor = 0;
      while (cursor < bytesRead && line <= through) {
        const newline = chunk.indexOf(10, cursor);
        const end = newline < 0 || newline >= bytesRead ? bytesRead : newline;
        const size = end - cursor;
        if (line >= start && lines.length < count && !pageFull) {
          const take = Math.min(size, LINE_BYTES - kept);
          chunk.copy(lineBytes, kept, cursor, cursor + take);
          kept += take;
        }
        length += size;
        cursor = end;
        if (end === bytesRead) continue;
        finishLine();
        line++;
        cursor++;
        if ((line - 1) % 256 === 0 && line > (points.at(-1)?.line ?? 1) && points.length < 8192) {
          points.push({ version, line, offset: offset + cursor });
        }
      }
      offset += cursor;
    }
    if (length > 0) {
      finishLine();
      line++;
    }

    if ((!lines.length && start > 1) || (target !== undefined && target >= line && offset >= info.size && target > 1)) {
      throw new Error("Line number is outside the file");
    }
    return {
      ...identity,
      lines,
      eof: offset >= info.size && start + lines.length >= line,
    };
  } finally {
    await file.close();
  }
}
