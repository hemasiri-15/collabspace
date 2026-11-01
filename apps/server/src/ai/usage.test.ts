import { describe, expect, it } from 'vitest';
import { UsageLedger, WindowLimiter } from './usage';

describe('WindowLimiter', () => {
  it('allows up to the limit then reports seconds to wait, and resets after the window', () => {
    let t = 0;
    const l = new WindowLimiter(2, 60_000, 100, () => t);
    expect(l.take('a')).toBe(0);
    expect(l.take('a')).toBe(0);
    expect(l.take('a')).toBe(60);
    expect(l.take('b')).toBe(0); // keys are independent
    t = 30_000;
    expect(l.take('a')).toBe(30);
    t = 60_000;
    expect(l.take('a')).toBe(0);
  });

  it('never grows past its key bound', () => {
    let t = 0;
    const l = new WindowLimiter(1, 60_000, 5, () => t++);
    for (let i = 0; i < 50; i++) l.take(`k${i}`);
    // Accessing the private table through behaviour: the oldest keys were forgotten.
    expect(l.take('k0')).toBe(0);
    expect(l.take('k49')).toBeGreaterThan(0);
  });
});

describe('UsageLedger', () => {
  const rates = { inputPerMTokUsd: 2, outputPerMTokUsd: 8 };

  it('estimates cost only with configured rates and reported tokens', () => {
    const l = new UsageLedger(rates);
    const u = l.record({
      operation: 'x',
      provider: 'p',
      model: 'm',
      outcome: 'ok',
      usage: { inputTokens: 1_000_000, outputTokens: 500_000 },
    });
    expect(u?.estimatedCostUsd).toBeCloseTo(2 + 4);
    expect(l.summary().estimatedCostUsd).toBeCloseTo(6);
    expect(l.summary().costNote).toMatch(/estimate/i);
  });

  it('does not invent a cost without rates', () => {
    const l = new UsageLedger(null);
    const u = l.record({
      operation: 'x',
      provider: 'p',
      model: 'm',
      outcome: 'ok',
      usage: { inputTokens: 10, outputTokens: 10 },
    });
    expect(u?.estimatedCostUsd).toBeUndefined();
    const s = l.summary();
    expect(s.estimatedCostUsd).toBeNull();
    expect(s.costNote).toMatch(/unknown/i);
    expect(s.tokens).toMatchObject({ input: 10, output: 10 });
  });

  it('counts successful calls without usage as unreported, not as free', () => {
    const l = new UsageLedger(rates);
    l.record({ operation: 'x', provider: 'p', model: 'm', outcome: 'ok' });
    l.record({ operation: 'x', provider: 'p', model: 'm', outcome: 'rate_limited' });
    const s = l.summary();
    expect(s.tokens.unreported).toBe(1);
    expect(s.estimatedCostUsd).toBeNull();
    expect(s.outcomes).toEqual({ ok: 1, rate_limited: 1 });
    expect(s.note).toMatch(/resets on restart/i);
  });

  it('is bounded and stores no content', () => {
    const l = new UsageLedger(null, 3);
    for (let i = 0; i < 10; i++)
      l.record({ operation: 'op', provider: 'p', model: 'm', outcome: 'ok' });
    expect(l.entries()).toHaveLength(3);
    expect(Object.keys(l.entries()[0]!).sort()).toEqual(
      ['at', 'estimatedCostUsd', 'model', 'operation', 'outcome', 'provider'].sort(),
    );
  });
});
