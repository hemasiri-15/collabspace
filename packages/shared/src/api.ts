import { z } from 'zod';

/**
 * The REST contract shared by the server (validation) and the web client (typing + parsing).
 *
 * Document format: the board content is the Yjs full-state update produced by
 * `BoardDoc.encodeState()`, base64 encoded for JSON transport. Because it is a native Yjs update,
 * the same bytes can later be applied with `BoardDoc.applyUpdate` by a sync transport.
 */
export const DOCUMENT_FORMAT = 'yjs-v1';
/**
 * Project kinds. Each kind is a different product with its own structural rules, enforced by
 * `validateDocumentModel` in `@collabspace/collaboration`:
 *   whiteboard    infinite canvas, no page
 *   design        one bounded page with real dimensions and a background
 *   presentation  an ordered list of independent slides sharing one page size
 * All three store a Yjs document in the same `yjs-v1` format. Adding a kind means: a migration that
 * widens the `boards_kind_check` constraint, an entry here, a model validator, and an editor
 * registered in the web app. Rows without a kind are whiteboards (the column default).
 */
export const DOCUMENT_KINDS = ['whiteboard', 'design', 'presentation', 'workspace'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export const CURRENT_SCHEMA_VERSION = 1;
export const API_PREFIX = '/api/v1';

export const API_LIMITS = {
  titleMax: 120,
  /** Decoded Yjs state. The JSON body limit is derived from this (base64 is ~4/3 larger). */
  maxDocumentBytes: 4 * 1024 * 1024,
  listDefault: 24,
  listMax: 100,
} as const;

export const boardIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,64}$/, 'Board ids are 8-64 letters, digits, "-" or "_"');

export const boardTitleSchema = z
  .string()
  .transform((t) => t.trim())
  .pipe(z.string().min(1, 'Title is required').max(API_LIMITS.titleMax));

const base64 = z
  .string()
  .max(Math.ceil((API_LIMITS.maxDocumentBytes * 4) / 3) + 8)
  .regex(/^[A-Za-z0-9+/]*={0,2}$/, 'Document state must be base64');

export const documentPayloadSchema = z.object({
  format: z.literal(DOCUMENT_FORMAT),
  /** Version of the kind's content schema. Omitted by clients = current. */
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION).default(CURRENT_SCHEMA_VERSION),
  state: base64,
});
export type DocumentPayload = z.infer<typeof documentPayloadSchema>;

/** What the dashboard needs. Never includes document content. */
export const boardSummarySchema = z.object({
  id: boardIdSchema,
  title: z.string(),
  kind: z.enum(DOCUMENT_KINDS),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Increments on every successful document save. 0 until the first save after creation. */
  revision: z.number().int().min(0),
  objectCount: z.number().int().min(0),
});
export type BoardSummary = z.infer<typeof boardSummarySchema>;

export const createBoardRequestSchema = z
  .object({
    title: boardTitleSchema.optional(),
    kind: z.enum(DOCUMENT_KINDS).default('whiteboard'),
    document: documentPayloadSchema.optional(),
  })
  .strict();
export type CreateBoardRequest = z.input<typeof createBoardRequestSchema>;

/** Only these fields may be changed through PATCH. */
export const updateBoardRequestSchema = z.object({ title: boardTitleSchema }).strict();
export type UpdateBoardRequest = z.input<typeof updateBoardRequestSchema>;

export const saveDocumentRequestSchema = z
  .object({
    /** The revision the client last loaded or saved. Stale values are rejected with 409. */
    baseRevision: z.number().int().min(0),
    document: documentPayloadSchema,
  })
  .strict();
export type SaveDocumentRequest = z.input<typeof saveDocumentRequestSchema>;

export const listBoardsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(API_LIMITS.listMax).default(API_LIMITS.listDefault),
  cursor: z.string().min(1).max(200).optional(),
  /** Case-insensitive substring match on the title. */
  q: z.string().trim().min(1).max(100).optional(),
});

export const boardResponseSchema = z.object({ board: boardSummarySchema });
export const boardWithDocumentResponseSchema = z.object({
  board: boardSummarySchema,
  document: documentPayloadSchema,
});
export const boardListResponseSchema = z.object({
  items: z.array(boardSummarySchema),
  nextCursor: z.string().nullable(),
});

export const API_ERROR_CODES = [
  'bad_request',
  'validation_failed',
  'not_found',
  'revision_conflict',
  'payload_too_large',
  'invalid_document',
  'unsupported_document',
  'database_unavailable',
  'database_not_migrated',
  'ai_unavailable',
  'ai_rate_limited',
  'ai_timeout',
  'ai_provider_error',
  'ai_invalid_output',
  'internal_error',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string; details?: Record<string, unknown> };
}
