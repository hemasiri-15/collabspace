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

## Canvas engine (`apps/web/src/canvas`, partly implemented)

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

Not yet implemented: hit testing, selection, resize handles, drawing tools, text editing, the
remote-cursor overlay, dirty-region rendering. Dirty-region rendering will only be added if
profiling in Stage 8 shows full-frame redraws are a bottleneck.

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
