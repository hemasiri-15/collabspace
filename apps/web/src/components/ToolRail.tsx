import { useRef } from 'react';
import { IMAGE_ACCEPT } from '../board/imageImport';
import { TOOLS } from '../board/tools';
import type { ToolId } from '../state/uiSlice';
import { icons } from './icons';

interface Props {
  active: ToolId;
  onSelect: (tool: ToolId) => void;
  /** Offered when the board can take pictures. A file is picked, never dropped silently. */
  onInsertImage?: (file: File) => void;
  /** Workspaces: open the picker that places a project on the canvas. */
  onAddProject?: () => void;
}

/** Controlled by the editor: the tool lives in Redux and is passed down, never copied here. */
export function ToolRail({ active, onSelect, onInsertImage, onAddProject }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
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
          onClick={() => onSelect(tool.id)}
          title={`${tool.label} (${tool.shortcut})`}
          aria-label={tool.label}
        >
          {icons[tool.id]}
        </button>
      ))}
      {onAddProject && (
        <button
          type="button"
          className="tool-btn"
          onClick={onAddProject}
          title="Add project"
          aria-label="Add project"
        >
          {icons.frames}
        </button>
      )}
      {onInsertImage && (
        <>
          <button
            type="button"
            className="tool-btn"
            onClick={() => fileRef.current?.click()}
            title="Add picture"
            aria-label="Add picture"
          >
            {icons.image}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept={IMAGE_ACCEPT}
            hidden
            aria-label="Choose a picture"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) onInsertImage(file);
            }}
          />
        </>
      )}
    </div>
  );
}
