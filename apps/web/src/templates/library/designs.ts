import { Sheet, scaleObjects } from './author';
import type { NewBoardObject, TemplateInput } from '@collabspace/shared';

const INK = '#16181d';
const MUTED = '#5b6272';
const LINE = '#d9d4c9';

type Theme = { background: string; ink: string; accent: string };
type Page = { width: number; height: number; label: string; background: string };

/** A single-page design: real page size and colour, objects drawn on top of the page. */
const design = (
  id: string,
  title: string,
  description: string,
  category: TemplateInput['category'],
  tags: string[],
  page: Page,
  theme: Theme,
  objects: NewBoardObject[],
): TemplateInput => ({
  schemaVersion: 1,
  id,
  version: 2,
  title,
  description,
  category,
  tags,
  page,
  theme,
  content: { editor: 'design', objects },
  license: { kind: 'original' },
});

function poster(): Sheet {
  const s = new Sheet();
  s.rect({ x: 0, y: 0, w: 720, h: 420 }, { fill: '#e8503a', stroke: 'transparent' });
  s.ellipse({ x: 420, y: 70, w: 260, h: 260 }, { fill: '#f4b740', stroke: 'transparent' });
  s.text(56, 70, 'OPEN\nSTUDIO\nNIGHT', 96, '#ffffff');
  s.text(56, 470, 'Friday · 7 PM', 44, INK);
  s.text(
    56,
    540,
    'Meet the makers, see work in progress,\nand join a live drawing session.',
    28,
    MUTED,
  );
  s.line(56, 681, 608, 0, LINE);
  s.text(56, 710, 'Where', 18, '#e8503a');
  s.text(56, 740, 'Your venue name\n123 Example Street', 26, INK);
  s.text(400, 710, 'Entry', 18, '#e8503a');
  s.text(400, 740, 'Free · RSVP\nyour-site.example', 26, INK);
  return s;
}

function instagram(): Sheet {
  const s = new Sheet();
  s.ellipse({ x: 480, y: -60, w: 380, h: 380 }, { fill: '#0f766e', stroke: 'transparent' });
  s.text(64, 96, 'NEW', 28, '#0f766e');
  s.text(64, 150, 'Announce\nsomething\nworth sharing', 84, INK);
  s.rect({ x: 64, y: 520, w: 300, h: 64 }, { fill: INK, stroke: 'transparent', r: 32 });
  s.label({ x: 64, y: 520, w: 300, h: 64 }, 'Learn more →', 26, '#ffffff');
  s.text(64, 700, '@yourhandle', 26, MUTED);
  return s;
}

function invitation(): Sheet {
  const s = new Sheet();
  s.rect({ x: 0, y: 0, w: 600, h: 840 }, { stroke: '#c9a24b', sw: 4, r: 8 });
  s.rect({ x: 24, y: 24, w: 552, h: 792 }, { stroke: '#c9a24b', sw: 1, r: 4 });
  s.label({ x: 0, y: 90, w: 600, h: 40 }, 'YOU ARE INVITED', 22, '#9a7424');
  s.label({ x: 0, y: 170, w: 600, h: 140 }, "Alex & Sam's\nHousewarming", 54, INK);
  s.line(220, 360, 160, 0, '#c9a24b', 2);
  s.label({ x: 0, y: 400, w: 600, h: 40 }, 'Saturday, 14 June · 6 PM', 28, INK);
  s.label({ x: 0, y: 460, w: 600, h: 80 }, '42 Garden Lane\nBring a friend and a snack', 22, MUTED);
  s.ellipse({ x: 250, y: 600, w: 100, h: 100 }, { stroke: '#c9a24b', sw: 2 });
  s.label({ x: 250, y: 600, w: 100, h: 100 }, 'RSVP', 22, '#9a7424');
  s.label({ x: 0, y: 730, w: 600, h: 40 }, 'Reply by 7 June · name@example.com', 18, MUTED);
  return s;
}

function certificate(): Sheet {
  const s = new Sheet();
  s.rect({ x: 0, y: 0, w: 1100, h: 780 }, { stroke: '#1f3a5f', sw: 6, r: 6 });
  s.rect({ x: 28, y: 28, w: 1044, h: 724 }, { stroke: '#b08d3c', sw: 2, r: 2 });
  s.label({ x: 0, y: 90, w: 1100, h: 40 }, 'CERTIFICATE', 24, '#b08d3c');
  s.label({ x: 0, y: 140, w: 1100, h: 90 }, 'of Achievement', 64, '#1f3a5f');
  s.label({ x: 0, y: 290, w: 1100, h: 36 }, 'This certificate is proudly presented to', 22, MUTED);
  s.label({ x: 0, y: 350, w: 1100, h: 80 }, 'Recipient Name', 60, INK);
  s.line(330, 450, 440, 0, '#b08d3c', 2);
  s.label(
    { x: 0, y: 480, w: 1100, h: 70 },
    'for outstanding dedication and\ncontribution to the project.',
    24,
    MUTED,
  );
  s.line(150, 650, 260, 0, INK, 1);
  s.label({ x: 150, y: 660, w: 260, h: 30 }, 'Signature', 16, MUTED);
  s.line(690, 650, 260, 0, INK, 1);
  s.label({ x: 690, y: 660, w: 260, h: 30 }, 'Date', 16, MUTED);
  s.ellipse({ x: 500, y: 600, w: 100, h: 100 }, { fill: '#b08d3c', stroke: '#8a6d28', sw: 3 });
  s.label({ x: 500, y: 600, w: 100, h: 100 }, '★', 40, '#fffdf8');
  return s;
}

function resume(): Sheet {
  const s = new Sheet();
  s.rect({ x: 0, y: 0, w: 794, h: 150 }, { fill: '#17233b', stroke: 'transparent' });
  s.text(48, 40, 'Your Name', 54, '#ffffff');
  s.text(48, 108, 'Role · City · email@example.com', 20, '#b8c2d9');
  const sections: Array<[string, string[]]> = [
    ['EXPERIENCE', ['Role, Company · 2022 – now', 'Role, Company · 2020 – 2022']],
    ['EDUCATION', ['Degree, University · 2016 – 2020']],
    ['SKILLS', ['Skill one · Skill two · Skill three']],
  ];
  let y = 190;
  for (const [h, rows] of sections) {
    s.text(48, y, h, 18, '#0f766e');
    s.line(48, y + 28, 698, 0, LINE, 1);
    rows.forEach((row, i) => {
      s.text(48, y + 46 + i * 64, row, 22, INK);
      s.text(48, y + 78 + i * 64, 'One line about what you did and the result it had.', 18, MUTED);
    });
    y += 70 + rows.length * 64 + 36;
  }
  return s;
}

function weeklyPlanner(): Sheet {
  const s = new Sheet();
  s.text(48, 36, 'Weekly planner', 44, INK);
  s.text(48, 96, 'Week of ____ / ____', 22, MUTED);
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const w = 140;
  days.forEach((d, i) => {
    const x = 48 + i * (w + 8);
    s.rect({ x, y: 150, w, h: 420 }, { stroke: i > 4 ? '#e8503a' : '#0f766e', r: 12 });
    s.text(x + 14, 164, d, 24, i > 4 ? '#e8503a' : '#0f766e');
    s.line(x + 14, 200, w - 28, 0, LINE, 1);
  });
  s.rect({ x: 48, y: 590, w: 540, h: 156 }, { stroke: '#0f766e', r: 12 });
  s.text(64, 604, 'Top priorities', 22, '#0f766e');
  s.rect({ x: 604, y: 590, w: 479, h: 156 }, { stroke: '#e8503a', r: 12 });
  s.text(620, 604, 'Notes', 22, '#e8503a');
  return s;
}

function bookCover(): Sheet {
  const s = new Sheet();
  s.rect({ x: 0, y: 0, w: 600, h: 900 }, { fill: '#1b2a49', stroke: 'transparent' });
  s.ellipse({ x: 120, y: 120, w: 360, h: 360 }, { fill: '#f4b740', stroke: 'transparent' });
  s.ellipse({ x: 190, y: 190, w: 220, h: 220 }, { fill: '#1b2a49', stroke: 'transparent' });
  s.label({ x: 0, y: 520, w: 600, h: 130 }, 'THE TITLE\nOF YOUR BOOK', 52, '#ffffff');
  s.line(240, 680, 120, 0, '#f4b740', 3);
  s.label({ x: 0, y: 710, w: 600, h: 40 }, 'A subtitle that sets the scene', 22, '#cdd6ea');
  s.label({ x: 0, y: 810, w: 600, h: 36 }, 'AUTHOR NAME', 24, '#f4b740');
  return s;
}

function studyNotes(): Sheet {
  const s = new Sheet();
  s.text(48, 40, 'Topic: ______________', 36, INK);
  s.text(48, 96, 'Date ____ / ____   Course ____________', 20, MUTED);
  s.rect({ x: 48, y: 150, w: 220, h: 780 }, { stroke: '#0f766e', r: 10 });
  s.text(64, 164, 'Cues / questions', 20, '#0f766e');
  s.rect({ x: 284, y: 150, w: 462, h: 780 }, { stroke: INK, r: 10 });
  s.text(300, 164, 'Notes', 20, INK);
  s.rect({ x: 48, y: 950, w: 698, h: 140 }, { stroke: '#e8503a', r: 10 });
  s.text(64, 964, 'Summary in my own words', 20, '#e8503a');
  return s;
}

const T = (background: string, ink: string, accent: string): Theme => ({ background, ink, accent });
const pg = (width: number, height: number, label: string, background: string): Page => ({
  width,
  height,
  label,
  background,
});

export const designTemplates: TemplateInput[] = [
  design(
    'event-poster',
    'Event poster',
    'A bold 3:4 poster with date, venue and entry details.',
    'poster',
    ['poster', 'event', 'flyer', 'announcement'],
    pg(1080, 1440, 'Poster 3:4', '#faf8f4'),
    T('#faf8f4', INK, '#e8503a'),
    scaleObjects(poster().objects, 1.5),
  ),
  design(
    'instagram-post',
    'Instagram post',
    'A square announcement graphic with a headline and call to action.',
    'social',
    ['instagram', 'social', 'post', 'announcement'],
    pg(1080, 1080, 'Square 1080 × 1080', '#ccfbf1'),
    T('#ccfbf1', INK, '#0f766e'),
    scaleObjects(instagram().objects, 1.35),
  ),
  design(
    'housewarming-invitation',
    'Invitation',
    'An elegant portrait invitation with date, place and RSVP.',
    'invitation',
    ['invitation', 'party', 'event', 'rsvp'],
    pg(600, 840, 'Invitation 5 × 7 in', '#fdf6ec'),
    T('#fdf6ec', INK, '#c9a24b'),
    invitation().objects,
  ),
  design(
    'achievement-certificate',
    'Certificate',
    'A landscape certificate with recipient, signature and date lines.',
    'invitation',
    ['certificate', 'award', 'achievement', 'recognition'],
    pg(1100, 780, 'Certificate landscape', '#fffdf8'),
    T('#fffdf8', '#1f3a5f', '#b08d3c'),
    certificate().objects,
  ),
  design(
    'modern-resume',
    'Modern resume',
    'A one-page A4 resume with header, experience, education and skills.',
    'resume',
    ['resume', 'cv', 'career', 'job'],
    pg(794, 1123, 'A4 page', '#ffffff'),
    T('#ffffff', INK, '#0f766e'),
    resume().objects,
  ),
  design(
    'weekly-planner',
    'Weekly planner',
    'Seven day columns with room for priorities and notes.',
    'study',
    ['planner', 'weekly', 'schedule', 'organise'],
    pg(1131, 794, 'A4 landscape', '#fbfaf6'),
    T('#fbfaf6', INK, '#0f766e'),
    weeklyPlanner().objects,
  ),
  design(
    'book-cover-concept',
    'Book cover concept',
    'A portrait cover with a bold emblem, title, subtitle and author.',
    'poster',
    ['book', 'cover', 'print', 'novel'],
    pg(600, 900, 'Book cover 2:3', '#1b2a49'),
    T('#1b2a49', '#ffffff', '#f4b740'),
    bookCover().objects,
  ),
  design(
    'study-notes',
    'Study notes',
    'A Cornell-style page: cues, notes and a summary box.',
    'study',
    ['notes', 'study', 'cornell', 'revision'],
    pg(794, 1123, 'A4 page', '#ffffff'),
    T('#ffffff', INK, '#0f766e'),
    studyNotes().objects,
  ),
];
