/** Shared font settings so measuring and drawing always agree. */
export const FONT_FAMILY =
  'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';
export const LINE_HEIGHT = 1.3;

export function fontString(size: number, weight = 500): string {
  return `${weight} ${size}px ${FONT_FAMILY}`;
}

let measureCtx: CanvasRenderingContext2D | null | undefined;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (measureCtx === undefined) {
    measureCtx =
      typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  return measureCtx ?? null;
}

/** Width of one line of text. Falls back to a rough estimate where no canvas exists (tests, SSR). */
export function measureLine(text: string, fontSize: number, weight = 500): number {
  const ctx = getMeasureContext();
  if (!ctx) return text.length * fontSize * 0.56;
  ctx.font = fontString(fontSize, weight);
  return ctx.measureText(text).width;
}

/** Size of a (possibly multi-line) block of text without wrapping. */
export function measureText(
  text: string,
  fontSize: number,
  weight = 500,
): { width: number; height: number } {
  const lines = text.split('\n');
  const width = Math.max(...lines.map((l) => measureLine(l, fontSize, weight)));
  return { width, height: lines.length * fontSize * LINE_HEIGHT };
}

/**
 * Greedy word wrap. Honors explicit newlines and splits words longer than the line.
 * `measure` is injected so the function is testable without a canvas.
 */
export function wrapLines(
  measure: (s: string) => number,
  text: string,
  maxWidth: number,
): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (paragraph === '') {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate) <= maxWidth || !line) {
        line = candidate;
        // A single word wider than the line is broken by characters.
        while (measure(line) > maxWidth && line.length > 1) {
          let cut = line.length - 1;
          while (cut > 1 && measure(line.slice(0, cut)) > maxWidth) cut--;
          out.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      } else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}
