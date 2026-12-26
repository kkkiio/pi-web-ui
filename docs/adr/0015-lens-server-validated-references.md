# ADR 0015: Lens references validated by the Pi session

Date: 2026-12-27

## Status

Accepted

## Context

Lens decides which spans of assistant text become clickable file references. Historically this was a client-side heuristic: a regex decided whether a span "looks like" a file path. That heuristic misfired in both directions. Code identifiers that merely resemble paths (`a.b`, `obj.field:1`, `user.name:42`, `e.g`) became links, and shape rules added to suppress git-output noise (`M .gitignore`, `?? docs/…`, `git diff docs/my notes.md`) also suppressed the real paths inside that output. Each fix tuned the regex; the root cause was asking a regex a question only the filesystem can answer.

Around the same time the product semantics settled: an underline means "a real file is mentioned here, inspect it whenever you like", not "the assistant is citing a code position". Under that semantics the correct question is existence, not shape.

## Decision

Lens detection is split into two layers with one job each:

1. **The browser nominates.** `lensNominations` extracts path-shaped spans, rejects URLs (`file://`-only scheme, `//` prefixes), and generates space-suffix variants for inline code so a whole command is never taken as one path while its path portion is still nominated. It applies no extension or shape whitelist.
2. **The Pi session adjudicates.** A new `resolve_file_paths` WebSocket request resolves a batch of nominated paths against the Git session (tracked and unignored index for bare names, working tree for relative paths, realpath for absolute ones). Only paths that resolve to real files become links; the longest existing variant wins.

We will not reintroduce client-side heuristics (extension whitelists, word-shape rules) for precision. If new false positives appear, the fix belongs in nomination or resolution, not in a whitelist.

Missing paths render as plain text; the "File not found" status is retired. Only line numbers outside an existing file, and files too large to open, keep a status.

Validation is decoupled from rendering. While a reply streams, a 400 ms debounce nominates and resolves uncached paths (streamed text is append-only, so each citation resolves once). When the message completes, nominees are re-resolved with the cache invalidated, so files created later in the same turn still link immediately. Links themselves render only on completed replies, which is a product choice, not a performance constraint.

Explicit Markdown destinations (`[x](./src/parser.ts#L42)`) stay permissive: they are author-intentional and are not gated on existence.

## Consequences

- Identifier-style false positives disappear entirely without maintaining a whitelist; recall improves (extensionless and unusual-suffix files link whenever they exist).
- Links appear after a WebSocket round trip, hidden during streaming; the debounce pre-warm makes them appear at completion with no visible delay.
- The extension owns a request with filesystem access, so it must keep using `latestCtx` and the session cwd like `get_file_lines` does.
- E2E expectations from the old shape rules are inverted: git output and commands link their mentioned files, extensionless existing files link, missing files stay plain.
