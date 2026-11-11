/* global process, console, window, document, Image, URL, DOMMatrixReadOnly, getComputedStyle */
/**
 * Real-browser verification of rotation and group opacity (Chromium, real 2D canvas).
 *
 * Run from apps/web:   node verify/browserRender.mjs
 * Needs Playwright with Chromium available (it is not a dependency of this repo). Exit code 0 only
 * if every check passes. Nothing here is part of the app or its tests.
 *
 * Method: the exact reference for "object at opacity a" is "the same object drawn at opacity 1 on a
 * transparent canvas, then composited once at alpha a". The renderer's output must equal that
 * reference pixel for pixel, for rotated and unrotated objects, at several zooms, pixel ratios and
 * viewport offsets, near and across the canvas edge, after the shared offscreen layer has been used
 * by other, larger objects, and with sticky-note shadows.
 *
 * Tolerance: at the extreme vertices of a rotated stroked shape a round join is tangent to the pixel
 * grid, so anti-aliasing can differ by a few levels on a few dozen edge pixels between two drawing
 * paths that are mathematically identical. The comparison allows up to 0.1% of pixels to differ,
 * by at most 32 levels. A wrong fill, a clipped shadow or leftover pixels differ by far more.
 */
import { build } from 'vite';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.error(
    'Playwright is not installed here. Install it temporarily (e.g. in a scratch folder) and set NODE_PATH.',
  );
  process.exit(2);
}

const entry = fileURLToPath(new URL('./entry.ts', import.meta.url));
const out = await build({
  configFile: false,
  logLevel: 'silent',
  build: { write: false, lib: { entry, formats: ['iife'], name: 'Bundle', fileName: 'b' } },
});
const code = (Array.isArray(out) ? out[0] : out).output[0].code;
const editorOut = await build({
  configFile: false,
  logLevel: 'silent',
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    write: false,
    lib: {
      entry: fileURLToPath(new URL('./entryEditor.ts', import.meta.url)),
      formats: ['iife'],
      name: 'EditorBundle',
      fileName: 'e',
    },
  },
});
const editorCode = (Array.isArray(editorOut) ? editorOut[0] : editorOut).output[0].code;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<body style="margin:0"></body>');
await page.addScriptTag({ content: code });

const results = await page.evaluate(async () => {
  const { renderScene, exportBoardSvg, setLayerFactoryForTests } = window.P;
  const W = 400,
    H = 300;
  const clear = {
    background: 'rgba(0,0,0,0)',
    dot: 'rgba(0,0,0,0)',
    dotMajor: 'rgba(0,0,0,0)',
    ink: '#000',
    accent: '#000',
  };
  const white = { ...clear, background: '#ffffff' };
  const frame = { x: 120, y: 90, width: 160, height: 90 };
  const shape = (type, id, extra) => ({
    id,
    z: 1,
    ...frame,
    type,
    fill: '#3366cc',
    stroke: '#ffcc00',
    strokeWidth: 20,
    ...extra,
  });
  const sticky = (extra) => ({
    id: 's',
    z: 1,
    ...frame,
    type: 'sticky',
    text: 'Hello',
    fontSize: 18,
    color: '#fde68a',
    ...extra,
  });
  const text = (extra) => ({
    id: 't',
    z: 1,
    x: 120,
    y: 90,
    width: 120,
    height: 40,
    type: 'text',
    text: 'Hi there',
    fontSize: 28,
    color: '#000000',
    ...extra,
  });

  const make = (dpr) => {
    const c = document.createElement('canvas');
    c.width = W * dpr;
    c.height = H * dpr;
    return c;
  };
  const draw = (canvas, dpr, view, objects, palette) => {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    renderScene(ctx, { size: { width: W, height: H }, dpr, viewport: view, objects, palette });
    return ctx;
  };
  const pixels = (canvas) =>
    canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  const compare = (a, b) => {
    let max = 0,
      bad = 0;
    const box = { x0: 1e9, y0: 1e9, x1: -1, y1: -1 };
    const w = a.length / 4 / (a.length / 4 > W * H ? H * 2 : H); // pixels per row
    for (let i = 0; i < a.length; i++) {
      const d = Math.abs(a[i] - b[i]);
      if (d > max) max = d;
      if (d > 1) {
        bad++;
        const p = (i / 4) | 0;
        const x = p % w,
          y = (p / w) | 0;
        box.x0 = Math.min(box.x0, x);
        box.y0 = Math.min(box.y0, y);
        box.x1 = Math.max(box.x1, x);
        box.y1 = Math.max(box.y1, y);
      }
    }
    return { max, bad, ...(bad ? { box } : {}) };
  };
  // Reference: opaque on transparent, then one composite at alpha over white.
  const reference = (dpr, view, obj, alpha) => {
    const layer = make(dpr);
    draw(layer, dpr, view, [{ ...obj, opacity: undefined }], clear);
    const out = make(dpr);
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.globalAlpha = alpha;
    ctx.drawImage(layer, 0, 0);
    return pixels(out);
  };

  const checks = [];
  const record = (name, ok, detail) => checks.push({ name, ok, detail });

  const views = [
    { x: 0, y: 0, zoom: 1 },
    { x: 60, y: 40, zoom: 1.5 },
    { x: -40, y: -30, zoom: 0.5 }, // zoomed out: sticky shadow threshold
    { x: 200, y: 100, zoom: 1 }, // object straddles the canvas edge
  ];
  const objectsUnderTest = {
    'rect fill+stroke': (extra) => shape('rectangle', 'r', extra),
    'rounded rect': (extra) => shape('rectangle', 'rr', { radius: 24, ...extra }),
    ellipse: (extra) => shape('ellipse', 'e', extra),
    'rect gradient': (extra) =>
      shape('rectangle', 'g', {
        fillGradient: 'linear-gradient(45deg,#ff0000 0%,#0000ff 100%)',
        ...extra,
      }),
    sticky: (extra) => sticky(extra),
    text: (extra) => text(extra),
  };
  for (const dpr of [1, 2]) {
    for (const [vi, view] of views.entries()) {
      for (const [label, mk] of Object.entries(objectsUnderTest)) {
        for (const rotation of [undefined, 30, -135]) {
          const alpha = 0.5;
          const obj = mk({ rotation, opacity: alpha });
          const canvas = make(dpr);
          draw(canvas, dpr, view, [obj], white);
          const r = compare(pixels(canvas), reference(dpr, view, obj, alpha));
          record(
            `${label} rot=${rotation ?? 0} dpr=${dpr} view#${vi} matches the exact group-opacity reference`,
            r.max <= 32 && r.bad <= 0.001 * W * H * dpr * dpr,
            r,
          );
        }
      }
    }
  }

  // The overlap of fill and stroke is NOT darker than the stroke alone at that opacity.
  {
    const canvas = make(1);
    const obj = shape('rectangle', 'o', { opacity: 0.5, strokeWidth: 20 });
    draw(canvas, 1, views[0], [obj], white);
    const px = canvas.getContext('2d').getImageData(125, 135, 1, 1).data; // inside the stroke's inner half, over the fill
    const expect = [0.5 * 255 + 0.5 * 255, 0.5 * 204 + 0.5 * 255, 0.5 * 0 + 0.5 * 255];
    const ok = px.slice(0, 3).every((v, i) => Math.abs(v - expect[i]) <= 2);
    record('stroke over fill at opacity .5 is the stroke colour at .5 (no darker overlap)', ok, {
      got: Array.from(px.slice(0, 3)),
      expect,
    });
  }

  // Rotated shapes: no fill where only the unrotated corner or bounding box would be.
  {
    const canvas = make(1);
    const obj = shape('rectangle', 'h', { rotation: 45, opacity: 0.5, strokeWidth: 0 });
    draw(canvas, 1, { x: 0, y: 0, zoom: 1 }, [obj], white);
    const c = canvas.getContext('2d');
    const corner = c.getImageData(frame.x + 4, frame.y + 4, 1, 1).data; // the old unrotated top-left corner
    const centre = c.getImageData(frame.x + 80, frame.y + 45, 1, 1).data;
    record(
      'the unrotated corner is empty once rotated 45 degrees, the centre is filled',
      corner[0] === 255 && corner[1] === 255 && centre[0] < 200,
      { corner: Array.from(corner.slice(0, 3)), centre: Array.from(centre.slice(0, 3)) },
    );
  }

  // Reuse: a large object first (leaves the layer dirty), then a small one - no residue, equals a fresh render.
  {
    const small = shape('rectangle', 'sm', {
      x: 300,
      y: 200,
      width: 40,
      height: 30,
      opacity: 0.5,
      rotation: 20,
    });
    const big = sticky({ x: 10, y: 10, width: 360, height: 270, opacity: 0.5 });
    const canvas = make(1);
    draw(canvas, 1, views[0], [big], white);
    draw(canvas, 1, views[0], [small], white); // same canvas, same shared layer
    const afterBig = pixels(canvas);
    setLayerFactoryForTests(null); // forget the surface: a fresh layer
    const fresh = make(1);
    draw(fresh, 1, views[0], [small], white);
    const { max, bad } = compare(afterBig, pixels(fresh));
    record(
      'a small object after a large one leaves no residue (layer cleared and clipped)',
      max === 0,
      { max, bad },
    );
  }

  // No state leaks out of a frame, and no shadow lands on the next object.
  {
    const canvas = make(1);
    const ctx = draw(
      canvas,
      1,
      views[0],
      [
        sticky({ opacity: 0.4, rotation: 10 }),
        shape('rectangle', 'n', { x: 20, y: 20, width: 50, height: 50 }),
      ],
      white,
    );
    const t = ctx.getTransform();
    record(
      'canvas state after a frame is clean (alpha, shadow, transform)',
      ctx.globalAlpha === 1 &&
        ctx.shadowBlur === 0 &&
        ctx.shadowOffsetY === 0 &&
        t.a === 1 &&
        t.d === 1 &&
        t.e === 0 &&
        t.f === 0,
      { alpha: ctx.globalAlpha, shadow: ctx.shadowBlur },
    );
    // A plain neighbour is not shadowed: same as drawing it alone.
    const alone = make(1);
    draw(
      alone,
      1,
      views[0],
      [shape('rectangle', 'n', { x: 20, y: 20, width: 50, height: 50 })],
      white,
    );
    const a = canvas.getContext('2d').getImageData(0, 0, 100, 100).data;
    const b = alone.getContext('2d').getImageData(0, 0, 100, 100).data;
    record(
      'a plain object after a translucent sticky has no shadow or clip leaked onto it',
      compare(a, b).max === 0,
      compare(a, b),
    );
    // Clip is gone: a full-canvas fill afterwards covers everything.
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, W, H);
    const edge = ctx.getImageData(W - 1, H - 1, 1, 1).data;
    record(
      'no clip left behind on the visible canvas',
      edge[0] === 255 && edge[1] === 0,
      Array.from(edge.slice(0, 3)),
    );
  }

  // Canvas and SVG agree on rotated and translucent shapes (anti-aliasing aside).
  {
    const page = { width: W, height: H, background: '#ffffff' };
    for (const obj of [
      shape('rectangle', 'a', { rotation: 30, opacity: 0.5 }),
      shape('ellipse', 'b', { rotation: -60, opacity: 0.6 }),
      shape('rectangle', 'c', { opacity: 0.4 }),
    ]) {
      const canvas = make(1);
      draw(canvas, 1, views[0], [obj], white);
      const svg = exportBoardSvg([obj], { ink: '#000', background: '#ffffff', page });
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      await img.decode();
      const c2 = make(1);
      const x2 = c2.getContext('2d');
      x2.fillStyle = '#fff';
      x2.fillRect(0, 0, W, H);
      x2.drawImage(img, 0, 0);
      const a = pixels(canvas),
        s = pixels(c2);
      let big = 0;
      for (let i = 0; i < a.length; i += 4)
        if (
          Math.max(
            Math.abs(a[i] - s[i]),
            Math.abs(a[i + 1] - s[i + 1]),
            Math.abs(a[i + 2] - s[i + 2]),
          ) > 32
        )
          big++;
      const pct = (100 * big) / (a.length / 4);
      record(
        `canvas vs SVG ${obj.type} rot=${obj.rotation ?? 0} a=${obj.opacity}: under 0.5% of pixels differ visibly`,
        pct < 0.5,
        { pct: +pct.toFixed(3) },
      );
    }
  }
  return checks;
});

// ---- Rotated text editing in the real overlay (real focus, caret, selection and keyboard).
const editorChecks = [];
const check = (name, ok, detail) => editorChecks.push({ name, ok, detail });
const editor = await browser.newPage();
// A secure context (localhost) so crypto.randomUUID exists, as in the real app.
await editor.route('http://localhost/', (route) =>
  route.fulfill({ contentType: 'text/html', body: '<body style="margin:0"></body>' }),
);
await editor.goto('http://localhost/');
await editor.addScriptTag({ content: editorCode });
for (const kind of ['sticky', 'text']) {
  for (const rotation of [undefined, 30, -135, 90]) {
    const zoom = 2;
    await editor.evaluate(
      ([k, r, z]) => {
        document.body.innerHTML = '';
        const m = window.E.mountEditor(k, r, z);
        window.__m = m;
        m.controller.startEdit(m.obj.id);
      },
      [kind, rotation, zoom],
    );
    const box = editor.getByRole('textbox');
    await box.waitFor();
    const label = `${kind} rot=${rotation ?? 0}`;
    const info = await box.evaluate(
      (el, [, z]) => {
        const o = window.__m.doc.getObjects()[0];
        const rect = el.getBoundingClientRect();
        const cx = (o.x + o.width / 2) * z,
          cy = (o.y + o.height / 2) * z;
        const m = new DOMMatrixReadOnly(
          getComputedStyle(el).transform === 'none' ? undefined : getComputedStyle(el).transform,
        );
        return {
          centreDx: rect.left + rect.width / 2 - cx,
          centreDy: rect.top + rect.height / 2 - cy,
          angle: Math.round((Math.atan2(m.b, m.a) * 180) / Math.PI),
          focused: document.activeElement === el,
        };
      },
      [rotation ?? 0, zoom],
    );
    const want = (((((rotation ?? 0) + 180) % 360) + 360) % 360) - 180;
    const angleOk = Math.abs(info.angle - (want === -180 ? 180 : want)) <= 1;
    // The textarea of a TEXT box may be taller than its stored frame while typing, so allow its own growth for the centre.
    const centreTol = kind === 'text' ? 40 : 1;
    check(
      `${label}: overlay is rotated to match and centred on the object`,
      angleOk && Math.abs(info.centreDx) <= centreTol && Math.abs(info.centreDy) <= centreTol,
      info,
    );
    check(`${label}: focused on open`, info.focused, info);
    // Keyboard: type, select all, caret movement, backspace - in the rotated element.
    await box.press('Control+A');
    await box.pressSequentially('abc def');
    await box.press('Home');
    await box.press('ArrowRight');
    await box.press('ArrowRight');
    const caret = await box.evaluate((el) => ({
      v: el.value,
      s: el.selectionStart,
      e: el.selectionEnd,
    }));
    check(
      `${label}: typing, Home and arrows work`,
      caret.v === 'abc def' && caret.s === 2 && caret.e === 2,
      caret,
    );
    await box.press('Shift+End');
    const sel = await box.evaluate((el) => [el.selectionStart, el.selectionEnd]);
    check(`${label}: Shift+End selects to the end`, sel[0] === 2 && sel[1] === 7, sel);
    await box.press('Backspace');
    check(
      `${label}: Backspace deletes the selection`,
      (await box.inputValue()) === 'ab',
      await box.inputValue(),
    );
    // Clicking inside the rotated element's own centre keeps focus and places a caret.
    await box.click();
    check(
      `${label}: clicking the rotated box keeps focus`,
      await box.evaluate((el) => document.activeElement === el),
      null,
    );
    // Commit through blur: the text is saved and the rotation is untouched.
    await editor.evaluate(() => document.activeElement.blur());
    const saved = await editor.evaluate(() => {
      const o = window.__m.doc.getObjects()[0];
      return { text: o.text, rotation: o.rotation };
    });
    check(
      `${label}: blur commits the text and leaves the rotation as it was`,
      saved.text === 'ab' && saved.rotation === rotation,
      saved,
    );
  }
}
editorChecks.forEach((c) => results.push(c));

await browser.close();
const failed = results.filter((r) => !r.ok);
for (const r of failed) console.log('FAIL', r.name, JSON.stringify(r.detail));
console.log(`${results.length - failed.length}/${results.length} browser checks passed`);
process.exit(failed.length ? 1 : 0);
