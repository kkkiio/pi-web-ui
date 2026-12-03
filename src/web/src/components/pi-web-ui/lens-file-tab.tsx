import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type LensPanelTab, openLensFile, rememberLensChoice } from "../../core/lens-client";
import { LensCode } from "./lens-code";

export default function LensFileTab({ tab }: { tab: LensPanelTab }) {
  const { result } = tab;
  if (tab.error) {
    return (
      <div className="space-y-2 p-3">
        <p className="text-destructive text-sm" role="status">
          {tab.error}
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void openLensFile(tab.reference, { replace: tab, refresh: true })}
        >
          Try again
        </Button>
      </div>
    );
  }
  if (!result) {
    return (
      <div className="flex items-center gap-2 p-3 text-muted-foreground text-sm" role="status">
        <Loader2Icon className="size-4 animate-spin" aria-hidden="true" /> Loading file
      </div>
    );
  }
  if (result.kind === "candidates") {
    return (
      <div
        className="flex max-h-full flex-col items-start gap-1 overflow-auto p-3"
        aria-label="Matching files"
        role="group"
      >
        {result.candidates.map((candidate) => (
          <Button
            key={candidate.path}
            size="sm"
            variant="ghost"
            onClick={() => {
              rememberLensChoice(tab.reference.path, candidate.path);
              void openLensFile(tab.reference, { replace: tab, knownPath: candidate.path });
            }}
          >
            {candidate.label}
          </Button>
        ))}
      </div>
    );
  }
  return (
    <section aria-label={result.label} className="flex h-full min-w-0 flex-col">
      <div
        className="shrink-0 truncate border-b px-3 py-2 font-mono text-muted-foreground text-xs"
        title={result.label}
      >
        {result.label}
      </div>
      <LensCode key={tab.revision} page={result} reference={tab.reference} />
    </section>
  );
}
