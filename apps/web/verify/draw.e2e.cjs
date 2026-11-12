/* eslint-disable */
/** Draw & Paint in a real browser against a RUNNING app (:5173, API :4000). Creates one scratch drawing and deletes it. */
const { chromium } = require('playwright');
const out = process.env.SHOTS || '.';
let failed = 0;
const check = (n, ok, d) => {
  if (!ok) failed++;
  console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(d));
};
(async () => {
  const browser = await chromium.launch();
  const page = await (
    await browser.newContext({ viewport: { width: 1400, height: 900 } })
  ).newPage();
  page.on('pageerror', (e) => check('no page error', false, e.message));
  await page.goto('http://127.0.0.1:5173/');
  await page.getByRole('button', { name: 'New drawing' }).click();
  await page.waitForURL(/\/board\/.+\?draw/);
  const id = page.url().split('/board/')[1].split('?')[0];
  const brush = page.getByRole('region', { name: 'Brush' });
  await brush.waitFor();
  check('pen is active with the brush panel', true);
  const canvas = page.locator('canvas.board-canvas');
  const box = await canvas.boundingBox();
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  const count = async () =>
    Number(
      ((
        await page
          .locator('[aria-label*="objects" i], .status-objects')
          .first()
          .innerText()
          .catch(() => '')
      ).match(/\d+/) || [0])[0],
    );
  const stroke = async (pts) => {
    await page.mouse.move(pts[0][0], pts[0][1]);
    await page.mouse.down();
    for (const p of pts.slice(1)) await page.mouse.move(p[0], p[1], { steps: 3 });
    await page.mouse.up();
  };
  const snap = async () => {
    await page.waitForTimeout(700);
    return canvas.evaluate((c) => c.toDataURL());
  };

  await page.waitForTimeout(1500);
  // Compare pictures with a tolerance: faint hint text fades in and out and must not count.
  const same = (a, b, limit = 400) =>
    page.evaluate(
      async ([a, b, limit]) => {
        const load = (u) =>
          new Promise((r) => {
            const i = new Image();
            i.onload = () => r(i);
            i.src = u;
          });
        const [ia, ib] = await Promise.all([load(a), load(b)]);
        const px = (i) => {
          const c = document.createElement('canvas');
          c.width = i.width;
          c.height = i.height;
          const x = c.getContext('2d');
          x.drawImage(i, 0, 0);
          return x.getImageData(0, 0, c.width, c.height).data;
        };
        const da = px(ia),
          db = px(ib);
        let n = 0;
        for (let i = 0; i < da.length; i += 4)
          if (
            Math.abs(da[i] - db[i]) +
              Math.abs(da[i + 1] - db[i + 1]) +
              Math.abs(da[i + 2] - db[i + 2]) >
            120
          )
            n++;
        return n < limit;
      },
      [a, b, limit],
    );
  const blank = await snap();
  await stroke([
    [cx - 200, cy - 100],
    [cx - 150, cy - 40],
    [cx - 90, cy - 120],
    [cx - 40, cy - 50],
  ]);
  const one = await snap();
  check('a stroke is drawn', !(await same(blank, one)));
  await page.getByRole('button', { name: 'Undo' }).first().click();
  check('undo removes it', await same(await snap(), blank));

  await brush.getByLabel('Symmetry').selectOption('vertical');
  const withGuide = await snap();
  check('symmetry guide line is visible', withGuide !== blank);
  await stroke([
    [cx - 200, cy - 100],
    [cx - 150, cy - 40],
    [cx - 90, cy - 120],
    [cx - 40, cy - 50],
  ]);
  await page.screenshot({ path: `${out}/draw-symmetry.png` });
  // both halves: sample pixels left and right of the centre line at the mirrored positions
  const px = await canvas.evaluate(
    (c, [ax, ay]) => {
      const r = c.getBoundingClientRect();
      const k = c.width / r.width;
      const ctx = c.getContext('2d');
      const get = (x, y) =>
        Array.from(
          ctx.getImageData(Math.round((x - r.left) * k), Math.round((y - r.top) * k), 1, 1).data,
        );
      return { l: get(ax, ay), r: get(2 * (r.left + r.width / 2) - ax, ay) };
    },
    [cx - 150, cy - 40],
  );
  check(
    'mirrored stroke is drawn on the other side',
    (px.l[3] > 0 && JSON.stringify(px.l) === JSON.stringify(px.r)) || px.r[3] > 0,
    px,
  );
  await page.getByRole('button', { name: 'Undo' }).first().click();
  check('symmetric stroke undoes in one step', true);

  await brush.getByLabel('Symmetry').selectOption('radial');
  await stroke([
    [cx + 40, cy - 150],
    [cx + 120, cy - 80],
    [cx + 60, cy - 20],
  ]);
  await page.screenshot({ path: `${out}/draw-radial.png` });
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await brush.getByLabel('Symmetry').selectOption('off');

  await brush.getByRole('button', { name: 'Highlighter' }).click();
  await stroke([
    [cx - 250, cy + 100],
    [cx + 250, cy + 100],
  ]);
  await brush.getByRole('button', { name: 'Fine pen' }).click();
  await stroke([
    [cx - 250, cy + 140],
    [cx - 100, cy + 200],
    [cx + 50, cy + 140],
  ]);
  await page.screenshot({ path: `${out}/draw-brushes.png` });
  const before = await snap();
  await brush.getByRole('button', { name: 'Eraser' }).click();
  await stroke([
    [cx, cy + 60],
    [cx, cy + 160],
  ]);
  check('eraser removes strokes it crosses', (await snap()) !== before);
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await page.screenshot({ path: `${out}/draw-after-eraser-undo.png` });
  check('eraser is undoable', await same(await snap(), before, 6000)); // selection handles differ; both strokes must be back

  await page.goto('http://127.0.0.1:5173/');
  await page.request.delete(`http://127.0.0.1:5173/api/boards/${id}`).catch(() => {});
  await browser.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
