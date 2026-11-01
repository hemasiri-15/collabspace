-- Boards and their current saved document.
--
-- boards            metadata the dashboard needs (cheap to list)
-- board_documents   the current saved Yjs state, one row per board (large, never listed)
--
-- Historical snapshots are intentionally NOT part of this migration. Version history is a later
-- stage and will add a board_snapshots table referencing boards(id).

CREATE TABLE boards (
  id          text        PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{8,64}$'),
  title       text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  -- Reserved for the authentication stage. No users table exists yet, so this is a plain nullable
  -- column; a foreign key is added when users are introduced. Clients can never set it.
  owner_id    text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  -- Last time the title or the document changed.
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Dashboard ordering: newest first, id as a deterministic tie-breaker (also the keyset cursor).
CREATE INDEX boards_updated_at_id_idx ON boards (updated_at DESC, id DESC);
CREATE INDEX boards_owner_id_idx ON boards (owner_id) WHERE owner_id IS NOT NULL;

CREATE TABLE board_documents (
  board_id      text        PRIMARY KEY REFERENCES boards (id) ON DELETE CASCADE,
  -- Serialization of `state`. 'yjs-v1' = Yjs full-state update (Y.encodeStateAsUpdate).
  format        text        NOT NULL,
  state         bytea       NOT NULL,
  object_count  integer     NOT NULL CHECK (object_count >= 0),
  -- Optimistic concurrency token: incremented by every successful save.
  revision      integer     NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
