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

## Persistence (Stage 3)

### What is durable, and where

| Data                                           | Home                                         | Notes                                        |
| ---------------------------------------------- | -------------------------------------------- | -------------------------------------------- |
| Board title, timestamps, (future) owner        | `boards` table                               | Small rows; the dashboard lists only these   |
| Current saved document                         | `board_documents` (1:1, `ON DELETE CASCADE`) | `bytea` Yjs state + `format` + `revision`    |
| Board objects while editing                    | `BoardDoc` in the browser                    | In-memory working copy of the saved document |
| Selection, tool, viewport, cursors, undo stack | Browser only                                 | Never persisted; undo history is per session |

PostgreSQL is the durable copy. There is no second durable copy in Redux, Context or local
storage. Metadata and content are separate tables so listing boards never reads (or even
detoasts) document bytes.

**Snapshots are not part of Stage 3.** `board_documents` holds exactly one row per board: the
latest saved state. Version history will add a `board_snapshots` table referencing `boards(id)`
in a later migration; it is a different concept (many rows per board, immutable) and is kept out
so the "current document" path stays simple.

### Document format: `yjs-v1`

The stored and transported document is the Yjs **full-state update** from
`BoardDoc.encodeState()`, base64 in JSON and `bytea` in PostgreSQL. It is loaded with
`BoardDoc.applyUpdate` (origin `storage`, so it is neither an edit nor an undo step). Reasons:

- It is exactly what the future sync transport sends, so persistence and real-time sync share one
  representation. A later server can load the row into a `Y.Doc`, apply live updates, and write
  the merged state back without any conversion.
- No new serialisation API: it uses `encodeState` / `applyUpdate` that already exist and are tested.
- It preserves everything: all object types, ids, z-order and unknown future fields.

The server never trusts the bytes. On save and on load it applies them to a throw-away
`BoardDoc`, rejects anything that is not a valid Yjs update, contains an object failing the
shared zod schema, or exceeds 20,000 objects, and **stores its own re-encoding**, not the client's
bytes. A stored row with an unknown `format` or unreadable bytes yields `422 unsupported_document`
instead of crashing the editor. The `format` column lets a future format coexist with `yjs-v1`.

Trade-off: a full-state save re-sends the whole document and Yjs keeps tombstones for deleted
objects, so a board that has seen heavy churn is larger than its visible content. Incremental
updates and compaction belong to the sync/snapshot stages.

### REST contract

Defined once in `packages/shared/src/api.ts` (zod schemas + types) and used by the server for
validation and by the web client for response parsing. Path ids must match
`^[A-Za-z0-9_-]{8,64}$`. Board ids are 20 random hex characters. `PATCH` accepts exactly `{ title }`;
`owner_id` exists in the schema as groundwork for auth but no request can set it.

Pagination is **keyset** on `(updated_at DESC, id DESC)` with an opaque cursor, so it is stable
while boards are being edited and never skips or repeats rows. Timestamps round-trip as
microsecond ISO strings so ties and precision are handled exactly.

### Revisions and concurrency

`board_documents.revision` starts at 0 and increments on every successful save. A save is a
compare-and-set inside one transaction:

```sql
UPDATE board_documents SET state = $3, revision = revision + 1, ...
 WHERE board_id = $1 AND revision = $2   -- $2 = the client's baseRevision
```

Zero rows updated means either the board is gone (`404`) or someone saved first
(`409 revision_conflict` + `currentRevision`). The row is never silently overwritten. Tests run
concurrent saves from the same revision and assert exactly one wins.

Since Stage 4 the live realtime path is the normal write path and REST saves _merge_ instead of
replacing (below). The revision check described here still protects clients that use REST alone.

Originally this was **optimistic concurrency for a single editor, not collaboration**. Two tabs do not merge;
the loser is asked to "keep mine" (rebase onto the current revision and overwrite) or "load saved".
When Yjs sync arrives, the server will merge updates into the document itself and the revision
becomes a persistence checkpoint rather than a conflict detector.

### Readiness and failure behaviour

`/healthz` never touches the database. `/readyz` reports `database` (a `SELECT 1`) and
`migrations` (every shipped migration recorded) separately and returns `503` if either fails. When
PostgreSQL is unreachable the server stays up; board routes return `503 database_unavailable`,
and an unmigrated schema returns `503 database_not_migrated`, with no connection strings, SQL or
stack traces in the body. The pool is bounded (`DB_POOL_MAX`, default 10), has connect and
statement timeouts, handles idle-client errors, and is drained during graceful shutdown.

### Security posture of this stage

There is **no authentication**. The API is for trusted local development only: the server binds
to `127.0.0.1` by default and the README says not to expose it. Inside that limit: request bodies
and path parameters are schema-validated, unknown fields are rejected, bodies and documents are
size-limited, all SQL is parameterised, metadata updates are an explicit allow-list, and client
supplied owner identities are not accepted. The `owner_id` column and the repository interface
(`BoardRepository`) are where server-enforced permissions will attach later.

### Project kinds and future formats

The platform will grow beyond whiteboards (multi-slide presentations, multi-page designs,
templates, an asset library). Stage 3 prepares for that with two small, real columns rather than
speculative tables:

- `boards.kind` (`'whiteboard'` today, enforced by a `CHECK`) says which editor and document model a
  project uses. A "project" is the `boards` row: title, timestamps, kind, (future) owner. It
  never contains editor content.
- `board_documents.schema_version` versions the content schema of that kind, separately from
  `format` (the serialisation, `yjs-v1`). Existing Stage 2 boards were migrated to
  `whiteboard` / version 1 by migration `0002` and reopen unchanged (covered by a test that
  upgrades pre-0002 data).

The server refuses kinds or schema versions it does not know (`422 unsupported_document`) and the
client shows "can't be opened" rather than guessing.

**To add a new kind (for example `slides`)**, without touching whiteboards:

1. Define its content schema in `packages/shared` and its document class (like `BoardDoc`) in
   `packages/collaboration`. A presentation must be a real multi-slide model (an ordered list of
   slides, each with its own objects), not slides faked as regions of an infinite canvas.
2. Add a migration that widens the `boards_kind_check` constraint, and add the kind to
   `DOCUMENT_KINDS`.
3. Register a server-side codec for that kind (the equivalent of `documentCodec.ts`, selected by
   `kind`), and an editor route/component on the web side keyed by `board.kind`.
4. If a kind needs relational data of its own (slides indexed for thumbnails, uploaded assets,
   templates), add exactly those tables in the migration that introduces the feature, referencing
   `boards(id)`.

Deliberately **not** built yet: templates, asset library, thumbnails, comments, pages/slides and
sharing. Their natural homes are: templates as boards flagged in their own table that are copied
through the existing create-with-document path; assets as a table plus object storage referenced
from documents by id; thumbnails as a derived blob keyed by board and revision; comments and
presence as separate records or ephemeral awareness, never inside the document.

## Realtime collaboration (Stage 4)

### Moving parts

- `packages/shared/src/realtime.ts` — event names, limits, zod payload schemas (one contract for both ends).
- `packages/collaboration/src/collabClient.ts` — `CollabClient`: keeps a `BoardDoc` in sync over a socket; framework-free and tested with scripted sockets.
- `apps/server/src/realtime/` — `socket.ts` (Socket.IO handlers), `rooms.ts` (`RoomManager`: one in-memory `BoardDoc` per live board + persistence), `authz.ts` (`Authorizer`), `rateLimit.ts`.
- `apps/web` — `collab/` (context, hooks), `CollabBar` (status, avatars, share), `RemoteCursors` (DOM overlay).

### Three kinds of traffic

1. **Document updates** (`board:update`): Yjs deltas, validated, acknowledged, persisted.
2. **Presence** (`presence:*`): cursors and selections. Volatile and never stored. They never
   touch the `BoardDoc` and so can never become durable edits or undo steps.
3. **Control**: `board:persisted`, `board:persist-failed`, `board:deleted`, `board:meta` (rename).

### Join and reconnect: one code path

Every connect, first or after any failure, does the same thing: the client sends its Yjs _state
vector_; the server replies with everything the client lacks plus its own state vector; the client
sends everything the server lacks. Offline edits, unacknowledged edits and edits made while the
server was restarting are all just "what the server lacks", recomputed from state rather than
retried from a queue. Yjs updates are commutative and idempotent, so duplicates and reordering are
harmless. A lost acknowledgement (10 s timeout) is treated as a dead connection and triggers a rejoin.

### Concurrent merge

Objects are `Y.Map`s keyed by id, fields merge individually. Two people changing different fields
of one object both win; changing the same field is last-writer-wins by Yjs' deterministic rule
(identical on every replica). Delete-vs-edit resolves to deleted. Undo is a per-client
`Y.UndoManager` that tracks only that client's local edits, so A's undo never reverts B's work.

### What "Saved" means

The server assigns a `seq` to every applied change and an `epoch` to each live incarnation of a
room. An acknowledgement means "applied in server memory". The UI says **Saved** only after a
`board:persisted` notice whose `seq` covers the client's last acknowledged change, i.e. the row in
PostgreSQL contains it. States: _Saving…_ (sent, not durable), _Reconnecting · edits waiting_
(made while disconnected), _Server can't save yet · retrying_ (server has it, database failing).
A new epoch (server restart) resets the counters.

### Server persistence

`RoomManager` debounces writes (and caps the wait so continuous drawing still persists), runs one
write at a time, uses compare-and-set on `board_documents.revision`, and on conflict (a REST write
landed) merges the stored document into the live one and retries. Failures retry with backoff and
broadcast `persist-failed`. Rooms flush on last-leave and on graceful shutdown (`SIGINT`/`SIGTERM`).
Changes acknowledged but not yet written are lost only if the _server process is killed_; a client
that stays open re-sends them on reconnect because it never discards what the server has not
confirmed durable.

### REST vs live

While a board is live, `PUT /document` merges the incoming state into the room instead of replacing
the stored row, and renames/deletes are pushed to the room. Nothing can overwrite live work with a
stale document; the merge is the same Yjs merge.

### Untrusted input

Joins validate board id and payload sizes (update ≤ 1 MiB, state vector ≤ 64 KiB). Applied updates
are checked against the object schema: invalid objects are purged as CRDT deletions (which
propagate), and object count is capped. Token-bucket rate limits apply to updates, joins and
presence; repeated violations (5 strikes) disconnect the socket. Origins are allow-listed
(`ALLOWED_ORIGINS`). Rooms are keyed by board id and a socket belongs to one room, so there is no
path for one board's updates to reach another. Logs never include document content or URLs with secrets.

### Authorization (the honest part)

`LocalDevAuthorizer` assigns a server-generated participant id and role (`editor`) to every
connection. The client-supplied name is a sanitized display label only. There are **no accounts**:
knowing a board URL is sufficient to edit. The `Authorizer` interface is called on join and
re-checked on writes (viewer role is read-only, covered by tests), so real auth replaces one class.
This is not production-ready for untrusted networks.

### Known limits

Single process (no Redis adapter); full-state writes to PostgreSQL (not incremental); offline edits
are memory-only; no version history; selection is shown as outlines for objects that exist locally.

## Templates (Stage 5)

`apps/web/src/templates/`: `types.ts` (definition + categories), `catalog.ts` (the shipped list),
`designs.ts` (builders), `instantiate.ts`. A definition is a pure `build(doc)` function, never a
stored document. Creating a project runs it into a new `BoardDoc`, verifies the result (non-empty,
no invalid objects, otherwise `InvalidTemplateError` and nothing is saved), encodes `yjs-v1`, and
posts it with `POST /boards`. Each project therefore has fresh object ids and shares nothing with
the definition or other projects. Previews use the editor's own renderer on the built content. The
`version` field is recorded in code only; documents do not remember which template they came from.

## Dashboard search (Stage 5)

`GET /api/v1/boards?q=text` filters by title (`ILIKE`, parameterised, `%`/`_`/`\` escaped, 1-100
characters) and composes with keyset pagination. The web client debounces 250 ms. Search is
title-only; there is no content search.

## Align and distribute (Stage 5)

`canvas/align.ts` computes plain patch entries from geometry bounds; `EditorController.align` /
`distribute` apply them through `BoardDoc.updateMany`, so they sync, persist and undo exactly like
any move. Distribute keeps the outer two objects fixed and needs three or more.
