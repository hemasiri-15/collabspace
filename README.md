# CollabSpace

A real-time collaborative whiteboard built as a full-stack TypeScript monorepo.

> **Status: Stage 3 of 9: a complete local editor with server-side persistence.**
> Boards are stored in PostgreSQL and survive page refreshes and server restarts. There is **no
> multiplayer, authentication or sharing yet**, and the API is unauthenticated: run it only on a
> trusted local machine (the server binds to `127.0.0.1` by default).

## What works today

| Area                                                                                            | State                                                |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Infinite canvas: pan, zoom-at-cursor, pinch, fit-to-screen, DPR-aware, viewport culling         | Working                                              |
| Tools: select, hand, rectangle, ellipse, line, arrow, pen (freehand), text, sticky note         | Working                                              |
| Selection, move, resize, nudge, delete, duplicate, z-order, inspector                           | Working                                              |
| Text and sticky-note editing                                                                    | Working                                              |
| Undo / redo of your own edits (one step per gesture)                                            | Working (history is per session, reset on load)      |
| Export as SVG and JSON                                                                          | Working                                              |
| PostgreSQL persistence with versioned SQL migrations                                            | Working                                              |
| REST API `/api/v1`: create, list (paginated), load, rename, save document, delete               | Working                                              |
| Dashboard on real data: loading / empty / error states, create, rename, delete                  | Working                                              |
| Autosave: debounced, serialised, retry with backoff, visible Saved / Saving / Failed            | Working                                              |
| Optimistic concurrency (revision check) on saves, with a "keep mine / load saved" choice        | Working (single-editor semantics)                    |
| `/healthz` (liveness) and `/readyz` (database reachable and schema current)                     | Working                                              |
| Board document (Yjs) with per-field merge, validation, per-client undo                          | Working, unit-tested; not yet connected to a network |
| Multiplayer, presence, auth, permissions, snapshots/history, Docker image, CI, Playwright suite | **Not started** (see roadmap)                        |

### Known limitations

- **Single editor.** Two tabs editing the same board do not merge: the second tab to save gets a
  conflict prompt and must choose "Keep my version" (overwrites) or "Load saved version" (discards
  its edits). Real-time merging arrives with the sync stage.
- **No authentication or access control.** Anyone who can reach the API can read, change and
  delete every board. Do not expose it publicly.
- **Dashboard thumbnails are placeholders** derived from the board id, not a rendering of the
  board (the list API deliberately returns no document content).
- **Saves send the whole document** (Yjs full state), at most about once per second of
  continuous editing. Fine for the supported limits (4 MiB / 20,000 objects); not incremental.
- **No version history.** Only the current saved document is stored.
- **No JSON import**, grouping, attached connectors, rotation, images or copy/paste.
- Resizing never flips an object; the marquee selects only fully enclosed objects; canvas
  objects are not keyboard-navigable (shortcuts, tool bar and inspector are).
- Verified in Chromium only. Tests that need PostgreSQL fail (they do not skip) when it is down.

## Quick start

Requires Node 22+, [pnpm](https://pnpm.io) 10 and PostgreSQL 14+ (Docker or native; see
[Database](#database)).

```bash
pnpm install
cp .env.example .env     # optional: defaults already match the setup below
docker compose up -d postgres      # or use a native PostgreSQL, see "Database"
pnpm db:migrate          # create/upgrade the schema
pnpm dev                 # web on http://localhost:5173, API on http://127.0.0.1:4000
```

Open <http://localhost:5173>, create a board (or "Add sample boards"), then:

- **Draw:** pick a tool (`R` rectangle, `O` ellipse, `L` line, `A` arrow, `P` pen, `T` text,
  `S` sticky) and drag or click. Hold `Shift` for squares and 15° lines, `Alt` to draw from the centre.
- **Select and edit:** `V` select; drag handles to resize; double-click text or notes to edit
  (`Ctrl/⌘+Enter` or click away to finish, `Esc` to cancel); `Del` deletes; `Ctrl/⌘+Z` undoes.
- **Pan:** hand tool (`H`) drag, `Space` + drag, two-finger scroll, or middle mouse
- **Zoom:** `Ctrl/⌘` + scroll, trackpad pinch, `+` / `-`; `0` resets, `1` fits the board
- **Rename:** click the board title in the top bar. **Export:** the Export menu.
- **Help:** `?` lists every shortcut

Changes save automatically about 0.8 s after you stop editing. The pill next to the title shows
what is true: _Unsaved changes_, _Saving…_, _Saved_, or _Not saved · retrying_ when the server
cannot be reached (your edits stay in the page and are retried; closing the tab warns you).

## Database

### Option A: Docker

```bash
docker compose up -d postgres     # named volume `collabspace-pgdata`, health-checked, 127.0.0.1 only
pnpm db:migrate
```

### Option B: native PostgreSQL (e.g. Ubuntu on WSL)

```bash
sudo apt install postgresql
sudo service postgresql start
sudo -u postgres psql -c "CREATE ROLE collabspace LOGIN PASSWORD 'collabspace' CREATEDB"
sudo -u postgres psql -c "CREATE DATABASE collabspace OWNER collabspace"
pnpm db:migrate
```

`DATABASE_URL` (see `.env.example`) selects the database. `CREATEDB` is needed only by the test
suite, which creates and drops throw-away `collabspace_test_*` databases and never touches yours.

### Migrations

- SQL files in `apps/server/migrations/NNNN_name.sql`, applied in order by `pnpm db:migrate`.
- Applied versions and file checksums are recorded in `schema_migrations`. Each migration runs in
  its own transaction with its bookkeeping row; a failure rolls back and stops with the file name.
- Running it again is a no-op. Editing an already-applied file is an error: add a new migration.
- Concurrent runners are serialised with an advisory lock.
- The server never migrates on start. If the schema is behind, `/readyz` reports it and the API
  answers `503 database_not_migrated`.

### Development reset (destructive)

```bash
pnpm db:reset      # asks you to type the database name, then drops CollabSpace tables and re-migrates
```

It refuses to run against non-local hosts or with `NODE_ENV=production`, and only drops this
application's tables. **It permanently deletes all boards.**

## REST API (`/api/v1`)

| Method and path               | Purpose                                                                  |
| ----------------------------- | ------------------------------------------------------------------------ |
| `POST /boards`                | Create (optional `title`, optional initial `document`). `201` + summary  |
| `GET /boards?limit=&cursor=`  | Summaries newest-first, keyset pagination, never includes content        |
| `GET /boards/:id`             | Summary + document `{ format: "yjs-v1", state: <base64> }`               |
| `PATCH /boards/:id`           | Rename. Only `title` is accepted; unknown fields are rejected            |
| `PUT /boards/:id/document`    | Save `{ baseRevision, document }`. `409` with `currentRevision` if stale |
| `DELETE /boards/:id`          | Delete (`204`); the document row cascades                                |
| `GET /healthz`, `GET /readyz` | Liveness; readiness (database reachable **and** schema current)          |

Errors are always `{ "error": { "code", "message", "details?" } }` with no SQL, stack traces or
credentials. Requests are validated with the zod schemas in `packages/shared/src/api.ts`; SQL is
parameterised; documents are capped at 4 MiB and 20,000 objects. See
[docs/architecture.md](docs/architecture.md#persistence-stage-3) for the document format,
autosave algorithm and concurrency model.

**Project kinds.** Every board has a `kind` (only `whiteboard` today) and a content schema
version, so presentations and multi-page designs can be added later as separate document models
rather than squeezed onto one canvas. See
[docs/architecture.md](docs/architecture.md#project-kinds-and-future-formats). Templates, asset
library, comments, slides and thumbnails are **not implemented**.

## Commands

```bash
pnpm check          # typecheck + lint + all tests (needs PostgreSQL for the server tests)
pnpm test           # unit/integration tests in every package
pnpm typecheck
pnpm lint
pnpm format         # prettier --write
pnpm build          # production build of the web app
pnpm db:migrate     # apply pending migrations
pnpm db:reset       # DESTRUCTIVE local reset, asks first
```

## Repository layout

```
apps/web                 React + Vite client (canvas engine, editor controller, API client, autosave, UI)
apps/server              Express API: boards REST, PostgreSQL repository, migrations, health checks
apps/server/migrations   Versioned SQL migrations
packages/shared          Zod schemas and types: board objects and the REST contract
packages/collaboration   BoardDoc: the Yjs-backed shared document and undo manager
docs/                    Architecture and decisions
docker-compose.yml       Local PostgreSQL for development
```

## How state is owned

Every category of state has exactly one owner. Details and rationale are in
[docs/architecture.md](docs/architecture.md).

| State                                                | Owner                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------- |
| Durable board content and metadata                   | PostgreSQL (`boards`, `board_documents`), via the REST API    |
| Board objects while editing                          | `BoardDoc` / Yjs document, the only writer in the browser     |
| Save status, revision, retry timers                  | `AutosaveController` (the only code that writes the doc back) |
| Selection and the object being text-edited           | `EditorSession` (local, ephemeral)                            |
| Gesture previews (drag, resize, new shape)           | `EditorController` (nothing is written until pointer-up)      |
| Camera (pan/zoom), pointer gestures, animation frame | `ViewportStore` and refs, outside React                       |
| Active tool, dialogs                                 | Redux Toolkit                                                 |
| Theme                                                | React Context                                                 |
| Cursors, presence (later)                            | Ephemeral awareness, never persisted                          |

Board content is deliberately **not** in Redux, Context or local storage: the server copy is the
durable one, the `BoardDoc` is its in-memory working copy.

## Roadmap

1. ~~Stage 1~~ — scaffold, tooling, canvas viewer, health checks (done)
2. ~~Stage 2~~ — selection, drawing tools, move/resize, text editing, undo/redo, export (done)
3. ~~Stage 3~~ — PostgreSQL, migrations, REST API, autosave, dashboard on real data (done)
4. Stage 4 — auth, Socket.IO rooms, Yjs sync, presence, multiplayer
5. Stage 5 — incremental persistence, snapshots, offline recovery, reconnection
6. Stage 6 — roles and permissions, Collaboration Inspector
7. Stage 7 — integration + Playwright multi-user tests, reproducible benchmarks
8. Stage 8 — Architecture Studio, version history UI, brainstorming features
9. Stage 9 — Docker image, CI, deployment, public demo

No performance numbers are published yet. They will be added only from the reproducible
benchmark in Stage 7, with hardware and conditions recorded.
