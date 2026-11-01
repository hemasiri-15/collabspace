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

## Themes and palettes

Two independent preferences, both per browser (`localStorage`), neither stored in the board:

- **Theme** (`collabspace.theme`: `dark` | `light`). **Dark is the default.** `prefers-color-scheme`
  is deliberately not consulted: the product is dark-first, and `index.html` ships
  `data-theme="dark"` plus a synchronous pre-paint script that applies a saved choice, so what is
  painted first is what React keeps (no flash). Only an explicit choice is saved; merely opening the
  app writes nothing, so "never chose" stays distinguishable from "chose dark". The chrome uses
  semantic CSS tokens (`--bg`, `--surface`, `--text`, `--muted`, `--accent`, `--control-border`, …);
  the canvas background and the `auto` ink come from `canvas/palette.ts`.
- **Palette** (`collabspace.palette`): Classic, Lavender, Powder blue, Blush pink, Mint, Peach, Warm
  neutral (`theme/palettes.ts`). Each tone pairs a pastel with a mid-tone outline.

**Rule for palettes and existing objects.** The active palette decides only (1) the colours of
objects created _after_ it is chosen: shapes get the first tone's pastel fill and outline, lines and
pen strokes the outline, sticky notes the pastel; text stays `auto` in every palette; and (2) which
swatches the inspector offers. It never rewrites an existing object, and switching light/dark never
changes a stored colour. Only the theme-relative value `auto` resolves differently per theme, which
is its purpose. Because colours live in the shared document, collaborators using different palettes
see the same board. The Classic palette reproduces the original defaults exactly.

**Contrast, checked by tests** (`theme/palettes.test.ts`): every palette outline is at least 3:1
against both canvas backgrounds; sticky-note text is at least 7:1 on every pastel; UI text tokens
are at least 4.5:1 in both themes; input and swatch outlines (`--control-border`) are at least 3:1.
`prefers-reduced-motion` disables transitions and animations. Known limitation: stored colours are
whatever the user picked, so a custom colour can still be low contrast; and with the pastel palettes
an existing object's colour is not shown as selected in the swatch row (it is not in that row).

## Frontend state

- **Redux Toolkit** (`state/`): editor UI configuration (active tool, dialogs). Board content is
  deliberately absent.
- **Context** (`theme/`): UI theme and canvas palette (below). Persisted in `localStorage` with
  try/catch, since storage can be unavailable.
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

`CollabClient.start()` opens the socket on the next tick rather than synchronously, and `stop()`
cancels that pending connect (and skips `disconnect()` if it never ran). React StrictMode in
development mounts, cleans up and remounts in one synchronous pass; connecting immediately would
open a WebSocket and then abort it while still CONNECTING, which browsers log as "WebSocket is
closed before the connection is established". Transports, reconnection and the join protocol are
unchanged.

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

## Templates and Creative Home (Stage 7)

**Schema** (`packages/shared/src/templates.ts`, zod, `schemaVersion: 1`): id (slug), content version,
title, description, category, tags, optional page (width/height/label), theme (background, ink,
accent, optional font), `content` as a discriminated union on `editor` (`whiteboard` carries
`objects`; `presentation | document | website | video | image` carry only `previewObjects` and a
`note`), asset references (local only, with license/attribution), license, optional migration note.
Template objects are the real board-object schema minus `id`/`z`. `parseTemplate` returns a typed
result (`unsupported_version` vs `invalid`); `loadLibrary` rejects invalid and duplicate templates
individually instead of failing the whole library.

**Definitions are data.** `apps/web/src/templates/library/*` use a small drawing DSL (`author.ts`)
that emits plain objects at module load; nothing in the UI knows about any particular template. The
registry validates and deep-freezes them.

**Compatibility** (`compat.ts`): the app declares `CURRENT_CAPABILITIES = { editors: ['whiteboard'] }`.
A template is _available_ only if its editor is in that list, otherwise _preview-only_ with a reason.
A category is Available if it has an available template, Preview only if it has only concepts, and
Coming later if it has none: derived, never hand-labelled. Adding an editor later means adding it to
the capabilities; no template or UI code changes.

**Creation** (`instantiate.ts`): `structuredClone` the objects into a fresh `BoardDoc` (new ids, z
assigned), verify it is non-empty with no invalid objects, encode `yjs-v1`, and `POST /boards` with
`kind: 'whiteboard'`. Preview-only templates throw `TemplateError('incompatible')`. The template is
never mutated and projects share nothing with it or each other. Documents do not record their
origin template.

**Search** (`search.ts`): pure and deterministic over the whole library: accent/case-insensitive,
every word must match; title > tag > category > description; ties by title then id.

**Creative Home** (`components/Dashboard.tsx`): prompt field, category tiles, template browser,
`TemplatePreview` (native `<dialog>`), recent projects from the real API. Favourites are per-browser
`localStorage`. A synchronous ref guards creation, and the UI stays busy after success until the
route changes so a late click cannot create a second project.

## Project kinds, editors, pages and slides (Stage 7b)

- `DOCUMENT_KINDS` (`packages/shared/src/api.ts`) = whiteboard | design | presentation. To add a kind:
  extend that list, add a migration widening `boards_kind_check`, add a case to `validateDocumentModel`,
  and register an editor in `apps/web/src/editors/registry.ts`. Templates become creatable for it
  automatically via `IMPLEMENTED_EDITORS`.
- **Document model.** One `yjs-v1` document. `BoardDoc` gains `meta.page` (width, height, background),
  a `slides` Y.Array and an optional `slide` field on every object. Slide membership lives on the
  object, so sync, undo and moves cannot separate an object from its slide. The active slide is local
  (never synced) and filters `getObjects()` and stamps new objects.
- **Validation.** `validateDocumentModel(kind, doc)` runs on create, REST save/merge and room load
  (server) and in the web loader. Legacy rows default to whiteboard. Realtime edits are not
  structurally re-validated (known limit).
- **Rendering.** Page mode paints the page, resolves `auto` ink with `contrastInk(background)` and dims
  the area outside. Presence cursors carry a `slide`, and are shown only on the matching slide.
- **Export.** Page-exact PNG (1x/2x), SVG with the page as viewBox, JSON with `page` and `slides`, and a
  dependency-free PDF writer (one raster JPEG page per slide).
- **Templates.** Content is a union per editor; design and presentation templates require a page;
  template objects may not carry `id`, `z` or `slide`. Category status is derived from the library.

## Dashboard search (Stage 5)

`GET /api/v1/boards?q=text` filters by title (`ILIKE`, parameterised, `%`/`_`/`\` escaped, 1-100
characters) and composes with keyset pagination. The web client debounces 250 ms. Search is
title-only; there is no content search.

## Align and distribute (Stage 5)

`canvas/align.ts` computes plain patch entries from geometry bounds; `EditorController.align` /
`distribute` apply them through `BoardDoc.updateMany`, so they sync, persist and undo exactly like
any move. Distribute keeps the outer two objects fixed and needs three or more.

## Template library and creator hub (Phases 2-3, 6)

- **Generator** (`packages/shared/src/catalog/`): layout engines (`whiteboards.ts`, `designs.ts`, `decks.ts`) draw with `Sheet` primitives from authored topic copy (`topics.ts`) and colour schemes (`schemes.ts`). `generateCatalog()` validates every record with the strict template schema and drops duplicates by title and content fingerprint. It is deterministic.
- **Storage/API**: `templates` table (migration 0004: GIN index on a generated `tsvector`, btree indexes on collection/category/editor). `GET /api/v1/templates?q&collection&category&editor&page&limit` (limit <= 60, prefix search, total and page count) and `GET /api/v1/templates/:id` (full template, re-validated on the way out).
- **Seed**: `pnpm db:seed-templates` upserts only rows whose content hash changed; never deletes.
- **Web**: `TemplateLibrary` (debounced search, collection chips, editor filter, pager), `CatalogThumb` (SVG from the stored `thumb`). Opening a card fetches the full template, then the existing `projectRequestFromTemplate` builds an independent project.
- **AI**: `POST /api/v1/ai/board-action` (summarize / cluster / flowchart). Replies are validated against strict schemas and reference-checked; the editor's "Board" AI tab previews and applies as one undo step.

### Catalogue artwork, masonry and thumbnails

The generator produces 1,360 valid, in-bounds, unique templates across 31 collections. Rich collections (`rich.ts`) compose atmosphere from stacked `rgba()` ellipses (`glow`) because the object model has no gradients or images. Each summary carries a compact `thumb` (kinds 0-5: filled/outlined rect and ellipse, line, text) drawn by `CatalogThumb`. The web gallery is a CSS-columns masonry that preserves each template's aspect ratio (`ratioOf`, clamped 0.5-2.4) plus scroll-snap `CollectionStrip` rows. Default order is `md5(id), id` so collections are mixed.

## Gradients, pictures, flagship templates (V3)

- **Gradients.** `fillGradient` on rectangles and ellipses holds one string, `linear:<angle>|<colour>@<pos>|...` or `radial:0|...` (2 to 5 stops, strict grammar in `packages/shared/src/paint.ts`). The canvas (`canvas/gradientPaint.ts`) and the SVG exporter share `linearGradientLine`, so they agree. Setting `undefined` removes it (BoardDoc deletes the key).
- **Pictures.** The `image` type has `src`, `alt`, `fit`, `radius`. `src` is `art:<name>?seed=...` (twelve original procedural generators in `art.ts`, rendered as script-free SVG on demand) or a data URI of up to 400 KB. Remote URLs are not allowed. `board/imageImport.ts` validates and downsizes picked files.
- **Flagship set.** `catalog/flagship*.ts` generates 77 hand-composed templates (60 designs, 4 six-slide decks, 13 whiteboards) deterministically. They carry `source = 'flagship'` and the tag `flagship`, and appear in the gallery as a strip and a filter. Thumbnails gain kinds 6 and 7 (gradient) and 8 (picture).
- **Code splitting.** `App.tsx` lazy-loads `BoardPage`; `vite.config.ts` groups react, state, router, zod and yjs into vendor chunks.
