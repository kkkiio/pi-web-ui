import type { DilInlineCodeProps, DilLinkProps, DilTextNodeProps } from "@kkkiio/dil-react";
import { ArrowUpRightIcon, Loader2Icon } from "lucide-react";
import { Popover } from "radix-ui";
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  getFileLines,
  getLensResolutionView,
  openLensFile,
  rememberLensChoice,
  resolveLensPaths,
  subscribeLensResolutions,
} from "../../core/lens-client";
import {
  type FileLinesResult,
  type LensCandidate,
  type LensReference,
  lensDestination,
  lensNominations,
} from "../../core/lens-reference";
import { usePiWebUiStore } from "../../core/store";
import { LensCode } from "./lens-code";

let dismissActivePreview: (() => void) | undefined;

/** Enhance file references in prose after the answer finishes streaming. */
export function LensText({ value }: DilTextNodeProps) {
  return <LensReferences value={value} code={false} />;
}

/** Recognize paths and bare filenames in inline code. */
export function LensInlineCode({ code }: DilInlineCodeProps) {
  return <LensReferences value={code} code />;
}

/** Preview local Markdown destinations and preserve ordinary links. */
export function LensMarkdownLink({ url, children, fallback }: DilLinkProps) {
  const reference = lensDestination(url);
  return reference ? <LensLink reference={reference}>{children}</LensLink> : fallback;
}

function LensReferences({ value, code }: { value: string; code: boolean }) {
  const nominations = useMemo(() => lensNominations(value, code), [value, code]);
  const paths = useMemo(
    () => [...new Set(nominations.flatMap((nomination) => nomination.candidates.map((c) => c.reference.path)))],
    [nominations],
  );
  const resolutionView = useSyncExternalStore(subscribeLensResolutions, getLensResolutionView, getLensResolutionView);
  const connection = usePiWebUiStore((state) => state.connection);
  const winners = useMemo(
    () =>
      nominations.map((nomination) => {
        for (const candidate of nomination.candidates) {
          const resolution = resolutionView.get(candidate.reference.path);
          if (resolution === undefined) return null;
          if (resolution === "file" || resolution === "candidates") return candidate;
        }
        return null;
      }),
    [nominations, resolutionView],
  );
  useEffect(() => {
    if (connection === "connected" && paths.length) void resolveLensPaths(paths);
  }, [paths, connection]);

  if (!nominations.length) return value;
  const resolved = winners.filter((winner): winner is LensCandidate => winner !== null);
  if (!resolved.length) return value;
  return (
    <>
      {resolved.map((candidate, index) => (
        <Fragment key={candidate.from}>
          {value.slice(resolved[index - 1]?.to ?? 0, candidate.from)}
          <LensLink reference={candidate.reference}>{value.slice(candidate.from, candidate.to)}</LensLink>
        </Fragment>
      ))}
      {value.slice(resolved[resolved.length - 1].to)}
    </>
  );
}

function LensLink({ reference, children }: { reference: LensReference; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dismiss = useRef(() => setOpen(false)).current;

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (dismissActivePreview === dismiss) dismissActivePreview = undefined;
    },
    [dismiss],
  );

  const close = () => {
    clearTimeout(timer.current);
    dismiss();
    if (dismissActivePreview === dismiss) dismissActivePreview = undefined;
  };
  const show = () => {
    clearTimeout(timer.current);
    if (dismissActivePreview !== dismiss) dismissActivePreview?.();
    dismissActivePreview = dismiss;
    setOpen(true);
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <Popover.Anchor asChild>
        <button
          aria-expanded={open}
          aria-haspopup="dialog"
          className="inline cursor-pointer select-text whitespace-pre-wrap rounded-xs text-left [font:inherit] underline decoration-current/35 underline-offset-3 hover:decoration-current focus-visible:outline-2"
          onBlur={(event) => {
            if (event.relatedTarget instanceof Node && !content.current?.contains(event.relatedTarget)) close();
          }}
          onClick={(event) => {
            const selection = window.getSelection();
            if (
              event.detail > 0 &&
              selection &&
              !selection.isCollapsed &&
              selection.containsNode(event.currentTarget, true)
            )
              return;
            close();
            void openLensFile(reference);
          }}
          onFocus={(event) => {
            if (event.currentTarget.matches(":focus-visible")) show();
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && open) {
              event.stopPropagation();
              close();
            }
            if (event.key === "Tab" && !event.shiftKey && open) {
              const action = content.current?.querySelector<HTMLButtonElement>("button");
              if (action) {
                event.preventDefault();
                action.focus();
              }
            }
          }}
          onPointerEnter={(event) => {
            if (event.pointerType === "touch") return;
            clearTimeout(timer.current);
            timer.current = setTimeout(show, 250);
          }}
          onPointerLeave={() => {
            clearTimeout(timer.current);
            if (trigger.current?.matches(":focus-visible") || content.current?.contains(document.activeElement)) return;
            timer.current = setTimeout(close, 150);
          }}
          ref={trigger}
          role="link"
          type="button"
        >
          {children}
        </button>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          aria-label="File preview"
          align="start"
          className="z-60 w-[min(36rem,calc(100vw-1.5rem))] rounded-lg border bg-popover text-popover-foreground shadow-lg"
          collisionPadding={12}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            event.preventDefault();
            trigger.current?.focus();
            close();
          }}
          onFocusOutside={(event) => {
            if (event.target === trigger.current) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (event.target instanceof Node && trigger.current?.contains(event.target)) event.preventDefault();
          }}
          onPointerEnter={() => clearTimeout(timer.current)}
          onPointerLeave={() => {
            if (content.current?.contains(document.activeElement)) return;
            timer.current = setTimeout(close, 150);
          }}
          ref={content}
          sideOffset={5}
        >
          <LensPreview
            key={`${reference.path}:${reference.first}-${reference.last}`}
            reference={reference}
            onOpen={close}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function LensPreview({ reference, onOpen }: { reference: LensReference; onOpen: () => void }) {
  const [path, setPath] = useState(reference.path);
  const [state, setState] = useState<{ result?: FileLinesResult; error?: string }>({});
  const connection = usePiWebUiStore((snapshot) => snapshot.connection);
  const { first, last } = reference;

  useEffect(() => {
    if (connection !== "connected") return;
    let live = true;
    const start = Math.max(1, first - 3);
    const count = Math.min(100, last - start + 4);
    void getFileLines(path, { start, count, target: first }).then(
      (result) => {
        if (live) setState({ result });
      },
      (error) => {
        if (live) setState({ error: error instanceof Error ? error.message : "File cannot be read" });
      },
    );
    return () => {
      live = false;
    };
  }, [path, first, last, connection]);

  const { result } = state;
  const error = connection === "connected" ? state.error : "Not connected to Pi";
  if (result?.kind === "candidates") {
    return (
      <div
        className="flex max-h-64 flex-col items-start gap-1 overflow-auto p-2"
        aria-label="Matching files"
        role="group"
      >
        {result.candidates.map((candidate) => (
          <Button
            key={candidate.path}
            size="sm"
            variant="ghost"
            onClick={() => {
              rememberLensChoice(reference.path, candidate.path);
              setState({});
              setPath(candidate.path);
            }}
          >
            {candidate.label}
          </Button>
        ))}
      </div>
    );
  }
  return (
    <>
      <div className="flex items-center justify-between gap-1 border-b py-1 pr-1 pl-3">
        <span className="truncate font-mono text-muted-foreground text-xs" title={result?.label ?? reference.path}>
          {result?.label ?? reference.path}
        </span>
        {result && (
          <Button
            size="xs"
            variant="ghost"
            className="shrink-0"
            onClick={() => {
              onOpen();
              void openLensFile(reference, { knownPath: result.path });
            }}
          >
            Open file <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        )}
      </div>
      {error ? (
        <p className="p-3 text-destructive text-sm" role="status">
          {error}
        </p>
      ) : result ? (
        <LensCode key={result.version} page={result} preview reference={reference} />
      ) : (
        <div className="flex items-center gap-2 p-3 text-muted-foreground text-sm" role="status">
          <Loader2Icon className="size-4 animate-spin" aria-hidden="true" /> Loading file
        </div>
      )}
    </>
  );
}
