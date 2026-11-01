import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { DEFAULT_PALETTE_ID, isPaletteId, type PaletteId } from './palettes';

export type Theme = 'dark' | 'light';
export const THEME_STORAGE_KEY = 'collabspace.theme';
export const PALETTE_STORAGE_KEY = 'collabspace.palette';

interface ThemeValue {
  /** Light/dark chrome and canvas background. Dark unless the user chose otherwise. */
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  /** Colours for newly created objects. Independent of `theme`. */
  palette: PaletteId;
  setPalette: (palette: PaletteId) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; /* storage can be unavailable (private mode, blocked cookies) */
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

/**
 * Dark is the product default. `prefers-color-scheme` is deliberately NOT consulted: the app is
 * dark-first by design, and index.html's pre-paint script applies the same rule, so what renders
 * before React starts is what React keeps. Only an explicit choice (saved) changes it.
 */
function readInitialTheme(): Theme {
  const saved = read(THEME_STORAGE_KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'dark';
}

function readInitialPalette(): PaletteId {
  const saved = read(PALETTE_STORAGE_KEY);
  return isPaletteId(saved) ? saved : DEFAULT_PALETTE_ID;
}

/**
 * Theme and palette are session-level UI preferences owned here (not duplicated in Redux).
 * They are persisted only when the user changes them, so "no saved preference" stays
 * distinguishable from "chose the default". Neither touches the board document.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readInitialTheme);
  const [palette, setPaletteState] = useState<PaletteId>(readInitialPalette);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    write(THEME_STORAGE_KEY, next);
  }, []);
  const toggleTheme = useCallback(() => {
    setThemeState((t) => {
      const next = t === 'dark' ? 'light' : 'dark';
      write(THEME_STORAGE_KEY, next);
      return next;
    });
  }, []);
  const setPalette = useCallback((next: PaletteId) => {
    setPaletteState(next);
    write(PALETTE_STORAGE_KEY, next);
  }, []);

  const value = useMemo(
    () => ({ theme, toggleTheme, setTheme, palette, setPalette }),
    [theme, toggleTheme, setTheme, palette, setPalette],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
