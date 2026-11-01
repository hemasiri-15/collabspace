# V4 architecture: the workspace

## Decision: a workspace is a project kind made of references

A `workspace` is one more project kind (`DOCUMENT_KINDS`), stored as the same Yjs document as everything
else. Its distinctive object is `projectRef`: `{ boardId, x, y, width, height, title, projectKind }`.

Why this shape:

- **No second engine.** Selection, resize, z-order, duplicate, delete, undo, per-field merge, presence,
  autosave and export already work on any object. A card inherits all of it.
- **No embedded documents.** A card holds an id, not the project. Moving a card sends a few bytes, and a
  50 MB project cannot bloat the workspace.
- **Additive.** Migration `0005` widens one CHECK constraint, like `0003`. No row changes; old code never
  sees a workspace.

## What a card shows: a linked preview (not an editable embed)

Three options were possible: an editable live reference, a linked preview, or a snapshot. V4 implements
the **linked preview**: a read-only render of the referenced project's last saved state, drawn with the
same renderer as the editor into an offscreen canvas (`board/projectPreviewLoader.ts`). It refreshes when
first drawn, when older than 30 s and drawn again, and on "Refresh preview". It is not a live stream of the
other project's edits, and it is not editable in place; "Open project" (or double-click) opens the real
editor. Designs show their page, decks their first slide, whiteboards their content with a margin, and
nested workspaces show nothing (cards are stripped), so a workspace can never recurse into itself.

If the referenced project is deleted or unreadable the card says so and keeps its frame.

## Validation and safety

- `projectRef.boardId` must match the board-id pattern, so it cannot carry a path. A client that writes raw
  Yjs bytes with a bad id is rejected with 422 (`api.test.ts`).
- `validateDocumentModel` rejects `projectRef` objects on any kind other than `workspace`.
- Previews are fetched through the normal boards API, so whatever the API allows (today: everything,
  because there is no sign-in) is what a workspace can show. When real authorisation lands, a card whose
  project the viewer cannot read must render as "unavailable"; the loader already treats a failed read
  that way.
- Exports (PNG of the workspace, SVG) draw the card frame and title; the live preview is screen-only.

## Files

- Model: `packages/shared/src/objects.ts`, `api.ts`; validator `packages/collaboration/src/documentModel.ts`.
- Server: `apps/server/migrations/0005_workspace_kind.sql`.
- Web: `canvas/projectPreviews.ts` (cache and notifications), `canvas/projectCard.ts` (drawing),
  `board/projectPreviewLoader.ts`, `board/workspacePlacement.ts`, `components/ProjectPicker.tsx`, plus
  small additions to the controller, Inspector, ToolRail, registry and Dashboard.

## What the next stages should build on

1. **Raster layers (drawing studio).** Do not add pixels to the object map. Store stroke lists per layer
   (replayable, mergeable) and cache a bitmap per layer on the client; compress or tile only if size
   demands it. Needs a design review before code.
2. **Object model gaps** that block the Design Studio: rotation, groups, lock/visibility. Each is an
   optional field, so old documents stay valid.
3. **Games** must live in a separate server module with its own room state; never in the Yjs document.
4. **Progress and permissions** need real sign-in first.
