import { CheckIcon, MessageSquarePlusIcon, NotebookPenIcon, PencilIcon, QuoteIcon, XIcon } from "lucide-react";
import { nanoid } from "nanoid";
import type { RefObject } from "react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export type TranscriptQuote = { id: string; source: string; preview?: string; text: string; comment?: string };

function quoteField(tag: "source" | "text" | "note", value: string) {
  const content = value.replace(/^[ \t]*<\/?(?:quote|source|text|note)>[ \t]*$/gm, (line) => line.replace("<", "\\<"));
  const gap = content.includes("\n") ? "\n" : "";
  return `<${tag}>${gap}${content}${gap}</${tag}>`;
}

export function formatQuotedPrompt(text: string, quotes: TranscriptQuote[]) {
  const attachments = quotes.map(({ source, text, comment }) =>
    [
      "<quote>",
      quoteField("source", source),
      quoteField("text", text),
      ...(comment?.trim() ? [quoteField("note", comment.trim())] : []),
      "</quote>",
    ].join("\n"),
  );
  return [...attachments, text.trim()].filter(Boolean).join("\n\n");
}

function quoteSource(node: Node | null) {
  let element = node instanceof Element ? node : node?.parentElement;
  while (element) {
    if (element.closest('button, input, textarea, [contenteditable="true"]')) return null;
    const source = element.closest<HTMLElement>("[data-quote-source]");
    if (source) return source;
    const root = element.getRootNode();
    element = root instanceof ShadowRoot ? root.host : null;
  }
  return null;
}

export function AddToChatButton({ disabled, onClick }: { disabled?: boolean; onClick?: () => void }) {
  return (
    <Button
      variant={onClick ? "ghost" : "default"}
      title="Add to Chat"
      disabled={disabled}
      type={onClick ? "button" : "submit"}
      size="sm"
      onClick={onClick}
    >
      <MessageSquarePlusIcon />
      Add to Chat
    </Button>
  );
}

export function TranscriptQuoteAction({
  transcriptRef,
  label = "Add to Chat",
  disabled,
  onQuote,
}: {
  label?: string;
  transcriptRef: RefObject<HTMLDivElement | null>;
  disabled: boolean;
  onQuote: (quote: TranscriptQuote) => void;
}) {
  const [note, setNote] = useState<TranscriptQuote>();
  const [selection, setSelection] = useState<{ quote: TranscriptQuote; left: number; top: number } | null>(null);

  useEffect(() => {
    if (disabled || note) {
      setSelection(null);
      return;
    }
    const update = () => {
      const selected = window.getSelection();
      const range = selected?.rangeCount ? selected.getRangeAt(0) : null;
      const start = quoteSource(range?.startContainer ?? null);
      let end = quoteSource(range?.endContainer ?? null);
      if (range && start && !end && start.textContent?.includes(range.toString().trim())) end = start;
      if (
        !selected ||
        selected.isCollapsed ||
        !range ||
        !selected.toString().trim() ||
        !start ||
        !end ||
        !transcriptRef.current?.contains(start) ||
        !transcriptRef.current.contains(end)
      ) {
        setSelection(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      if (!rect.width || !rect.height) {
        setSelection(null);
        return;
      }
      const point = range.cloneRange();
      point.collapse(true);
      const section =
        label === "Comment"
          ? Array.from(start.querySelectorAll("h1,h2,h3,h4,h5,h6"))
              .filter((h) => point.comparePoint(h, 0) <= 0)
              .at(-1)?.textContent
          : null;
      const title = start.querySelector("h1")?.textContent;
      setSelection({
        quote: {
          id: nanoid(),
          preview:
            label === "Comment"
              ? ["Plan", title, section !== title ? section : null].filter(Boolean).join(" · ")
              : undefined,
          text: selected.toString(),
          source:
            start === end
              ? [start.dataset.quoteSource || "Transcript", section].filter(Boolean).join(" · ")
              : "Transcript",
        },
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 220)),
        top: Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - 48)),
      });
    };
    const dismiss = () => setSelection(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && window.getSelection()?.toString()) {
        dismiss();
        window.getSelection()?.removeAllRanges();
        event.stopPropagation();
      }
    };
    document.addEventListener("selectionchange", update);
    document.addEventListener("scroll", dismiss, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("selectionchange", update);
      document.removeEventListener("scroll", dismiss, true);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [disabled, transcriptRef, label, note]);

  if (disabled) return null;
  if (note)
    return (
      <Dialog open onOpenChange={() => setNote(undefined)}>
        <DialogContent
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            document.querySelector<HTMLTextAreaElement>('textarea[name="message"]')?.focus();
          }}
        >
          <DialogTitle>Add note</DialogTitle>
          <form
            className="min-w-0 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!note.comment?.trim()) return;
              onQuote({ ...note, comment: note.comment.trim() });
              setNote(undefined);
            }}
          >
            <blockquote className="max-h-[22dvh] overflow-auto whitespace-pre-wrap border-l-2 pl-3 text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {note.text}
            </blockquote>
            <Textarea
              aria-label="Note"
              placeholder="Write a note…"
              value={note.comment ?? ""}
              onChange={(e) => setNote({ ...note, comment: e.target.value })}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setNote(undefined)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!note.comment?.trim()}>
                Add to Chat
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    );
  if (!selection) return null;
  function pick(annotate: boolean) {
    if (!selection) return;
    if (annotate) setNote(selection.quote);
    else onQuote(selection.quote);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  }
  return createPortal(
    <div
      className="fixed z-50 flex overflow-hidden rounded-xl bg-popover shadow-md ring-1 ring-border [&>button]:rounded-none [&>button]:focus-visible:ring-inset [&>button+button]:border-l"
      style={{ left: selection.left, top: selection.top }}
      onPointerDown={(event) => event.preventDefault()}
    >
      {label === "Comment" ? (
        <Button type="button" size="sm" onClick={() => pick(false)}>
          <QuoteIcon />
          {label}
        </Button>
      ) : (
        <>
          <AddToChatButton onClick={() => pick(false)} />
          <Button type="button" size="sm" variant="ghost" title="Add note" onClick={() => pick(true)}>
            <NotebookPenIcon />
            Add note
          </Button>
        </>
      )}
    </div>,
    document.body,
  );
}

export function TranscriptQuotePreview({
  quotes,
  onEdit,
  onRemove,
}: {
  quotes: TranscriptQuote[];
  onEdit: (id: string, comment: string) => void;
  onRemove: (id: string) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  if (!quotes.length) return null;
  return (
    <div
      role="group"
      aria-label="Quoted selections"
      className="mx-3 mt-3 max-h-[min(25dvh,12rem)] min-w-0 self-stretch space-y-2 overflow-y-auto"
    >
      {quotes.map((quote) => (
        <div className="flex min-w-0 gap-2 rounded-md border bg-muted/40 p-2 text-xs" key={quote.id}>
          <QuoteIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <div title={quote.source} className="mb-1 truncate font-medium text-muted-foreground">
              {quote.preview ?? quote.source}
            </div>
            <blockquote
              className="max-h-10 overflow-auto whitespace-pre-wrap break-words [overflow-wrap:anywhere] data-[annotated=true]:border-l-2 data-[annotated=true]:pl-2 data-[annotated=true]:text-muted-foreground"
              data-annotated={!!quote.comment}
            >
              {quote.text}
            </blockquote>
            {quote.comment !== undefined &&
              (editingId === quote.id ? (
                <Textarea
                  aria-label={`Comment on ${quote.preview ?? quote.source}`}
                  className="mt-1 min-h-8 text-xs"
                  onChange={(event) => onEdit(quote.id, event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === "Escape") {
                      event.stopPropagation();
                      setEditingId(null);
                    }
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      event.stopPropagation();
                      setEditingId(null);
                    }
                  }}
                  value={quote.comment}
                />
              ) : (
                <p className="mt-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{quote.comment}</p>
              ))}
          </div>
          <div className="flex shrink-0 flex-col items-start gap-1">
            {quote.comment !== undefined && (
              <Button
                aria-label={
                  editingId === quote.id ? "Done editing comment" : `Edit comment on ${quote.preview ?? quote.source}`
                }
                className="-mt-1 h-6 px-1.5"
                onClick={() => setEditingId((id) => (id === quote.id ? null : quote.id))}
                size="xs"
                type="button"
                variant="ghost"
              >
                {editingId === quote.id ? <CheckIcon /> : <PencilIcon />}
                {editingId === quote.id ? "Done" : "Edit"}
              </Button>
            )}
            <Button
              aria-label="Remove quote"
              className="-mt-1 h-6 px-1.5"
              onClick={() => onRemove(quote.id)}
              size="xs"
              type="button"
              variant="ghost"
            >
              <XIcon />
              Remove
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
