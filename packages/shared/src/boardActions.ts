import { z } from 'zod';

/**
 * CollabAI board actions: operate on the text of existing board items and return STRUCTURED data
 * (never coordinates or raw objects). The server validates replies against these schemas and
 * checks references; the browser lays results out deterministically and shows a preview first.
 */
export const BOARD_ACTIONS = ['summarize', 'cluster', 'flowchart'] as const;
export type BoardAction = (typeof BOARD_ACTIONS)[number];

export const BOARD_ACTION_LIMITS = {
  maxItems: 60,
  itemTextChars: 200,
  promptChars: 500,
  maxClusters: 10,
  maxSteps: 12,
} as const;

const itemSchema = z
  .object({
    id: z.string().min(1).max(40),
    text: z.string().trim().min(1).max(BOARD_ACTION_LIMITS.itemTextChars),
  })
  .strict();
export type BoardActionItem = z.infer<typeof itemSchema>;

export const boardActionRequestSchema = z
  .object({
    action: z.enum(BOARD_ACTIONS),
    /** What to chart (flowchart only). Untrusted. */
    prompt: z.string().trim().max(BOARD_ACTION_LIMITS.promptChars).optional(),
    items: z.array(itemSchema).max(BOARD_ACTION_LIMITS.maxItems).default([]),
  })
  .strict()
  .superRefine((r, ctx) => {
    const ids = new Set(r.items.map((i) => i.id));
    if (ids.size !== r.items.length)
      ctx.addIssue({ code: 'custom', path: ['items'], message: 'item ids must be unique' });
    if ((r.action === 'summarize' || r.action === 'cluster') && r.items.length < 2)
      ctx.addIssue({ code: 'custom', path: ['items'], message: 'select at least two items' });
    if (r.action === 'flowchart' && !r.prompt && r.items.length < 2)
      ctx.addIssue({
        code: 'custom',
        path: ['prompt'],
        message: 'describe the process or select at least two items',
      });
  });
export type BoardActionRequest = z.infer<typeof boardActionRequestSchema>;

const line = (max: number) => z.string().trim().min(1).max(max);

export const summarizeResultSchema = z
  .object({
    summary: line(1200),
    keyPoints: z.array(line(200)).min(1).max(8),
  })
  .strict();

export const clusterResultSchema = z
  .object({
    clusters: z
      .array(
        z
          .object({
            title: line(60),
            itemIds: z.array(z.string().min(1).max(40)).min(1).max(BOARD_ACTION_LIMITS.maxItems),
          })
          .strict(),
      )
      .min(1)
      .max(BOARD_ACTION_LIMITS.maxClusters),
  })
  .strict();

export const flowchartResultSchema = z
  .object({
    steps: z
      .array(
        z
          .object({
            id: z.string().regex(/^s\d{1,2}$/),
            label: line(60),
            kind: z.enum(['start', 'step', 'decision', 'end']).default('step'),
            next: z.array(z.string().regex(/^s\d{1,2}$/)).max(3),
          })
          .strict(),
      )
      .min(2)
      .max(BOARD_ACTION_LIMITS.maxSteps),
  })
  .strict();

export type SummarizeResult = z.infer<typeof summarizeResultSchema>;
export type ClusterResult = z.infer<typeof clusterResultSchema>;
export type FlowchartResult = z.infer<typeof flowchartResultSchema>;

export const boardActionResponseSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('summarize') }).merge(summarizeResultSchema),
  z.object({ action: z.literal('cluster') }).merge(clusterResultSchema),
  z.object({ action: z.literal('flowchart') }).merge(flowchartResultSchema),
]);
export type BoardActionResponse = z.infer<typeof boardActionResponseSchema>;

/** Extra checks that need the request: references must exist, graphs must be well-formed. */
export function checkBoardActionResult(
  action: BoardAction,
  data: unknown,
  request: BoardActionRequest,
): { ok: true; value: BoardActionResponse } | { ok: false; why: string } {
  if (action === 'summarize') {
    const r = summarizeResultSchema.safeParse(data);
    return r.success
      ? { ok: true, value: { action, ...r.data } }
      : { ok: false, why: 'it did not match the summary format.' };
  }
  if (action === 'cluster') {
    const r = clusterResultSchema.safeParse(data);
    if (!r.success) return { ok: false, why: 'it did not match the grouping format.' };
    const known = new Set(request.items.map((i) => i.id));
    const used = new Set<string>();
    for (const c of r.data.clusters)
      for (const id of c.itemIds) {
        if (!known.has(id)) return { ok: false, why: 'a group referred to an unknown item.' };
        if (used.has(id)) return { ok: false, why: 'an item was placed in two groups.' };
        used.add(id);
      }
    return { ok: true, value: { action, ...r.data } };
  }
  const r = flowchartResultSchema.safeParse(data);
  if (!r.success) return { ok: false, why: 'it did not match the flowchart format.' };
  const ids = new Set(r.data.steps.map((s) => s.id));
  if (ids.size !== r.data.steps.length) return { ok: false, why: 'step ids were not unique.' };
  const incoming = new Set<string>();
  for (const s of r.data.steps)
    for (const n of s.next) {
      if (!ids.has(n)) return { ok: false, why: 'a step pointed to an unknown step.' };
      if (n === s.id) return { ok: false, why: 'a step pointed to itself.' };
      incoming.add(n);
    }
  if (r.data.steps.every((s) => incoming.has(s.id)))
    return { ok: false, why: 'the flowchart had no starting step.' };
  return { ok: true, value: { action, ...r.data } };
}
