# Applying the V3 changes to your local V2 repository

No new dependencies. No new database migration (the flagship marker reuses the existing
`templates.source` column). Do not commit or push anything until you have checked it yourself.

## Safe way (recommended)

1. Copy your current V2 repo to a new folder, e.g. `collabspace-v3-check`. Work only in the copy.
2. Unzip `collabspace-creative-hub-v3.zip` and copy its contents over the copy (replace files; keep your
   own `.env` and `node_modules`). Files that exist only in your V2 repo are left alone.
3. In the copy:
   ```
   corepack pnpm install --frozen-lockfile
   corepack pnpm db:migrate          # additive; applies nothing new if you are on 0004
   corepack pnpm db:seed-templates   # upserts by content hash; never deletes rows
   corepack pnpm check               # typecheck + lint + all tests (needs PostgreSQL for the server tests)
   corepack pnpm format:check
   corepack pnpm --filter @collabspace/web build
   ```
4. Run `corepack pnpm dev` and look at: the Flagship strip on the dashboard, a flagship template in the
   editor, the gradient row in Properties, the picture button in the tool rail, the palette menu, and the
   two collapse buttons.
5. Only then copy the changes into your real V2 repo (or replace it).

## What changed (by area)

- `packages/shared`: `paint.ts`, `art.ts` (new); `objects.ts`, `ai.ts`, `index.ts`; `catalog/` (`flagship*.ts` new; `draw.ts`,
  `generate.ts`, `summary.ts`, `collections.ts`, `rich.ts`); tests `paintArt.test.ts`, `catalog/catalog.test.ts`; `package.json`
  (`sideEffects: false`).
- `packages/collaboration`: `paintImage.test.ts` (new).
- `apps/server`: `templates/repository.ts` (flagship field and filter); `templates/templates.test.ts` (expectation 24 to 28 for
  resumes, new flagship test).
- `apps/web`: canvas renderer and hit-testing for gradients and images, exporters, Inspector (gradient row, collapse),
  `ToolRail` (picture), `Dashboard` (sidebar collapse, Flagship strip), `CollectionStrip`, `TemplateLibrary`,
  `theme/palettes.ts`, `App.tsx` (lazy editor), `vite.config.ts` (vendor chunks), CSS, and the matching tests.
- `docs/` and `README.md`: decisions 75 to 81, architecture section.

## Tests I changed on purpose (not weakened)

- Resume collection count 24 to 28 (four flagship résumés).
- Palette list now has fifteen entries.
- The "Video" category-tile lookup in `App.test.tsx` now excludes the new "Video thumbnails" chip.

## Flaky test fix (project search)

`App.test.tsx > searches projects through the server and explains an empty result` could time out at the
`/no projects match/i` assertion on slow or loaded machines. Cause: Testing Library builds each failed-query
error by serialising the whole document, and `findBy*` retries on every DOM change; the dashboard's DOM is large,
so those retries blocked the thread and delayed the 250 ms search debounce. Fix: `apps/web/src/test-setup.ts`
no longer dumps the DOM into failed-query errors (set `RTL_DUMP_DOM=1` to get the dump back). The assertion,
the timeout and the debounce are unchanged. New tests: `persistence/useBoards.test.tsx` (match to empty, and a stale
answer arriving late) and `test-setup.test.ts`.

## Known limitations

- Gemini/AI is unchanged and still only tested against mocks; no paid API call was made.
- Artwork is procedural vector art, not photography. Objects cannot be rotated, so layouts are axis-aligned.
- Pictures you add are stored inside the board (data URI), so large boards with many pictures grow.
- Verified in headless Chromium on desktop width only; mobile layouts were not screenshot-tested.
- I did not run a two-browser live collaboration session; realtime is covered by the server's automated tests.
