import type { FileLinesResult, LensReference } from "./lens-reference";
import { usePiWebUiStore } from "./store";

export type LensPanelTab = {
  id: `lens:${string}`;
  kind: "lens";
  title: string;
  reference: LensReference;
  revision: number;
  result?: FileLinesResult;
  error?: string;
};

const CACHE_MS = 5_000;
type CachedRequest = { filename: string; result: Promise<FileLinesResult>; expires: number };
const previews = new Map<string, CachedRequest>();
const files = new Map<string, CachedRequest>();
const choices = new Map<string, string>();
let revision = 0;

usePiWebUiStore.subscribe((next, previous) => {
  if (
    next.client !== previous.client ||
    next.viewStateScope !== previous.viewStateScope ||
    next.connection !== previous.connection
  ) {
    previews.clear();
    files.clear();
    choices.clear();
  }
});

/**
 * Load a Lens preview range or whole file through the live session.
 * Identical reads share in-flight and recent responses. Refresh reloads the file from Pi.
 */
export function getFileLines(
  path: string,
  read: { start: number; count: number; target?: number } | { whole: true },
  refresh = false,
): Promise<FileLinesResult> {
  const { connection, send } = usePiWebUiStore.getState();
  if (connection !== "connected") return Promise.reject(new Error("Not connected to Pi"));
  const filename = choices.get(path) ?? path;
  const requests = "whole" in read ? files : previews;
  if (refresh) {
    for (const cache of [previews, files]) {
      for (const [oldKey, entry] of cache) {
        if (entry.filename === filename) cache.delete(oldKey);
      }
    }
  }
  const key = "whole" in read ? filename : JSON.stringify([filename, read.start, read.count, read.target]);
  const cached = requests.get(key);
  if (cached && cached.expires > Date.now()) return cached.result;
  if (requests.size >= (requests === files ? 4 : 64)) requests.delete(requests.keys().next().value ?? "");
  const entry = {
    filename,
    expires: Infinity,
    result: send("get_file_lines", {
      path: filename,
      ...read,
    }) as Promise<FileLinesResult>,
  };
  requests.set(key, entry);
  void entry.result.then(
    () => {
      entry.expires = Date.now() + CACHE_MS;
    },
    () => {
      if (requests.get(key) === entry) requests.delete(key);
    },
  );
  return entry.result;
}

export function rememberLensChoice(path: string, absolutePath: string) {
  if (choices.size >= 64) choices.delete(choices.keys().next().value ?? "");
  choices.set(path, absolutePath);
}

/**
 * Open a file or a candidate picker in the right panel. Successful lookups share a tab
 * per real file, and an older request cannot reopen a closed tab or move the active tab.
 */
export async function openLensFile(
  reference: LensReference,
  options: { replace?: LensPanelTab; knownPath?: string; refresh?: boolean } = {},
) {
  const path = options.knownPath ?? choices.get(reference.path) ?? reference.path;
  const id: LensPanelTab["id"] = options.knownPath || path.startsWith("/") ? `lens:file:${path}` : `lens:query:${path}`;
  const title = reference.path.split("/").at(-1) || reference.path;
  const tab: LensPanelTab = { kind: "lens", id, title, revision: ++revision, reference };
  const store = usePiWebUiStore.getState();
  store.upsertRightPanelTab(tab, options.replace?.id);

  try {
    const result = await getFileLines(path, { whole: true }, options.refresh);
    const current = usePiWebUiStore.getState();
    if (!current.rightPanelTabs.includes(tab)) return;
    if (result.kind === "candidates") {
      current.upsertRightPanelTab({ ...tab, result }, id);
      return;
    }
    if (reference.first > Math.max(1, result.lines.length)) throw new Error("Line number is outside the file");
    const canonicalId = `lens:file:${result.path}` as const;
    const existing = current.rightPanelTabs.find((candidate) => candidate.id === canonicalId);
    if (existing?.kind === "lens" && existing.revision > tab.revision) {
      current.closeRightPanelTab(id);
      return;
    }
    current.upsertRightPanelTab(
      {
        ...tab,
        id: canonicalId,
        title: result.label.split("/").at(-1) ?? title,
        result,
        reference: { ...reference, path: result.path },
      },
      id,
    );
  } catch (error) {
    const current = usePiWebUiStore.getState();
    if (current.rightPanelTabs.includes(tab)) {
      current.upsertRightPanelTab(
        { ...tab, error: error instanceof Error ? error.message : "File cannot be read" },
        id,
      );
    }
  }
}
