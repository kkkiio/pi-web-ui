import { useLayoutEffect, useRef, useState } from "react";
import { type BundledLanguage, bundledLanguages } from "shiki";
import { CodeBlockContent } from "@/components/ai-elements/code-block";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getFileLines } from "../../core/lens-client";
import type { FileLinesPage, LensReference } from "../../core/lens-reference";

const languages: Record<string, BundledLanguage> = {
  go: "go",
  h: "c",
  mbt: "moonbit",
  mjs: "javascript",
  cjs: "javascript",
  mts: "typescript",
  rs: "rust",
  rb: "ruby",
  py: "python",
  sh: "bash",
  yml: "yaml",
  md: "markdown",
};

/** Display a bounded preview or a scrollable full file, with the cited lines highlighted. */
export function LensCode({
  page,
  reference,
  preview = false,
}: {
  page: FileLinesPage;
  reference: LensReference;
  preview?: boolean;
}) {
  const [pages, setPages] = useState([page]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const initialized = useRef(false);
  const restore = useRef<{ top: number; height: number } | null>(null);
  const lastScroll = useRef(0);
  const first = pages[0];
  const last = pages[pages.length - 1];
  const end = last.start + last.lines.length;
  const limit = preview ? Math.min(Number.MAX_SAFE_INTEGER, reference.last + 3) : Number.MAX_SAFE_INTEGER;
  const previous = !preview && first.start > 1;
  const next = !last.eof && end <= limit;
  const extension = page.path.split(".").at(-1)?.toLowerCase() ?? "";
  const language =
    languages[extension] ?? (Object.hasOwn(bundledLanguages, extension) ? (extension as BundledLanguage) : "text");

  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const initial = !initialized.current;
    initialized.current = true;
    if (restore.current) {
      node.scrollTop = restore.current.top + node.scrollHeight - restore.current.height;
      restore.current = null;
    } else if (initial && !preview && reference.first >= first.start) {
      const target = node.querySelector<HTMLElement>(`[data-line="${reference.first}"]`);
      if (target) node.scrollTop = target.getBoundingClientRect().top - node.getBoundingClientRect().top - 60;
    }
    lastScroll.current = node.scrollTop;
  }, [first.start, preview, reference.first]);

  const load = async (direction: "previous" | "next") => {
    if (pending.current || (direction === "previous" ? !previous : !next)) return;
    pending.current = true;
    setLoading(true);
    setError("");
    const start = direction === "previous" ? Math.max(1, first.start - 16) : end;
    const count = direction === "previous" ? first.start - start : Math.min(100, limit - start + 1);
    try {
      const result = await getFileLines(page.path, start, count);
      if (result.kind !== "file" || result.version !== page.version) {
        setError(preview ? "File changed. Reopen the preview." : "File changed. Refresh to reload.");
        return;
      }
      if (direction === "previous" && viewport.current) {
        restore.current = { top: viewport.current.scrollTop, height: viewport.current.scrollHeight };
      }
      setPages((current) => (direction === "previous" ? [result, ...current] : [...current, result]));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "File cannot be read");
    } finally {
      setLoading(false);
      pending.current = false;
    }
  };

  return (
    <div
      aria-label="File contents"
      className={cn("min-h-0 overflow-auto py-2", preview ? "max-h-64" : "flex-1")}
      onScroll={({ currentTarget: node }) => {
        const top = node.scrollTop;
        const prior = lastScroll.current;
        lastScroll.current = top;
        if (error || top === prior) return;
        if (top < prior && top < 60) void load("previous");
        if (top > prior && node.scrollHeight - node.clientHeight - top < 80) void load("next");
      }}
      ref={viewport}
      role="region"
    >
      {previous && (
        <Button
          className="mx-2 mb-1"
          disabled={loading}
          onClick={() => void load("previous")}
          size="xs"
          variant="ghost"
        >
          Load previous lines
        </Button>
      )}
      {pages.map(
        (part) =>
          part.lines.length > 0 && (
            <CodeBlockContent
              key={part.start}
              code={part.lines.join("\n")}
              compact
              language={language}
              startLine={part.start}
              highlightFirst={reference.first}
              highlightLast={reference.last}
              showLineNumbers
              viewportClassName="!overflow-visible w-max min-w-full"
            />
          ),
      )}
      {!page.lines.length && (
        <p role="status" className="px-3 text-muted-foreground text-sm">
          Empty file
        </p>
      )}
      {error && (
        <p role="status" className="px-3 text-destructive text-sm">
          {error}
        </p>
      )}
      {next && (
        <Button className="mx-2 mt-1" disabled={loading} onClick={() => void load("next")} size="xs" variant="ghost">
          Load more lines
        </Button>
      )}
    </div>
  );
}
