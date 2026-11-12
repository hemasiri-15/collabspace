import { z } from 'zod';
import { MAX_SLIDES } from './pages';

/**
 * Timing for an animation. An animation is a presentation deck whose slides are the frames, so
 * this is the only extra data: a frame rate, whether to loop, and optional per-frame durations.
 * It lives in the document's small `meta` map and needs no migration. Decks without it play at the
 * default rate.
 */
export const ANIMATION_LIMITS = {
  minFps: 1,
  maxFps: 24,
  defaultFps: 12,
  minFrameMs: 40,
  maxFrameMs: 10_000,
} as const;

export const animationSpecSchema = z
  .object({
    fps: z.number().int().min(ANIMATION_LIMITS.minFps).max(ANIMATION_LIMITS.maxFps),
    loop: z.boolean(),
    /** Slide id -> how long that frame is shown, overriding the frame rate. */
    frameMs: z
      .record(
        z.string().min(1).max(64),
        z.number().int().min(ANIMATION_LIMITS.minFrameMs).max(ANIMATION_LIMITS.maxFrameMs),
      )
      .refine((r) => Object.keys(r).length <= MAX_SLIDES, 'Too many frame timings.'),
  })
  .strict();
export type AnimationSpec = z.infer<typeof animationSpecSchema>;

export const DEFAULT_ANIMATION: AnimationSpec = {
  fps: ANIMATION_LIMITS.defaultFps,
  loop: true,
  frameMs: {},
};

export function parseAnimationSpec(raw: unknown): AnimationSpec | null {
  const r = animationSpecSchema.safeParse(raw);
  return r.success ? r.data : null;
}

/** How long a frame is shown, in milliseconds. */
export function frameDurationMs(spec: AnimationSpec, slideId: string): number {
  return spec.frameMs[slideId] ?? Math.round(1000 / spec.fps);
}

/** Total running time of the frames in order. */
export function totalDurationMs(spec: AnimationSpec, slideIds: readonly string[]): number {
  return slideIds.reduce((sum, id) => sum + frameDurationMs(spec, id), 0);
}
