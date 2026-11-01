import { Sheet } from './author';
import type { TemplateInput } from '@collabspace/shared';

const INK = '#16181d';
const MUTED = '#5b6272';

type Editor = 'document' | 'website' | 'image';

const concept = (
  id: string,
  title: string,
  description: string,
  category: TemplateInput['category'],
  tags: string[],
  editor: Editor,
  note: string,
  page: { width: number; height: number; label: string },
  sheet: Sheet,
): TemplateInput => ({
  schemaVersion: 1,
  id,
  version: 1,
  title,
  description,
  category,
  tags,
  page,
  theme: { background: '#faf8f4', ink: INK, accent: '#0f766e' },
  content: { editor, previewObjects: sheet.objects, note },
  license: { kind: 'original' },
});

const DOC = 'Needs the document editor (flowing text, pages, headings), which is not built yet.';
const SITE = 'Needs the website editor (responsive layout, publishing), which is not built yet.';
const IMG = 'Needs image support (uploads, photo frames), which is not built yet.';
const A4 = { width: 794, height: 1123, label: 'A4 page' };

function carousel(): Sheet {
  const s = new Sheet();
  [0, 1, 2].forEach((i) => {
    s.rect(
      { x: i * 440, y: 0, w: 420, h: 420 },
      { fill: ['#ccfbf1', '#fde1db', '#e0e7ff'][i]!, stroke: 'transparent', r: 6 },
    );
    s.text(i * 440 + 30, 40, `${i + 1}/3`, 20, MUTED);
    s.text(
      i * 440 + 30,
      150,
      ['Hook\nthem fast', 'One idea\nper slide', 'End with\nan action'][i]!,
      44,
      INK,
    );
  });
  return s;
}

function report(): Sheet {
  const s = new Sheet();
  s.rect({ x: 0, y: 0, w: 794, h: 1123 }, { fill: '#ffffff', stroke: '#d9d4c9', r: 4 });
  s.text(64, 90, 'Report title', 48, INK);
  s.text(64, 160, 'Author · Date', 20, MUTED);
  s.line(64, 210, 666, 0, '#d9d4c9', 1);
  [0, 1].forEach((k) => {
    s.text(64, 250 + k * 380, `${k + 1}. Heading`, 28, '#0f766e');
    [0, 1, 2, 3, 4, 5, 6].forEach((j) =>
      s.line(64, 310 + k * 380 + j * 34, 666 - (j % 3) * 70, 0, '#c9ccd3', 6),
    );
  });
  return s;
}

function landing(): Sheet {
  const s = new Sheet();
  s.rect({ x: 0, y: 0, w: 1280, h: 800 }, { fill: '#ffffff', stroke: '#d9d4c9', r: 6 });
  s.rect({ x: 0, y: 0, w: 1280, h: 64 }, { fill: '#17233b', stroke: 'transparent' });
  s.text(40, 18, 'YourBrand', 24, '#ffffff');
  s.text(110, 150, 'A clear promise\nin one headline', 64, INK);
  s.rect({ x: 110, y: 380, w: 220, h: 60 }, { fill: '#0f766e', stroke: 'transparent', r: 30 });
  s.label({ x: 110, y: 380, w: 220, h: 60 }, 'Get started', 22, '#ffffff');
  s.rect({ x: 780, y: 120, w: 380, h: 340 }, { fill: '#ccfbf1', stroke: 'transparent', r: 20 });
  [0, 1, 2].forEach((i) => {
    s.rect({ x: 110 + i * 370, y: 540, w: 340, h: 180 }, { stroke: '#d9d4c9', r: 14 });
    s.text(130 + i * 370, 560, ['Fast', 'Simple', 'Yours'][i]!, 26, '#0f766e');
  });
  return s;
}

function collage(): Sheet {
  const s = new Sheet();
  const cells: Array<[number, number, number, number]> = [
    [0, 0, 400, 300],
    [420, 0, 280, 300],
    [0, 320, 280, 380],
    [300, 320, 400, 380],
  ];
  cells.forEach(([x, y, w, h], i) => {
    s.rect(
      { x, y, w, h },
      { fill: ['#fde1db', '#e0e7ff', '#ccfbf1', '#fef3c7'][i]!, stroke: 'transparent', r: 10 },
    );
    s.label({ x, y, w, h }, 'Photo', 22, MUTED);
  });
  return s;
}

function journal(): Sheet {
  const s = new Sheet();
  s.rect({ x: 0, y: 0, w: 794, h: 1123 }, { fill: '#fdf9ef', stroke: '#d9d4c9', r: 4 });
  s.text(64, 70, 'Journal', 48, INK);
  s.text(64, 140, 'Date: ____ / ____ / ______', 20, MUTED);
  for (let j = 0; j < 22; j++) s.line(64, 220 + j * 38, 666, 0, '#d9d4c9', 1);
  return s;
}

export const conceptTemplates: TemplateInput[] = [
  concept(
    'social-carousel',
    'Social carousel',
    'Three swipeable square slides with a hook and an action.',
    'social',
    ['carousel', 'instagram', 'linkedin', 'social'],
    'image',
    'Needs multi-page documents, which are not built yet.',
    { width: 1280, height: 420, label: '3 × 1:1 slides' },
    carousel(),
  ),
  concept(
    'simple-report',
    'Simple report',
    'A titled report with numbered headings and body text.',
    'document',
    ['report', 'document', 'essay', 'writing'],
    'document',
    DOC,
    A4,
    report(),
  ),
  concept(
    'landing-page-concept',
    'Landing page concept',
    'Hero, call to action and three feature cards.',
    'website',
    ['website', 'landing', 'portfolio', 'web'],
    'website',
    SITE,
    { width: 1280, height: 800, label: 'Desktop page' },
    landing(),
  ),
  concept(
    'photo-collage',
    'Photo collage',
    'Four photo frames in a balanced grid.',
    'poster',
    ['photo', 'collage', 'memories', 'grid'],
    'image',
    IMG,
    { width: 700, height: 700, label: 'Square' },
    collage(),
  ),
  concept(
    'journal-page',
    'Journal page',
    'A ruled page with a date line.',
    'study',
    ['journal', 'diary', 'notes', 'writing'],
    'document',
    DOC,
    A4,
    journal(),
  ),
];
