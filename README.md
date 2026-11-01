# CollabSpace

A real-time collaborative whiteboard built as a full-stack TypeScript monorepo.

> **Status: Stage 3 of 9: a complete local editor with server-side persistence.**
> Boards are stored in PostgreSQL and survive page refreshes and server restarts. There is **no
> multiplayer, authentication or sharing yet**, and the API is unauthenticated: run it only on a
> trusted local machine (the server binds to `127.0.0.1` by default).

## What works today

| Area                                                                                                                                          | State                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Infinite canvas: pan, zoom-at-cursor, pinch, fit-to-screen, DPR-aware, viewport culling                                                       | Working                                         |
| Tools: select, hand, rectangle, ellipse, line, arrow, pen (freehand), text, sticky note                                                       | Working                                         |
| Selection, move, resize, nudge, delete, duplicate, z-order, inspector                                                                         | Working                                         |
| Text and sticky-note editing                                                                                                                  | Working                                         |
| Undo / redo of your own edits (one step per gesture)                                                                                          | Working (history is per session, reset on load) |
| Export as SVG and JSON                                                                                                                        | Working                                         |
| PostgreSQL persistence with versioned SQL migrations                                                                                          | Working                                         |
| REST API `/api/v1`: create, list (paginated), load, rename, save document, delete                                                             | Working                                         |
| Dashboard on real data: loading / empty / error states, create, rename, delete                                                                | Working                                         |
| Dashboard: create a design, template gallery with categories, recent projects, server-side title search                                       | Working                                         |
| Templates: 7 validated definitions (slide, poster, social post, mind map, retro, tour, architecture), each creates an independent saved board | Working                                         |
| Editor: align (6 edges) and distribute (H/V) for multi-selection, one undo step                                                               | Working                                         |
| Real-time multiplayer: shared board URL, live sync of all edits, per-user undo                                                                | Working (two-browser tested)                    |
| Presence: avatars, participant count, live cursors and selections                                                                             | Working                                         |
| Connection status: Saved / Saving / Reconnecting · edits waiting / Offline / Denied / Deleted                                                 | Working; "Saved" means committed to PostgreSQL  |
| Reconnect, refresh and server-restart recovery; offline edits merge on return                                                                 | Working (tab must stay open while offline)      |
| REST saves merge into the live document (never overwrite)                                                                                     | Working                                         |
| `/healthz` (liveness) and `/readyz` (database reachable and schema current)                                                                   | Working                                         |
| Board document (Yjs) with per-field merge, validation, per-client undo                                                                        | Working                                         |
| Accounts, real permissions, snapshots/history, Docker image, CI, committed Playwright suite                                                   | **Not started** (see roadmap)                   |

### Known limitations

- **No accounts, so no real access control.** Anyone who can reach the server and knows a board
  URL can read and edit it. Display names are labels, not identities. The server has an
  `Authorizer` seam (`apps/server/src/realtime/authz.ts`) where real checks attach; until then use
  it on a trusted network only. Origin checking limits which _websites_ can connect, not which people.
- **Single server process.** Live rooms are in memory; there is no Redis adapter, so running two
  server instances would split a board's room. Restarting the server is safe (clients rejoin and
  re-send), but is not "zero downtime".
- **Offline edits live in the open tab.** They merge when the connection returns, but are lost if
  the tab is closed or reloaded while still offline (nothing is stored in IndexedDB yet). The
  browser warns before leaving with unconfirmed edits.
- **Dashboard thumbnails are placeholders** derived from the board id, not a rendering of the
  board (the list API deliberately returns no document content).
- **Saves send the whole document** (Yjs full state), at most about once per second of
  continuous editing. Fine for the supported limits (4 MiB / 20,000 objects); not incremental.
- **No version history.** Only the current saved document is stored.
- **No JSON import**, grouping, attached connectors, rotation, images or copy/paste.
- Resizing never flips an object; the marquee selects only fully enclosed objects; canvas
  objects are not keyboard-navigable (shortcuts, tool bar and inspector are).
- Verified in Chromium only. Tests that need PostgreSQL fail (they do not skip) when it is down.

## V3 additions: gradients, pictures, flagship templates

- Rectangles and ellipses accept a gradient fill; a new Image object shows built-in procedural artwork or a small picture you add (PNG, JPEG, WebP, up to 400 KB after downscaling, no remote URLs). Both export to PNG and SVG.
- 77 flagship templates (posters, covers, stories, posts, decks, mind maps, roadmaps, kanban, journey maps) with a Flagship strip and filter in the library. The other 1,360 templates are untouched.
- Eight new palette presets (Midnight Studio, Violet Aurora, Oceanic, Warm Editorial, Minimal Monochrome, Soft Pastel, Sunset, Botanical) in the existing palette menu.
- The dashboard sidebar and the editor's Properties panel collapse and remember their state.
- Faster first load: the editor is loaded on demand and vendor code is split into cached chunks.

See `APPLY.md` for how to bring these changes into an existing checkout, and `docs/decisions.md` rows 75 to 81.

## Quick start

Requires Node 22+, [pnpm](https://pnpm.io) 10 and PostgreSQL 14+ (Docker or native; see
[Database](#database)).

```bash
pnpm install
cp .env.example .env     # optional: defaults already match the setup below
docker compose up -d postgres      # or use a native PostgreSQL, see "Database"
pnpm db:migrate          # create/upgrade the schema
pnpm db:seed-templates   # add or refresh the built-in template library (idempotent, never deletes)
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
document format and concurrency model (live collaboration: [Stage 4](docs/architecture.md#realtime-collaboration-stage-4)).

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
apps/web                 React + Vite client (canvas engine, editor controller, API client, realtime client, UI)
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

| State                                                | Owner                                                      |
| ---------------------------------------------------- | ---------------------------------------------------------- |
| Durable board content and metadata                   | PostgreSQL (`boards`, `board_documents`), via the REST API |
| Board objects while editing                          | `BoardDoc` / Yjs document, the only writer in the browser  |
| Connection and save status, presence                 | `CollabClient` (the only code that writes the doc back)    |
| Selection and the object being text-edited           | `EditorSession` (local, ephemeral)                         |
| Gesture previews (drag, resize, new shape)           | `EditorController` (nothing is written until pointer-up)   |
| Camera (pan/zoom), pointer gestures, animation frame | `ViewportStore` and refs, outside React                    |
| Active tool, dialogs                                 | Redux Toolkit                                              |
| Theme                                                | React Context                                              |
| Cursors, presence (later)                            | Ephemeral awareness, never persisted                       |

Board content is deliberately **not** in Redux, Context or local storage: the server copy is the
durable one, the `BoardDoc` is its in-memory working copy.

## Stage 5 (partial): dashboard, templates, alignment

Done: dashboard redesign, `GET /api/v1/boards?q=` title search, template catalogue
(`apps/web/src/templates/`), align/distribute, spacing/type/focus design tokens.
**Not done, deliberately:** multi-page documents (design in
[docs/multipage-design.md](docs/multipage-design.md)), snapping, favourites/folders (no data model
yet), a left asset panel, and any AI feature (boundary in [docs/ai-boundary.md](docs/ai-boundary.md);
nothing is connected and no AI UI is shown). Template previews are the real renderer drawing the real content.

## Stage 6: editing workflow

Added on top of Stage 5: numeric **X / Y / W / H** fields and **corner radius** in the inspector
(values are clamped to schema limits; Enter commits, Esc reverts), a **Layers** panel (select
objects, shift-click for multi-select, always in sync with the document), and **PNG export** drawn
by the editor's own renderer (SVG and JSON remain). Empty boards and oversized boards produce a
visible error instead of a file. Not done: text styling beyond size/colour (needs schema fields),
snapping, one-step layer reordering, a left assets/templates panel, multi-page documents.
See `docs/decisions.md` 41-43.

## Stage 7: Creative Home and template engine

The dashboard is now a **Creative Home**: a "What do you want to create?" field that searches the
template library (name, tags, category; Enter to search, Clear to reset; it is search, **not AI**),
ten category tiles each labelled **Available / Preview only / Coming later** from what the library
really contains, a template browser (category, "Ready to create", favourites, clear filters), a
**preview dialog**, and the real recent projects below.

- **Templates are validated data**, not code: `packages/shared/src/templates.ts` (schema v1, zod),
  `apps/web/src/templates/library/*` (original templates), `registry.ts` (deep-frozen),
  `search.ts`, `compat.ts`, `instantiate.ts`. See `docs/architecture.md`.
- Which templates can be created depends on the project types below. Preview-only templates state
  plainly that they cannot be created yet.
- **Favourites** are stored in this browser's `localStorage` (`collabspace.favoriteTemplates`). There
  are no accounts, so they do not follow you between browsers or devices.
- Creating a project is guarded against double clicks, navigates only after the server confirmed the
  save, and shows failures instead of pretending.
- **AI**: only a validated contract exists (`packages/shared/src/creative.ts`,
  `docs/ai-boundary.md`). No endpoint, provider, key or AI UI.

## Stage 7b: project types and editors

CollabSpace is a multi-editor product, not a whiteboard with decorations. Every project has a
**kind** (`whiteboard`, `design`, `presentation`), stored in `boards.kind` and routed through an
editor registry (`apps/web/src/editors/registry.ts`).

| Kind         | Editor                                                                       | What it is                                                | Exports                                                    |
| ------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------- |
| whiteboard   | infinite canvas (unchanged)                                                  | brainstorming, diagrams, notes                            | PNG, SVG, JSON                                             |
| design       | single bounded page with real pixel size                                     | posters, social posts, invitations, certificates, banners | PNG (1x, 2x), SVG, JSON                                    |
| presentation | ordered 16:9 slides (1920x1080), strip to add / duplicate / reorder / delete | decks                                                     | PDF (all slides), PNG and SVG (current slide), JSON (deck) |

- All three share one Yjs document format and one canvas engine. The structure each kind requires
  (a design needs a valid `page`; a presentation needs a slide size and at least one slide whose ids
  objects refer to) is validated by `validateDocumentModel` on create, on REST save/merge, on room
  load and on open. A damaged project is refused with a reason, never guessed at.
- Legacy projects are whiteboards and open unchanged. Migration `0003_project_kinds.sql` only widens
  a CHECK constraint (additive; no data is rewritten).
- Design size presets: Instagram post/story, A3 poster, A4 flyer, invitation, certificate, 16:9,
  banner, plus custom 64-8000 px. Changing a page size never moves or scales content.
- Remaining preview-only or unavailable: Documents, Websites, Image concepts, Social carousel,
  Photo collage (preview only); Video (coming later). The PDF contains raster pages (text is not
  selectable). A deck has one background for all slides. There is no presenter mode.

## Stage 8: AI Copilot (off by default)

"Create with AI" on the dashboard drafts a project from a description (always previewed, created only on
accept); the editor's AI assistant offers writing tools and layout suggestions as apply/discard proposals
(one undo step). To try it locally set `AI_PROVIDER=openai` and `OPENAI_API_KEY` in your own `.env`
(see `.env.example`), restart the server and check `GET /api/v1/ai/status`. There is no authentication, so
do not expose a keyed server publicly. Details, limits and what is unverified: `docs/ai-boundary.md`.

## Real-time collaboration (Stage 4)

Start everything as usual (`pnpm dev`, which runs the web app on 5173 and the API + realtime
server on 4000; the Vite dev server proxies `/socket.io`). Then:

1. Open `http://localhost:5173`, create a board, click **Share → Copy link**.
2. Open that link in a second browser window (a private window gives you a second "person").
3. Draw in one window; it appears in the other. Move the mouse to see the other cursor.

Production-style: `pnpm build`, run the server (`pnpm --filter @collabspace/server start`) and serve
`apps/web/dist` behind a reverse proxy that forwards `/api` and `/socket.io` (with WebSocket
upgrade) to the server. Set `ALLOWED_ORIGINS` to the exact browser origin(s).

### Manual acceptance test (two browsers)

| #   | Step                                                            | Expected                                                           |
| --- | --------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | A creates a board, copies the share link, B opens it            | Both show 2 participants, distinct avatar colours                  |
| 2   | A draws a rectangle                                             | B sees it within a moment; A's pill goes Saving… → Saved           |
| 3   | A and B draw at the same time                                   | Both end with all objects, identical on both screens               |
| 4   | A moves / resizes / edits text / deletes                        | Each change appears on B                                           |
| 5   | A presses Undo                                                  | Only A's last change reverts, on both screens                      |
| 6   | Move the mouse in A                                             | B shows A's named cursor; selecting an object shows A's outline    |
| 7   | B goes offline (DevTools → Network → Offline) and keeps drawing | B shows "Reconnecting · edits waiting", never "Saved"              |
| 8   | B comes back online                                             | B's edits appear for A; B ends at Saved                            |
| 9   | Reload B                                                        | Board is restored from PostgreSQL                                  |
| 10  | Stop and restart the server                                     | Both show Reconnecting, then recover; nothing acknowledged is lost |
| 11  | A second board open in a third window                           | Edits in the first board never appear in it                        |
| 12  | Close A's tab                                                   | B's participant count drops and A's cursor disappears              |

Not covered by this checklist (known gaps): closing B's tab while still offline loses B's offline
edits; there is no authentication, so step 1 works for anyone with the URL; only Chromium has been
exercised.

### Performance notes

No throughput or latency figures are published. What the design does to stay cheap: cursor events
are throttled (50 ms) and volatile (dropped, never queued); selection is debounced (80 ms);
remote cursors are DOM elements, so cursor traffic never redraws the canvas; document updates are
incremental Yjs deltas, not full documents; database writes are debounced and single-flight. To
measure it yourself, count `board:update` bytes in the browser's WebSocket inspector while
drawing. A reproducible benchmark is planned for a later stage.

## Roadmap

1. ~~Stage 1~~ — scaffold, tooling, canvas viewer, health checks (done)
2. ~~Stage 2~~ — selection, drawing tools, move/resize, text editing, undo/redo, export (done)
3. ~~Stage 3~~ — PostgreSQL, migrations, REST API, autosave, dashboard on real data (done)
4. ~~Stage 4~~ — Socket.IO rooms, Yjs sync, presence, reconnection, live persistence (done; accounts not included)
5. Stage 5 — accounts/auth, incremental persistence, snapshots, durable offline storage
6. Stage 6 — roles and permissions, Collaboration Inspector
7. Stage 7 — integration + Playwright multi-user tests, reproducible benchmarks
8. Stage 8 — Architecture Studio, version history UI, brainstorming features
9. Stage 9 — Docker image, CI, deployment, public demo

No performance numbers are published yet. They will be added only from the reproducible
benchmark in Stage 7, with hardware and conditions recorded.
