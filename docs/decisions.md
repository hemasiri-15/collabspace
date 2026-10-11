# Decision log

| #   | Decision                                                                 | Why                                                                                         |
| --- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 1   | pnpm workspaces monorepo                                                 | Strict dependency isolation between apps and packages; fast installs                        |
| 2   | Flat object fields (no nested style objects)                             | Each field is a separate Yjs register, giving field-level merge                             |
| 3   | Freehand points and line ends stored relative to the object origin       | Moving an object only changes `x` and `y`                                                   |
| 4   | Camera in a store outside React                                          | Pointer/wheel events fire faster than React should render                                   |
| 5   | Canvas 2D, full redraw per frame with culling                            | Simplest reliable design; revisit only if profiling shows a bottleneck                      |
| 6   | Disabled tools are shown, labelled "coming soon"                         | Honest about scope instead of hiding the roadmap                                            |
| 7   | Sample boards built through `BoardDoc`                                   | Exercises the real document and validation path, not a mock                                 |
| 8   | Ctrl+wheel pinch deltas clamped to ±25                                   | Browsers report pinch and Ctrl+mouse-wheel identically; clamping gives a sane step for both |
| 9   | Gestures preview locally and commit once on pointer-up                   | One undo step per gesture, trivial cancel, no half-finished drags on the wire later         |
| 10  | Editor logic in a DOM-free controller, tested against a real `BoardDoc`  | Interaction behaviour is unit-testable without a browser; React/canvas code stays thin      |
| 11  | Selection and text-edit state outside the shared document                | They are per-user and ephemeral; later shared through presence, never persisted             |
| 12  | Colour value `auto` resolved at render/export time                       | Defaults stay readable in both themes without per-theme objects                             |
| 13  | Marquee requires full enclosure; hollow shapes hit only on their outline | Lets users select things inside large frames                                                |
| 14  | Resizing clamps at a minimum size instead of flipping                    | Schema sizes are non-negative; flipping would need a per-type mirror representation         |
| 15  | Text is edited in a native `<textarea>` overlay                          | Free IME, selection, spell-check and accessibility behaviour                                |
