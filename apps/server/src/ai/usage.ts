import type { AiUsage, AiUsageSummary } from '@collabspace/shared';
import type { TokenUsage } from './provider';

/**
 * Process-local guards and accounting. None of this is durable or shared between instances:
 * a restart resets it, and two server processes each enforce their own limits. It exists to bound
 * accidental cost and abuse in a single-process deployment, not to bill anyone.
 */

/** Fixed window per key, with a bounded key table so it cannot grow without limit. */
export class WindowLimiter {
  private readonly hits = new Map<string, { start: number; n: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60_000,
    private readonly maxKeys = 2_000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Returns 0 when allowed, otherwise the seconds until the window resets. */
  take(key: string): number {
    const t = this.now();
    let entry = this.hits.get(key);
    if (!entry || t - entry.start >= this.windowMs) {
      if (!entry && this.hits.size >= this.maxKeys) this.evict(t);
      entry = { start: t, n: 0 };
      this.hits.set(key, entry);
    }
    if (entry.n >= this.limit)
      return Math.max(1, Math.ceil((entry.start + this.windowMs - t) / 1000));
    entry.n += 1;
    return 0;
  }

  private evict(t: number): void {
    for (const [k, v] of this.hits) if (t - v.start >= this.windowMs) this.hits.delete(k);
    // Still full of live keys: drop the oldest rather than refuse everyone.
    while (this.hits.size >= this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (oldest === undefined) break;
      this.hits.delete(oldest);
    }
  }
}

export interface Rates {
  inputPerMTokUsd: number;
  outputPerMTokUsd: number;
}

export interface LedgerEntry {
  operation: string;
  provider: string;
  model: string;
  outcome: string;
  usage?: TokenUsage;
}

/** Counters plus a small ring of recent entries. Never stores prompts or generated content. */
export class UsageLedger {
  private readonly since = new Date().toISOString();
  private requests = 0;
  private readonly outcomes: Record<string, number> = {};
  private input = 0;
  private output = 0;
  private unreported = 0;
  private cost = 0;
  private costKnownFor = 0;
  private readonly recent: Array<LedgerEntry & { at: string; estimatedCostUsd?: number }> = [];

  constructor(
    private readonly rates: Rates | null,
    private readonly keep = 200,
  ) {}

  /** Estimated USD for one call, only when tokens were reported AND rates are configured. */
  estimate(usage: TokenUsage | undefined): number | undefined {
    if (!this.rates || usage?.inputTokens === undefined || usage.outputTokens === undefined)
      return undefined;
    return (
      (usage.inputTokens * this.rates.inputPerMTokUsd +
        usage.outputTokens * this.rates.outputPerMTokUsd) /
      1_000_000
    );
  }

  record(entry: LedgerEntry): AiUsage | undefined {
    this.requests += 1;
    this.outcomes[entry.outcome] = (this.outcomes[entry.outcome] ?? 0) + 1;
    const u = entry.usage;
    const reported = u?.inputTokens !== undefined || u?.outputTokens !== undefined;
    // A request that never reached the model (or had no usage) is "unreported", not zero cost.
    if (!reported && entry.outcome === 'ok') this.unreported += 1;
    this.input += u?.inputTokens ?? 0;
    this.output += u?.outputTokens ?? 0;
    const estimatedCostUsd = this.estimate(u);
    if (estimatedCostUsd !== undefined) {
      this.cost += estimatedCostUsd;
      this.costKnownFor += 1;
    }
    this.recent.push({ ...entry, at: new Date().toISOString(), estimatedCostUsd });
    if (this.recent.length > this.keep) this.recent.shift();
    if (!u) return undefined;
    return {
      ...(u.inputTokens !== undefined && { inputTokens: u.inputTokens }),
      ...(u.outputTokens !== undefined && { outputTokens: u.outputTokens }),
      ...(u.totalTokens !== undefined && { totalTokens: u.totalTokens }),
      ...(estimatedCostUsd !== undefined && { estimatedCostUsd }),
    };
  }

  summary(): AiUsageSummary {
    let costNote: string;
    if (!this.rates)
      costNote =
        'Cost is unknown: no per-token rates are configured (AI_PRICE_INPUT_PER_MTOK_USD / AI_PRICE_OUTPUT_PER_MTOK_USD).';
    else if (this.costKnownFor === 0) costNote = 'No request has reported token usage yet.';
    else
      costNote = `Estimate from operator-configured rates and provider-reported tokens${
        this.unreported > 0
          ? `; ${this.unreported} request(s) reported no usage and are excluded`
          : ''
      }. Not an invoice.`;
    return {
      scope: 'process',
      note: 'In-memory, per server process. Resets on restart. Not a billing record and not shared between instances.',
      since: this.since,
      requests: this.requests,
      outcomes: { ...this.outcomes },
      tokens: { input: this.input, output: this.output, unreported: this.unreported },
      estimatedCostUsd: this.rates && this.costKnownFor > 0 ? this.cost : null,
      costNote,
    };
  }

  /** For tests: the recent entries (contains no prompt or output text by construction). */
  entries(): ReadonlyArray<LedgerEntry & { at: string }> {
    return this.recent;
  }
}
