import type { Theme } from '../theme/ThemeContext';

/** Canvas colours per theme. Keep in step with the CSS tokens in styles/global.css. */
export interface CanvasPalette {
  background: string;
  dot: string;
  dotMajor: string;
  /** What the special colour value `auto` resolves to: readable on this background. */
  ink: string;
  /** Selection chrome. */
  accent: string;
}

export const canvasPalettes: Record<Theme, CanvasPalette> = {
  dark: {
    background: '#0d1015',
    dot: 'rgba(255,255,255,0.10)',
    dotMajor: 'rgba(255,255,255,0.22)',
    ink: '#e6e9ef',
    accent: '#5eead4',
  },
  light: {
    background: '#fbfbfc',
    dot: 'rgba(15,23,42,0.14)',
    dotMajor: 'rgba(15,23,42,0.28)',
    ink: '#1b2230',
    accent: '#0f766e',
  },
};

/** Resolve the theme-relative colour `auto` to a concrete colour; other values pass through. */
export function resolveColor(color: string, ink: string): string {
  return color === 'auto' ? ink : color;
}
