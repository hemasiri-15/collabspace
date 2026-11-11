/* eslint-disable */
/**
 * Batch B (asset library) end-to-end check against a RUNNING app (server :4000, web :5173).
 * Run from apps/web:  node verify/batchB.e2e.cjs   (needs Playwright + Chromium, not a repo dependency).
 * Creates a scratch whiteboard through the UI; never touches existing boards.
 */
const { chromium } = require('playwright');
const out = process.env.SHOTS || '.';
let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail));
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto('http://127.0.0.1:5173/');
  await p
    .getByRole('button', { name: /New whiteboard/ })
    .first()
    .click();
  await p.waitForTimeout(1500);
  const layers = async () => {
    await p.getByRole('button', { name: 'Layers', exact: true }).click();
    const n = await p.locator('.layers-list > li').count();
    await p.getByRole('button', { name: 'Close layers' }).click();
    // opening Layers closes the asset panel (they share the left edge); reopen it
    await p.getByRole('button', { name: 'Assets', exact: true }).click();
    return n;
  };
  check('new board starts empty', (await layers()) === 0, null);
  await p.getByRole('button', { name: 'Assets', exact: true }).click(); // layers() reopened it: close, then verify toggle
  check(
    'toggle closes the panel',
    !(await p.getByRole('complementary', { name: 'Asset library' }).isVisible()),
    null,
  );
  await p.getByRole('button', { name: 'Assets', exact: true }).click();
  check(
    'panel opens',
    await p.getByRole('complementary', { name: 'Asset library' }).isVisible(),
    null,
  );

  await p.getByRole('button', { name: 'Add New' }).click();
  await p.waitForTimeout(300);
  check('badge adds 3 objects', (await layers()) === 3, await layers());
  check(
    'inserted group is selected and offers Ungroup',
    await p
      .getByRole('button', { name: /Ungroup/ })
      .first()
      .isVisible()
      .catch(() => false),
    null,
  );

  // background
  await p.getByRole('button', { name: 'Add Aurora' }).click();
  await p.waitForTimeout(300);
  check('background adds 1 image (4 total)', (await layers()) === 4, null);

  // undo removes only the last insertion
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(300);
  check('undo removes the background only', (await layers()) === 3, null);
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(300);
  check('undo removes the whole badge in one step', (await layers()) === 0, null);

  // search + palette + favourite + recents
  await p.getByRole('searchbox', { name: 'Search assets' }).fill('ribbon');
  check(
    'search narrows to Ribbon',
    (await p.getByRole('button', { name: 'Add Ribbon' }).isVisible()) &&
      (await p.locator('.assets-grid > li').count()) === 1,
    null,
  );
  await p.getByRole('button', { name: 'Favourite Ribbon' }).click();
  await p.getByRole('searchbox', { name: 'Search assets' }).fill('');
  await p.getByRole('button', { name: 'Add Ribbon' }).click();
  await p.screenshot({ path: `${out}/batchB-assets.png` });

  // persistence across reload
  await p.reload();
  await p.waitForTimeout(1500);
  await p.getByRole('button', { name: 'Assets', exact: true }).click();
  await p.getByRole('tab', { name: 'Favourites' }).click();
  check(
    'favourite survives reload',
    await p.getByRole('button', { name: 'Unfavourite Ribbon' }).isVisible(),
    null,
  );
  await p.getByRole('tab', { name: 'Recent' }).click();
  check(
    'recent survives reload',
    await p.getByRole('button', { name: 'Add Ribbon' }).isVisible(),
    null,
  );
  await p.getByRole('tab', { name: 'Backgrounds' }).click();
  await p.getByLabel('Asset palette').selectOption('sunset');
  await p.getByRole('button', { name: 'Add Synthwave' }).click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}/batchB-board.png` });
  check('no console/page errors', errors.length === 0, errors.slice(0, 3));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})();
