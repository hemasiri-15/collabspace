# Decision log

| #   | Decision                                                           | Why                                                                                         |
| --- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 1   | pnpm workspaces monorepo                                           | Strict dependency isolation between apps and packages; fast installs                        |
| 2   | Flat object fields (no nested style objects)                       | Each field is a separate Yjs register, giving field-level merge                             |
| 3   | Freehand points and line ends stored relative to the object origin | Moving an object only changes `x` and `y`                                                   |
| 4   | Camera in a store outside React                                    | Pointer/wheel events fire faster than React should render                                   |
| 5   | Canvas 2D, full redraw per frame with culling                      | Simplest reliable design; revisit only if profiling shows a bottleneck                      |
| 6   | Disabled tools are shown, labelled "coming soon"                   | Honest about scope instead of hiding the roadmap                                            |
| 7   | Sample boards built through `BoardDoc`                             | Exercises the real document and validation path, not a mock                                 |
| 8   | Ctrl+wheel pinch deltas clamped to ±25                             | Browsers report pinch and Ctrl+mouse-wheel identically; clamping gives a sane step for both |
