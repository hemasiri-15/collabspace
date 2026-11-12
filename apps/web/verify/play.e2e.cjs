/* eslint-disable */
/**
 * Draw & Guess end-to-end in two real browser contexts against a RUNNING app (server :4000, web :5173).
 * Run from apps/web:  node verify/play.e2e.cjs   (needs Playwright + Chromium, not a repo dependency).
 * Rooms are in-memory, so this touches no stored data. SHOTS=<dir> saves screenshots.
 */
const { chromium } = require('playwright');
const out = process.env.SHOTS || '.';
const BASE = 'http://127.0.0.1:5173';
let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail));
};

(async () => {
  const browser = await chromium.launch();
  const mk = async (name) => {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => check(`${name}: no page error`, false, e.message));
    return { ctx, page, name };
  };
  const A = await mk('host');
  const B = await mk('guest');

  await A.page.goto(`${BASE}/play`);
  check(
    'note says rooms are temporary',
    /temporary/i.test(await A.page.getByRole('note').innerText()),
  );
  await A.page.getByLabel('Your name').fill('Asha');
  await A.page.getByRole('button', { name: 'Create room' }).click();
  await A.page.waitForURL(/\/play\/[A-Z0-9]{5}$/);
  const code = A.page.url().split('/').pop();
  await A.page.getByRole('button', { name: 'Start game' }).waitFor();
  check('host lobby shows code', (await A.page.locator('.play-code-big').innerText()) === code);
  check(
    'start disabled with one player',
    await A.page.getByRole('button', { name: 'Start game' }).isDisabled(),
  );

  await B.page.goto(`${BASE}/play`);
  await B.page.getByLabel('Your name').fill('Ben');
  await B.page.getByLabel('Room code').fill(code);
  await B.page.getByRole('button', { name: 'Join', exact: true }).click();
  await B.page.waitForURL(new RegExp(`/play/${code}$`));
  await B.page.getByText('Waiting for the host').waitFor();
  check(
    'guest cannot start',
    (await B.page.getByRole('button', { name: 'Start game' }).count()) === 0,
  );
  await A.page.getByText('Ben').first().waitFor();

  // Shorten the game for the test.
  await A.page.getByLabel('Rounds').selectOption('1');
  await A.page.getByLabel('Seconds to draw').selectOption('30');
  await A.page.getByRole('button', { name: 'Start game' }).click();

  // Whoever is the drawer sees word choices.
  await Promise.race([
    A.page.getByRole('group', { name: 'Word choices' }).waitFor(),
    B.page.getByRole('group', { name: 'Word choices' }).waitFor(),
  ]);
  const aDraws = (await A.page.getByRole('group', { name: 'Word choices' }).count()) > 0;
  const D = aDraws ? A : B;
  const G = aDraws ? B : A;
  check(
    'guesser sees no word choices',
    (await G.page.getByRole('group', { name: 'Word choices' }).count()) === 0,
  );
  const word = await D.page
    .getByRole('group', { name: 'Word choices' })
    .getByRole('button')
    .first()
    .innerText();
  await D.page.getByRole('group', { name: 'Word choices' }).getByRole('button').first().click();

  await D.page.getByRole('toolbar', { name: 'Drawing tools' }).waitFor();
  await G.page.getByLabel('Word hint').waitFor();
  const hint = await G.page.getByLabel('Word hint').innerText();
  check(
    'guesser hint hides the word',
    !hint.toLowerCase().includes(word.toLowerCase()) && /_/.test(hint),
    hint,
  );
  const guesserHtml = await G.page.content();
  check(
    'word not anywhere in guesser DOM',
    !guesserHtml.toLowerCase().includes(`>${word.toLowerCase()}<`),
  );
  check('guesser has no drawing tools', (await G.page.getByRole('toolbar').count()) === 0);

  // Draw a stroke; the guesser's canvas must change.
  const snap = async (p) => p.locator('canvas.play-canvas').evaluate((c) => c.toDataURL());
  const before = await snap(G.page);
  const box = await D.page.locator('canvas.play-canvas').boundingBox();
  await D.page.mouse.move(box.x + 100, box.y + 100);
  await D.page.mouse.down();
  for (let i = 0; i < 20; i++) await D.page.mouse.move(box.x + 100 + i * 12, box.y + 100 + i * 6);
  await D.page.mouse.up();
  await G.page.waitForFunction(
    (b) => document.querySelector('canvas.play-canvas').toDataURL() !== b,
    before,
    { timeout: 5000 },
  );
  check('stroke appears on the guesser canvas in real time', true);
  await G.page.screenshot({ path: `${out}/play-guesser.png` });

  // Undo removes it for the guesser too.
  await D.page.getByRole('button', { name: 'Undo' }).click();
  await G.page.waitForFunction(
    (b) => document.querySelector('canvas.play-canvas').toDataURL() === b,
    before,
    { timeout: 5000 },
  );
  check('undo is mirrored', true);

  // Wrong guess lands in the feed; a close/right one scores.
  await G.page.getByLabel('Your guess').fill('qqqqqqq');
  await G.page.getByRole('button', { name: 'Guess' }).click();
  await D.page.getByText('qqqqqqq').waitFor();
  check('wrong guess visible to the drawer', true);

  // Refresh the guesser: the per-tab seat rejoins.
  await G.page.reload();
  await G.page.getByLabel('Word hint').waitFor();
  check('guesser rejoined after refresh', true);

  await G.page.getByLabel('Your guess').fill(word);
  await G.page.getByRole('button', { name: 'Guess' }).click();
  await G.page
    .locator('.play-word')
    .getByText(/The word was/)
    .waitFor({ timeout: 10000 });
  check('turn reveals once everyone has guessed', true);
  await D.page.screenshot({ path: `${out}/play-drawer-reveal.png` });
  const scores = await G.page.locator('.play-scores li strong').allInnerTexts();
  check(
    'scores recorded',
    scores.some((s) => Number(s) >= 50),
    scores,
  );

  // Second turn: roles swap. Let it time out quickly by skipping choice (auto-pick at 15 s is slow), so just finish via leave.
  await D.page.getByRole('button', { name: 'Leave' }).click();
  await D.page.waitForURL(/\/play$/);
  // Remaining player is told the room state continues; leaving the last player removes the room.
  await G.page.getByRole('button', { name: 'Leave' }).click();
  await G.page.waitForURL(/\/play$/);
  const C = await mk('late');
  await C.page.goto(`${BASE}/play/${code}`);
  await C.page.getByLabel('Your name').fill('Late');
  await C.page.getByRole('button', { name: 'Join', exact: true }).click();
  await C.page
    .getByText(/not available|No room/)
    .first()
    .waitFor();
  check('room is gone after everyone leaves', true);

  await browser.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
