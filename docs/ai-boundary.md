# CollabSpace AI (Stage 8)

Status: **implemented, off by default.** AI runs only when `AI_PROVIDER=openai` and `OPENAI_API_KEY`
are set in the server environment. Tests use fakes; nothing in this repository has been run against the
real OpenAI API (no key or network was available), so the provider is verified against its documented
contract only. See "Verification status" below.

## What exists

| Piece                                                                                                | Where                                                      |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Wire contracts and limits                                                                            | `packages/shared/src/ai.ts`                                |
| OpenAI Responses provider (native `fetch`, timeout, cancel, strict parsing)                          | `apps/server/src/ai/provider.ts`                           |
| Service: prompts, JSON parsing, validation, limits, ledger                                           | `apps/server/src/ai/service.ts`, `usage.ts`                |
| Routes: `GET /api/v1/ai/status`, `GET /api/v1/ai/usage`, `POST /api/v1/ai/{generate,writing,design}` | `apps/server/src/ai/routes.ts`                             |
| Dashboard "Create with AI" (preview, accept, discard)                                                | `apps/web/src/components/CopilotDialog.tsx`                |
| Editor assistant (writing tools, design suggestions)                                                 | `apps/web/src/components/AiAssistant.tsx`, `ai/changes.ts` |

## Guarantees

- **Proposals only.** Nothing the model returns changes a project by itself. Generated projects are
  previewed; only "Create project" persists. Writing and design results are shown as before/after and are
  applied only by "Replace text" / "Apply", through `BoardDoc.update/updateMany` (one undo step, synced and
  saved like a manual edit). Discard, cancel, errors and closing leave everything unchanged.
- **Untrusted output.** Model text is parsed with `JSON.parse` only (one wrapping code fence tolerated; no
  repair, no `eval`). A project draft is assembled by the server (id, license, empty assets, slide size are
  set by the server, never the model) and must pass `validateProposal` (template schema, object and byte
  limits, no assets). Design suggestions may only set `x y width height fill stroke color fontSize` on
  existing objects, with per-type checks; unknown ids, other fields or duplicate targets reject the whole
  response. The browser re-validates generated projects before showing them.
- **Secrets.** The key is read from the server environment, held in the provider closure, sent only in the
  provider request's `Authorization` header, and appears in no response, error, log or ledger entry.
  Provider error bodies are never copied into errors. Logs carry operation, outcome, status, latency, model
  and token counts, never prompts or generated text. Pino redacts `authorization`, `cookie`, `x-api-key` and
  `apiKey` fields (`LOG_REDACT`).
- **Fail closed.** `AI_PROVIDER=none` (default) or a missing key makes every AI route answer 503
  `ai_unavailable`, and `/status` says why. The UI then shows AI as unavailable and disables the controls.
- **No images.** There is no image provider; `/status` always reports `images: false` and the UI offers no
  image generation.

## Limits, usage and cost

- Prompt <= 500 chars, text <= 2,000, <= 60 objects reviewed, <= 4 suggestions, request body <= 64 KB, output
  tokens capped (`AI_MAX_OUTPUT_TOKENS`), provider timeout (`AI_REQUEST_TIMEOUT_MS`), and the browser's
  Cancel aborts the provider call.
- Rate limits are **process-local**: a per-client-address window, a global window, and a concurrency cap.
- The usage ledger is in memory, bounded, content-free and resets on restart. Cost is shown **only** when the
  operator sets both `AI_PRICE_*` rates and the provider reported tokens; it is labelled an estimate. Without
  rates the summary says cost is unknown. It is not a billing record.

## Known limitations (read before deploying)

- **There is no authentication.** The realtime `Authorizer` is a local-development one. The client address is
  not an identity, can be shared (NAT) or spoofed behind a proxy, so per-user quotas cannot be enforced.
  Anyone who can reach the server can spend the key. Do not expose this server publicly with a key set.
- The limiter and ledger are per process: with several instances each enforces its own limits, and a restart
  clears them. A durable ledger would need a migration and real user ids; it was not added.
- Prompts are sent to the provider (`store: false` is requested). Do not put confidential data in briefs.
- Generated content is a draft; quality, accuracy and layout are not guaranteed, and design bounds are only
  checked by schema, not for overlap or readability.
- Existing projects are not sent to the model except the compact summary of the current page/slide for a
  design review, and the selected text for a writing tool.

## Verification status

Verified by automated tests with a fake `fetch` and fake providers, and in Chromium against a real server
and Postgres with a deterministic stub provider. **Not verified:** a live call to api.openai.com. The
response fields used (`status`, `output[].content[].type = output_text | refusal`, `usage.input_tokens |
output_tokens | total_tokens`, `error`) follow the Responses API reference; `incomplete_details` and the
exact `usage` field names were not re-confirmed in this session and are read defensively (a missing or
malformed `usage` is treated as unknown, never zero). Try it locally, then check `/api/v1/ai/status`.

## Original Stage 7 boundary notes (design intent)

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

## What exists in code (Stage 7)

Only the contract, in `packages/shared/src/creative.ts`, with tests:

- `creativeBriefSchema`: a bounded prompt (≤ 500 chars), optional category and base template id.
- `validateProposal(raw)`: model output is **untrusted**. It must parse as a full template
  (`parseTemplate`), stay within object and byte limits, and reference no assets. Invalid output is
  rejected, never repaired. A valid proposal is created into a project through the same
  `projectRequestFromTemplate` path as a shipped template.
- `CreativeService`: the interface a future server-side adapter implements.

There is no endpoint, provider, key, or UI for any of it. The Creative Home prompt field searches the
template library only and says so. The app works fully without AI.

## Not decided yet

Provider, streaming, cost controls, whether proposals are shared with collaborators before acceptance.
