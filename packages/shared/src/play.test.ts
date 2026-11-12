import { describe, expect, it } from 'vitest';
import {
  PLAY_LIMITS,
  playCreatePayloadSchema,
  playGuessPayloadSchema,
  playJoinPayloadSchema,
  playSettingsPayloadSchema,
  playStrokePayloadSchema,
} from './play';

const stroke = { id: 's1', color: '#112233', width: 4, points: [1, 1, 20, 20] };

describe('play protocol schemas', () => {
  it('accept well-formed payloads', () => {
    expect(playCreatePayloadSchema.safeParse({ name: 'Asha' }).success).toBe(true);
    expect(playJoinPayloadSchema.safeParse({ code: 'ABCDE', name: 'Ben' }).success).toBe(true);
    expect(playStrokePayloadSchema.safeParse({ stroke }).success).toBe(true);
    expect(playGuessPayloadSchema.safeParse({ text: 'cat' }).success).toBe(true);
  });

  it('reject unknown fields so a client cannot smuggle state', () => {
    expect(playCreatePayloadSchema.safeParse({ name: 'A', host: true }).success).toBe(false);
    expect(playStrokePayloadSchema.safeParse({ stroke: { ...stroke, extra: 1 } }).success).toBe(
      false,
    );
    expect(
      playSettingsPayloadSchema.safeParse({ settings: { rounds: 2, hacked: 1 } }).success,
    ).toBe(false);
  });

  it('reject malformed room codes, colours, odd point counts and oversized strokes', () => {
    expect(playJoinPayloadSchema.safeParse({ code: 'ab', name: 'x' }).success).toBe(false);
    expect(playStrokePayloadSchema.safeParse({ stroke: { ...stroke, color: 'red' } }).success).toBe(
      false,
    );
    expect(
      playStrokePayloadSchema.safeParse({ stroke: { ...stroke, points: [1, 2, 3] } }).success,
    ).toBe(false);
    expect(playStrokePayloadSchema.safeParse({ stroke: { ...stroke, width: 500 } }).success).toBe(
      false,
    );
    const huge = Array.from({ length: PLAY_LIMITS.maxStrokeNumbers + 2 }, () => 1);
    expect(playStrokePayloadSchema.safeParse({ stroke: { ...stroke, points: huge } }).success).toBe(
      false,
    );
    expect(
      playStrokePayloadSchema.safeParse({ stroke: { ...stroke, points: [1, 1, 99999, 1] } })
        .success,
    ).toBe(false);
    expect(playGuessPayloadSchema.safeParse({ text: 'x'.repeat(500) }).success).toBe(false);
  });

  it('reject out-of-range settings', () => {
    expect(playSettingsPayloadSchema.safeParse({ settings: { rounds: 99 } }).success).toBe(false);
    expect(playSettingsPayloadSchema.safeParse({ settings: { maxPlayers: 1 } }).success).toBe(
      false,
    );
  });
});
