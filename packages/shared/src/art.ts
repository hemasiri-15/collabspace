/**
 * Built-in artwork for `image` objects.
 *
 * Every piece here is original, procedural vector art authored for CollabSpace: there is no third
 * party imagery, nothing is downloaded and nothing depends on a remote URL. An image object stores
 * only a tiny reference such as `art:aurora?a=1b1464&b=7c3aed&c=22d3ee&s=4`; the SVG is generated
 * on demand, deterministically, at the size it is drawn. Colours and the seed vary the output, so
 * one generator yields many distinct pictures.
 *
 * The output is a standalone, script-free SVG string. Every number is computed here and every
 * colour is validated, so nothing from a stored reference can inject markup.
 */

export const ART_NAMES = [
  'aurora',
  'dunes',
  'peaks',
  'city',
  'contour',
  'bokeh',
  'synth',
  'blobs',
  'rays',
  'halftone',
  'forest',
  'geo',
] as const;
export type ArtName = (typeof ART_NAMES)[number];

export interface ArtParams {
  a: string;
  b: string;
  c: string;
  s: number;
}

export interface ParsedArt {
  name: ArtName;
  params: ArtParams;
}

/** Largest embedded raster (data URI) an image object may carry. Keeps documents small. */
export const MAX_IMAGE_DATA_LENGTH = 400_000;
export const MAX_IMAGE_SRC_LENGTH = MAX_IMAGE_DATA_LENGTH + 64;

const HEX6 = /^[0-9a-fA-F]{6}$/;

const DEFAULTS: Record<ArtName, ArtParams> = {
  aurora: { a: '0b1d3a', b: '7c3aed', c: '22d3ee', s: 1 },
  dunes: { a: 'ff7a59', b: '7c2d6b', c: 'ffd29d', s: 1 },
  peaks: { a: '1e3a5f', b: 'f59e8b', c: 'fde7c8', s: 1 },
  city: { a: '120f2e', b: 'e0407b', c: 'ffcf6b', s: 1 },
  contour: { a: '10131f', b: '8b5cf6', c: '38bdf8', s: 1 },
  bokeh: { a: '0b0b18', b: 'f472b6', c: '60a5fa', s: 1 },
  synth: { a: '1a0b3a', b: 'ff3d81', c: 'ffd166', s: 1 },
  blobs: { a: 'f6efe4', b: 'f4845f', c: '3d5a80', s: 1 },
  rays: { a: '16213e', b: 'ffb703', c: 'fb8500', s: 1 },
  halftone: { a: 'f4efe6', b: 'e63946', c: '1d3557', s: 1 },
  forest: { a: '0f2a2e', b: '5eead4', c: 'fef3c7', s: 1 },
  geo: { a: 'f3ead8', b: 'e4572e', c: '17476b', s: 1 },
};

export function artSrc(name: ArtName, params: Partial<ArtParams> = {}): string {
  const p = { ...DEFAULTS[name], ...params };
  const hex = (h: string) => h.replace('#', '').toLowerCase();
  return `art:${name}?a=${hex(p.a)}&b=${hex(p.b)}&c=${hex(p.c)}&s=${Math.round(p.s)}`;
}

export function parseArtSrc(src: string): ParsedArt | null {
  if (!src.startsWith('art:') || src.length > 96) return null;
  const [rawName, query = ''] = src.slice(4).split('?');
  if (!ART_NAMES.includes(rawName as ArtName)) return null;
  const name = rawName as ArtName;
  const params: ArtParams = { ...DEFAULTS[name] };
  if (query) {
    for (const pair of query.split('&')) {
      const [k, v = ''] = pair.split('=');
      if ((k === 'a' || k === 'b' || k === 'c') && HEX6.test(v)) params[k] = v.toLowerCase();
      else if (k === 's' && /^\d{1,3}$/.test(v)) params.s = Number(v);
      else return null;
    }
  }
  return { name, params };
}

const DATA_IMAGE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

/** The only image sources a board may contain: built-in art, or a small embedded raster. */
export function isAllowedImageSrc(src: string): boolean {
  if (src.startsWith('art:')) return parseArtSrc(src) !== null;
  return src.length <= MAX_IMAGE_SRC_LENGTH && DATA_IMAGE.test(src);
}

// ------------------------------------------------------------------------------------------
// helpers

const r2 = (n: number): string => String(Math.round(n * 100) / 100);

function rng(seed: number): () => number {
  let t = (seed * 2654435761 + 1013904223) >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Accepts `rrggbb` or `#rrggbb` (mix() returns the latter, so results can be mixed again). */
const rgb = (hex: string): [number, number, number] => {
  const h = hex.startsWith('#') ? hex.slice(1) : hex;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const toHex = (c: [number, number, number]): string =>
  '#' +
  c
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

/** Blend two 6-digit hex colours; t=0 gives `a`, t=1 gives `b`. */
function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

interface Ctx {
  w: number;
  h: number;
  p: ArtParams;
  rand: () => number;
  uid: string;
}

const id = (c: Ctx, n: string): string => `${c.uid}${n}`;

function lin(c: Ctx, n: string, stops: [number, string, number?][], vertical = true): string {
  const s = stops
    .map(
      ([o, col, op]) =>
        `<stop offset="${o}" stop-color="${col}"${op === undefined ? '' : ` stop-opacity="${op}"`}/>`,
    )
    .join('');
  return `<linearGradient id="${id(c, n)}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}">${s}</linearGradient>`;
}

function rad(c: Ctx, n: string, stops: [number, string, number?][]): string {
  const s = stops
    .map(
      ([o, col, op]) =>
        `<stop offset="${o}" stop-color="${col}"${op === undefined ? '' : ` stop-opacity="${op}"`}/>`,
    )
    .join('');
  return `<radialGradient id="${id(c, n)}">${s}</radialGradient>`;
}

const blur = (c: Ctx, n: string, sd: number): string =>
  `<filter id="${id(c, n)}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${r2(sd)}"/></filter>`;

/** A smooth ridge across the width as a closed path filled down to the bottom edge. */
function ridge(
  c: Ctx,
  base: number,
  amp: number,
  freq: number,
  phase: number,
  fill: string,
): string {
  const { w, h } = c;
  const steps = 24;
  let d = `M0 ${r2(h)} L0 ${r2(base)}`;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * w;
    const y =
      base +
      Math.sin(i * freq + phase) * amp * 0.6 +
      Math.sin(i * freq * 2.3 + phase * 1.7) * amp * 0.4;
    d += ` L${r2(x)} ${r2(y)}`;
  }
  d += ` L${r2(w)} ${r2(h)} Z`;
  return `<path d="${d}" fill="${fill}"/>`;
}

// ------------------------------------------------------------------------------------------
// generators

function aurora(c: Ctx): string {
  const { w, h, p, rand } = c;
  let o = `<defs>${lin(c, 'sky', [
    [0, mix(p.a, '000000', 0.35)],
    [1, mix(p.a, p.b, 0.28)],
  ])}${blur(c, 'bl', Math.min(w, h) * 0.022)}`;
  const ribbons = 4;
  for (let i = 0; i < ribbons; i++) {
    const col = i % 2 === 0 ? p.b : p.c;
    o += lin(c, `r${i}`, [
      [0, '#' + col, 0],
      [0.45, '#' + col, 0.85],
      [1, '#' + col, 0],
    ]);
  }
  o += `</defs><rect width="${w}" height="${h}" fill="url(#${id(c, 'sky')})"/>`;
  const stars = Math.round((w * h) / 9000);
  for (let i = 0; i < Math.min(90, stars); i++) {
    o += `<circle cx="${r2(rand() * w)}" cy="${r2(rand() * h * 0.7)}" r="${r2(0.4 + rand() * 1.3)}" fill="#fff" opacity="${r2(0.25 + rand() * 0.7)}"/>`;
  }
  o += `<g filter="url(#${id(c, 'bl')})">`;
  for (let i = 0; i < ribbons; i++) {
    const y0 = h * (0.16 + i * 0.12) + rand() * h * 0.05;
    const amp = h * (0.07 + rand() * 0.06);
    const ph = rand() * 6;
    const thick = h * (0.12 + rand() * 0.08);
    let top = '';
    let bottom = '';
    const steps = 18;
    for (let k = 0; k <= steps; k++) {
      const x = (k / steps) * w;
      const y = y0 + Math.sin(k * 0.55 + ph) * amp;
      top += `${k === 0 ? 'M' : 'L'}${r2(x)} ${r2(y)} `;
      bottom = `L${r2(x)} ${r2(y + thick + Math.sin(k * 0.9 + ph) * amp * 0.3)} ` + bottom;
    }
    o += `<path d="${top}${bottom}Z" fill="url(#${id(c, `r${i}`)})" opacity="${r2(0.55 + rand() * 0.35)}"/>`;
  }
  o += `</g>`;
  o += ridge(c, h * 0.86, h * 0.05, 0.5, rand() * 5, mix(p.a, '000000', 0.7));
  o += ridge(c, h * 0.93, h * 0.035, 0.7, rand() * 5, mix(p.a, '000000', 0.85));
  return o;
}

function dunes(c: Ctx): string {
  const { w, h, p, rand } = c;
  let o = `<defs>${lin(c, 'sky', [
    [0, mix(p.b, '000000', 0.2)],
    [0.55, '#' + p.a],
    [1, mix(p.a, p.c, 0.6)],
  ])}${rad(c, 'sun', [
    [0, '#' + p.c],
    [0.55, '#' + p.c, 0.9],
    [1, '#' + p.c, 0],
  ])}</defs><rect width="${w}" height="${h}" fill="url(#${id(c, 'sky')})"/>`;
  const sx = w * (0.3 + rand() * 0.4);
  const sy = h * (0.38 + rand() * 0.1);
  const sr = Math.min(w, h) * (0.16 + rand() * 0.05);
  o += `<circle cx="${r2(sx)}" cy="${r2(sy)}" r="${r2(sr * 2.4)}" fill="url(#${id(c, 'sun')})" opacity="0.55"/>`;
  o += `<circle cx="${r2(sx)}" cy="${r2(sy)}" r="${r2(sr)}" fill="${mix(p.c, 'ffffff', 0.35)}"/>`;
  const layers = 5;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    o += ridge(
      c,
      h * (0.52 + t * 0.34),
      h * (0.05 + (1 - t) * 0.04),
      0.35 + t * 0.2,
      rand() * 6,
      mix(mix(p.a, p.b, 0.35), mix(p.b, '000000', 0.7), t),
    );
  }
  return o;
}

function peaks(c: Ctx): string {
  const { w, h, p, rand } = c;
  let o = `<defs>${lin(c, 'sky', [
    [0, mix(p.a, '000000', 0.25)],
    [0.7, mix(p.a, p.b, 0.55)],
    [1, '#' + p.c],
  ])}${lin(c, 'haze', [
    [0, '#' + p.c, 0],
    [1, '#' + p.c, 0.45],
  ])}</defs><rect width="${w}" height="${h}" fill="url(#${id(c, 'sky')})"/>`;
  o += `<circle cx="${r2(w * (0.2 + rand() * 0.6))}" cy="${r2(h * 0.22)}" r="${r2(Math.min(w, h) * 0.09)}" fill="${mix(p.c, 'ffffff', 0.5)}" opacity="0.92"/>`;
  const layers = 4;
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1);
    const base = h * (0.46 + t * 0.34);
    const col = mix(mix(p.a, p.b, 0.45), mix(p.a, '000000', 0.8), t);
    let d = `M0 ${r2(h)} L0 ${r2(base)}`;
    const count = 5 + l * 2;
    for (let i = 0; i <= count; i++) {
      const x = (i / count) * w;
      const peak = base - h * (0.14 + rand() * 0.22) * (1 - t * 0.4);
      d += ` L${r2(x - w / count / 2)} ${r2(peak)} L${r2(x)} ${r2(base + rand() * h * 0.03)}`;
    }
    d += ` L${r2(w)} ${r2(h)} Z`;
    o += `<path d="${d}" fill="${col}"/>`;
    o += `<rect x="0" y="${r2(base - h * 0.04)}" width="${w}" height="${r2(h * 0.14)}" fill="url(#${id(c, 'haze')})" opacity="${r2(0.6 - t * 0.4)}"/>`;
  }
  return o;
}

function city(c: Ctx): string {
  const { w, h, p, rand } = c;
  let o = `<defs>${lin(c, 'sky', [
    [0, mix(p.a, '000000', 0.4)],
    [0.7, '#' + p.a],
    [1, mix(p.a, p.b, 0.7)],
  ])}${rad(c, 'glow', [
    [0, '#' + p.b, 0.8],
    [1, '#' + p.b, 0],
  ])}</defs><rect width="${w}" height="${h}" fill="url(#${id(c, 'sky')})"/>`;
  o += `<ellipse cx="${r2(w * 0.5)}" cy="${r2(h * 0.78)}" rx="${r2(w * 0.7)}" ry="${r2(h * 0.35)}" fill="url(#${id(c, 'glow')})"/>`;
  let windows = 0;
  for (let layer = 0; layer < 2; layer++) {
    const col = layer === 0 ? mix(p.a, p.b, 0.25) : mix(p.a, '000000', 0.7);
    const base = h * (layer === 0 ? 0.9 : 1);
    let x = -w * 0.02;
    while (x < w) {
      const bw = w * (0.05 + rand() * 0.08);
      const bh = h * (layer === 0 ? 0.18 + rand() * 0.34 : 0.1 + rand() * 0.2);
      o += `<rect x="${r2(x)}" y="${r2(base - bh)}" width="${r2(bw)}" height="${r2(bh + h * 0.1)}" fill="${col}"/>`;
      if (layer === 1 && windows < 140) {
        const cols = Math.max(1, Math.floor(bw / (w * 0.022)));
        const rows = Math.max(1, Math.floor(bh / (h * 0.035)));
        for (let i = 0; i < cols; i++) {
          for (let j = 0; j < rows; j++) {
            if (rand() < 0.42 && windows < 140) {
              windows++;
              o += `<rect x="${r2(x + bw * 0.12 + (i * (bw * 0.8)) / cols)}" y="${r2(base - bh + h * 0.012 + j * h * 0.035)}" width="${r2(w * 0.01)}" height="${r2(h * 0.014)}" fill="#${p.c}" opacity="${r2(0.5 + rand() * 0.5)}"/>`;
            }
          }
        }
      }
      x += bw * (0.9 + rand() * 0.2);
    }
  }
  return o;
}

function contour(c: Ctx): string {
  const { w, h, p, rand } = c;
  let o = `<defs>${lin(c, 'bg', [
    [0, mix(p.a, '000000', 0.2)],
    [1, mix(p.a, p.b, 0.18)],
  ])}</defs><rect width="${w}" height="${h}" fill="url(#${id(c, 'bg')})"/>`;
  const lines = 16;
  const ph = rand() * 6;
  for (let i = 0; i < lines; i++) {
    const t = i / (lines - 1);
    let d = '';
    for (let k = 0; k <= 30; k++) {
      const x = (k / 30) * w;
      const y =
        h * (0.12 + t * 0.76) +
        Math.sin(k * 0.32 + ph + t * 3) * h * 0.07 * (0.4 + t) +
        Math.sin(k * 0.13 + ph * 2) * h * 0.05;
      d += `${k === 0 ? 'M' : 'L'}${r2(x)} ${r2(y)} `;
    }
    o += `<path d="${d}" fill="none" stroke="${mix(p.b, p.c, t)}" stroke-width="${r2(Math.max(1, Math.min(w, h) * 0.004))}" opacity="${r2(0.35 + t * 0.55)}"/>`;
  }
  return o;
}

function bokeh(c: Ctx): string {
  const { w, h, p, rand } = c;
  let o = `<defs>${lin(c, 'bg', [
    [0, mix(p.a, '000000', 0.3)],
    [1, mix(p.a, p.b, 0.22)],
  ])}${blur(c, 'bl', Math.min(w, h) * 0.012)}</defs><rect width="${w}" height="${h}" fill="url(#${id(c, 'bg')})"/><g filter="url(#${id(c, 'bl')})">`;
  const cols = [p.b, p.c, mix(p.b, p.c, 0.5)];
  for (let i = 0; i < 28; i++) {
    const r = Math.min(w, h) * (0.03 + rand() * rand() * 0.16);
    o += `<circle cx="${r2(rand() * w)}" cy="${r2(rand() * h)}" r="${r2(r)}" fill="#${cols[i % 3]!.replace('#', '')}" opacity="${r2(0.18 + rand() * 0.5)}"/>`;
  }
  return o + '</g>';
}

function synth(c: Ctx): string {
  const { w, h, p } = c;
  const horizon = h * 0.62;
  let o = `<defs>${lin(c, 'sky', [
    [0, mix(p.a, '000000', 0.4)],
    [1, mix(p.a, p.b, 0.55)],
  ])}${lin(c, 'sun', [
    [0, '#' + p.c],
    [1, '#' + p.b],
  ])}<mask id="${id(c, 'm')}"><rect width="${w}" height="${h}" fill="#fff"/>`;
  const sr = Math.min(w, h) * 0.26;
  const sy = horizon - sr * 0.25;
  for (let i = 0; i < 6; i++) {
    o += `<rect x="0" y="${r2(sy + sr * (0.1 + i * 0.16))}" width="${w}" height="${r2(sr * (0.015 + i * 0.012))}" fill="#000"/>`;
  }
  o += `</mask></defs><rect width="${w}" height="${h}" fill="url(#${id(c, 'sky')})"/>`;
  o += `<circle cx="${r2(w / 2)}" cy="${r2(sy)}" r="${r2(sr)}" fill="url(#${id(c, 'sun')})" mask="url(#${id(c, 'm')})"/>`;
  o += `<rect x="0" y="${r2(horizon)}" width="${w}" height="${r2(h - horizon)}" fill="${mix(p.a, '000000', 0.55)}"/>`;
  const stroke = `stroke="#${p.c}" stroke-width="${r2(Math.max(1, w * 0.0025))}" opacity="0.8"`;
  for (let i = -10; i <= 10; i++) {
    o += `<line x1="${r2(w / 2 + i * w * 0.02)}" y1="${r2(horizon)}" x2="${r2(w / 2 + i * w * 0.2)}" y2="${r2(h)}" ${stroke}/>`;
  }
  for (let j = 1; j <= 7; j++) {
    const y = horizon + (h - horizon) * Math.pow(j / 7, 2);
    o += `<line x1="0" y1="${r2(y)}" x2="${w}" y2="${r2(y)}" ${stroke}/>`;
  }
  return o;
}

function blobs(c: Ctx): string {
  const { w, h, p, rand } = c;
  let o = `<rect width="${w}" height="${h}" fill="#${p.a}"/>`;
  const cols = [p.b, p.c, mix(p.b, p.a, 0.5), mix(p.c, p.a, 0.4), mix(p.b, p.c, 0.5)];
  for (let i = 0; i < 5; i++) {
    const cx = rand() * w;
    const cy = rand() * h;
    const r = Math.min(w, h) * (0.18 + rand() * 0.24);
    const pts = 7;
    const P: [number, number][] = [];
    for (let k = 0; k < pts; k++) {
      const a = (k / pts) * Math.PI * 2;
      const rr = r * (0.7 + rand() * 0.5);
      P.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    let d = `M${r2((P[0]![0] + P[pts - 1]![0]) / 2)} ${r2((P[0]![1] + P[pts - 1]![1]) / 2)}`;
    for (let k = 0; k < pts; k++) {
      const a = P[k]!;
      const b = P[(k + 1) % pts]!;
      d += ` Q${r2(a[0])} ${r2(a[1])} ${r2((a[0] + b[0]) / 2)} ${r2((a[1] + b[1]) / 2)}`;
    }
    o += `<path d="${d} Z" fill="${cols[i]!.startsWith('#') ? cols[i] : '#' + cols[i]}" opacity="${r2(0.82 + rand() * 0.18)}"/>`;
  }
  for (let i = 0; i < 26; i++) {
    o += `<circle cx="${r2(rand() * w)}" cy="${r2(rand() * h)}" r="${r2(Math.min(w, h) * (0.004 + rand() * 0.008))}" fill="${i % 2 ? '#' + p.c : '#fff'}" opacity="0.8"/>`;
  }
  return o;
}

function rays(c: Ctx): string {
  const { w, h, p, rand } = c;
  const cx = w * (0.4 + rand() * 0.2);
  const cy = h * 0.84;
  const R = Math.hypot(w, h);
  let o = `<defs>${lin(c, 'bg', [
    [0, mix(p.a, '000000', 0.3)],
    [1, mix(p.a, p.b, 0.35)],
  ])}${rad(c, 'g', [
    [0, '#' + p.b, 0.9],
    [1, '#' + p.b, 0],
  ])}</defs><rect width="${w}" height="${h}" fill="url(#${id(c, 'bg')})"/>`;
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI + (i / n) * Math.PI;
    const a1 = a0 + (Math.PI / n) * 0.5;
    o += `<path d="M${r2(cx)} ${r2(cy)} L${r2(cx + Math.cos(a0) * R)} ${r2(cy + Math.sin(a0) * R)} L${r2(cx + Math.cos(a1) * R)} ${r2(cy + Math.sin(a1) * R)} Z" fill="#${i % 2 ? p.b : p.c}" opacity="${r2(0.1 + rand() * 0.16)}"/>`;
  }
  o += `<circle cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(Math.min(w, h) * 0.5)}" fill="url(#${id(c, 'g')})"/>`;
  o += `<circle cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(Math.min(w, h) * 0.13)}" fill="#${p.c}"/>`;
  return (
    o +
    `<rect x="0" y="${r2(cy + Math.min(w, h) * 0.13)}" width="${w}" height="${r2(h)}" fill="${mix(p.a, '000000', 0.6)}"/>`
  );
}

function halftone(c: Ctx): string {
  const { w, h, p, rand } = c;
  let o = `<rect width="${w}" height="${h}" fill="#${p.a}"/>`;
  const step = Math.max(10, Math.min(w, h) / 22);
  const angle = rand() * Math.PI;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const max = Math.abs(w * ux) + Math.abs(h * uy);
  let count = 0;
  for (let y = step / 2; y < h; y += step) {
    for (let x = step / 2; x < w; x += step) {
      const t = Math.max(0, Math.min(1, (x * ux + y * uy) / max + (uy < 0 || ux < 0 ? 0.5 : 0)));
      const r = step * 0.5 * (0.12 + 0.88 * t);
      if (count++ > 2600) break;
      o += `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}" fill="#${(x + y) % (step * 4) < step * 2 ? p.b : p.c}"/>`;
    }
  }
  return o;
}

function forest(c: Ctx): string {
  const { w, h, p, rand } = c;
  let o = `<defs>${lin(c, 'sky', [
    [0, mix(p.a, '000000', 0.3)],
    [1, mix(p.a, p.b, 0.4)],
  ])}${rad(c, 'moon', [
    [0, '#' + p.c, 0.9],
    [1, '#' + p.c, 0],
  ])}${lin(c, 'mist', [
    [0, '#' + p.b, 0],
    [1, '#' + p.b, 0.35],
  ])}</defs><rect width="${w}" height="${h}" fill="url(#${id(c, 'sky')})"/>`;
  const mx = w * (0.25 + rand() * 0.5);
  o += `<circle cx="${r2(mx)}" cy="${r2(h * 0.25)}" r="${r2(Math.min(w, h) * 0.3)}" fill="url(#${id(c, 'moon')})"/><circle cx="${r2(mx)}" cy="${r2(h * 0.25)}" r="${r2(Math.min(w, h) * 0.07)}" fill="#${p.c}"/>`;
  for (let row = 0; row < 4; row++) {
    const t = row / 3;
    const base = h * (0.5 + t * 0.34);
    const col = mix(mix(p.a, p.b, 0.25), '000000', 0.35 + t * 0.55);
    const tw = w * (0.05 - t * 0.015);
    for (let x = -tw; x < w + tw; x += tw * (0.7 + rand() * 0.4)) {
      const th = h * (0.16 + rand() * 0.18) * (1 + t * 0.35);
      o += `<path d="M${r2(x - tw / 2)} ${r2(base)} L${r2(x)} ${r2(base - th)} L${r2(x + tw / 2)} ${r2(base)} Z" fill="${col}"/>`;
    }
    o += `<rect x="0" y="${r2(base)}" width="${w}" height="${r2(h - base)}" fill="${col}"/>`;
    o += `<rect x="0" y="${r2(base - h * 0.1)}" width="${w}" height="${r2(h * 0.14)}" fill="url(#${id(c, 'mist')})" opacity="${r2(0.8 - t * 0.5)}"/>`;
  }
  return o;
}

function geo(c: Ctx): string {
  const { w, h, p, rand } = c;
  let o = `<rect width="${w}" height="${h}" fill="#${p.a}"/>`;
  const cell = Math.min(w, h) / 3;
  const cols = [p.b, p.c, mix(p.b, p.a, 0.55), mix(p.c, p.a, 0.5), '17181c'];
  for (let gy = 0; gy * cell < h; gy++) {
    for (let gx = 0; gx * cell < w; gx++) {
      const x = gx * cell;
      const y = gy * cell;
      const col = cols[Math.floor(rand() * cols.length)]!;
      const fill = col.startsWith('#') ? col : '#' + col;
      const kind = Math.floor(rand() * 5);
      const q = r2(cell);
      if (kind === 0)
        o += `<circle cx="${r2(x + cell / 2)}" cy="${r2(y + cell / 2)}" r="${r2(cell / 2)}" fill="${fill}"/>`;
      else if (kind === 1)
        o += `<path d="M${r2(x)} ${r2(y + cell)} A${q} ${q} 0 0 1 ${r2(x + cell)} ${r2(y)} L${r2(x + cell)} ${r2(y + cell)} Z" fill="${fill}"/>`;
      else if (kind === 2)
        o += `<path d="M${r2(x)} ${r2(y)} A${q} ${q} 0 0 0 ${r2(x + cell)} ${r2(y + cell)} L${r2(x)} ${r2(y + cell)} Z" fill="${fill}"/>`;
      else if (kind === 3)
        o += `<rect x="${r2(x + cell * 0.15)}" y="${r2(y + cell * 0.15)}" width="${r2(cell * 0.7)}" height="${r2(cell * 0.7)}" fill="${fill}"/>`;
      else
        o += `<path d="M${r2(x)} ${r2(y + cell)} L${r2(x + cell / 2)} ${r2(y)} L${r2(x + cell)} ${r2(y + cell)} Z" fill="${fill}"/>`;
    }
  }
  return o;
}

const GENERATORS: Record<ArtName, (c: Ctx) => string> = {
  aurora,
  dunes,
  peaks,
  city,
  contour,
  bokeh,
  synth,
  blobs,
  rays,
  halftone,
  forest,
  geo,
};

/**
 * Standalone SVG markup for a built-in artwork reference, drawn at `width` x `height`.
 * `uid` prefixes internal ids so several pictures can share one SVG document (the exporter).
 * Returns null for anything that is not a valid `art:` reference.
 */
export function renderArtSvg(src: string, width: number, height: number, uid = 'a'): string | null {
  const parsed = parseArtSrc(src);
  if (!parsed) return null;
  const w = Math.max(8, Math.min(4096, Math.round(width)));
  const h = Math.max(8, Math.min(4096, Math.round(height)));
  const safeUid = uid.replace(/[^A-Za-z0-9]/g, '').slice(0, 24) || 'a';
  const ctx: Ctx = {
    w,
    h,
    p: parsed.params,
    rand: rng(parsed.params.s + parsed.name.length * 97),
    uid: safeUid + '-',
  };
  const inner = GENERATORS[parsed.name](ctx);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none">${inner}</svg>`;
}
