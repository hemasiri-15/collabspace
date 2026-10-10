import type { ToolId } from '../state/uiSlice';

export interface ToolDef {
  id: ToolId;
  label: string;
  shortcut: string;
  /** False until the tool is implemented. Disabled tools are shown but not selectable. */
  available: boolean;
}

export const TOOLS: readonly ToolDef[] = [
  { id: 'hand', label: 'Hand (pan)', shortcut: 'H', available: true },
  { id: 'select', label: 'Select', shortcut: 'V', available: false },
  { id: 'rectangle', label: 'Rectangle', shortcut: 'R', available: false },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'O', available: false },
  { id: 'line', label: 'Line', shortcut: 'L', available: false },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', available: false },
  { id: 'pen', label: 'Pen', shortcut: 'P', available: false },
  { id: 'text', label: 'Text', shortcut: 'T', available: false },
  { id: 'sticky', label: 'Sticky note', shortcut: 'S', available: false },
];
