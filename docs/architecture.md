# Architecture

This document describes what exists now and the decisions that constrain what comes next.
Sections marked **Planned** are design intent, not implemented behaviour.

## Principles

1. **The board is structured data, not an image.** Each object is a flat record with a stable id.
   Moves send small updates; export, undo and history all operate on objects.
2. **One owner per category of state.** No state is mirrored between Redux, Context and
   component state.
3. **No custom CRDT.** Yjs merges concurrent edits. The transport only moves opaque updates.
4. **Never trust the client.** Identity and permissions come from the server session. Payloads
   are validated and size-limited. (Planned for the networking stages.)

## Board document (`packages/collaboration`, implemented)

`BoardDoc` wraps a `Y.Doc` containing `objects: Y.Map<id, Y.Map<field, value>>`.

- **Per-field registers.** Each object field is its own Yjs register, so one user moving a shape
  while another recolours it keeps both changes. Two users editing the _same_ field converge on
  the same winner on every replica.
- **Single writer.** `BoardDoc` is the only code that mutates objects. UI and keyboard handlers
  call its methods. The future transport only calls `applyUpdate` and listens to `onUpdate`.
- **Validation at the boundary.** Reads go through the shared zod schema. Malformed remote data
  is excluded from the cache (and listed in `invalidIds`) so it can never reach the renderer.
- **Per-client undo.** A `Y.UndoManager` tracks only the `local-edit` transaction origin, so undo
  never reverts a collaborator's changes. Gestures (a drag writing every frame) collapse into one
  undo step via `beginGesture` / `endGesture`.
- **Idempotent updates.** Re-applying a Yjs update is harmless, which is what makes duplicate or
  retried delivery safe.

## Canvas engine (`apps/web/src/canvas`, implemented for single-user editing)

| Module             | Role                                                                           |
| ------------------ | ------------------------------------------------------------------------------ |
| `viewport.ts`      | Pure camera maths: screen↔world, pan, zoom-at-point, fit with insets           |
| `geometry.ts`      | Object bounds (cached per object identity), intersection, union                |
| `text.ts`          | Shared font settings, measuring, word wrap                                     |
| `renderer.ts`      | One full-frame draw: grid, culling, all object types                           |
| `viewportStore.ts` | Camera held outside React; `useZoom` exposes only the zoom to UI               |
| `useCanvas.ts`     | Binds canvas, document and camera: rAF-on-demand, pointer/wheel/pinch, cleanup |

Rendering rules:

- Screen coordinates are CSS pixels; device-pixel scaling is applied once in the renderer.
- A frame is requested only when the document or camera changes, and at most one rAF is pending.
- Objects outside the viewport are skipped using cached bounds. Text below ~3 px is skipped.
- Pointer moves update the camera store and refs; React does not re-render per pointer event.
- The grid dot spacing steps by powers of 5 so it never becomes visually dense.

### Editing model

`EditorController` turns pointer and key input into document changes with these rules:

- **Nothing is written during a gesture.** Drags, resizes, and new shapes are held as a transient
  _preview_ (`overrides` and `extra` in `getRenderState()`) that the renderer draws in place of,
  or on top of, the stored objects.
- **One gesture = one transaction.** Pointer-up commits with a single `updateMany` or `add`, so
  every gesture is exactly one undo step, Escape cancels with no trace in history, and (later)
  collaborators will never receive half-finished drags.
- **Text lives outside the document while you type.** A native `<textarea>` overlay edits a string
  held by the controller; blur or Ctrl/Cmd+Enter writes it once. New text/sticky objects exist
  only as a pending draft until committed, and empty new text is discarded without touching
  history.
- **Handle grabs keep their offset.** The pointer's offset from the handle's true position is
  remembered, so edges never jump when a handle is grabbed off-centre.
- **The click that ends a text edit only ends the edit** (it does not start another action), because
  committing requests a tool change that React applies one render later.
- **`auto` colour.** Default strokes and text use the special value `auto`, resolved per theme at
  draw/export time, so new objects stay legible in both themes.
- Selection is local and ephemeral. It is pruned whenever objects disappear (delete, undo, and
  later remote deletes).

Not yet implemented: the remote-cursor overlay and dirty-region rendering. Dirty-region
rendering will only be added if profiling in Stage 7 shows full-frame redraws are a bottleneck.

## Export (`apps/web/src/board/exporters.ts`)

- **JSON:** `{ format: "collabspace-board", version: 1, title, exportedAt, objects[] }`, with the
  objects exactly as stored. Every exported object passes the shared schema (tested against the
  sample boards). There is no importer yet.
- **SVG:** standalone, real `<text>` elements, theme-resolved colours, same smoothing as the canvas
  for freehand. Every dynamic value (text, ids, colours) is XML-escaped and illegal control
  characters are stripped; tests parse the output as XML and check a hostile payload cannot inject
  markup.

## Frontend state

- **Redux Toolkit** (`state/`): editor UI configuration (active tool, dialogs). Board content is
  deliberately absent.
- **Context** (`theme/`): theme. Persisted in `localStorage` with try/catch, since storage can be
  unavailable.
- **Lifted state:** the editor component owns the document and camera and passes them down.
- **Known limitation:** the canvas element exposes an `aria-label` but is not yet keyboard
  operable for editing. Keyboard editing arrives with the selection stage.

## Server (`apps/server`, minimal)

- Environment validated with zod at startup (fails fast with readable messages).
- Structured JSON logs (pino) with credential headers redacted.
- `/healthz` (liveness) and `/readyz` (readiness; reports each registered dependency, 503 if any
  is down). PostgreSQL registers here in Stage 2.
- Request bodies limited to 256 kB; errors return a generic JSON body and log details server-side.
- Graceful shutdown on SIGINT/SIGTERM with a 10 s forced-exit backstop.

## Planned: synchronization and persistence

**Planned, not implemented.** Intended design, to be refined and documented as it is built:

- Socket.IO rooms per board. The server validates the session and the user's board role before a
  socket may join, and re-checks on every write.
- Yjs sync handshake: client sends its state vector, server replies with the missing update;
  afterwards updates flow both ways. Updates carry no user ids; the server attributes them to the
  authenticated socket.
- Cursor and presence use Yjs awareness semantics, throttled independently from document updates
  and never persisted.
- Persistence: append incremental Yjs updates to PostgreSQL and periodically compact into a
  snapshot. A client is only told a change is "saved" after the write has committed.
- Version history: immutable snapshot rows. Restoring writes a _new_ state on top of history, so
  restoration is itself recoverable.
- Redis comes only after single-instance correctness is proven.
