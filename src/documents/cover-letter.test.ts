import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import { readZipEntry } from '../resume/zip';
import {
  letterContent,
  letterPages,
  letterTextOf,
  setLetter,
  type LetterText,
} from './cover-letter';
import { docxOf } from './docx';
import { INTER_FOR_TESTS } from './inter.fixture';
import { A4, LETTER as US_LETTER } from './pages';
import { PLAIN, type SetResume } from './plain';
import { LINNEA } from './resume.fixture';
import { SOURCE_SERIF_FOR_TESTS } from './source-serif.fixture';
import { TEMPLATE_IDS, type TemplateId } from './template-ids';
import { TEMPLATES, type FacesByTypeface } from './templates';

const FACES: FacesByTypeface = { inter: INTER_FOR_TESTS, 'source-serif': SOURCE_SERIF_FOR_TESTS };

const LETTER: LetterText = {
  date: '12 December 2026',
  to: ['Practice Studio', 'Leeds'],
  greeting: 'Dear hiring team at Practice Studio,',
  paragraphs: [
    'I’d like to apply for the Transport Planner role in Leeds. Practice Studio plans the routes ' +
      'that get groceries to homes across the north, and the posting asks for someone who can ' +
      'keep a fleet running when a day goes wrong. That is the work I have done for six years.',
    'At Northwind Freight I plan delivery routes for 40 drivers across three depots. When the ' +
      'Hull depot flooded last winter, I moved every route to the other two in one night, and no ' +
      'customer lost a delivery slot. I sorted the routes by how far each stop was from the dry ' +
      'depots, then rebuilt the rota one driver at a time with the depot leads on the phone.',
    'Before that I ran the rota board at a smaller carrier, where I shared one plan across ' +
      'three depots for the first time. Drivers stopped finding out about changes at the gate, ' +
      'and the overtime bill fell in the first quarter.',
    'I’d be glad to talk about the role, and about how I’d plan the first winter with your team.',
  ],
  signOff: 'Kind regards,',
  name: 'Linnea Haverkamp',
};

/** A letter of over 400 words, where its AI is asked for 250 to 300. */
const LONG: LetterText = {
  ...LETTER,
  paragraphs: [
    ...LETTER.paragraphs.slice(0, 3),
    'Your posting asks for someone at ease with the depot teams as much as the plan. I spend the ' +
      'first hour of each day on the phone with the three depot leads, and the rota is theirs ' +
      'as much as mine: when a lead says a route won’t work, I change it before the drivers see ' +
      'it, and I tell them why when I can’t.',
    'I also keep the numbers the posting names. Each week I send the depots the miles driven, ' +
      'the stops missed and the overtime worked, set against the week before, so a problem shows ' +
      'up as a number before it shows up at the gate.',
    'What draws me to Practice Studio is the size of the network. Three depots taught me how ' +
      'much a plan depends on the people who drive it; a network across the north would ask ' +
      'the same of me on a larger map, with more depots, more drivers and more days that go ' +
      'wrong. I would bring the habits that worked for me: one plan shared with every depot, ' +
      'changes said before the gate, and a weekly number for each depot to hold the plan to. ' +
      'And I would learn how your depots already work before changing any of it, because a ' +
      'rota is only as good as the people who drive it and trust it.',
    ...LETTER.paragraphs.slice(3),
  ],
};

/** Every paragraph's words in `set`, flow after flow, in the order it's set. */
const wordsIn = ({ flows }: SetResume): string[] =>
  Object.values(flows).flatMap((blocks) =>
    blocks.flatMap((block) =>
      block.kind === 'paragraph' ? [block.runs.map(({ text }) => text).join('')] : [],
    ),
  );

const PARTS = [
  LETTER.date,
  ...LETTER.to,
  LETTER.greeting,
  ...LETTER.paragraphs,
  LETTER.signOff,
  LETTER.name,
];

describe.each(TEMPLATE_IDS.map((id) => [TEMPLATES[id].name, id] as const))(
  'a cover letter set in %s',
  (_, id) => {
    it('is under the header its resume has, each of its parts a paragraph, in order', () => {
      const header = wordsIn(TEMPLATES[id].set(LINNEA, FACES, () => []));
      expect(header[0]).toBe('Linnea Haverkamp');
      expect(wordsIn(TEMPLATES[id].set(LINNEA, FACES)).slice(0, header.length)).toEqual(header);
      expect(wordsIn(setLetter(id, LINNEA, LETTER, FACES))).toEqual([...header, ...PARTS]);
    });

    it('keeps a letter of over 400 words to one page, on A4 and on US Letter', () => {
      expect(LONG.paragraphs.join(' ').split(/\s+/u).length).toBeGreaterThan(400);
      for (const [country, paper] of [
        ['Sweden', A4],
        ['United States', US_LETTER],
      ] as const) {
        const contact = { ...LINNEA.contact, location: { city: '', region: '', country } };
        const { pages } = letterPages(id, Profile.parse({ ...LINNEA, contact }), LONG, FACES);
        expect([pages.length, pages[0]?.paper]).toEqual([1, paper]);
      }
    });
  },
);

describe('a cover letter’s parts', () => {
  it('are its kept frame’s with its paragraphs, in the order it reads', () => {
    const { paragraphs, ...frame } = LETTER;
    expect(letterTextOf(frame, paragraphs)).toEqual(LETTER);
  });

  const blocksOf = (letter: LetterText, template = PLAIN) =>
    letterContent(letter)(INTER_FOR_TESTS, template);

  it('are set at 10.5 points on 15 in every template, in the regular of its face', () => {
    const typeOf = (id: TemplateId) =>
      new Set(
        Object.values(setLetter(id, LINNEA, LETTER, FACES).flows)
          .flat()
          .flatMap((block) =>
            block.kind === 'paragraph' &&
            block.role === undefined &&
            PARTS.includes(block.runs[0]?.text ?? '')
              ? block.runs.map(
                  ({ size, face }) =>
                    `${String(size)} ${String(block.leading)} ${
                      face === INTER_FOR_TESTS.regular
                        ? 'Inter'
                        : face === SOURCE_SERIF_FOR_TESTS.regular
                          ? 'Source Serif'
                          : 'other'
                    }`,
                )
              : [],
          ),
      );
    for (const id of TEMPLATE_IDS) {
      expect([...typeOf(id)]).toEqual([`10.5 15 ${id === 'classic' ? 'Source Serif' : 'Inter'}`]);
    }
  });

  it('are a line apart but for the paragraphs, a little closer, and the header further', () => {
    const above = (letter: LetterText) =>
      blocksOf(letter).flatMap((block, at, all) => {
        const before = all[at - 1];
        return block.kind === 'paragraph' && before?.kind === 'space' ? [before.height] : [];
      });
    // The header is a section's gap and a line above; who it's to is one line after another.
    expect(above(LETTER)).toEqual([33, 15, 15, 9, 9, 9, 9, 9, 15]);
    // Who it's to is a line under the date even where its first line has no words.
    expect(above({ ...LETTER, to: ['', 'Practice Studio'] })).toEqual(above(LETTER));
  });

  it('leave out a part with no words, and each part’s spaces at its ends', () => {
    const words = (letter: LetterText) => wordsIn(setLetter('plain', LINNEA, letter, FACES));
    const header = wordsIn(TEMPLATES.plain.set(LINNEA, FACES, () => []));
    const sparse: LetterText = {
      date: ' ',
      to: ['', '  Practice Studio  '],
      greeting: '',
      paragraphs: ['First.\nSecond line.', '  ', ' Last. '],
      signOff: '',
      name: 'Linnea Haverkamp',
    };
    expect(words(sparse).slice(header.length)).toEqual([
      'Practice Studio',
      'First.\nSecond line.',
      'Last.',
      'Linnea Haverkamp',
    ]);
    expect(blocksOf(sparse)[0]).toEqual({ kind: 'space', height: 33 });
  });

  it('set each paragraph typed in one with a blank line between them as its own', () => {
    const typed = { ...LETTER, paragraphs: ['First.\n\nSecond.\n \n\nThird.\nStill third.'] };
    // Each part's words, and the space above it, as their AI's paragraphs are apart.
    const parts = blocksOf(typed).flatMap((block, at, all) => {
      const before = all[at - 1];
      const space = before?.kind === 'space' ? before.height : 0;
      return block.kind === 'paragraph'
        ? [[block.runs.map(({ text }) => text).join(''), space] as const]
        : [];
    });
    expect(parts.slice(-5)).toEqual([
      ['First.', 9],
      ['Second.', 9],
      ['Third.\nStill third.', 9],
      [LETTER.signOff, 9],
      [LETTER.name, 15],
    ]);
  });

  it('keep the date, who it’s to and the greeting with what follows, and the sign-off', () => {
    const kept = blocksOf(LETTER).flatMap((block) =>
      block.kind === 'paragraph' && block.keepWithNext === true
        ? [block.runs.map(({ text }) => text).join('')]
        : [],
    );
    expect(kept).toEqual([LETTER.date, ...LETTER.to, LETTER.greeting, LETTER.signOff]);
  });

  it('are each a paragraph of a Word file, after its header', async () => {
    const docx = await docxOf(setLetter('plain', LINNEA, LETTER, FACES), FACES);
    const bytes = await readZipEntry(docx, 'word/document.xml');
    const xml = new TextDecoder().decode(bytes);
    const paragraphs = (xml.match(/<w:p>.*?<\/w:p>/gu) ?? []).map((one) =>
      [...one.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/gu)].map(([, text]) => text).join(''),
    );
    const at = paragraphs.indexOf(LETTER.date);
    expect(at).toBeGreaterThan(0);
    expect(paragraphs.slice(at)).toEqual(PARTS);
  });
});
