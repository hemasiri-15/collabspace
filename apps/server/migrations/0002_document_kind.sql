-- Projects can be more than whiteboards (slides, multi-page designs) in future.
--   boards.kind                       which editor/document model the project uses
--   board_documents.schema_version    version of that model's content schema (independent of the
--                                     serialisation `format`, e.g. 'yjs-v1')
-- Existing rows are Stage 2 whiteboards and get the defaults, so they keep opening unchanged.
-- Adding a new kind later = a new migration that widens this CHECK, plus a registered codec.

ALTER TABLE boards
  ADD COLUMN kind text NOT NULL DEFAULT 'whiteboard',
  ADD CONSTRAINT boards_kind_check CHECK (kind IN ('whiteboard'));

ALTER TABLE board_documents
  ADD COLUMN schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version >= 1);
