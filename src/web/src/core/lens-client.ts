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
const requests = new Map<string, { filename: string; result: Promise<FileLinesResult>; expires: number }>();
const choices = new Map<string, string>();
let revision = 0;

usePiWebUiStore.subscribe((next, previous) => {
  if (
    next.client !== previous.client ||
    next.viewStateScope !== previous.viewStateScope ||
    next.connection !== previous.connection
  ) {
    requests.clear();
    choices.clear();
  }
});

/**
 * Load a Lens page through the live session, sharing identical in-flight and recent reads.
 * Refresh reloads the page from Pi. Unavailable files reject with a displayable message.
 */
export function getFileLines(
  path: string,
  start: number,
  count: number,
  options: { target?: number; refresh?: boolean } = {},
): Promise<FileLinesResult> {
  const { connection, send } = usePiWebUiStore.getState();
  if (connection !== "connected") return Promise.reject(new Error("Not connected to Pi"));
  const filename = choices.get(path) ?? path;
  if (options.refresh) {
    for (const [oldKey, entry] of requests) {
      if (entry.filename === filename) requests.delete(oldKey);
    }
  }
  const key = JSON.stringify([filename, start, count, options.target]);
  const cached = requests.get(key);
  if (!options.refresh && cached && cached.expires > Date.now()) return cached.result;
  if (requests.size >= 64) requests.delete(requests.keys().next().value ?? "");
  const entry = {
    filename,
    expires: Infinity,
    result: send("get_file_lines", {
      path: filename,
      start,
      count,
      target: options.target,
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

  const start = Math.max(1, reference.first - 3);
  try {
    const result = await getFileLines(path, start, 100, { target: reference.first, refresh: options.refresh });
    const current = usePiWebUiStore.getState();
    if (!current.rightPanelTabs.includes(tab)) return;
    if (result.kind === "candidates") {
      current.upsertRightPanelTab({ ...tab, result }, id);
      return;
    }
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
