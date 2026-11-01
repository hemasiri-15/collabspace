-- Two more project kinds: 'design' (one bounded page) and 'presentation' (ordered slides).
-- Additive and backward compatible: no row is touched, every existing project keeps kind
-- 'whiteboard', and old code that only knows 'whiteboard' still reads old rows.
-- The kind-specific structure (page size, slides) lives inside the Yjs document and is validated
-- by the application when a project is created and when it is opened.

ALTER TABLE boards DROP CONSTRAINT boards_kind_check;
ALTER TABLE boards
  ADD CONSTRAINT boards_kind_check CHECK (kind IN ('whiteboard', 'design', 'presentation'));
