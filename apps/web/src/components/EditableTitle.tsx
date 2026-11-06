import { useEffect, useRef, useState } from 'react';

interface Props {
  title: string;
  onRename: (title: string) => Promise<void>;
  readOnly?: boolean;
}

/** The board name in the top bar: click to edit, Enter or blur to save, Esc to cancel. */
export function EditableTitle({ title, onRename, readOnly = false }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const [pending, setPending] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    }
  }, [editing]);

  const commit = async () => {
    const next = draft.trim();
    setEditing(false);
    if (!next || next === title) {
      setDraft(title);
      return;
    }
    setPending(true);
    try {
      await onRename(next);
    } catch {
      setDraft(title); // the caller reports the failure
    } finally {
      setPending(false);
    }
  };

  if (readOnly) return <h1 className="board-title">{title}</h1>;

  if (!editing) {
    return (
      <h1 className="board-title">
        <button
          type="button"
          className="title-btn"
          onClick={() => {
            setDraft(title);
            setEditing(true);
          }}
          title="Rename board"
          disabled={pending}
        >
          {title}
        </button>
      </h1>
    );
  }
  return (
    <input
      ref={input}
      className="title-input"
      value={draft}
      maxLength={120}
      aria-label="Board name"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') void commit();
        if (e.key === 'Escape') {
          setDraft(title);
          setEditing(false);
        }
      }}
    />
  );
}
