import { useCallback, useState } from 'react';

export const FAVORITES_KEY = 'collabspace.favoriteTemplates';

/**
 * Favourites are a per-browser preference stored in localStorage: there are no accounts yet, so
 * there is nowhere server-side to attach them. They follow the browser, not the person.
 */
export function readFavorites(known?: ReadonlySet<string>): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return new Set();
    return new Set(
      raw
        .filter((x): x is string => typeof x === 'string' && (!known || known.has(x)))
        .slice(0, 500),
    );
  } catch {
    return new Set();
  }
}

export function writeFavorites(ids: ReadonlySet<string>): void {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...ids]));
  } catch {
    // Private mode or quota: favourites still work for this session.
  }
}

export function useFavorites(known: ReadonlySet<string>) {
  const [favorites, setFavorites] = useState(() => readFavorites(known));
  const toggle = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      writeFavorites(next);
      return next;
    });
  }, []);
  return { favorites, toggle };
}
