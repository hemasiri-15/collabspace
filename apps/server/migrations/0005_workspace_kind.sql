-- A fourth project kind: 'workspace', an infinite canvas that arranges references to other
-- projects. Additive and backward compatible, exactly like 0003: no row is touched and old code
-- that does not know the kind simply never sees one.
ALTER TABLE boards DROP CONSTRAINT boards_kind_check;
ALTER TABLE boards
  ADD CONSTRAINT boards_kind_check
  CHECK (kind IN ('whiteboard', 'design', 'presentation', 'workspace'));
