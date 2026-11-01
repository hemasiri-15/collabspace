import { z } from 'zod';
import { boardIdSchema } from './api';

/**
 * Realtime protocol between the browser and the server (Socket.IO events).
 *
 * Three kinds of traffic, deliberately separate:
 *  - document updates  (`board:*`)   Yjs updates; durable, acknowledged, persisted to PostgreSQL
 *  - presence          (`presence:*`) cursors, selections, who is here; ephemeral, never stored
 *  - control           (`board:persisted`, `board:deleted`, ...) server -> client notices
 */
export const EVT = {
  join: 'board:join',
  update: 'board:update',
  persisted: 'board:persisted',
  persistFailed: 'board:persist-failed',
  deleted: 'board:deleted',
  meta: 'board:meta',
  cursor: 'presence:cursor',
  selection: 'presence:selection',
  joined: 'presence:joined',
  left: 'presence:left',
} as const;

export const REALTIME_LIMITS = {
  /** One Yjs update from a client. Larger documents are loaded over REST, not pushed in one frame. */
  maxUpdateBytes: 1024 * 1024,
  maxStateVectorBytes: 64 * 1024,
  maxSelectionIds: 200,
  maxNameLength: 24,
} as const;

export type Role = 'editor' | 'viewer';

/** Who is in a board. `id` is assigned by the server per connection; it is not a credential. */
export interface Participant {
  id: string;
  name: string;
  color: string;
  role: Role;
}

export type JoinFailure =
  'invalid' | 'forbidden' | 'not_found' | 'unsupported' | 'rate_limited' | 'error';

export type JoinResult =
  | {
      ok: true;
      /** Everything the client is missing, relative to the state vector it sent. */
      update: Uint8Array;
      /** The server's state vector, so the client can send back what the server lacks. */
      stateVector: Uint8Array;
      you: Participant;
      participants: Participant[];
      title: string;
      /** Identifies this live incarnation of the board on the server. `seq` restarts when it changes. */
      epoch: string;
      /** Monotonic counter of changes applied by the server for this board while it is live. */
      seq: number;
      /** Highest `seq` known to be committed to PostgreSQL. */
      persistedSeq: number;
    }
  | { ok: false; code: JoinFailure };

export type UpdateResult =
  | { ok: true; seq: number }
  | { ok: false; code: 'invalid' | 'forbidden' | 'rate_limited' | 'error' };

const bytes = z.instanceof(Uint8Array);

export const joinPayloadSchema = z
  .object({
    boardId: boardIdSchema,
    stateVector: bytes.refine((b) => b.length <= REALTIME_LIMITS.maxStateVectorBytes, 'too large'),
    displayName: z.string().max(200).optional(),
  })
  .strict();

export const updatePayloadSchema = z
  .object({
    update: bytes.refine(
      (b) => b.length > 0 && b.length <= REALTIME_LIMITS.maxUpdateBytes,
      'update size out of range',
    ),
  })
  .strict();

const coord = z.number().finite().min(-1_000_000).max(1_000_000);
/** `slide` is set in presentations so a collaborator's pointer is only shown on the slide it is on. */
export const cursorPayloadSchema = z.union([
  z.object({ x: coord, y: coord, slide: z.string().min(1).max(64).optional() }).strict(),
  z.null(),
]);

export const selectionPayloadSchema = z
  .object({ ids: z.array(z.string().min(1).max(64)).max(REALTIME_LIMITS.maxSelectionIds) })
  .strict();

/** Display names are labels only. Strip control characters and cap the length. */
export function sanitizeDisplayName(raw: string | undefined, fallback: string): string {
  const cleaned = (raw ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, REALTIME_LIMITS.maxNameLength) || fallback;
}

/** Distinct, theme-safe cursor colours. */
export const PRESENCE_COLORS = [
  '#f97316',
  '#06b6d4',
  '#a855f7',
  '#22c55e',
  '#ec4899',
  '#eab308',
  '#3b82f6',
  '#ef4444',
] as const;
