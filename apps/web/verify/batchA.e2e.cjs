/* eslint-disable */
/**
 * Batch A end-to-end check in a real browser against a RUNNING app (server on :4000, web on :5173).
 * Run from apps/web:  node verify/batchA.e2e.cjs     (needs Playwright + Chromium, not a repo dependency).
 * It creates a new scratch whiteboard through the UI; it never touches existing boards.
 */
const { chromium } = require('playwright');
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail));
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto('http://127.0.0.1:5173/');
  await p
    .getByRole('button', { name: /New whiteboard/ })
    .first()
    .click();
  await p.waitForURL(/\/board|\/b\//, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(1500);
  const canvas = p.locator('canvas').first();
  const box = await canvas.boundingBox();
  const at = (x, y) => ({ x: box.x + x, y: box.y + y });
  const drag = async (a, c) => {
    const A = at(a.x, a.y),
      C = at(c.x, c.y);
    await p.mouse.move(A.x, A.y);
    await p.mouse.down();
    await p.mouse.move((A.x + C.x) / 2, (A.y + C.y) / 2, { steps: 4 });
    await p.mouse.move(C.x, C.y, { steps: 4 });
    await p.mouse.up();
  };
  const field = (name) => p.getByRole('textbox', { name });
  // 1. draw a rectangle, select it
  await p.keyboard.press('r');
  await drag({ x: 500, y: 300 }, { x: 700, y: 400 });
  await p.keyboard.press('v');
  await p
    .getByRole('button', { name: /^Fill colour:/ })
    .nth(2)
    .click(); // a solid fill, so the inside can be clicked
  await await field('Rotation in degrees').waitFor({ timeout: 5000 });
  check(
    'Inspector shows rotation and opacity for a rectangle',
    (await field('Opacity in percent').inputValue()) === '100' &&
      (await field('Rotation in degrees').inputValue()) === '0',
    null,
  );
  // 2. set rotation + opacity through the Inspector
  await field('Rotation in degrees').fill('30');
  await field('Rotation in degrees').press('Enter');
  await field('Opacity in percent').fill('50');
  await field('Opacity in percent').press('Enter');
  check(
    'rotation/opacity fields keep their values',
    (await field('Rotation in degrees').inputValue()) === '30' &&
      (await field('Opacity in percent').inputValue()) === '50',
    null,
  );
  await p.screenshot({ path: require('os').tmpdir() + '/a-rotated.png' });
  // 3. rotate handle drag: handle is 26px above top edge, rotated 30deg about centre (600,350)
  const half = 50,
    gap = 26,
    rad = (30 * Math.PI) / 180;
  const hx = 600 + Math.sin(rad) * (half + gap),
    hy = 350 - Math.cos(rad) * (half + gap);
  // drag to the right of the centre => +90 (quarter turn clockwise from upright)
  await drag({ x: hx, y: hy }, { x: 720, y: 350 });
  const afterDrag = await field('Rotation in degrees').inputValue();
  check(
    'dragging the rotate handle sets the angle to the pointer direction (~90)',
    Math.abs(Number(afterDrag) - 90) < 1.5,
    afterDrag,
  );
  // undo restores 30
  await p.keyboard.press('Control+z');
  check(
    'rotate-handle drag is one undo step (back to 30)',
    (await field('Rotation in degrees').inputValue()) === '30',
    await field('Rotation in degrees').inputValue(),
  );
  // 4. copy / paste with real keyboard clipboard events
  await p
    .locator('canvas')
    .first()
    .click({ position: { x: 600, y: 350 } });
  await p.keyboard.press('Control+c');
  await p.keyboard.press('Control+v');
  await p.waitForTimeout(200);
  await p.keyboard.press('Control+v');
  await p.waitForTimeout(200);
  await p
    .getByRole('button', { name: /layers/i })
    .first()
    .click()
    .catch(() => {});
  await p.waitForTimeout(300);
  const layers = await p.locator('.layers-list li').count();
  check(
    'Ctrl+C then Ctrl+V twice leaves 3 objects, pasted ones keep rotation/opacity',
    layers === 3 &&
      (await field('Rotation in degrees').inputValue()) === '30' &&
      (await field('Opacity in percent').inputValue()) === '50',
    { layers },
  );
  // 5. paste plain text becomes a text box
  await p.evaluate(() => navigator.clipboard.writeText('Hello from the clipboard'));
  await p.keyboard.press('Control+v');
  await p.waitForTimeout(300);
  check(
    'pasting plain text adds a text object',
    (await p.locator('.layers-list li').count()) === 4,
    await p.locator('.layers-list li').count(),
  );
  // 6. lock: Ctrl+L, then drag attempt does not move
  await p.keyboard.press('Escape');
  await p.mouse.click(at(600, 350).x, at(600, 350).y);
  await p.keyboard.press('Control+l');
  const lockedNote = await p.getByText(/Locked\. Unlock/).count();
  check('Ctrl+L locks and the Inspector says so', lockedNote === 1, lockedNote);
  const xBefore = await field('X position')
    .inputValue()
    .catch(() => null);
  await drag({ x: 600, y: 350 }, { x: 650, y: 400 });
  const xAfter = await field('X position')
    .inputValue()
    .catch(() => null);
  check('a locked object does not move when dragged', xBefore === xAfter, { xBefore, xAfter });
  await p.screenshot({ path: require('os').tmpdir() + '/a-locked.png' });
  await p.keyboard.press('Control+l');
  check('Ctrl+L again unlocks', (await p.getByText(/Locked\. Unlock/).count()) === 0, null);
  // 7. group: select the other two by marquee, Ctrl+G, click one -> both
  await p.keyboard.press('Escape');
  await p.keyboard.press('Control+a');
  await p.keyboard.press('Control+g');
  await p.mouse.click(at(1000, 700).x, at(1000, 700).y);
  await p.mouse.click(at(600, 350).x, at(600, 350).y);
  const head = await p.locator('.inspector-head strong').innerText();
  check(
    'after Ctrl+A, Ctrl+G, clicking one member selects the whole group',
    /objects/.test(head),
    head,
  );
  await p.keyboard.press('Control+Shift+g');
  await p.mouse.click(at(1000, 700).x, at(1000, 700).y);
  await p.mouse.click(at(600, 350).x, at(600, 350).y);
  const head2 = await p.locator('.inspector-head strong').innerText();
  check('after ungroup, clicking selects one object', !/objects/.test(head2), head2);
  // 8. persistence: wait for autosave then reload and re-select
  await p.waitForTimeout(3000);
  await p.reload();
  await p.waitForTimeout(2000);
  await p.mouse.click(at(600, 350).x, at(600, 350).y);
  const rotAfter = await field('Rotation in degrees')
    .inputValue()
    .catch(() => 'none');
  check('rotation survives reload', rotAfter === '30', rotAfter);
  await p.goto('http://127.0.0.1:5173/');
  await p.waitForTimeout(1500);
  const resume = p.getByRole('link', { name: /^Continue/ });
  check(
    'dashboard offers Continue for the most recent real project and it opens the board',
    (await resume.count()) === 1 && (await resume.getAttribute('href')).startsWith('/board/'),
    await resume.count(),
  );
  check('no page errors', errors.length === 0, errors.slice(0, 3));
  await b.close();
  const bad = results.filter((r) => !r.ok);
  console.log(`${results.length - bad.length}/${results.length} passed`);
  process.exit(bad.length ? 1 : 0);
})();
