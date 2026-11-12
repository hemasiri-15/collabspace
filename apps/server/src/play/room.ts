import {
  DEFAULT_PLAY_SETTINGS,
  PLAY_LIMITS,
  sanitizeDisplayName,
  type FeedEntry,
  type PlayError,
  type PlayPhase,
  type PlayPlayer,
  type PlaySettings,
  type PlayState,
  type PlayStroke,
} from '@collabspace/shared';
import { wordPool } from './words';

/** A refused request. `code` is sent to the client; `message` is shown to the person. */
export class PlayFault extends Error {
  constructor(
    readonly code: PlayError,
    message: string,
  ) {
    super(message);
  }
}

export interface RoomDeps {
  now: () => number;
  /** Uniform in [0, 1). Injected so games are reproducible in tests. */
  random: () => number;
  /** Unguessable string for rejoin tokens. */
  token: () => string;
  id: () => string;
}

interface Player {
  id: string;
  name: string;
  token: string;
  score: number;
  socketId: string | null;
  /** When the player was last seen connected, for cleanup. */
  lastSeen: number;
  host: boolean;
  correct: boolean;
}

/** Disconnected drawers are skipped after this long, so one dropped player cannot stall a game. */
const DRAWER_GRACE_MS = 8_000;

export const normalizeGuess = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/**
 * One Draw and Guess room. Pure game logic: no sockets, no timers of its own (the manager calls
 * `tick()`), so every rule can be tested with a fake clock.
 */
export class GameRoom {
  readonly createdAt: number;
  settings: PlaySettings;
  phase: PlayPhase = 'lobby';
  private players: Player[] = [];
  private schedule: string[] = [];
  private turnIndex = -1;
  private drawerId: string | null = null;
  private word: string | null = null;
  private options: string[] | null = null;
  private deadline: number | null = null;
  private turnStart = 0;
  private strokes: PlayStroke[] = [];
  private strokeIds = new Set<string>();
  private feed: FeedEntry[] = [];
  private feedSeq = 0;
  private usedWords = new Set<string>();
  /** Monotonic counter that changes whenever anything visible changes. */
  version = 0;

  constructor(
    readonly code: string,
    settings: Partial<PlaySettings> | undefined,
    private readonly deps: RoomDeps,
  ) {
    this.settings = { ...DEFAULT_PLAY_SETTINGS, ...settings };
    this.createdAt = deps.now();
  }

  // ---- membership

  addPlayer(rawName: string, socketId: string): Player {
    if (this.players.length >= this.settings.maxPlayers) {
      throw new PlayFault('full', 'This room is full.');
    }
    if (this.phase === 'finished') {
      throw new PlayFault('wrong_phase', 'That game has finished. Ask the host for a rematch.');
    }
    const base = sanitizeDisplayName(rawName, `Player ${this.players.length + 1}`);
    let name = base;
    for (let n = 2; this.players.some((p) => p.name.toLowerCase() === name.toLowerCase()); n++) {
      name = `${base.slice(0, 16)} ${n}`;
    }
    const p: Player = {
      id: this.deps.id(),
      name,
      token: this.deps.token(),
      score: 0,
      socketId,
      lastSeen: this.deps.now(),
      host: this.players.length === 0,
      correct: false,
    };
    this.players.push(p);
    this.system(`${p.name} joined`);
    this.bump();
    return p;
  }

  /** Reattach a returning player. The token proves it is the same person, not just the same id. */
  rejoin(playerId: string, token: string, socketId: string): Player {
    const p = this.players.find((x) => x.id === playerId);
    if (!p || p.token !== token) throw new PlayFault('forbidden', 'Could not rejoin this room.');
    p.socketId = socketId;
    p.lastSeen = this.deps.now();
    this.bump();
    return p;
  }

  detach(socketId: string): void {
    const p = this.players.find((x) => x.socketId === socketId);
    if (!p) return;
    p.socketId = null;
    p.lastSeen = this.deps.now();
    this.ensureHost();
    this.bump();
  }

  leave(playerId: string): void {
    const p = this.player(playerId);
    this.players = this.players.filter((x) => x.id !== playerId);
    this.system(`${p.name} left`);
    this.ensureHost();
    if (this.drawerId === playerId && (this.phase === 'choosing' || this.phase === 'drawing')) {
      this.endTurn('The drawer left');
    }
    this.bump();
  }

  socketOf(playerId: string): string | null {
    return this.players.find((p) => p.id === playerId)?.socketId ?? null;
  }

  playerBySocket(socketId: string): string | null {
    return this.players.find((p) => p.socketId === socketId)?.id ?? null;
  }

  connectedIds(): string[] {
    return this.players.filter((p) => p.socketId).map((p) => p.id);
  }

  playerCount(): number {
    return this.players.length;
  }

  lastActivity(): number {
    return Math.max(this.createdAt, this.activityAt, ...this.players.map((p) => p.lastSeen));
  }

  anyConnected(): boolean {
    return this.players.some((p) => p.socketId);
  }

  // ---- host actions

  setSettings(by: string, patch: Partial<PlaySettings>): void {
    this.requireHost(by);
    this.require('lobby');
    const next = { ...this.settings, ...patch };
    if (next.maxPlayers < this.players.length) {
      throw new PlayFault('invalid', 'Max players cannot be fewer than the players already here.');
    }
    this.settings = next;
    this.bump();
  }

  start(by: string): void {
    this.requireHost(by);
    if (this.phase !== 'lobby') throw new PlayFault('wrong_phase', 'The game already started.');
    const connected = this.players.filter((p) => p.socketId);
    if (connected.length < PLAY_LIMITS.minPlayers) {
      throw new PlayFault('not_enough_players', 'At least two players must be connected to start.');
    }
    this.begin();
  }

  rematch(by: string): void {
    this.requireHost(by);
    if (this.phase !== 'finished') throw new PlayFault('wrong_phase', 'The game is not over yet.');
    this.players = this.players.filter((p) => p.socketId);
    this.begin();
  }

  private begin(): void {
    for (const p of this.players) {
      p.score = 0;
      p.correct = false;
    }
    this.usedWords.clear();
    this.feed = [];
    const order = this.players.filter((p) => p.socketId).map((p) => p.id);
    this.schedule = [];
    for (let r = 0; r < this.settings.rounds; r++) this.schedule.push(...order);
    this.turnIndex = -1;
    this.system('The game has started');
    this.nextTurn();
  }

  // ---- turns

  private nextTurn(): void {
    for (;;) {
      this.turnIndex++;
      if (this.turnIndex >= this.schedule.length) return this.finish();
      const id = this.schedule[this.turnIndex]!;
      const p = this.players.find((x) => x.id === id);
      if (p?.socketId) {
        if (this.connectedIds().length < PLAY_LIMITS.minPlayers) return this.finish();
        return this.startTurn(p);
      }
    }
  }

  private startTurn(drawer: Player): void {
    for (const p of this.players) p.correct = false;
    this.drawerId = drawer.id;
    this.word = null;
    this.strokes = [];
    this.strokeIds.clear();
    const pool = wordPool(this.settings.category, this.settings.difficulty).filter(
      (w) => !this.usedWords.has(w),
    );
    const source = pool.length >= 3 ? pool : wordPool(this.settings.category, 'any');
    const picks = new Set<string>();
    while (picks.size < Math.min(3, source.length)) {
      picks.add(source[Math.floor(this.deps.random() * source.length)]!);
    }
    this.options = [...picks];
    this.phase = 'choosing';
    this.deadline = this.deps.now() + PLAY_LIMITS.chooseSeconds * 1000;
    this.bump();
  }

  choose(by: string, word: string): void {
    if (this.phase !== 'choosing') throw new PlayFault('wrong_phase', 'Not choosing a word now.');
    if (by !== this.drawerId) throw new PlayFault('forbidden', 'Only the drawer can choose.');
    if (!this.options?.includes(word))
      throw new PlayFault('invalid', 'Pick one of the offered words.');
    this.beginDrawing(word);
  }

  private beginDrawing(word: string): void {
    this.word = word;
    this.usedWords.add(word);
    this.options = null;
    this.phase = 'drawing';
    this.turnStart = this.deps.now();
    this.deadline = this.turnStart + this.settings.drawSeconds * 1000;
    const drawer = this.players.find((p) => p.id === this.drawerId);
    this.system(`${drawer?.name ?? 'The drawer'} is drawing`);
    this.bump();
  }

  private endTurn(why?: string): void {
    const drawer = this.players.find((p) => p.id === this.drawerId);
    if (drawer && this.phase === 'drawing') {
      const guessers = this.players.filter((p) => p.id !== drawer.id && p.socketId);
      const got = guessers.filter((p) => p.correct).length;
      drawer.score += Math.round((100 * got) / Math.max(1, guessers.length));
    }
    if (this.word) {
      this.feed.push({
        id: ++this.feedSeq,
        kind: 'reveal',
        text: `The word was “${this.word}”${why ? ` (${why})` : ''}`,
      });
    } else if (why) this.system(why);
    this.trimFeed();
    this.phase = 'reveal';
    this.deadline = this.deps.now() + PLAY_LIMITS.revealSeconds * 1000;
    this.bump();
  }

  private finish(): void {
    this.phase = 'finished';
    this.drawerId = null;
    this.word = null;
    this.options = null;
    this.deadline = null;
    this.system('Game over');
    this.bump();
  }

  /** Advance time-based transitions. Returns true if anything visible changed. */
  tick(): boolean {
    const now = this.deps.now();
    const before = this.version;
    const drawer = this.players.find((p) => p.id === this.drawerId);
    const drawerGone = !!drawer && !drawer.socketId && now - drawer.lastSeen > DRAWER_GRACE_MS;
    if (this.phase === 'choosing') {
      if (drawerGone) this.endTurn('The drawer disconnected');
      else if (this.deadline !== null && now >= this.deadline) this.beginDrawing(this.options![0]!);
    } else if (this.phase === 'drawing') {
      const guessers = this.players.filter((p) => p.id !== this.drawerId && p.socketId);
      const all = guessers.length > 0 && guessers.every((p) => p.correct);
      if (drawerGone) this.endTurn('The drawer disconnected');
      else if (all) this.endTurn('Everyone guessed it');
      else if (this.deadline !== null && now >= this.deadline) this.endTurn("Time's up");
      else if (this.hintLevel(now) !== this.lastHintLevel) {
        this.lastHintLevel = this.hintLevel(now);
        this.bump();
      }
    } else if (this.phase === 'reveal') {
      if (this.deadline !== null && now >= this.deadline) this.nextTurn();
    }
    return this.version !== before;
  }

  private lastHintLevel = 0;

  private hintLevel(now: number): number {
    if (this.phase !== 'drawing' || !this.deadline) return 0;
    const total = this.settings.drawSeconds * 1000;
    const f = (now - this.turnStart) / total;
    return f >= 0.75 ? 2 : f >= 0.5 ? 1 : 0;
  }

  // ---- drawing and guessing

  addStroke(by: string, stroke: PlayStroke): boolean {
    this.requireDrawer(by);
    if (this.strokeIds.has(stroke.id)) return false; // duplicate delivery
    if (this.strokes.length >= PLAY_LIMITS.maxStrokesPerTurn) {
      throw new PlayFault('rate_limited', 'That drawing has too many strokes.');
    }
    this.strokeIds.add(stroke.id);
    this.strokes.push(stroke);
    return true;
  }

  undoStroke(by: string): string | null {
    this.requireDrawer(by);
    const s = this.strokes.pop();
    if (!s) return null;
    this.strokeIds.delete(s.id);
    return s.id;
  }

  clearCanvas(by: string): void {
    this.requireDrawer(by);
    this.strokes = [];
    this.strokeIds.clear();
  }

  canvas(): readonly PlayStroke[] {
    return this.phase === 'drawing' || this.phase === 'reveal' ? this.strokes : [];
  }

  /**
   * Returns what the guesser should be told privately: 'correct', 'close' or 'wrong'.
   * Correct guesses are announced without the word; wrong ones go to the public feed.
   */
  guess(by: string, text: string): 'correct' | 'close' | 'wrong' {
    const p = this.player(by);
    if (this.phase !== 'drawing' || !this.word) {
      throw new PlayFault('wrong_phase', 'You can only guess while someone is drawing.');
    }
    if (by === this.drawerId) throw new PlayFault('forbidden', 'The drawer cannot guess.');
    if (p.correct) throw new PlayFault('forbidden', 'You already guessed it.');
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, PLAY_LIMITS.maxGuessLength);
    if (!clean) throw new PlayFault('invalid', 'Type a guess first.');
    const g = normalizeGuess(clean);
    const w = normalizeGuess(this.word);
    if (g && g === w) {
      const remaining = Math.max(0, (this.deadline ?? 0) - this.deps.now());
      const fraction = Math.min(1, remaining / (this.settings.drawSeconds * 1000));
      p.score += 50 + Math.round(150 * fraction);
      p.correct = true;
      this.feed.push({
        id: ++this.feedSeq,
        kind: 'correct',
        playerId: by,
        text: `${p.name} guessed the word!`,
      });
      this.trimFeed();
      this.bump();
      return 'correct';
    }
    if (g.length >= 4 && editDistanceAtMostOne(g, w)) {
      // Private nudge: not added to the shared feed, so it cannot leak the answer.
      this.bump();
      return 'close';
    }
    this.feed.push({ id: ++this.feedSeq, kind: 'guess', playerId: by, text: clean });
    this.trimFeed();
    this.bump();
    return 'wrong';
  }

  // ---- views

  hint(): string | null {
    if (!this.word || this.phase !== 'drawing') return null;
    const level = this.hintLevel(this.deps.now());
    const letters = [...this.word];
    const idx = letters.map((c, i) => (/[a-z0-9]/i.test(c) ? i : -1)).filter((i) => i >= 0);
    const reveal = new Set<number>();
    const allowed = Math.min(level, Math.floor(idx.length / 3));
    const order = [idx[0], idx[idx.length - 1]].filter((i): i is number => i !== undefined);
    for (let k = 0; k < allowed; k++) reveal.add(order[k]!);
    return letters.map((c, i) => (!/[a-z0-9]/i.test(c) ? c : reveal.has(i) ? c : '_')).join(' ');
  }

  snapshotFor(playerId: string): PlayState {
    const isDrawer = playerId === this.drawerId;
    const showWord =
      this.phase === 'reveal' ||
      (this.phase === 'drawing' && isDrawer) ||
      this.phase === 'finished';
    const players: PlayPlayer[] = this.players.map((p) => ({
      id: p.id,
      name: p.name,
      score: p.score,
      connected: !!p.socketId,
      isHost: p.host,
      isDrawer:
        p.id === this.drawerId &&
        (this.phase === 'choosing' || this.phase === 'drawing' || this.phase === 'reveal'),
      correct: p.correct,
    }));
    return {
      code: this.code,
      phase: this.phase,
      settings: this.settings,
      players,
      turn:
        this.drawerId && this.turnIndex >= 0 && this.phase !== 'lobby' && this.phase !== 'finished'
          ? {
              index: this.turnIndex + 1,
              total: this.schedule.length,
              round:
                Math.floor(
                  this.turnIndex / Math.max(1, this.schedule.length / this.settings.rounds),
                ) + 1,
              drawerId: this.drawerId,
            }
          : null,
      deadline: this.deadline,
      serverNow: this.deps.now(),
      hint: isDrawer ? null : this.hint(),
      word: showWord ? this.word : null,
      options: this.phase === 'choosing' && isDrawer ? this.options : null,
      feed: this.feed.slice(-PLAY_LIMITS.feedSize),
      youId: playerId,
    };
  }

  // ---- helpers

  private player(id: string): Player {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new PlayFault('not_found', 'You are not in this room.');
    return p;
  }

  private require(phase: PlayPhase): void {
    if (this.phase !== phase) throw new PlayFault('wrong_phase', 'That is not allowed right now.');
  }

  private requireHost(by: string): void {
    if (!this.player(by).host) throw new PlayFault('forbidden', 'Only the host can do that.');
  }

  private requireDrawer(by: string): void {
    this.player(by);
    if (this.phase !== 'drawing') throw new PlayFault('wrong_phase', 'Drawing is not open.');
    if (by !== this.drawerId) throw new PlayFault('forbidden', 'Only the drawer can draw.');
  }

  private ensureHost(): void {
    if (this.players.some((p) => p.host && p.socketId)) return;
    const next = this.players.find((p) => p.socketId);
    if (!next) return;
    for (const p of this.players) p.host = p === next;
  }

  private system(text: string): void {
    this.feed.push({ id: ++this.feedSeq, kind: 'system', text });
    this.trimFeed();
  }

  private trimFeed(): void {
    if (this.feed.length > PLAY_LIMITS.feedSize * 2)
      this.feed = this.feed.slice(-PLAY_LIMITS.feedSize);
  }

  private bump(): void {
    this.version++;
    this.activityAt = this.deps.now();
  }

  private activityAt = 0;
}
