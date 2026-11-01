/**
 * Gradient fills for shapes.
 *
 * A gradient is stored as ONE short string in the flat `fillGradient` field, so concurrent edits to
 * other fields of the same object still merge per field. The grammar is deliberately tiny and is
 * parsed strictly: anything that does not match is rejected, so a stored value can never smuggle
 * markup or CSS into the SVG export.
 *
 *   linear:<angle>|<colour>@<pos>|<colour>@<pos>[|...]
 *   radial:0|<colour>@<pos>|<colour>@<pos>[|...]
 *
 * Angles follow CSS: 0 points up, 90 points right, 180 points down. Positions run 0..1 and must
 * not decrease. Colours are `#rgb`, `#rrggbb`, `#rrggbbaa` or `rgb()/rgba()` without spaces.
 */

export interface GradientStop {
  color: string;
  at: number;
}

export interface Gradient {
  kind: 'linear' | 'radial';
  /** Degrees, CSS convention. Ignored for radial gradients. */
  angle: number;
  stops: GradientStop[];
}

export const GRADIENT_MAX_LENGTH = 200;
export const GRADIENT_MAX_STOPS = 5;

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB = /^rgba?\((?:\d{1,3}),(?:\d{1,3}),(?:\d{1,3})(?:,(?:0|1|0?\.\d{1,3}|1\.0{1,3}))?\)$/;

/** Colours allowed inside a gradient (a strict subset of CSS colours; no spaces, no functions). */
export function isGradientColor(value: string): boolean {
  if (HEX.test(value)) return true;
  if (!RGB.test(value)) return false;
  const channels = value.slice(value.indexOf('(') + 1, -1).split(',');
  return channels.slice(0, 3).every((c) => Number(c) <= 255);
}

export function parseGradient(value: string): Gradient | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > GRADIENT_MAX_LENGTH) {
    return null;
  }
  const parts = value.split('|');
  const head = /^(linear|radial):(-?\d{1,3}(?:\.\d{1,2})?)$/.exec(parts[0]!);
  if (!head) return null;
  const angle = Number(head[2]);
  if (!Number.isFinite(angle) || angle < -360 || angle > 360) return null;
  const rawStops = parts.slice(1);
  if (rawStops.length < 2 || rawStops.length > GRADIENT_MAX_STOPS) return null;

  const stops: GradientStop[] = [];
  let previous = 0;
  for (const raw of rawStops) {
    const at = raw.lastIndexOf('@');
    if (at <= 0) return null;
    const color = raw.slice(0, at);
    const pos = Number(raw.slice(at + 1));
    if (!isGradientColor(color)) return null;
    if (!Number.isFinite(pos) || pos < 0 || pos > 1 || pos < previous) return null;
    previous = pos;
    stops.push({ color, at: pos });
  }
  return { kind: head[1] as Gradient['kind'], angle, stops };
}

export function isValidGradient(value: string): boolean {
  return parseGradient(value) !== null;
}

const trim = (n: number): string => String(Math.round(n * 1000) / 1000);

export function formatGradient(g: Gradient): string {
  const head = `${g.kind}:${trim(g.kind === 'radial' ? 0 : g.angle)}`;
  return [head, ...g.stops.map((s) => `${s.color}@${trim(s.at)}`)].join('|');
}

/** Convenience for authors: a linear gradient string from evenly spaced colours. */
export function linearGradient(angle: number, ...colors: string[]): string {
  const n = colors.length;
  return formatGradient({
    kind: 'linear',
    angle,
    stops: colors.map((color, i) => ({ color, at: n === 1 ? 0 : i / (n - 1) })),
  });
}

export function radialGradient(...colors: string[]): string {
  const n = colors.length;
  return formatGradient({
    kind: 'radial',
    angle: 0,
    stops: colors.map((color, i) => ({ color, at: n === 1 ? 0 : i / (n - 1) })),
  });
}

export interface GradientLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * The gradient line for a box, using the CSS rule: it passes through the centre at the given angle
 * and is long enough that the corners take the first and last stop colours exactly. The canvas
 * renderer and the SVG exporter both use this, so they agree.
 */
export function linearGradientLine(
  angle: number,
  x: number,
  y: number,
  width: number,
  height: number,
): GradientLine {
  const rad = (angle * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;
  const cx = x + width / 2;
  const cy = y + height / 2;
  return { x1: cx - dx * half, y1: cy - dy * half, x2: cx + dx * half, y2: cy + dy * half };
}

/** CSS for previewing a stored gradient (swatches, panels). Empty string if it is not valid. */
export function gradientCss(value: string): string {
  const g = parseGradient(value);
  if (!g) return '';
  const stops = g.stops.map((s) => `${s.color} ${Math.round(s.at * 100)}%`).join(', ');
  return g.kind === 'radial'
    ? `radial-gradient(circle at 50% 50%, ${stops})`
    : `linear-gradient(${g.angle}deg, ${stops})`;
}
