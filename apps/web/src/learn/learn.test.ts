import { beforeEach, describe, expect, it } from 'vitest';
import {
  LESSONS,
  LESSON_H,
  LESSON_W,
  getLesson,
  referenceSrc,
  REFERENCE_ARTWORKS,
} from './lessons';
import {
  LEARN_KEY,
  completeStep,
  dayKey,
  emptyProgress,
  loadProgress,
  nextStep,
  sanitize,
  saveProgress,
  streak,
  totalDone,
} from './progress';

describe('lessons', () => {
  it('have unique ids, real steps and guides that stay on the canvas', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    expect(LESSONS.length).toBeGreaterThanOrEqual(6);
    for (const l of LESSONS) {
      expect(l.steps.length).toBeGreaterThanOrEqual(2);
      expect(new Set(l.steps.map((s) => s.id)).size).toBe(l.steps.length);
      for (const s of l.steps) {
        expect(s.instruction.length).toBeGreaterThan(10);
        for (const g of s.guide) {
          expect(g.length % 2).toBe(0);
          expect(g.length).toBeGreaterThanOrEqual(4);
          g.forEach((v, i) => {
            expect(v).toBeGreaterThanOrEqual(-1);
            expect(v).toBeLessThanOrEqual(i % 2 === 0 ? LESSON_W : LESSON_H);
          });
        }
      }
    }
    expect(getLesson('lines')?.title).toBe('Confident lines');
    expect(getLesson('nope')).toBeUndefined();
  });

  it('builds a reference image for every built-in artwork', () => {
    for (const name of REFERENCE_ARTWORKS)
      expect(referenceSrc(name)).toMatch(/^data:image\/svg\+xml/);
  });
});

describe('progress', () => {
  beforeEach(() => localStorage.clear());
  const day = (s: string) => new Date(`${s}T12:00:00`);

  it('completes a step once, records the day and the resume point', () => {
    let p = completeStep(emptyProgress(), 'lines', 'straight', day('2026-11-10'));
    p = completeStep(p, 'lines', 'straight', day('2026-11-10'));
    expect(p.done.lines).toEqual(['straight']);
    expect(p.days).toEqual(['2026-11-10']);
    expect(p.last).toEqual({ lessonId: 'lines', stepId: 'straight' });
    expect(totalDone(p).done).toBe(1);
  });

  it('ignores unknown lessons and steps', () => {
    const p = emptyProgress();
    expect(completeStep(p, 'ghost', 'x', new Date())).toBe(p);
    expect(completeStep(p, 'lines', 'ghost', new Date())).toBe(p);
  });

  it('counts a streak of consecutive days and does not lose it before practising today', () => {
    let p = emptyProgress();
    for (const d of ['2026-11-08', '2026-11-09', '2026-11-10'])
      p = completeStep(p, 'lines', 'straight', day(d));
    expect(streak(p, day('2026-11-10'))).toBe(3);
    expect(streak(p, day('2026-11-11'))).toBe(3); // yesterday still counts
    expect(streak(p, day('2026-11-12'))).toBe(0); // missed a day
    expect(streak(emptyProgress(), day('2026-11-10'))).toBe(0);
  });

  it('resumes at the next unfinished step', () => {
    let p = emptyProgress();
    expect(nextStep(p)).toEqual({ lessonId: 'lines', stepId: 'straight' });
    p = completeStep(p, 'lines', 'straight', new Date());
    expect(nextStep(p)).toEqual({ lessonId: 'lines', stepId: 'parallel' });
    for (const l of LESSONS) for (const s of l.steps) p = completeStep(p, l.id, s.id, new Date());
    expect(nextStep(p)).toBeNull();
  });

  it('saves to localStorage and reads it back; bad or hostile data resets safely', () => {
    const p = completeStep(emptyProgress(), 'shapes', 'circles', day('2026-11-10'));
    expect(saveProgress(p)).toBe(true);
    expect(loadProgress()).toEqual(p);
    localStorage.setItem(LEARN_KEY, '{not json');
    expect(loadProgress()).toEqual(emptyProgress());
    expect(
      sanitize({
        done: { lines: ['straight', 'bogus', 5], zzz: ['a'] },
        last: { lessonId: 'x', stepId: 'y' },
        days: ['2026-01-01', 'today', 3],
      }),
    ).toEqual({
      done: { lines: ['straight'] },
      last: null,
      days: ['2026-01-01'],
    });
    expect(dayKey(day('2026-03-05'))).toBe('2026-03-05');
  });

  it('still works when storage is unavailable', () => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
    try {
      expect(saveProgress(emptyProgress())).toBe(false);
    } finally {
      Storage.prototype.setItem = real;
    }
  });
});
