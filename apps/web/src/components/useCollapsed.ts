import { useCallback, useState } from 'react';

/** A collapsed/expanded flag remembered per browser. Storage may be unavailable; never throws. */
export function useCollapsed(key: string): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  const toggle = useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(key, c ? '0' : '1');
      } catch {
        /* the choice just won't be remembered */
      }
      return !c;
    });
  }, [key]);
  return [collapsed, toggle];
}
