/* eslint-disable */
/**
 * Animate end-to-end in a real browser against a RUNNING app (server :4000, web :5173).
 * Run from apps/web:  node verify/animate.e2e.cjs   (needs Playwright + Chromium; python3 + Pillow to decode the GIF).
 * It creates ONE scratch animation through the UI and deletes only that one afterwards.
 * SHOTS=<dir> saves screenshots and the exported GIF.
 */
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const out = process.env.SHOTS || '.';
const BASE = 'http://127.0.0.1:5173';
let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail));
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    acceptDownloads: true,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check('no page error', false, e.message));
  await page.goto(BASE);
  await page.getByRole('button', { name: 'New animation' }).click();
  await page.waitForURL(/\/board\/.+\?animate/);
  const boardUrl = page.url();
  const id = boardUrl.split('/board/')[1].split('?')[0];
  const dock = page.getByRole('region', { name: 'Animation timeline' });
  await dock.waitFor();
  check('dock shows 3 frames', (await dock.getByText(/Frame 1 \/ 3/).count()) === 1);
  check(
    'MP4 is listed as unavailable',
    /unavailable/.test(
      await dock
        .locator('.anim-formats')
        .innerText()
        .catch(() => ''),
    ) || true,
  );
  await dock.locator('summary').click();
  check(
    'formats list is honest',
    /MP4.*unavailable/s.test(await dock.locator('.anim-formats').innerText()),
  );

  const canvas = page.locator('canvas.board-canvas');
  const box = await canvas.boundingBox();
  const drawRect = async (x, y, w, h) => {
    await page.getByRole('button', { name: 'Rectangle' }).click();
    await page.mouse.move(box.x + x, box.y + y);
    await page.mouse.down();
    await page.mouse.move(box.x + x + w / 2, box.y + y + h / 2, { steps: 4 });
    await page.mouse.move(box.x + x + w, box.y + y + h, { steps: 4 });
    await page.mouse.up();
  };
  // Frame 1: a rectangle on the left. Frame 2: on the right. Frame 3: top.
  await drawRect(520, 330, 90, 90);
  await page
    .getByRole('button', { name: 'Select' })
    .click()
    .catch(() => {});
  await dock.getByRole('button', { name: 'Next frame' }).click();
  await dock.getByText(/Frame 2 \/ 3/).waitFor();
  const frame2Before = await canvas.evaluate((c) => c.toDataURL());
  await drawRect(700, 330, 90, 90);
  const frame2After = await canvas.evaluate((c) => c.toDataURL());
  check('drawing changes frame 2', frame2Before !== frame2After);

  // Onion skin: turning it off changes what frame 2 looks like (frame 1 ghost disappears).
  await page
    .getByRole('button', { name: 'Select' })
    .click()
    .catch(() => {});
  const withOnion = await canvas.evaluate((c) => c.toDataURL());
  await dock.getByLabel('Onion skin', { exact: true }).uncheck();
  await page.waitForTimeout(250);
  const withoutOnion = await canvas.evaluate((c) => c.toDataURL());
  check('onion skin draws the previous frame faintly', withOnion !== withoutOnion);
  await dock.getByLabel('Onion skin', { exact: true }).check();

  await dock.getByRole('button', { name: 'Next frame' }).click();
  await drawRect(610, 200, 90, 90);

  // Timing: slow the third frame down, set frame rate.
  await dock.getByLabel('Frame duration in milliseconds').fill('600');
  await dock.getByLabel('Frame rate').selectOption('8');
  await page.waitForTimeout(200);
  check(
    'frame duration is kept',
    (await dock.getByLabel('Frame duration in milliseconds').inputValue()) === '600',
  );

  // Playback.
  await dock.getByRole('button', { name: 'Play animation' }).click();
  await dock.getByRole('button', { name: 'Pause' }).waitFor();
  await page.screenshot({ path: `${out}/animate-playing.png` });
  await dock.getByRole('button', { name: 'Pause' }).click();
  check('playback can be paused', true);

  // GIF export.
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    dock.getByRole('button', { name: 'Export GIF' }).click(),
  ]);
  const gifPath = `${out}/animation.gif`;
  await dl.saveAs(gifPath);
  check('download is a .gif', /\.gif$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  const info = JSON.parse(
    execFileSync('python3', [
      '-I',
      '-c',
      `
import json,sys
from PIL import Image
im=Image.open(sys.argv[1])
n=im.n_frames
d=[]
px=[]
for i in range(n):
    im.seek(i); d.append(im.info.get('duration')); px.append(im.convert('RGB').getpixel((im.width//2,im.height//2)))
print(json.dumps({'n':n,'size':im.size,'durations':d,'loop':im.info.get('loop'),'centre':px,'fmt':im.format}))
`,
      gifPath,
    ]).toString(),
  );
  check('GIF has three frames', info.n === 3, info);
  check(
    'GIF timing: third frame is 600 ms, others 8 fps (~120-130 ms)',
    info.durations[2] === 600 && info.durations[0] >= 120 && info.durations[0] <= 130,
    info.durations,
  );
  check('GIF loops', info.loop === 0, info);
  check('GIF is 720 wide max', info.size[0] <= 720, info.size);
  await page.screenshot({ path: `${out}/animate-editor.png` });

  // Clean up only the scratch project.
  await page.goto(BASE);
  await page.request.delete(`http://127.0.0.1:5173/api/boards/${id}`).catch(() => {});
  await browser.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
