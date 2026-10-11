# CollabSpace

A real-time collaborative whiteboard built as a full-stack TypeScript monorepo.

> **Status: Stage 2 of 9 — a complete local whiteboard editor.**
> Collaboration, persistence, auth and a database are **not built yet**: boards live in the
> browser tab and are lost on refresh. The table below lists exactly what works today.

## What works today

| Area                                                                                     | State                                                |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Infinite canvas: pan, zoom-at-cursor, pinch, fit-to-screen, DPR-aware, viewport culling  | Working                                              |
| Tools: select, hand, rectangle, ellipse, line, arrow, pen (freehand), text, sticky note  | Working                                              |
| Selection: click, shift-click, marquee (fully enclosed objects), select all              | Working                                              |
| Move, resize (8 handles, group scaling, line endpoints), nudge with arrow keys           | Working                                              |
| Text and sticky-note editing (double-click, Enter, or create with the tool)              | Working                                              |
| Delete, duplicate, bring to front / send to back                                         | Working                                              |
| Undo / redo of your own edits (one step per gesture)                                     | Working                                              |
| Inspector: stroke, fill, width, text colour, note colour, font size                      | Working                                              |
| Export as SVG (standalone, escaped) and JSON (versioned envelope)                        | Working                                              |
| Dashboard, 3 sample boards, dark/light themes, responsive layout                         | Working (local only)                                 |
| Board document (Yjs) with per-field merge, validation, per-client undo                   | Working, unit-tested; not yet connected to a network |
| Express server: validated env, structured logs, `/healthz`, `/readyz`, graceful shutdown | Working                                              |
| Multiplayer, database, auth, snapshots, Docker, CI, Playwright suite                     | **Not started** (see roadmap)                        |

### Known limitations

- **No persistence.** Refreshing the page discards the board. JSON export is the only way out.
- **No JSON import** yet (export only).
- **No grouping**, connectors that stay attached to shapes, rotation, images, or copy/paste.
- **Resizing never flips** an object; dragging past the opposite edge stops at the minimum size.
- **Marquee** selects only objects fully inside the rectangle.
- **The canvas is not keyboard-navigable** (you cannot Tab between objects). Shortcuts, the
  tool bar and the inspector are keyboard accessible.
- Text is system-font only and not rotated; sticky-note text that overflows is clipped on screen
  and in SVG export.
- Editing was verified in Chromium only (automated unit tests plus a manual scripted run).

## Quick start

Requires Node 22+ and [pnpm](https://pnpm.io) 10.

```bash
pnpm install
pnpm dev            # web on http://localhost:5173, API on http://localhost:4000
```

Open <http://localhost:5173>, pick a sample board, then:

- **Draw:** pick a tool (`R` rectangle, `O` ellipse, `L` line, `A` arrow, `P` pen, `T` text,
  `S` sticky) and drag or click. Hold `Shift` for squares and 15° lines, `Alt` to draw from the centre.
- **Select and edit:** `V` select; drag handles to resize; double-click text or notes to edit
  (`Ctrl/⌘+Enter` or click away to finish, `Esc` to cancel); `Del` deletes; `Ctrl/⌘+Z` undoes.
- **Pan:** hand tool (`H`) drag, `Space` + drag, two-finger scroll, or middle mouse
- **Zoom:** `Ctrl/⌘` + scroll, trackpad pinch, `+` / `-`; `0` resets, `1` fits the board
- **Export:** the Export menu in the top bar
- **Help:** `?` lists every shortcut

## Commands

```bash
pnpm check          # typecheck + lint + all tests
pnpm test           # unit/integration tests in every package
pnpm typecheck
pnpm lint
pnpm format         # prettier --write
pnpm build          # production build of the web app
```

## Repository layout

```
apps/web                 React + Vite client (canvas engine, editor controller, UI, Redux, theme context)
apps/server              Express server (health checks today; REST + Socket.IO later)
packages/shared          Zod schemas and types for board objects (single source of truth)
packages/collaboration   BoardDoc: the Yjs-backed shared document and undo manager
docs/                    Architecture and decisions
```

## How state is owned

Every category of state has exactly one owner. Details and rationale are in
[docs/architecture.md](docs/architecture.md).

| State                                                | Owner                                      |
| ---------------------------------------------------- | ------------------------------------------ |
| Board objects (shared)                               | `BoardDoc` / Yjs document, the only writer |
| Camera (pan/zoom), pointer gestures, animation frame | `ViewportStore` and refs, outside React    |
| Active tool, dialogs                                 | Redux Toolkit                              |
| Theme                                                | React Context                              |
| Cursors, presence (later)                            | Ephemeral awareness, never persisted       |

## Roadmap

1. ~~Stage 1~~ — scaffold, tooling, canvas viewer, health checks (done)
2. ~~Stage 2~~ — selection, drawing tools, move/resize, text editing, undo/redo, export (done)
3. Stage 3 — PostgreSQL schema + migrations, REST for boards, dashboard on real data
4. Stage 4 — auth, Socket.IO rooms, Yjs sync, presence, multiplayer
5. Stage 5 — persistence, snapshots, offline recovery, reconnection
6. Stage 6 — roles and permissions, Collaboration Inspector
7. Stage 7 — integration + Playwright multi-user tests, reproducible benchmarks
8. Stage 8 — Architecture Studio, version history UI, brainstorming features
9. Stage 9 — Docker, CI, deployment, public demo

No performance numbers are published yet. They will be added only from the reproducible
benchmark in Stage 8, with hardware and conditions recorded.
