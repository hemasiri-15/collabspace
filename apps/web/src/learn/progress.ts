import { LESSONS } from './lessons';

/** Lesson progress lives in this browser only. It is never sent anywhere. */
export interface LearnProgress {
  /** lessonId -> step ids marked done. */
  done: Record<string, string[]>;
  /** Where to resume. */
  last: { lessonId: string; stepId: string } | null;
  /** Days (YYYY-MM-DD, local) with at least one finished step. */
  days: string[];
}

export const LEARN_KEY = 'collabspace.learn.v1';
const MAX_DAYS = 400;

export const emptyProgress = (): LearnProgress => ({ done: {}, last: null, days: [] });

const validStep = (lessonId: string, stepId: string) =>
  !!LESSONS.find((l) => l.id === lessonId)?.steps.some((s) => s.id === stepId);

/** Parse stored progress defensively: unknown lessons and steps are dropped, bad data resets. */
export function sanitize(raw: unknown): LearnProgress {
  const out = emptyProgress();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  if (r.done && typeof r.done === 'object') {
    for (const [lessonId, steps] of Object.entries(r.done as Record<string, unknown>)) {
      if (!Array.isArray(steps)) continue;
      const ok = [...new Set(steps.filter((s): s is string => typeof s === 'string'))].filter((s) =>
        validStep(lessonId, s),
      );
      if (ok.length) out.done[lessonId] = ok;
    }
  }
  const last = r.last as { lessonId?: unknown; stepId?: unknown } | null | undefined;
  if (
    last &&
    typeof last.lessonId === 'string' &&
    typeof last.stepId === 'string' &&
    validStep(last.lessonId, last.stepId)
  ) {
    out.last = { lessonId: last.lessonId, stepId: last.stepId };
  }
  if (Array.isArray(r.days)) {
    out.days = [
      ...new Set(
        r.days.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)),
      ),
    ]
      .sort()
      .slice(-MAX_DAYS);
  }
  return out;
}

export function loadProgress(): LearnProgress {
  try {
    const raw = localStorage.getItem(LEARN_KEY);
    return raw ? sanitize(JSON.parse(raw)) : emptyProgress();
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(p: LearnProgress): boolean {
  try {
    localStorage.setItem(LEARN_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

export const dayKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Mark a step done (idempotent) and record today. Returns a new object. */
export function completeStep(
  p: LearnProgress,
  lessonId: string,
  stepId: string,
  today: Date,
): LearnProgress {
  if (!validStep(lessonId, stepId)) return p;
  const steps = new Set(p.done[lessonId] ?? []);
  steps.add(stepId);
  const days = new Set(p.days);
  days.add(dayKey(today));
  return {
    done: { ...p.done, [lessonId]: [...steps] },
    last: { lessonId, stepId },
    days: [...days].sort().slice(-MAX_DAYS),
  };
}

export function setResume(p: LearnProgress, lessonId: string, stepId: string): LearnProgress {
  return validStep(lessonId, stepId) ? { ...p, last: { lessonId, stepId } } : p;
}

export function lessonDone(p: LearnProgress, lessonId: string): number {
  return p.done[lessonId]?.length ?? 0;
}

export function totalDone(p: LearnProgress): { done: number; total: number } {
  const total = LESSONS.reduce((n, l) => n + l.steps.length, 0);
  const done = LESSONS.reduce((n, l) => n + lessonDone(p, l.id), 0);
  return { done, total };
}

/** Consecutive days ending today (or yesterday, so the streak is not lost before you practise today). */
export function streak(p: LearnProgress, today: Date): number {
  const set = new Set(p.days);
  const d = new Date(today);
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(dayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

/** The step to continue with: the saved resume point, else the first unfinished step. */
export function nextStep(p: LearnProgress): { lessonId: string; stepId: string } | null {
  if (p.last) {
    const lesson = LESSONS.find((l) => l.id === p.last!.lessonId);
    const idx = lesson?.steps.findIndex((s) => s.id === p.last!.stepId) ?? -1;
    if (lesson && idx >= 0) {
      const done = p.done[lesson.id] ?? [];
      const afterLast = lesson.steps.find((s, i) => i >= idx && !done.includes(s.id));
      if (afterLast) return { lessonId: lesson.id, stepId: afterLast.id };
    }
  }
  for (const l of LESSONS) {
    const s = l.steps.find((st) => !(p.done[l.id] ?? []).includes(st.id));
    if (s) return { lessonId: l.id, stepId: s.id };
  }
  return null;
}
