import type { NewBoardObject } from '../objects';

/**
 * Pure drawing helpers for the template generator. They produce plain board objects (data) and
 * need no canvas, so the server can generate and validate the catalogue.
 * Text is sized with the same fallback estimate the editor uses when no canvas exists.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const LINE_HEIGHT = 1.3;

export function textSize(text: string, fontSize: number): { width: number; height: number } {
  const lines = text.split('\n');
  const width = Math.max(...lines.map((l) => l.length)) * fontSize * 0.56;
  return { width: Math.round(width), height: Math.round(lines.length * fontSize * LINE_HEIGHT) };
}

/** Greedy word wrap by character budget (deterministic, no measurement needed). */
export function wrap(text: string, maxChars: number): string {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && (line + ' ' + word).length > maxChars) {
      out.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  return out.join('\n');
}

export const AUTO = 'auto';

/** The first stop's colour of a gradient string, as the solid fallback fill. */
function firstStop(gradient: string): string {
  const first = gradient.split('|')[1] ?? '#000000';
  return first.slice(0, first.lastIndexOf('@')).slice(0, 32) || '#000000';
}

/** A small DSL over board objects. Everything returns `this` so layouts read top to bottom. */
export class Sheet {
  readonly objects: NewBoardObject[] = [];

  rect(b: Box, o: { fill?: string; stroke?: string; sw?: number; r?: number } = {}): this {
    this.objects.push({
      type: 'rectangle',
      x: Math.round(b.x),
      y: Math.round(b.y),
      width: Math.round(b.w),
      height: Math.round(b.h),
      fill: o.fill ?? 'transparent',
      stroke: o.stroke ?? AUTO,
      strokeWidth: o.sw ?? 2,
      ...(o.r !== undefined ? { radius: o.r } : {}),
    });
    return this;
  }

  /** A rectangle filled with a gradient (`fill` is the solid fallback for old clients). */
  gradient(
    b: Box,
    gradient: string,
    o: { fallback?: string; stroke?: string; sw?: number; r?: number; ellipse?: boolean } = {},
  ): this {
    const base = {
      x: Math.round(b.x),
      y: Math.round(b.y),
      width: Math.round(b.w),
      height: Math.round(b.h),
      fill: o.fallback ?? firstStop(gradient),
      fillGradient: gradient,
      stroke: o.stroke ?? 'transparent',
      strokeWidth: o.sw ?? 0,
    };
    this.objects.push(
      o.ellipse
        ? { type: 'ellipse', ...base }
        : { type: 'rectangle', ...base, ...(o.r !== undefined ? { radius: o.r } : {}) },
    );
    return this;
  }

  /** A picture: built-in artwork (`art:`) or an embedded raster. `r` rounds the frame. */
  image(
    b: Box,
    src: string,
    o: { alt?: string; r?: number; fit?: 'cover' | 'contain' } = {},
  ): this {
    this.objects.push({
      type: 'image',
      x: Math.round(b.x),
      y: Math.round(b.y),
      width: Math.round(b.w),
      height: Math.round(b.h),
      src,
      ...(o.alt ? { alt: o.alt.slice(0, 200) } : {}),
      ...(o.fit ? { fit: o.fit } : {}),
      ...(o.r !== undefined ? { radius: Math.round(o.r) } : {}),
    });
    return this;
  }

  ellipse(b: Box, o: { fill?: string; stroke?: string; sw?: number } = {}): this {
    this.objects.push({
      type: 'ellipse',
      x: Math.round(b.x),
      y: Math.round(b.y),
      width: Math.round(b.w),
      height: Math.round(b.h),
      fill: o.fill ?? 'transparent',
      stroke: o.stroke ?? AUTO,
      strokeWidth: o.sw ?? 2,
    });
    return this;
  }

  text(x: number, y: number, value: string, size = 18, color: string = AUTO): this {
    const m = textSize(value, size);
    this.objects.push({
      type: 'text',
      x: Math.round(x),
      y: Math.round(y),
      width: m.width,
      height: m.height,
      text: value,
      fontSize: size,
      color,
    });
    return this;
  }

  /** Text centred inside a box. */
  label(b: Box, value: string, size = 18, color: string = AUTO): this {
    const m = textSize(value, size);
    return this.text(b.x + (b.w - m.width) / 2, b.y + (b.h - m.height) / 2, value, size, color);
  }

  /** Text whose right edge is `right`, for right-aligned layouts. */
  textRight(right: number, y: number, value: string, size = 18, color: string = AUTO): this {
    return this.text(right - textSize(value, size).width, y, value, size, color);
  }

  sticky(x: number, y: number, value: string, color: string, w = 190, h = 120, size = 16): this {
    this.objects.push({
      type: 'sticky',
      x: Math.round(x),
      y: Math.round(y),
      width: w,
      height: h,
      text: value,
      fontSize: size,
      color,
    });
    return this;
  }

  arrow(x: number, y: number, dx: number, dy: number, stroke: string = AUTO, sw = 2.5): this {
    this.objects.push({
      type: 'arrow',
      x: Math.round(x),
      y: Math.round(y),
      dx: Math.round(dx),
      dy: Math.round(dy),
      stroke,
      strokeWidth: sw,
    });
    return this;
  }

  line(x: number, y: number, dx: number, dy: number, stroke: string = AUTO, sw = 2): this {
    this.objects.push({
      type: 'line',
      x: Math.round(x),
      y: Math.round(y),
      dx: Math.round(dx),
      dy: Math.round(dy),
      stroke,
      strokeWidth: sw,
    });
    return this;
  }
}

/** Deterministic string hash (FNV-1a, 32 bit), used for stable ids and fingerprints. */
export function hash32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Stable, order-independent pick: the same inputs always give the same element. */
export function pick<T>(items: readonly T[], seed: number): T {
  return items[seed % items.length]!;
}
