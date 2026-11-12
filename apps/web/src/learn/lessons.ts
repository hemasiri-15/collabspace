import { ART_NAMES, artSrc, renderArtSvg, type ArtName } from '@collabspace/shared';

/** The drawing surface the guides are laid out on (same as the practice canvas). */
export const LESSON_W = 800;
export const LESSON_H = 560;

/** A guide is a set of polylines: flat [x0, y0, x1, y1, ...] in canvas units. */
export type Guide = number[][];

export interface LessonStep {
  id: string;
  title: string;
  instruction: string;
  tip: string;
  /** Dashed lines to trace. Empty for a free exercise. */
  guide: Guide;
}

export interface Lesson {
  id: string;
  title: string;
  summary: string;
  level: 'Beginner' | 'Intermediate';
  minutes: number;
  steps: LessonStep[];
}

// ---- guide helpers (kept tiny and pure so every lesson is data)

const line = (x0: number, y0: number, x1: number, y1: number): number[] => [x0, y0, x1, y1];
const poly = (...p: number[]): number[] => p;

export function ellipse(cx: number, cy: number, rx: number, ry: number, n = 64): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    out.push(Math.round(cx + Math.cos(t) * rx), Math.round(cy + Math.sin(t) * ry));
  }
  return out;
}

export function wave(
  x0: number,
  y: number,
  x1: number,
  amp: number,
  cycles: number,
  n = 60,
): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push(
      Math.round(x0 + (x1 - x0) * t),
      Math.round(y + Math.sin(t * cycles * Math.PI * 2) * amp),
    );
  }
  return out;
}

export function spiral(cx: number, cy: number, r: number, turns: number, n = 120): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = t * turns * Math.PI * 2;
    out.push(Math.round(cx + Math.cos(a) * r * t), Math.round(cy + Math.sin(a) * r * t));
  }
  return out;
}

const rect = (x: number, y: number, w: number, h: number): number[] =>
  poly(x, y, x + w, y, x + w, y + h, x, y + h, x, y);

export const LESSONS: readonly Lesson[] = [
  {
    id: 'lines',
    title: 'Confident lines',
    summary: 'Warm up your hand with straight lines, parallels and smooth curves.',
    level: 'Beginner',
    minutes: 6,
    steps: [
      {
        id: 'straight',
        title: 'Straight lines',
        instruction: 'Trace each dashed line in one quick stroke, from start to end.',
        tip: 'Draw from the shoulder, not the wrist, and do not stop halfway.',
        guide: [
          line(80, 100, 720, 100),
          line(80, 200, 720, 140),
          line(80, 300, 720, 300),
          line(80, 400, 400, 500),
          line(400, 400, 720, 500),
        ],
      },
      {
        id: 'parallel',
        title: 'Parallel lines',
        instruction: 'Fill the box with evenly spaced parallel lines that follow the guides.',
        tip: 'Keep the spacing even; speed matters more than perfection.',
        guide: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => line(140, 100 + i * 50, 660, 100 + i * 50)),
      },
      {
        id: 'curves',
        title: 'Smooth curves',
        instruction: 'Trace the waves. Let your arm swing, and keep the curve smooth.',
        tip: 'Look ahead of the pen, not at it.',
        guide: [wave(60, 130, 740, 50, 2), wave(60, 280, 740, 40, 3), wave(60, 430, 740, 60, 1.5)],
      },
    ],
  },
  {
    id: 'shapes',
    title: 'Basic shapes',
    summary: 'Circles, squares and triangles are the building blocks of every drawing.',
    level: 'Beginner',
    minutes: 8,
    steps: [
      {
        id: 'circles',
        title: 'Circles',
        instruction: 'Trace the circles, then draw three more of your own beside them.',
        tip: 'Do two or three warm-up loops in the air before the pen touches.',
        guide: [
          ellipse(200, 200, 90, 90),
          ellipse(450, 200, 60, 60),
          ellipse(640, 200, 40, 40),
          ellipse(300, 420, 110, 70),
        ],
      },
      {
        id: 'boxes',
        title: 'Squares and rectangles',
        instruction: 'Trace the boxes. Aim for straight sides and square corners.',
        tip: 'Draw each side as one stroke instead of one wobbly outline.',
        guide: [
          rect(100, 120, 160, 160),
          rect(330, 140, 280, 120),
          rect(150, 340, 120, 140),
          rect(380, 360, 260, 100),
        ],
      },
      {
        id: 'triangles',
        title: 'Triangles',
        instruction: 'Trace the triangles, then turn them into a mountain range.',
        tip: 'Three confident strokes beat one cautious loop.',
        guide: [
          poly(120, 400, 260, 140, 400, 400, 120, 400),
          poly(300, 400, 460, 200, 620, 400, 300, 400),
          poly(500, 400, 620, 260, 740, 400, 500, 400),
        ],
      },
    ],
  },
  {
    id: 'shading',
    title: 'Shading with hatching',
    summary: 'Show light and form using only parallel lines.',
    level: 'Beginner',
    minutes: 8,
    steps: [
      {
        id: 'value-strip',
        title: 'A value strip',
        instruction: 'Fill each box with hatching: light on the left, getting denser to the right.',
        tip: 'Closer lines read as darker. Do not press harder, add more lines.',
        guide: [0, 1, 2, 3, 4].map((i) => rect(60 + i * 140, 200, 130, 160)),
      },
      {
        id: 'sphere',
        title: 'A shaded sphere',
        instruction:
          'Trace the circle, then hatch the lower right side to show the light coming from the top left.',
        tip: 'Curve your hatch lines slightly to follow the roundness.',
        guide: [ellipse(400, 280, 150, 150), ellipse(470, 460, 130, 28)],
      },
    ],
  },
  {
    id: 'cube',
    title: 'A cube in perspective',
    summary: 'Make a flat square look like a solid box.',
    level: 'Intermediate',
    minutes: 10,
    steps: [
      {
        id: 'front',
        title: 'Front face and depth lines',
        instruction:
          'Trace the front square and the four lines that go back toward the vanishing point.',
        tip: 'The receding lines should all point at the same spot.',
        guide: [
          rect(220, 240, 220, 220),
          line(220, 240, 330, 150),
          line(440, 240, 550, 150),
          line(440, 460, 550, 370),
          line(550, 150, 550, 370),
        ],
      },
      {
        id: 'finish',
        title: 'Close the box',
        instruction: 'Trace the back edges to finish the cube, then shade the right face darker.',
        tip: 'Hidden edges can be drawn dashed if you want to see through it.',
        guide: [
          rect(220, 240, 220, 220),
          poly(220, 240, 330, 150, 550, 150, 440, 240),
          poly(440, 240, 550, 150, 550, 370, 440, 460),
        ],
      },
    ],
  },
  {
    id: 'face',
    title: 'Face proportions',
    summary: 'Place the eyes, nose and mouth using simple guide lines.',
    level: 'Intermediate',
    minutes: 12,
    steps: [
      {
        id: 'frame',
        title: 'The head and centre lines',
        instruction: 'Trace the oval and the cross. The eyes sit on the horizontal line.',
        tip: 'The eyes are about halfway down the head, more than most people expect.',
        guide: [ellipse(400, 290, 150, 200), line(400, 90, 400, 490), line(250, 290, 550, 290)],
      },
      {
        id: 'features',
        title: 'Place the features',
        instruction: 'Trace the guides for the eyes, nose and mouth, then draw your own details.',
        tip: 'A nose ends about halfway between the eyes and the chin.',
        guide: [
          ellipse(400, 290, 150, 200),
          ellipse(335, 290, 32, 16),
          ellipse(465, 290, 32, 16),
          poly(400, 310, 380, 380, 420, 380, 400, 310),
          poly(350, 430, 400, 445, 450, 430),
        ],
      },
    ],
  },
  {
    id: 'rhythm',
    title: 'Rhythm and flow',
    summary: 'Spirals and repeated marks build control and speed.',
    level: 'Beginner',
    minutes: 5,
    steps: [
      {
        id: 'spiral',
        title: 'A spiral',
        instruction: 'Trace the spiral from the centre out in one flowing stroke.',
        tip: 'Relax your grip. A tense hand makes shaky lines.',
        guide: [spiral(400, 280, 230, 4)],
      },
      {
        id: 'free',
        title: 'Free flow',
        instruction: 'No guide this time. Fill the page with loops, zig-zags and waves.',
        tip: 'Try to keep the pen moving without lifting for as long as you can.',
        guide: [],
      },
    ],
  },
  {
    id: 'figure',
    title: 'Gesture figures',
    summary: 'Capture a pose with a few quick lines before adding detail.',
    level: 'Intermediate',
    minutes: 10,
    steps: [
      {
        id: 'stick',
        title: 'Stick figure',
        instruction: 'Trace the stick figure, noting the curve of the spine.',
        tip: 'Start with one long curved line for the action of the pose.',
        guide: [
          ellipse(400, 120, 40, 46),
          poly(400, 166, 395, 260, 400, 340),
          poly(398, 200, 320, 260, 280, 330),
          poly(400, 200, 480, 250, 540, 220),
          poly(400, 340, 350, 430, 330, 520),
          poly(400, 340, 460, 430, 500, 520),
        ],
      },
      {
        id: 'volume',
        title: 'Add volume',
        instruction: 'Draw ovals around the stick figure for the chest, hips and limbs.',
        tip: 'Think of the body as simple solid forms, not outlines.',
        guide: [],
      },
    ],
  },
];

export function getLesson(id: string): Lesson | undefined {
  return LESSONS.find((l) => l.id === id);
}

/** Built-in artworks offered as tracing references (all generated in code, no downloads). */
export const REFERENCE_ARTWORKS: readonly ArtName[] = ART_NAMES;

/** A data URL for one built-in artwork at the practice canvas size. */
export function referenceSrc(name: ArtName): string | null {
  const svg = renderArtSvg(artSrc(name), LESSON_W, LESSON_H, 'ref');
  return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;
}
