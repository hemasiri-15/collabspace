-- Built-in template catalogue. Additive: creates one new table, touches no existing row.
-- Rows are produced by the deterministic generator in @collabspace/shared and upserted by the
-- idempotent seed ("pnpm db:seed-templates"); content is the full validated Template JSON and
-- thumb is a compact preview so list pages never download content.

CREATE TABLE templates (
  id           text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  title        text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  description  text NOT NULL,
  category     text NOT NULL,
  collection   text NOT NULL,
  editor       text NOT NULL CHECK (editor IN ('whiteboard', 'design', 'presentation')),
  tags         text[] NOT NULL DEFAULT '{}',
  page_label   text,
  slide_count  integer,
  object_count integer NOT NULL CHECK (object_count >= 0),
  thumb        jsonb NOT NULL,
  content      jsonb NOT NULL,
  content_hash text NOT NULL,
  source       text NOT NULL DEFAULT 'generated',
  search_text  text NOT NULL,
  search       tsvector GENERATED ALWAYS AS (to_tsvector('simple', search_text)) STORED,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX templates_search_idx ON templates USING GIN (search);
CREATE INDEX templates_collection_idx ON templates (collection, id);
CREATE INDEX templates_category_idx ON templates (category, id);
CREATE INDEX templates_editor_idx ON templates (editor, id);
