import type { ToolId } from '../state/uiSlice';

export interface ToolDef {
  id: ToolId;
  label: string;
  shortcut: string;
}

export const TOOLS: readonly ToolDef[] = [
  { id: 'select', label: 'Select', shortcut: 'V' },
  { id: 'hand', label: 'Hand (pan)', shortcut: 'H' },
  { id: 'rectangle', label: 'Rectangle', shortcut: 'R' },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'O' },
  { id: 'line', label: 'Line', shortcut: 'L' },
  { id: 'arrow', label: 'Arrow', shortcut: 'A' },
  { id: 'pen', label: 'Pen', shortcut: 'P' },
  { id: 'text', label: 'Text', shortcut: 'T' },
  { id: 'sticky', label: 'Sticky note', shortcut: 'S' },
];

export function toolForKey(key: string): ToolDef | undefined {
  const k = key.toLowerCase();
  return TOOLS.find((t) => t.shortcut.toLowerCase() === k);
}
