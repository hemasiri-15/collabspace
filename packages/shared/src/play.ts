import { z } from 'zod';

/**
 * Play studio protocol (Draw and Guess). The server owns all game state: turns, secret words,
 * timers, scores and room membership. Clients send intents; the server validates every one and
 * answers with a per-player snapshot, so a guesser's snapshot never contains the secret word.
 * Rooms live in server memory only and disappear on restart.
 */
export const PLAY_NAMESPACE = '/play';

export const PLAY_EVT = {
  create: 'play:create',
  join: 'play:join',
  rejoin: 'play:rejoin',
  settings: 'play:settings',
  start: 'play:start',
  choose: 'play:choose',
  stroke: 'play:stroke',
  undo: 'play:undo',
  clear: 'play:clear',
  guess: 'play:guess',
  leave: 'play:leave',
  rematch: 'play:rematch',
  state: 'play:state',
  canvas: 'play:canvas',
  closed: 'play:closed',
} as const;

export const PLAY_LIMITS = {
  minPlayers: 2,
  maxPlayersCap: 12,
  canvasWidth: 800,
  canvasHeight: 560,
  /** Flat x,y numbers per stroke (so 300 points). */
  maxStrokeNumbers: 600,
  maxStrokesPerTurn: 1500,
  maxGuessLength: 40,
  codeLength: 5,
  chooseSeconds: 15,
  revealSeconds: 6,
  feedSize: 60,
} as const;

export const WORD_CATEGORIES = ['animals', 'food', 'objects', 'places', 'actions'] as const;
export type WordCategory = (typeof WORD_CATEGORIES)[number];
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const playSettingsSchema = z
  .object({
    rounds: z.number().int().min(1).max(5),
    drawSeconds: z.number().int().min(30).max(180),
    maxPlayers: z.number().int().min(PLAY_LIMITS.minPlayers).max(PLAY_LIMITS.maxPlayersCap),
    difficulty: z.enum([...DIFFICULTIES, 'any']),
    category: z.enum([...WORD_CATEGORIES, 'any']),
  })
  .strict();
export type PlaySettings = z.infer<typeof playSettingsSchema>;
export const DEFAULT_PLAY_SETTINGS: PlaySettings = {
  rounds: 2,
  drawSeconds: 80,
  maxPlayers: 8,
  difficulty: 'any',
  category: 'any',
};

const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{5}$/);
const name = z.string().max(60);

export const playCreatePayloadSchema = z
  .object({ name, settings: playSettingsSchema.partial().strict().optional() })
  .strict();
export const playJoinPayloadSchema = z.object({ code, name }).strict();
export const playRejoinPayloadSchema = z
  .object({ code, playerId: z.string().min(1).max(40), token: z.string().min(8).max(80) })
  .strict();
export const playSettingsPayloadSchema = z
  .object({ settings: playSettingsSchema.partial().strict() })
  .strict();
export const playChoosePayloadSchema = z.object({ word: z.string().min(1).max(40) }).strict();
export const playGuessPayloadSchema = z
  .object({ text: z.string().max(PLAY_LIMITS.maxGuessLength * 2) })
  .strict();

const coord = (max: number) =>
  z
    .number()
    .min(-50)
    .max(max + 50);
export const playStrokeSchema = z
  .object({
    id: z.string().min(1).max(40),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    width: z.number().min(1).max(48),
    /** Flat [x0, y0, x1, y1, ...] in canvas units. An eraser is a stroke in the canvas colour. */
    points: z.array(z.number()).min(2).max(PLAY_LIMITS.maxStrokeNumbers),
  })
  .strict()
  .refine((s) => s.points.length % 2 === 0, 'points must be x,y pairs')
  .refine(
    (s) =>
      s.points.every((v, i) =>
        i % 2 === 0
          ? coord(PLAY_LIMITS.canvasWidth).safeParse(v).success
          : coord(PLAY_LIMITS.canvasHeight).safeParse(v).success,
      ),
    'point out of range',
  );
export type PlayStroke = z.infer<typeof playStrokeSchema>;
export const playStrokePayloadSchema = z.object({ stroke: playStrokeSchema }).strict();

export type PlayPhase = 'lobby' | 'choosing' | 'drawing' | 'reveal' | 'finished';

export interface PlayPlayer {
  id: string;
  name: string;
  score: number;
  connected: boolean;
  isHost: boolean;
  isDrawer: boolean;
  /** Has guessed the current word. */
  correct: boolean;
}

export interface FeedEntry {
  id: number;
  kind: 'guess' | 'correct' | 'close' | 'system' | 'reveal';
  playerId?: string;
  text: string;
}

export interface PlayState {
  code: string;
  phase: PlayPhase;
  settings: PlaySettings;
  players: PlayPlayer[];
  turn: { index: number; total: number; round: number; drawerId: string } | null;
  /** Epoch milliseconds on the server clock. Compare with `serverNow` to avoid clock skew. */
  deadline: number | null;
  serverNow: number;
  /** Underscores for letters, with progressive reveals. Null when there is no word. */
  hint: string | null;
  /** The secret word. Only the drawer receives it while drawing; everyone after the reveal. */
  word: string | null;
  /** Three choices. Only the drawer, only while choosing. */
  options: string[] | null;
  feed: FeedEntry[];
  youId: string;
}

export type PlayError =
  | 'invalid'
  | 'not_found'
  | 'full'
  | 'forbidden'
  | 'wrong_phase'
  | 'rate_limited'
  | 'too_many_rooms'
  | 'not_enough_players';

export type PlayAck<T = object> =
  ({ ok: true } & T) | { ok: false; error: PlayError; message: string };
export type JoinedAck = PlayAck<{
  code: string;
  playerId: string;
  token: string;
  state: PlayState;
}>;
