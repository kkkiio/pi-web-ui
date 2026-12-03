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
  const [extended, setExtended] = useState<FileLinesPage>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const lastScroll = useRef(0);
  const content = extended ?? page;
  const end = content.start + content.lines.length;
  const limit = Math.min(Number.MAX_SAFE_INTEGER, reference.last + 3);
  const next = preview && !content.eof && end <= limit;
  const extension = page.path.split(".").at(-1)?.toLowerCase() ?? "";
  const language =
    languages[extension] ?? (Object.hasOwn(bundledLanguages, extension) ? (extension as BundledLanguage) : "text");

  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node || preview) return;
    const target = node.querySelector<HTMLElement>(`[data-line="${reference.first}"]`);
    if (target) node.scrollTop = target.getBoundingClientRect().top - node.getBoundingClientRect().top - 60;
  }, [preview, reference.first]);

  const load = async () => {
    if (pending.current || !next) return;
    pending.current = true;
    setLoading(true);
    setError("");
    try {
      const result = await getFileLines(page.path, { start: end, count: Math.min(100, limit - end + 1) });
      if (result.kind !== "file" || result.version !== page.version) {
        setError("File changed. Reopen the preview.");
        return;
      }
      setExtended({ ...content, lines: [...content.lines, ...result.lines], eof: result.eof });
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
      onScroll={
        next
          ? ({ currentTarget: node }) => {
              const top = node.scrollTop;
              const prior = lastScroll.current;
              lastScroll.current = top;
              if (!error && top > prior && node.scrollHeight - node.clientHeight - top < 80) void load();
            }
          : undefined
      }
      ref={viewport}
      role="region"
    >
      {content.lines.length > 0 && (
        <CodeBlockContent
          code={content.lines.join("\n")}
          compact
          language={language}
          startLine={content.start}
          highlightFirst={reference.first}
          highlightLast={reference.last}
          showLineNumbers
          viewportClassName="!overflow-visible w-max min-w-full"
        />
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
        <Button className="mx-2 mt-1" disabled={loading} onClick={() => void load()} size="xs" variant="ghost">
          Load more lines
        </Button>
      )}
    </div>
  );
}
