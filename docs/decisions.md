# Decision log

| #   | Decision                                                                                    | Why                                                                                                  |
| --- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | pnpm workspaces monorepo                                                                    | Strict dependency isolation between apps and packages; fast installs                                 |
| 2   | Flat object fields (no nested style objects)                                                | Each field is a separate Yjs register, giving field-level merge                                      |
| 3   | Freehand points and line ends stored relative to the object origin                          | Moving an object only changes `x` and `y`                                                            |
| 4   | Camera in a store outside React                                                             | Pointer/wheel events fire faster than React should render                                            |
| 5   | Canvas 2D, full redraw per frame with culling                                               | Simplest reliable design; revisit only if profiling shows a bottleneck                               |
| 6   | Disabled tools are shown, labelled "coming soon"                                            | Honest about scope instead of hiding the roadmap                                                     |
| 7   | Sample boards built through `BoardDoc`                                                      | Exercises the real document and validation path, not a mock                                          |
| 8   | Ctrl+wheel pinch deltas clamped to ±25                                                      | Browsers report pinch and Ctrl+mouse-wheel identically; clamping gives a sane step for both          |
| 9   | Gestures preview locally and commit once on pointer-up                                      | One undo step per gesture, trivial cancel, no half-finished drags on the wire later                  |
| 10  | Editor logic in a DOM-free controller, tested against a real `BoardDoc`                     | Interaction behaviour is unit-testable without a browser; React/canvas code stays thin               |
| 11  | Selection and text-edit state outside the shared document                                   | They are per-user and ephemeral; later shared through presence, never persisted                      |
| 12  | Colour value `auto` resolved at render/export time                                          | Defaults stay readable in both themes without per-theme objects                                      |
| 13  | Marquee requires full enclosure; hollow shapes hit only on their outline                    | Lets users select things inside large frames                                                         |
| 14  | Resizing clamps at a minimum size instead of flipping                                       | Schema sizes are non-negative; flipping would need a per-type mirror representation                  |
| 15  | Text is edited in a native `<textarea>` overlay                                             | Free IME, selection, spell-check and accessibility behaviour                                         |
| 16  | Persist the Yjs full-state update (`yjs-v1`), not a JSON object list                        | Same bytes the sync transport will use; no new serialisation API; lossless                           |
| 17  | Server validates documents by loading them into a `BoardDoc` and stores its own re-encoding | Schema validation is reused, garbage never reaches storage or other clients                          |
| 18  | Separate `boards` (metadata) and `board_documents` (content) tables                         | Listing never touches document bytes; future snapshots attach to `boards`                            |
| 19  | Revision compare-and-set on save, 409 on mismatch                                           | Stale writes cannot silently overwrite newer data; honest about being single-editor                  |
| 20  | Serialised autosave with a generation counter                                               | A slow earlier response can never mark newer edits as saved                                          |
| 21  | Plain SQL migrations with checksums, no ORM                                                 | Small dependency set, reviewable SQL; edited-after-applied files are detected                        |
| 22  | Server does not auto-migrate; `/readyz` reports pending migrations                          | No surprise schema changes on boot; readiness stays truthful                                         |
| 23  | Keyset pagination on `(updated_at, id)`                                                     | Stable under concurrent edits, index-friendly, deterministic                                         |
| 24  | Tests create a throw-away database per file and can only drop `collabspace_test_*`          | Destructive tests can never hit the development database                                             |
| 25  | Dashboard thumbnails are id-derived placeholders for now                                    | The list API must not load documents; real thumbnails need a render-on-save design later             |
| 26  | Server binds to 127.0.0.1 by default                                                        | The unauthenticated API must not be reachable from other machines by accident                        |
| 27  | `boards.kind` + `board_documents.schema_version`, nothing more                              | Lets slides/designs be added as new kinds with versioned schemas, without premature tables           |
| 28  | Socket.IO with a Yjs state-vector handshake on every (re)connect                            | One recovery path for first join, refresh, offline edits and server restart; no bespoke retry queue  |
| 29  | Server holds one authoritative in-memory `BoardDoc` per live board                          | Validation, merge and persistence happen in one place; clients are never trusted                     |
| 30  | Retired REST autosave from the editor                                                       | Two write paths racing would reintroduce stale overwrites; REST remains for dashboard/API and merges |
| 31  | "Saved" derived from `persisted` (epoch + seq), not acknowledgements                        | Never claim durability the database has not confirmed                                                |
| 32  | Presence is volatile, throttled and outside the document                                    | Cursor traffic must not become edits, history, or database writes                                    |
| 33  | Remote cursors are DOM overlays                                                             | Cursor updates re-render one small component, not the canvas                                         |
| 34  | Invalid objects are purged as CRDT deletes                                                  | Bad data from a client is removed everywhere, consistently                                           |
| 35  | `Authorizer` seam with a local-dev implementation; no fake accounts                         | Honest about no auth; real permissions attach in one place later                                     |
| 36  | Single server process, no Redis                                                             | Smallest correct design now; scaling out is a documented later step                                  |
| 37  | Templates are code (pure `build` functions), instantiated into new documents                | Independent copies by construction; validated before saving; no template data in user tables         |
| 38  | Title search via `?q=` on the existing list endpoint                                        | Backward compatible; composes with keyset pagination; no new endpoint                                |
| 39  | Align/distribute computed as plain patch entries                                            | Reuses `updateMany`: one undo step, synced and persisted like any edit                               |
| 40  | Multi-page and AI documented, not built                                                     | Schema/protocol changes deserve their own stage; no fake features                                    |
