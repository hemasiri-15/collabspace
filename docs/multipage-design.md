# Multi-page documents: design (not implemented)

Status: **design only.** Stage 5 did not change the document schema.

## Why not now

Pages touch the document schema, the realtime protocol's assumptions (one flat object map), the
editor's camera and history, templates and thumbnails. Doing that in the same stage as the
dashboard would have meant a fragile workaround. Existing boards must remain single-canvas
whiteboards and must never be reinterpreted.

## Proposed model (backward compatible)

- New `boards.kind = 'presentation'` (and later `'design'`); `whiteboard` is unchanged.
- `board_documents.schema_version = 2` for these kinds only. Version-1 documents keep loading as today.
- Same Yjs doc, one new root: `pages: Y.Array<Y.Map>` of `{ id, name, width, height }`, order = array order
  (concurrent reorders merge as Yjs array moves/replace; page ids never reused).
- Each object gains a required `pageId` for schema v2; `objects` stays one flat `Y.Map` so the realtime
  protocol, rate limits and validation are unchanged. Server validation additionally drops objects whose
  page does not exist (purge as CRDT delete, as today).
- Document-level metadata (title, kind) stays in `boards`; page size lives on the page.
- Templates declare `pages: [...]`; instantiation builds each page's objects with its `pageId`.

## Work remaining

Schema v2 + migration of nothing (new kind only), BoardDoc page API with undo, editor page strip,
per-page camera, presence carrying `pageId`, thumbnails per page, tests for page add/duplicate/
reorder/delete under concurrent edits.
