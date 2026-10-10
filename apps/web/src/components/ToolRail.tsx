import { TOOLS } from '../board/tools';
import type { ToolId } from '../state/uiSlice';
import { icons } from './icons';

interface Props {
  active: ToolId;
  onSelect: (tool: ToolId) => void;
}

/** Controlled by the editor: the tool lives in Redux and is passed down, never copied here. */
export function ToolRail({ active, onSelect }: Props) {
  return (
    <div
      className="tool-rail"
      role="toolbar"
      aria-label="Drawing tools"
      aria-orientation="vertical"
    >
      {TOOLS.map((tool) => (
        <button
          key={tool.id}
          type="button"
          className="tool-btn"
          aria-pressed={active === tool.id}
          aria-keyshortcuts={tool.shortcut}
          disabled={!tool.available}
          onClick={() => onSelect(tool.id)}
          title={
            tool.available ? `${tool.label} (${tool.shortcut})` : `${tool.label} (coming soon)`
          }
          aria-label={tool.available ? tool.label : `${tool.label}, coming soon`}
        >
          {icons[tool.id]}
        </button>
      ))}
    </div>
  );
}
