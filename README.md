# CollabSpace

A real-time collaborative whiteboard built as a full-stack TypeScript monorepo.

> **Status: Stage 1 of 9 — a runnable foundation with a working local canvas.**
> Collaboration, persistence, auth and the editing tools are **not built yet**. The table below
> says exactly what works today.

## What works today

| Area                                                                                     | State                                                 |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Infinite canvas: pan, zoom-at-cursor, pinch, fit-to-screen, DPR-aware, viewport culling  | Working                                               |
| Object renderer: rectangle, ellipse, line, arrow, freehand, text, sticky note            | Working (read-only)                                   |
| Board document (Yjs) with per-field merge, validation, per-client undo                   | Working, unit-tested; not yet wired to the editing UI |
| Dashboard with live thumbnails, 3 sample boards, dark and light themes                   | Working (boards are local to the browser tab)         |
| Express server: validated env, structured logs, `/healthz`, `/readyz`, graceful shutdown | Working                                               |
| Drawing/selection tools, multiplayer, database, auth, snapshots, Docker, CI, Playwright  | **Not started** (see roadmap)                         |

## Quick start

Requires Node 22+ and [pnpm](https://pnpm.io) 10.

```bash
pnpm install
pnpm dev            # web on http://localhost:5173, API on http://localhost:4000
```

Open <http://localhost:5173>, pick a sample board, then:

- **Pan:** hand tool drag, `Space` + drag, two-finger scroll, or middle mouse
- **Zoom:** `Ctrl/⌘` + scroll, trackpad pinch, `+` / `-`; `0` resets, `1` fits the board
- **Help:** `?` lists shortcuts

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
apps/web                 React + Vite client (canvas engine, UI, Redux, theme context)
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

1. **Stage 1 (this)** — scaffold, tooling, canvas viewer, health checks
2. Stage 2 — PostgreSQL schema + migrations, REST for boards, dashboard on real data
3. Stage 3 — hit testing, selection, geometry tests
4. Stage 4 — drawing tools, text and sticky editing, undo/redo UI, SVG/JSON export
5. Stage 5 — auth, Socket.IO rooms, Yjs sync, presence, multiplayer
6. Stage 6 — persistence, snapshots, offline recovery, reconnection
7. Stage 7 — roles and permissions, Collaboration Inspector
8. Stage 8 — integration + Playwright multi-user tests, reproducible benchmarks
9. Stage 9 — Docker, CI, deployment, public demo

No performance numbers are published yet. They will be added only from the reproducible
benchmark in Stage 8, with hardware and conditions recorded.
