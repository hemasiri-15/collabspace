import type { Theme } from '../theme/ThemeContext';

/** Canvas colours per theme. Keep in step with the CSS tokens in styles/global.css. */
export interface CanvasPalette {
  background: string;
  dot: string;
  dotMajor: string;
}

export const canvasPalettes: Record<Theme, CanvasPalette> = {
  dark: {
    background: '#0d1015',
    dot: 'rgba(255,255,255,0.10)',
    dotMajor: 'rgba(255,255,255,0.22)',
  },
  light: { background: '#fbfbfc', dot: 'rgba(15,23,42,0.14)', dotMajor: 'rgba(15,23,42,0.28)' },
};
