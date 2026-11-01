import { conceptTemplates } from './library/concepts';
import { legacyTemplates } from './library/legacy';
import { designTemplates } from './library/designs';
import { deckTemplates } from './library/decks';
import { whiteboardTemplates } from './library/whiteboards';
import { loadLibrary, type Library, type Template } from '@collabspace/shared';

/** Every shipped template, validated once. Order here is only a default; search sorts. */
const RAW = [
  ...whiteboardTemplates,
  ...legacyTemplates,
  ...designTemplates,
  ...deckTemplates,
  ...conceptTemplates,
];

export const library: Library = loadLibrary(RAW);

if (library.rejected.length > 0 && import.meta.env?.MODE !== 'test') {
  // A shipped template that fails validation is a bug; surface it, but keep the rest usable.
  console.error('Rejected templates:', library.rejected);
}

/** Deeply frozen so no caller can mutate a definition. */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as object)) deepFreeze(v);
  }
  return value;
}

export const TEMPLATES: readonly Template[] = deepFreeze(library.templates);

export const findTemplate = (id: string): Template | undefined =>
  TEMPLATES.find((t) => t.id === id);
