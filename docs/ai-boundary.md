# CollabSpace AI: boundary (not implemented)

Status: **nothing is connected.** There is no AI code, key, endpoint or UI in the repository.

## Where it would live

A collapsible assistant panel in the editor (opened from the top bar, and from a selection's context
for "rewrite text"), plus a "Generate with AI" entry in the template gallery.

## Boundary

1. Browser sends an _intent_ (prompt + optional selection ids + document summary) to a server endpoint,
   e.g. `POST /api/v1/boards/:id/ai/propose`. Provider keys exist only in server environment variables
   and never reach the browser or logs.
2. The server calls the model and must return **operations, not documents**: a small typed list such as
   `addObject`, `updateObject`, `removeObject` using the existing `NewBoardObject` / `BoardObjectPatch`
   zod schemas. Output that fails validation is rejected, never repaired silently.
3. The client previews the proposal and applies it through `BoardDoc` in a single gesture, so it is one
   undo step, syncs to collaborators like any edit, and is attributed to the user who accepted it.
4. Limits: operation count, object count, text length, per-user rate limits, and authorisation via the
   same `Authorizer` as editing.

## Not decided yet

Provider, streaming, cost controls, whether proposals are shared with collaborators before acceptance.
