import { describe, expect, it } from 'vitest';
import { PLAY_LIMITS, type PlayStroke } from '@collabspace/shared';
import { GameRoom, PlayFault, normalizeGuess, type RoomDeps } from './room';

function harness(settings: ConstructorParameters<typeof GameRoom>[1] = {}) {
  let t = 1_000_000;
  let n = 0;
  let seed = 7;
  const deps: RoomDeps = {
    now: () => t,
    random: () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    },
    token: () => `token-${++n}-xxxxxxxx`,
    id: () => `p${++n}`,
  };
  const room = new GameRoom('ABCDE', { rounds: 1, drawSeconds: 60, ...settings }, deps);
  return { room, advance: (ms: number) => ((t += ms), room.tick()), deps };
}

const stroke = (id: string, extra: Partial<PlayStroke> = {}): PlayStroke => ({
  id,
  color: '#112233',
  width: 4,
  points: [1, 1, 20, 20],
  ...extra,
});

function code(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    if (e instanceof PlayFault) return e.code;
    throw e;
  }
}

/** Two players in a started game with the first drawer in the choosing phase. */
function started() {
  const h = harness();
  const a = h.room.addPlayer('Asha', 's1');
  const b = h.room.addPlayer('Ben', 's2');
  h.room.start(a.id);
  const drawer = h.room.snapshotFor(a.id).turn!.drawerId;
  const guesser = drawer === a.id ? b.id : a.id;
  return { ...h, a, b, drawer, guesser };
}

function drawing() {
  const s = started();
  // The longest offered word, so the near-miss rule (four or more letters) applies in tests.
  const word = [...s.room.snapshotFor(s.drawer).options!].sort((x, y) => y.length - x.length)[0]!;
  s.room.choose(s.drawer, word);
  return { ...s, word };
}

describe('normalizeGuess', () => {
  it('ignores case, accents, spaces and punctuation', () => {
    expect(normalizeGuess(' Ice-Cream! ')).toBe('icecream');
    expect(normalizeGuess('Café')).toBe('cafe');
  });
});

describe('lobby', () => {
  it('first player is host; names are cleaned and made unique', () => {
    const { room } = harness();
    const a = room.addPlayer('Sam', 's1');
    const b = room.addPlayer('sam', 's2');
    const snap = room.snapshotFor(a.id);
    expect(snap.players.find((p) => p.id === a.id)!.isHost).toBe(true);
    expect(snap.players.find((p) => p.id === b.id)!.isHost).toBe(false);
    expect(snap.players.map((p) => p.name.toLowerCase()).sort()).toEqual(['sam', 'sam 2']);
  });

  it('refuses a full room', () => {
    const { room } = harness({ maxPlayers: 2 });
    room.addPlayer('A', 's1');
    room.addPlayer('B', 's2');
    expect(code(() => room.addPlayer('C', 's3'))).toBe('full');
  });

  it('only the host starts, and not with fewer than two connected players', () => {
    const { room } = harness();
    const a = room.addPlayer('A', 's1');
    expect(code(() => room.start(a.id))).toBe('not_enough_players');
    const b = room.addPlayer('B', 's2');
    expect(code(() => room.start(b.id))).toBe('forbidden');
    room.start(a.id);
    expect(room.phase).toBe('choosing');
    expect(code(() => room.start(a.id))).toBe('wrong_phase');
  });

  it('settings are host-only and lobby-only', () => {
    const { room } = harness();
    const a = room.addPlayer('A', 's1');
    const b = room.addPlayer('B', 's2');
    expect(code(() => room.setSettings(b.id, { rounds: 3 }))).toBe('forbidden');
    room.setSettings(a.id, { rounds: 3 });
    expect(room.settings.rounds).toBe(3);
    expect(code(() => room.setSettings(a.id, { maxPlayers: 1 }))).toBe('invalid');
    room.start(a.id);
    expect(code(() => room.setSettings(a.id, { rounds: 2 }))).toBe('wrong_phase');
  });

  it('host moves to a connected player when the host disconnects', () => {
    const { room } = harness();
    const a = room.addPlayer('A', 's1');
    const b = room.addPlayer('B', 's2');
    room.detach('s1');
    expect(room.snapshotFor(b.id).players.find((p) => p.id === b.id)!.isHost).toBe(true);
    expect(room.snapshotFor(b.id).players.find((p) => p.id === a.id)!.connected).toBe(false);
  });
});

describe('word secrecy', () => {
  it('only the drawer sees the options, then the word; guessers never do until the reveal', () => {
    const { room, drawer, guesser, advance } = started();
    expect(room.snapshotFor(drawer).options).toHaveLength(3);
    expect(room.snapshotFor(guesser).options).toBeNull();
    expect(JSON.stringify(room.snapshotFor(guesser))).not.toContain('"word":"');

    const word = room.snapshotFor(drawer).options![1]!;
    expect(code(() => room.choose(guesser, word))).toBe('forbidden');
    expect(code(() => room.choose(drawer, 'not-offered'))).toBe('invalid');
    room.choose(drawer, word);

    expect(room.snapshotFor(drawer).word).toBe(word);
    expect(room.snapshotFor(guesser).word).toBeNull();
    const hint = room.snapshotFor(guesser).hint!;
    expect(hint.replace(/ /g, '')).toMatch(/^[_ -]+$/);
    advance(PLAY_LIMITS.revealSeconds * 1000 + 61_000);
    expect(room.phase).toBe('reveal');
    expect(room.snapshotFor(guesser).word).toBe(word);
  });

  it('picks a word for a drawer who does not choose in time', () => {
    const { room, advance } = started();
    advance(PLAY_LIMITS.chooseSeconds * 1000 + 1);
    expect(room.phase).toBe('drawing');
  });

  it('the hint reveals letters progressively, never the whole word', () => {
    const { room, guesser, word, advance } = drawing();
    const blanks = (h: string) => h.split(' ').filter((c) => c === '_').length;
    const base = blanks(room.snapshotFor(guesser).hint!);
    advance(35_000);
    const mid = blanks(room.snapshotFor(guesser).hint!);
    advance(15_000);
    const late = blanks(room.snapshotFor(guesser).hint!);
    expect(mid).toBeLessThanOrEqual(base);
    expect(late).toBeLessThanOrEqual(mid);
    expect(late).toBeGreaterThan(0);
    expect(room.snapshotFor(guesser).hint).not.toBe(word);
  });
});

describe('guessing and scoring', () => {
  it('rejects guesses from the drawer, outside drawing, empty, and repeats', () => {
    const { room, drawer, guesser, word } = drawing();
    expect(code(() => room.guess(drawer, word))).toBe('forbidden');
    expect(code(() => room.guess(guesser, '   '))).toBe('invalid');
    expect(room.guess(guesser, word.toUpperCase())).toBe('correct');
    expect(code(() => room.guess(guesser, word))).toBe('forbidden');
  });

  it('refuses guesses while choosing', () => {
    const { room, guesser } = started();
    expect(code(() => room.guess(guesser, 'cat'))).toBe('wrong_phase');
  });

  it('scores a quick guess higher than a late one, and scores the drawer', () => {
    const fast = drawing();
    fast.room.guess(fast.guesser, fast.word);
    const fastScore = fast.room
      .snapshotFor(fast.guesser)
      .players.find((p) => p.id === fast.guesser)!.score;

    const slow = drawing();
    slow.advance(50_000);
    slow.room.guess(slow.guesser, slow.word);
    const slowScore = slow.room
      .snapshotFor(slow.guesser)
      .players.find((p) => p.id === slow.guesser)!.score;
    expect(fastScore).toBeGreaterThan(slowScore);
    expect(slowScore).toBeGreaterThanOrEqual(50);
    expect(fastScore).toBeLessThanOrEqual(200);

    fast.advance(1_000); // everyone has guessed: the turn ends
    expect(fast.room.phase).toBe('reveal');
    const drawerScore = fast.room
      .snapshotFor(fast.drawer)
      .players.find((p) => p.id === fast.drawer)!.score;
    expect(drawerScore).toBe(100);
  });

  it('wrong guesses go to the feed, a close guess does not leak and is told privately', () => {
    const { room, guesser, word } = drawing();
    const near = word.slice(0, -1) + (word.endsWith('x') ? 'y' : 'x');
    expect(room.guess(guesser, near)).toBe('close');
    expect(room.snapshotFor(guesser).feed.some((f) => f.text.includes(near))).toBe(false);
    expect(room.guess(guesser, 'zzzzzzzz')).toBe('wrong');
    expect(room.snapshotFor(guesser).feed.some((f) => f.text === 'zzzzzzzz')).toBe(true);
  });

  it('never puts the secret word in a feed entry before the reveal', () => {
    const { room, guesser, word } = drawing();
    room.guess(guesser, 'something else');
    const feed = JSON.stringify(room.snapshotFor(guesser).feed);
    expect(feed.toLowerCase()).not.toContain(word.toLowerCase());
  });
});

describe('turns and game end', () => {
  it('ends the turn at the deadline, then moves on, then finishes', () => {
    const { room, advance, a, b } = drawing();
    advance(61_000);
    expect(room.phase).toBe('reveal');
    advance(PLAY_LIMITS.revealSeconds * 1000 + 1);
    expect(room.phase).toBe('choosing');
    const second = room.snapshotFor(a.id).turn!;
    expect(second.index).toBe(2);
    advance(PLAY_LIMITS.chooseSeconds * 1000 + 1);
    advance(61_000);
    advance(PLAY_LIMITS.revealSeconds * 1000 + 1);
    expect(room.phase).toBe('finished');
    expect(room.snapshotFor(b.id).turn).toBeNull();
  });

  it('only the host can rematch, and only when finished', () => {
    const { room, advance, a, b } = drawing();
    expect(code(() => room.rematch(a.id))).toBe('wrong_phase');
    for (let i = 0; i < 2; i++) {
      advance(PLAY_LIMITS.chooseSeconds * 1000 + 1);
      advance(61_000);
      advance(PLAY_LIMITS.revealSeconds * 1000 + 1);
    }
    expect(room.phase).toBe('finished');
    expect(code(() => room.rematch(b.id))).toBe('forbidden');
    room.rematch(a.id);
    expect(room.phase).toBe('choosing');
    expect(room.snapshotFor(a.id).players.every((p) => p.score === 0)).toBe(true);
  });

  it('skips a drawer who stays disconnected', () => {
    const { room, advance, drawer } = started();
    const sock = drawer === room.playerBySocket('s1') ? 's1' : 's2';
    room.detach(sock);
    advance(9_000);
    expect(room.phase).toBe('reveal');
  });

  it('ends the turn when the drawer leaves', () => {
    const { room, drawer } = drawing();
    room.leave(drawer);
    expect(room.phase).toBe('reveal');
  });

  it('a disconnected player can rejoin with their token only', () => {
    const { room, a } = started();
    room.detach('s1');
    expect(code(() => room.rejoin(a.id, 'wrong-token-xxxxx', 's9'))).toBe('forbidden');
    expect(code(() => room.rejoin('nobody', 'x', 's9'))).toBe('forbidden');
    const p = room.rejoin(a.id, a.token, 's9');
    expect(p.id).toBe(a.id);
    expect(room.socketOf(a.id)).toBe('s9');
  });
});

describe('canvas', () => {
  it('only the drawer draws, only while drawing; duplicates are ignored', () => {
    const { room, drawer, guesser } = drawing();
    expect(code(() => room.addStroke(guesser, stroke('s1')))).toBe('forbidden');
    expect(room.addStroke(drawer, stroke('s1'))).toBe(true);
    expect(room.addStroke(drawer, stroke('s1'))).toBe(false);
    expect(room.canvas()).toHaveLength(1);
    expect(room.undoStroke(drawer)).toBe('s1');
    expect(room.undoStroke(drawer)).toBeNull();
    room.addStroke(drawer, stroke('s2'));
    room.clearCanvas(drawer);
    expect(room.canvas()).toHaveLength(0);
  });

  it('refuses drawing while choosing', () => {
    const { room, drawer } = started();
    expect(code(() => room.addStroke(drawer, stroke('s1')))).toBe('wrong_phase');
  });

  it('caps strokes per turn and clears the canvas for the next turn', () => {
    const { room, drawer, advance } = drawing();
    for (let i = 0; i < PLAY_LIMITS.maxStrokesPerTurn; i++) room.addStroke(drawer, stroke(`k${i}`));
    expect(code(() => room.addStroke(drawer, stroke('over')))).toBe('rate_limited');
    advance(61_000);
    advance(PLAY_LIMITS.revealSeconds * 1000 + 1);
    expect(room.canvas()).toHaveLength(0);
  });
});
