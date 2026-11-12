/* eslint-disable */
/** Learn in a real browser against a RUNNING web app (:5173). Run from apps/web: node verify/learn.e2e.cjs */
const { chromium } = require('playwright');
const out = process.env.SHOTS || '.';
let failed = 0;
const check = (n, ok, d) => {
  if (!ok) failed++;
  console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(d));
};
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 1000 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check('no page error', false, e.message));
  await page.goto('http://127.0.0.1:5173/');
  await page.getByRole('link', { name: 'Open Learn' }).click();
  await page.waitForURL(/\/learn$/);
  check('local-only note', /this device only/.test(await page.getByRole('note').innerText()));
  await page.getByRole('link', { name: /Start: Confident lines/ }).click();
  await page.getByRole('heading', { name: 'Straight lines' }).waitFor();
  const c = page.locator('canvas.play-canvas');
  const before = await c.evaluate((e) => e.toDataURL());
  const b = await c.boundingBox();
  await page.mouse.move(b.x + 80, b.y + 100);
  await page.mouse.down();
  await page.mouse.move(b.x + 400, b.y + 100, { steps: 6 });
  await page.mouse.move(b.x + 700, b.y + 100, { steps: 6 });
  await page.mouse.up();
  check('drawing changes the canvas', before !== (await c.evaluate((e) => e.toDataURL())));
  const guideOff = await (async () => {
    await page.getByRole('slider', { name: 'Guide strength' }).fill('0');
    return c.evaluate((e) => e.toDataURL());
  })();
  check(
    'guide strength changes the picture',
    guideOff !==
      (await (async () => {
        await page.getByRole('slider', { name: 'Guide strength' }).fill('1');
        return c.evaluate((e) => e.toDataURL());
      })()),
  );
  await page.screenshot({ path: `${out}/learn-lesson.png` });
  await page.getByRole('button', { name: 'Mark done and continue' }).click();
  await page.getByRole('heading', { name: 'Parallel lines' }).waitFor();
  await page.reload();
  await page.goto('http://127.0.0.1:5173/learn');
  check(
    'progress survives a reload',
    /1 of \d+ steps done/.test(await page.getByLabel('Your progress').innerText()),
  );
  check(
    'resume link points at the next step',
    (await page.getByRole('link', { name: /Continue: Confident lines/ }).getAttribute('href')) ===
      '/learn/lines?step=parallel',
  );
  await page.getByRole('link', { name: 'Open tracing practice' }).click();
  await page.getByRole('heading', { name: 'Trace an artwork' }).waitFor();
  await page.waitForTimeout(400);
  const tracing = await page.locator('canvas.play-canvas').evaluate((e) => e.toDataURL());
  await page.screenshot({ path: `${out}/learn-trace.png` });
  await page.getByRole('combobox', { name: 'Artwork' }).selectOption('city');
  await page.waitForTimeout(500);
  check(
    'artwork underlay renders and changes with the choice',
    tracing !== (await page.locator('canvas.play-canvas').evaluate((e) => e.toDataURL())),
  );
  await browser.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
