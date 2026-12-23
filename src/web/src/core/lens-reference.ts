export type LensReference = Readonly<{ path: string; first: number; last: number }>;
export type LensSpan = Readonly<{ from: number; to: number; reference: LensReference }>;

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

const fileName = /(?:\.[\p{L}][\p{L}\d_+-]*|(?:^|[\\/])(?:Dockerfile|Makefile|[jJ]ustfile|Gemfile|Procfile))$/u;
const range = /^(\d+)(?:[-–](\d+))?$/;
const locator = /:\d+(?:[-–]\d+)?(?:,\s*\d+(?:[-–]\d+)?)*/g;
const pathEnd = /[\p{L}\p{N}._+~/\\-]+$/u;
const scheme = /^[a-z][a-z\d+.-]*:/i;
const plainSegment = /^[\p{L}\p{N}._~+][\p{L}\p{N}._+~-]*$/u;
const spacedSegment = /^[\p{L}\p{N}._~+](?:[\p{L}\p{N}._+~ -]*[\p{L}\p{N}._+~-])?$/u;

function isPathShape(path: string, inlineCode: boolean): boolean {
  const spaced = /\s/.test(path);
  if (spaced && (!inlineCode || !/[\\/]/.test(path))) return false;
  const absolute = /^[\\/]/.test(path);
  const segments = path.split(/[\\/]/);
  if (absolute) segments.shift();
  if (!segments.length) return false;
  if (!spaced) return segments.every((part) => plainSegment.test(part));
  return segments.every((part, index) => (index === 0 && !absolute ? plainSegment : spacedSegment).test(part));
}

/**
 * Find file references in visible assistant text, retaining offsets for its original formatting.
 * Inline code also accepts a standalone path, including paths containing spaces.
 */
export function lensSpans(text: string, inlineCode = false): LensSpan[] {
  const spans: LensSpan[] = [];
  for (const match of text.matchAll(locator)) {
    const at = match.index;
    const before = text.slice(0, at);
    const explicit = inlineCode && at === text.indexOf(":") && !/[<>`]/.test(before);
    const path = explicit ? before.trimStart() : (before.match(pathEnd)?.[0] ?? "");
    const from = at - path.length;
    const boundary = before[from - 1];
    const next = text[at + match[0].length];
    if (
      !fileName.test(path) ||
      !isPathShape(path, inlineCode) ||
      path.startsWith("//") ||
      scheme.test(path) ||
      (!explicit && boundary && /[:/#?=&@]/.test(boundary)) ||
      (next && /[\p{L}\p{N}_\-–/]/u.test(next))
    )
      continue;

    for (const part of match[0].matchAll(/\d+(?:[-–]\d+)?/g)) {
      const parsed = part[0].match(range);
      const first = Number(parsed?.[1]);
      const last = Number(parsed?.[2] ?? first);
      if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first) continue;
      const position = at + part.index;
      spans.push({
        from: part.index === 1 ? from : position,
        to: position + part[0].length,
        reference: { path, first, last },
      });
    }
  }
  if (
    inlineCode &&
    !spans.length &&
    !/[:\n`<>]/.test(text) &&
    !text.trim().endsWith("/") &&
    fileName.test(text.trim()) &&
    isPathShape(text.trim(), true) &&
    !text.trim().startsWith("//")
  ) {
    spans.push({ from: 0, to: text.length, reference: { path: text.trim(), first: 1, last: 1 } });
  }
  return spans;
}

/**
 * Decode a local Markdown destination, with optional GitHub-style line anchors.
 * Web URLs and document fragments are left for the normal link renderer.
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
      if (fileUrl || fileName.test(path)) return { path, first: 1, last: 1 };
      const [span] = lensSpans(path, true);
      if (path.includes(":") && span?.from === 0 && span.to === path.length) return span.reference;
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
