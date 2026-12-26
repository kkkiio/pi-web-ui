export type LensReference = Readonly<{ path: string; first: number; last: number }>;
export type LensCandidate = Readonly<{ reference: LensReference; from: number; to: number }>;
export type LensNomination = Readonly<{ candidates: ReadonlyArray<LensCandidate> }>;

export type FileLinesPage = Readonly<{
  kind: "file";
  path: string;
  label: string;
  start: number;
  lines: string[];
  version: string;
  eof: boolean;
}>;

export type FileLinesResult =
  | FileLinesPage
  | Readonly<{ kind: "candidates"; candidates: { path: string; label: string }[] }>;

const MAX_VARIANTS = 8;
const range = /^(\d+)(?:[-–](\d+))?$/;
const locator = /:\d+(?:[-–]\d+)?(?:,\s*\d+(?:[-–]\d+)?)*/g;
const pathEnd = /[\p{L}\p{N}._+~/\\-]+$/u;
const scheme = /^[a-z][a-z\d+.-]*:/i;

/**
 * Nominate file mentions in a text node as candidate spans ordered longest first.
 * Inline code accepts whole-span candidates whose leading words are dropped one by one,
 * so command output such as `git diff docs/my notes.md` still nominates its path portion.
 * Nominations are not citations yet: the server decides whether a path exists.
 */
export function lensNominations(text: string, inlineCode = false): LensNomination[] {
  const nominations: LensNomination[] = [];
  for (const match of text.matchAll(locator)) {
    const at = match.index;
    const before = text.slice(0, at);
    const explicit = inlineCode && at === text.indexOf(":") && !/[<>`]/.test(before);
    const positions: Array<{ from: number; to: number }> = [];
    if (explicit) {
      const lead = before.length - before.trimStart().length;
      const trail = before.length - before.trimEnd().length;
      positions.push(...variantPositions(text, lead, at - trail));
    } else {
      const path = before.match(pathEnd)?.[0] ?? "";
      const from = at - path.length;
      const boundary = before[from - 1];
      if (!path || path.startsWith("//") || scheme.test(path)) continue;
      if (boundary && /[:/#?=&@]/.test(boundary)) continue;
      positions.push({ from, to: at });
    }
    const next = text[at + match[0].length];
    if (next && /[\p{L}\p{N}_\-–/]/u.test(next)) continue;
    if (!positions.length) continue;

    for (const part of match[0].matchAll(/\d+(?:[-–]\d+)?/g)) {
      const parsed = part[0].match(range);
      const first = Number(parsed?.[1]);
      const last = Number(parsed?.[2] ?? first);
      if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first) continue;
      const position = at + part.index;
      const whole = part.index === 1;
      nominations.push({
        candidates: positions.map((span) => ({
          reference: { path: text.slice(span.from, span.to), first, last },
          from: whole ? span.from : position,
          to: position + part[0].length,
        })),
      });
    }
  }
  if (inlineCode && !nominations.length && !/[:\n`<>]/.test(text)) {
    const trimmed = text.trim();
    const lead = text.length - text.trimStart().length;
    const trail = text.length - text.trimEnd().length;
    if (trimmed && !trimmed.endsWith("/") && !trimmed.startsWith("//") && !scheme.test(trimmed)) {
      const positions = variantPositions(text, lead, text.length - trail);
      nominations.push({
        candidates: positions.map((span) => ({
          reference: { path: text.slice(span.from, span.to), first: 1, last: 1 },
          from: span.from,
          to: span.to,
        })),
      });
    }
  }
  return nominations;
}

function variantPositions(text: string, from: number, to: number): Array<{ from: number; to: number }> {
  const positions = [{ from, to }];
  let cuts = 0;
  for (let index = from; index < to && cuts < MAX_VARIANTS; index++) {
    if (text[index] !== " ") continue;
    if (index + 1 < to) positions.push({ from: index + 1, to });
    cuts += 1;
  }
  return positions;
}

/**
 * Decode a local Markdown destination, with optional GitHub-style line anchors.
 * Web URLs and document fragments are left for the normal link renderer.
 * Destinations are author-explicit and are not gated on file existence.
 */
export function lensDestination(destination: string): LensReference | undefined {
  const value = destination.trim();
  const fileUrl = /^file:\/\//i.test(value);
  if (!value || value.startsWith("//") || (scheme.test(value) && !fileUrl)) return;
  try {
    const uri = new URL(value, "file:///");
    if (uri.protocol !== "file:" || uri.host || uri.search) return;
    const rawPath = fileUrl ? uri.pathname : value.split("#", 1)[0];
    const path = decodeURIComponent(rawPath);
    if (!path || path.endsWith("/")) return;
    if (!uri.hash) {
      if (fileUrl || !path.includes(":")) return { path, first: 1, last: 1 };
      const [nomination] = lensNominations(path, true);
      const base = nomination?.candidates[0];
      if (base && base.from === 0 && base.to === path.length) return base.reference;
      return;
    }
    const numbers = uri.hash.match(/^#L(\d+)(?:[-–]L?(\d+))?$/i);
    if (!numbers) return;
    const first = Number(numbers[1]);
    const last = Number(numbers[2] ?? first);
    if (Number.isSafeInteger(first) && Number.isSafeInteger(last) && first > 0 && last >= first)
      return { path, first, last };
  } catch {
    return;
  }
}
