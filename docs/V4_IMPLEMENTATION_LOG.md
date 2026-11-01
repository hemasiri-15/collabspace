# V4 implementation log

## Stage A: audit (done)

Copied V3.1 to an isolated working copy, recorded the baseline, wrote `V4_FEATURE_AUDIT.md`.

## Stage C slice: collaborative workspace (done, verified)

- New `workspace` kind and `projectRef` object; migration 0005; validator rule.
- Card renderer, preview cache and loader, project picker, "Add project" tool, open on double-click,
  Linked project actions in Properties, free-spot placement so new cards never stack invisibly.
- Properties no longer offers stroke controls for cards.
- Exhaustive switches updated for the new object type (geometry, hit-testing, transforms, export, layers, AI summaries).
- Expectations changed on purpose: migration lists gained `0005`; the registry test lists four kinds;
  AI panel kind type narrowed so workspaces use whiteboard rules.

Verified: unit and integration tests (shared 62, collaboration 61, server 261, web 549) and a real two-session browser run:
the second session saw the first one's cursor, the card moved for both, a reload kept the position, and a
double-click opened the referenced project. Console errors: none.

## Not started

Stages B (beyond what exists), D, E, F (live model calls), G, H, I, J. See `V4_FEATURE_AUDIT.md`.

## Final check (work-v4)

typecheck, lint and format clean. Tests: shared 62, collaboration 61, server 261, web 549, all passing.
