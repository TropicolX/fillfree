import { describe, expect, it } from 'vitest';
import { quotedOnce } from './sources';

/* What a search's answer quotes from the pages it cites (SPEC 4.14, "Company research"). */

const HOME = 'https://www.practicestudio.example/';
const CREWS = 'https://www.practicestudio.example/crews';

describe('the pages an answer cites, with what it quotes', () => {
  it('is each page once, in the order first cited, with each passage once, in order', () => {
    expect(
      quotedOnce([
        { url: CREWS, title: 'Our crews', words: 'Every crossing has a cook on board.' },
        { url: HOME, title: 'Practice Studio', words: 'Our crews are home every night.' },
        { url: CREWS, title: 'Our crews', words: 'We train every deckhand on radar.' },
        { url: CREWS, title: 'Our crews', words: 'Every crossing has a cook on board.' },
      ]),
    ).toEqual([
      {
        url: CREWS,
        title: 'Our crews',
        words: ['Every crossing has a cook on board.', 'We train every deckhand on radar.'],
      },
      { url: HOME, title: 'Practice Studio', words: ['Our crews are home every night.'] },
    ]);
  });

  it('keeps the first title any citation gave, and no page a citation quotes nothing of', () => {
    expect(
      quotedOnce([
        { url: CREWS, title: '', words: '  Every crossing has a cook on board. ' },
        { url: CREWS, title: 'Our crews', words: 'We train every deckhand on radar.' },
        { url: HOME, title: 'Practice Studio', words: ' ' },
      ]),
    ).toEqual([
      {
        url: CREWS,
        title: 'Our crews',
        words: ['Every crossing has a cook on board.', 'We train every deckhand on radar.'],
      },
    ]);
  });
});
