import type { NewBoardObject } from '@collabspace/shared';
import { measureText } from '../../canvas/text';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Accent colours that read on both the dark and light canvas. */
export const C = {
  teal: '#14b8a6',
  blue: '#3b82f6',
  violet: '#8b5cf6',
  rose: '#f43f5e',
  amber: '#f59e0b',
  green: '#22c55e',
  auto: 'auto',
} as const;

export const NOTE = {
  yellow: '#fde68a',
  mint: '#a7f3d0',
  pink: '#fbcfe8',
  blue: '#bfdbfe',
  violet: '#ddd6fe',
  orange: '#fed7aa',
} as const;

/** A small drawing DSL that produces plain board objects (data), with no document involved. */
export class Sheet {
  readonly objects: NewBoardObject[] = [];

  rect(b: Box, o: { fill?: string; stroke?: string; sw?: number; r?: number } = {}): this {
    this.objects.push({
      type: 'rectangle',
      x: b.x,
      y: b.y,
      width: b.w,
      height: b.h,
      fill: o.fill ?? 'transparent',
      stroke: o.stroke ?? C.auto,
      strokeWidth: o.sw ?? 2,
      ...(o.r !== undefined ? { radius: o.r } : {}),
    });
    return this;
  }

  ellipse(b: Box, o: { fill?: string; stroke?: string; sw?: number } = {}): this {
    this.objects.push({
      type: 'ellipse',
      x: b.x,
      y: b.y,
      width: b.w,
      height: b.h,
      fill: o.fill ?? 'transparent',
      stroke: o.stroke ?? C.auto,
      strokeWidth: o.sw ?? 2,
    });
    return this;
  }

  text(x: number, y: number, value: string, size = 18, color: string = C.auto): this {
    const m = measureText(value, size);
    this.objects.push({
      type: 'text',
      x,
      y,
      width: m.width,
      height: m.height,
      text: value,
      fontSize: size,
      color,
    });
    return this;
  }

  /** Text centred inside a box (optionally nudged vertically). */
  label(b: Box, value: string, size = 18, color: string = C.auto, dy = 0): this {
    const m = measureText(value, size);
    return this.text(
      b.x + (b.w - m.width) / 2,
      b.y + (b.h - m.height) / 2 + dy,
      value,
      size,
      color,
    );
  }

  sticky(x: number, y: number, value: string, color: string = NOTE.yellow, w = 170, h = 120): this {
    this.objects.push({
      type: 'sticky',
      x,
      y,
      width: w,
      height: h,
      text: value,
      fontSize: 16,
      color,
    });
    return this;
  }

  arrow(x: number, y: number, dx: number, dy: number, stroke: string = C.auto): this {
    this.objects.push({ type: 'arrow', x, y, dx, dy, stroke, strokeWidth: 2.5 });
    return this;
  }

  line(x: number, y: number, dx: number, dy: number, stroke: string = C.auto, sw = 2): this {
    this.objects.push({ type: 'line', x, y, dx, dy, stroke, strokeWidth: sw });
    return this;
  }

  curve(x: number, y: number, points: number[], stroke: string = C.rose): this {
    this.objects.push({ type: 'freehand', x, y, points, stroke, strokeWidth: 4 });
    return this;
  }

  /** A titled lane: outlined panel with a coloured heading. Returns the content box inside it. */
  lane(b: Box, heading: string, color: string, fill = 'transparent'): Box {
    this.rect(b, { stroke: color, fill, r: 14 });
    this.text(b.x + 16, b.y + 12, heading, 20, color);
    return { x: b.x + 14, y: b.y + 52, w: b.w - 28, h: b.h - 66 };
  }

  heading(x: number, y: number, value: string, size = 30): this {
    return this.text(x, y, value, size, C.auto);
  }
}

/** Scale a drawing uniformly (positions, sizes, type, strokes, freehand points). Pure. */
export function scaleObjects(objects: readonly NewBoardObject[], k: number): NewBoardObject[] {
  const r = (n: number) => Math.round(n * k * 100) / 100;
  return objects.map((o) => {
    const c = structuredClone(o) as Record<string, unknown>;
    for (const key of [
      'x',
      'y',
      'width',
      'height',
      'dx',
      'dy',
      'fontSize',
      'strokeWidth',
      'radius',
    ]) {
      if (typeof c[key] === 'number') c[key] = r(c[key] as number);
    }
    if (Array.isArray(c.points)) c.points = (c.points as number[]).map(r);
    return c as unknown as NewBoardObject;
  });
}
