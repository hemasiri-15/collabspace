# V4 feature audit

Baseline: CollabSpace V3.1 (shared 59 / collaboration 57 / server 257 / web 529 tests passing, typecheck,
lint, format and build clean, measured before any V4 change). Evidence paths are relative to the repo root.

Status vocabulary: `VERIFIED_EXISTING` (was already there and works), `PARTIAL`, `MISSING`, `BLOCKED`
(needs something I do not have), `VERIFIED_COMPLETE` (built in V4 and checked by tests plus a real browser).

## Part 1 and 9: collaborative workspace

| Capability                                          | Status            | Evidence / acceptance criteria                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Smooth pan and zoom, dotted background, fit, zoom % | VERIFIED_EXISTING | `apps/web/src/canvas/viewport.ts`, `viewportStore.ts`, `renderer.ts` `drawGrid`; `ZoomControls`. Criterion: wheel/pinch zoom and Space-drag pan keep the point under the cursor fixed (`viewport.test.ts`).                                                                                                                            |
| Several independently movable items on one canvas   | VERIFIED_COMPLETE | New `workspace` kind; `projectRef` object (`packages/shared/src/objects.ts`). Criteria: cards select, move, resize, duplicate, delete and undo like any object (`editorController.test.ts` "workspace cards"); positions survive save and reload (`api.test.ts` workspaces; browser reload check).                                     |
| Items reference other projects without copying them | VERIFIED_COMPLETE | A card stores `boardId`, frame and cached title only. Criterion: encoded workspace stays under 1.5 KB for two cards (`pagesAndSlides.test.ts`).                                                                                                                                                                                        |
| Previews of other documents                         | PARTIAL           | **Linked preview**, read-only, of the last saved state (`canvas/projectPreviews.ts`, `board/projectPreviewLoader.ts`). Not an editable embed and not a live stream of the other project's keystrokes. Editing happens by opening the project (double-click or "Open project"). This is the documented choice, not a silent flattening. |
| Live collaborator cursors, presence, join/leave     | VERIFIED_EXISTING | `components/RemoteCursors.tsx`, `packages/shared/src/realtime.ts`, `apps/server/src/realtime/*`. Re-verified in V4 with two real browser sessions on a workspace (cursor seen by the second session, card move synced).                                                                                                                |
| Concurrent edits, reconnection, stale updates       | VERIFIED_EXISTING | Yjs `BoardDoc` (`packages/collaboration`), `collabClient.test.ts`, `realtime.test.ts`. Concurrent card moves merge per field (`pagesAndSlides.test.ts`).                                                                                                                                                                               |
| Permissions                                         | PARTIAL           | Role plumbing and viewer read-only enforcement exist (`realtime/authz.ts`), but the authorizer is `LocalDevAuthorizer`: there is no real sign-in, so there are no per-user permissions.                                                                                                                                                |
| Contextual property panel                           | VERIFIED_EXISTING | `components/Inspector.tsx`; V4 adds a "Linked project" group for cards.                                                                                                                                                                                                                                                                |
| Compact top bar, share, export, AI                  | VERIFIED_EXISTING | `board/BoardPage.tsx`.                                                                                                                                                                                                                                                                                                                 |
| Collapsible left navigation                         | PARTIAL           | Dashboard sidebar and Properties panel collapse (V3). The editor tool rail does not.                                                                                                                                                                                                                                                   |
| Keyboard shortcuts, tooltips                        | VERIFIED_EXISTING | `ShortcutsDialog.tsx`, `board/tools.ts`.                                                                                                                                                                                                                                                                                               |
| Autosave, status, recovery                          | VERIFIED_EXISTING | `collab/useCollab.ts`, `Saved` indicator, `persistence/*`.                                                                                                                                                                                                                                                                             |
| Search and navigation across workspace items        | MISSING           | Only the picker's server-side search when adding a project.                                                                                                                                                                                                                                                                            |

## Part 4: Design Studio

| Capability                                                             | Status            | Evidence                                                                                                               |
| ---------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Template catalogue, search, filters, favourites, preview, open as copy | VERIFIED_EXISTING | 1,437 templates (77 flagship). `components/TemplateLibrary.tsx`, `apps/server/src/templates/*`.                        |
| Recent templates, user-saved templates                                 | MISSING           | Not implemented.                                                                                                       |
| Custom page size                                                       | VERIFIED_EXISTING | `PageInspector.tsx`, `DESIGN_PRESETS`.                                                                                 |
| Text (size, colour, content)                                           | PARTIAL           | `Inspector.tsx`. One font family; no weight, alignment, line height or letter spacing controls.                        |
| Shapes, lines, arrows, freehand                                        | VERIFIED_EXISTING | `canvas/drawing.ts`. No editable bezier paths, no connectors.                                                          |
| Images, gradients                                                      | VERIFIED_EXISTING | V3: `image` type, `fillGradient`. No cropping tool (cover/contain only).                                               |
| Rotation                                                               | MISSING           | No `rotation` field in the object model.                                                                               |
| Multi-select, duplicate, align, distribute, z-order                    | VERIFIED_EXISTING | `canvas/align.ts`, `editorController.ts`.                                                                              |
| Grouping, per-layer lock and visibility, rename                        | MISSING           | Layers panel lists and selects only (`LayersPanel.tsx`).                                                               |
| Smart snapping, rulers, guides, grid snapping                          | MISSING           | Only angle snapping while drawing lines.                                                                               |
| Copy / cut / paste                                                     | PARTIAL           | Duplicate (Ctrl+D) only; no clipboard.                                                                                 |
| Pages and slides                                                       | VERIFIED_EXISTING | `packages/collaboration` slides; decks reorder/duplicate/delete.                                                       |
| Brand kits, asset library                                              | MISSING           | Palettes exist (V3) but no logo/font/asset store.                                                                      |
| Export PNG, SVG, JSON, deck PDF                                        | VERIFIED_EXISTING | `board/exporters.ts`, `pngExport.ts`, `pdfExport.ts`. JPEG is not offered as a download (JPEG is used inside the PDF). |

## Parts 5 and 6: drawing, vector, animation

| Capability                                    | Status  | Evidence                                                                                                             |
| --------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------- |
| Brush engine and presets                      | MISSING | One freehand pen with fixed behaviour (`freehand` object, `drawing.ts`).                                             |
| Raster layers, blend modes, layer opacity     | MISSING | The model is vector objects only. A raster layer needs a new storage design (tiles or compressed strokes) before UI. |
| Eraser, selection tools, symmetry, eyedropper | MISSING |                                                                                                                      |
| Animation (frames, timeline, onion skin, GIF) | MISSING | Slides are not frames.                                                                                               |

## Parts 7 and 8: learning and games

| Capability                          | Status  | Evidence                                                                                                                   |
| ----------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------- |
| Lessons, guided sketching, progress | MISSING | No accounts exist, so progress could only be stored per browser.                                                           |
| Drawing Telephone, Draw and Guess   | MISSING | Needs a server-authoritative room model separate from the document sync (`realtime/rooms.ts` handles document rooms only). |

## Part 10: AI

| Capability                                                     | Status            | Evidence                                                                                                                |
| -------------------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Provider config, status, usage limits                          | VERIFIED_EXISTING | `apps/server/src/ai/*`, `env.ts` (`AI_PROVIDER=none                                                                     | gemini`, key server-side). Mock-tested. |
| Structured design review/suggestions with preview, apply, undo | VERIFIED_EXISTING | `ai/changes.ts`, `AiAssistant.tsx`, `/api/v1/ai/design`. Mock-tested.                                                   |
| Real model call                                                | BLOCKED           | No provider credentials in this environment. No live request has ever been made; AI is unverified against a real model. |
| Image generation, sketch-to-image, background removal          | BLOCKED / MISSING | No provider; integration boundary not built.                                                                            |

## Parts 11 and 12: assets, foundation

| Capability                                             | Status            | Evidence                                                   |
| ------------------------------------------------------ | ----------------- | ---------------------------------------------------------- |
| Asset library, uploads, brand kit                      | MISSING           | Pictures are embedded per document (data URI, 400 KB cap). |
| Stable ids, versioned schema, validation, undo, export | VERIFIED_EXISTING | `objects.ts`, `documentCodec.ts`, `BoardDoc`.              |
| Migrations additive and checked                        | VERIFIED_COMPLETE | `0005_workspace_kind.sql` plus `migrate.test.ts`.          |
