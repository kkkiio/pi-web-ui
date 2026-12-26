import { type FileLinesResult, type LensReference, lensNominations } from "./lens-reference";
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
const STREAM_DEBOUNCE = 400;
const QUEUE_FLUSH = 50;
const MAX_PATH = 4_096;
const MAX_NOMINEES = 512;
const MAX_BATCH_PATHS = 256;
type CachedRequest = { filename: string; result: Promise<FileLinesResult>; expires: number };
const previews = new Map<string, CachedRequest>();
const files = new Map<string, CachedRequest>();
const choices = new Map<string, string>();
let revision = 0;

export type LensResolution = "file" | "candidates" | "missing";
type PendingPaths = { resolve: () => void; promise: Promise<void> };
const resolutions = new Map<string, { value: LensResolution; expires: number }>();
const pendingPaths = new Map<string, PendingPaths>();
const resolutionQueue = new Set<string>();
const pathRevisions = new Map<string, number>();
const resolutionListeners = new Set<() => void>();
let queueTimer: ReturnType<typeof setTimeout> | undefined;
let nominees = new Set<string>();
let nomineeTimer: ReturnType<typeof setTimeout> | undefined;
let resolutionGeneration = 0;
let refreshQueued = false;

export function subscribeLensResolutions(listener: () => void): () => void {
  resolutionListeners.add(listener);
  return () => resolutionListeners.delete(listener);
}

let resolutionView: ReadonlyMap<string, LensResolution> = new Map();

export function getLensResolutionView(): ReadonlyMap<string, LensResolution> {
  return resolutionView;
}

/**
 * Ask Pi which of the nominated paths point at real files.
 * Requests coalesce into batches, share in-flight promises, and recent answers are reused.
 * Paths that Pi cannot resolve settle as "missing" once the batch returns.
 */
/**
 * Ask Pi which of the nominated paths point at real files.
 * Requests coalesce into batches, share in-flight promises, and recent answers are reused.
 * Paths Pi cannot answer for stay unresolved so a later interaction retries them.
 * A refresh call drops remembered answers and in-flight merges for its paths, so the
 * server also rebuilds its Git file index; use it when a reply just finished streaming.
 */
export function resolveLensPaths(paths: ReadonlyArray<string>, options: { refresh?: boolean } = {}): Promise<void> {
  const now = Date.now();
  const promises: Promise<void>[] = [];
  if (options.refresh) settlePending(paths);
  for (const candidate of paths) {
    if (!candidate || candidate.length > MAX_PATH) continue;
    const cached = resolutions.get(candidate);
    if (cached && cached.expires > now) continue;
    const pending = pendingPaths.get(candidate);
    if (pending) {
      promises.push(pending.promise);
      continue;
    }
    let settle: () => void = () => {};
    const promise = new Promise<void>((resolve) => {
      settle = resolve;
    });
    if (pathRevisions.size >= 2048) pathRevisions.delete(pathRevisions.keys().next().value ?? "");
    pathRevisions.set(candidate, (pathRevisions.get(candidate) ?? 0) + 1);
    pendingPaths.set(candidate, { resolve: settle, promise });
    resolutionQueue.add(candidate);
    promises.push(promise);
  }
  if (options.refresh) refreshQueued = true;
  if (resolutionQueue.size) scheduleResolutionFlush();
  return Promise.all(promises).then(() => undefined);
}

function scheduleResolutionFlush() {
  if (queueTimer !== undefined) return;
  queueTimer = setTimeout(() => {
    queueTimer = undefined;
    void flushResolutionQueue();
  }, QUEUE_FLUSH);
}

function settlePending(candidates: Iterable<string>) {
  for (const candidate of candidates) {
    const pending = pendingPaths.get(candidate);
    if (pending) {
      pendingPaths.delete(candidate);
      pending.resolve();
    }
  }
}

async function flushResolutionQueue() {
  const batch: string[] = [];
  for (const candidate of resolutionQueue) {
    if (batch.length >= MAX_BATCH_PATHS) break;
    batch.push(candidate);
  }
  for (const candidate of batch) resolutionQueue.delete(candidate);
  const { connection, send } = usePiWebUiStore.getState();
  if (connection !== "connected") {
    settlePending([...batch, ...resolutionQueue]);
    resolutionQueue.clear();
    return;
  }
  const generation = resolutionGeneration;
  const refresh = refreshQueued;
  refreshQueued = false;
  try {
    const result = (await send("resolve_file_paths", { paths: batch, refresh })) as Record<string, { kind?: unknown }>;
    if (generation !== resolutionGeneration) {
      for (const candidate of batch) resolutionQueue.add(candidate);
    } else {
      for (const candidate of batch) {
        const kind = result[candidate]?.kind;
        const value: LensResolution = kind === "file" || kind === "candidates" ? kind : "missing";
        resolutions.set(candidate, { value, expires: Date.now() + CACHE_MS });
      }
      resolutionView = new Map([...resolutions].map(([candidate, entry]) => [candidate, entry.value]));
      for (const listener of resolutionListeners) listener();
    }
  } catch {
  } finally {
    settlePending(batch);
    if (resolutionQueue.size) scheduleResolutionFlush();
  }
}

function collectNominees(text: string): string[] {
  const paths = new Set<string>();
  for (const nomination of lensNominations(text, true)) {
    for (const candidate of nomination.candidates) {
      paths.add(candidate.reference.path);
      if (paths.size >= MAX_NOMINEES) return [...paths];
    }
  }
  return [...paths];
}

usePiWebUiStore.subscribe((next, previous) => {
  if (
    next.client !== previous.client ||
    next.viewStateScope !== previous.viewStateScope ||
    next.connection !== previous.connection
  ) {
    previews.clear();
    files.clear();
    choices.clear();
    resolutions.clear();
    resolutionGeneration += 1;
    settlePending([...resolutionQueue, ...pendingPaths.keys()]);
    resolutionQueue.clear();
    nominees = new Set();
  }
  if (next.streamingMessage?.text !== previous.streamingMessage?.text && next.streamingMessage?.text) {
    const text = next.streamingMessage.text;
    if (nomineeTimer !== undefined) clearTimeout(nomineeTimer);
    nomineeTimer = setTimeout(() => {
      nomineeTimer = undefined;
      if (usePiWebUiStore.getState().streamingMessage === null) return;
      nominees = new Set(collectNominees(text));
      void resolveLensPaths([...nominees]).catch(() => {});
    }, STREAM_DEBOUNCE);
  }
  if (previous.streamingMessage && !next.streamingMessage) {
    if (nomineeTimer !== undefined) {
      clearTimeout(nomineeTimer);
      nomineeTimer = undefined;
    }
    const staleMissing = [...resolutions]
      .filter(([, entry]) => entry.value === "missing")
      .map(([candidate]) => candidate);
    const paths = [...new Set([...nominees, ...staleMissing])];
    nominees = new Set();
    for (const candidate of paths) resolutions.delete(candidate);
    if (paths.length) void resolveLensPaths(paths, { refresh: true }).catch(() => {});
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
