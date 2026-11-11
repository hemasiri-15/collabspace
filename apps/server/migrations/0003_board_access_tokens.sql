ALTER TABLE boards
  ADD COLUMN editor_token_hash text;

CREATE TABLE board_shares (
  token_hash text PRIMARY KEY,
  board_id text NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'viewer' CHECK (role = 'viewer'),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE INDEX board_shares_board_id_idx ON board_shares(board_id);
