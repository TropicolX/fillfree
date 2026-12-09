import { describe, expect, it } from 'vitest';
import { openingOf, openingsFor, opensLike, withOpening } from './openings';
import { tellTalesIn } from './tell-tales';

/*
 * How answers open, and how a made-up deckhand's answers opened at other applications (SPEC 4.14:
 * "their openings vary across applications").
 */

const HERE = 'https://jobs.example.com/coastal-crossings/apply/2';
const WHY = 'Why do you want to work at Coastal Crossings?';
const LED = 'Tell us about a time you took the lead.';

const at = (path: string, updatedAt: number, answers: { question: string; answer: string }[]) => ({
  address: `https://jobs.example.com/${path}`,
  updatedAt,
  answers,
});

describe('an answer’s opening', () => {
  it('is the first four words of its first sentence, in one case, with no punctuation round them', () => {
    expect(openingOf('I’d like to join Harbour Ferries. I sail.')).toBe("i'd like to join");
    expect(openingOf('“Safety first,” the skipper said. I listened.')).toBe(
      'safety first the skipper',
    );
    expect(openingOf('- I ran the night rota\n- I trained starters')).toBe('i ran the night');
    expect(openingOf('Yes. I can.')).toBe('yes');
    expect(openingOf('  ')).toBe('');
  });

  it('is like another where those words are the same, whatever their case or apostrophes', () => {
    const openings = ['i want to work', "i'd like to join"];
    expect(
      opensLike('I WANT to work at Coastal Crossings because of the night runs.', openings),
    ).toBe(true);
    expect(opensLike('I’d like to join the crew.', openings)).toBe(true);
    expect(opensLike('I want to sail with you.', openings)).toBe(false);
    expect(opensLike('I want to work.', ['i want to work at'])).toBe(false);
    expect(opensLike('', [''])).toBe(false);
  });
});

describe('how their answers opened at other applications', () => {
  it('are those to the same kind of question elsewhere, the latest application first', () => {
    const records = [
      at('harbour-ferries/apply/1', 1, [
        { question: 'Why do you want to work here?', answer: 'I want to work at Harbour Ferries.' },
        { question: 'Tell us about a time you made a mistake.', answer: 'I misread a tide once.' },
      ]),
      at('ferry-co/apply/7', 3, [
        { question: 'Why are you interested in this role?', answer: 'Your night runs, mostly.' },
        { question: 'Tell us about a time you led a team.', answer: 'I led the night crew.' },
      ]),
      // This application's own answer, by its page however it's reached.
      at('coastal-crossings/apply/2', 5, [{ question: WHY, answer: 'I already said this.' }]),
    ];
    expect(openingsFor(records, WHY, `${HERE}?utm_source=feed#form`)).toEqual([
      'your night runs mostly',
      'i want to work',
    ]);
    expect(openingsFor(records, LED, HERE)).toEqual(['i led the night']);
  });

  it('are those to the same kind their AI sorted the question as, where its words say none', () => {
    const records = [
      at('ferry-co/apply/7', 3, [
        { question: 'Tell us about a time you led a team.', answer: 'I led the night crew.' },
        { question: 'Why are you interested in this role?', answer: 'Your night runs, mostly.' },
      ]),
    ];
    const unclear = 'In 50 words, what would you bring?';
    expect(openingsFor(records, unclear, HERE)).toEqual([]);
    expect(openingsFor(records, unclear, HERE, 'a-time-when')).toEqual(['i led the night']);
  });

  it('are those to the same words, where the question’s kind can’t be told', () => {
    const question = 'Anything to add?';
    const records = [
      at('one/apply', 1, [
        { question: 'anything  to add', answer: 'Only that I sail.' },
        { question: 'Anything to change?', answer: 'Nothing at all.' },
      ]),
    ];
    expect(openingsFor(records, question, HERE)).toEqual(['only that i sail']);
  });

  it('are each once, ten at most, and never an answer left empty', () => {
    const records = Array.from({ length: 12 }, (_, n) =>
      at(`ferry-${String(n)}/apply`, n, [
        { question: 'Why this company?', answer: `I chose crossing ${String(n)}. More.` },
        { question: 'Why do you want this job?', answer: `I chose crossing ${String(n)} again.` },
        { question: 'Why us?', answer: '' },
      ]),
    );
    const openings = openingsFor(records, WHY, HERE);
    expect(openings).toHaveLength(10);
    expect(openings[0]).toBe('i chose crossing 11');
    expect(new Set(openings).size).toBe(10);
    expect(openings).not.toContain('');
  });
});

describe('a draft’s first sentence, where it opens as an earlier answer did', () => {
  const opened = ['i ran the night'];

  it('trips on that alone, before any other sentence that trips', () => {
    const draft = 'I ran the night rota. Every crossing sailed on time!';
    expect(withOpening(tellTalesIn(draft), draft, opened)).toEqual([
      { start: 0, end: 21, words: 'I ran the night rota.', why: ['an opening used before'] },
      { start: 22, end: 52, words: 'Every crossing sailed on time!', why: ['an exclamation mark'] },
    ]);
  });

  it('trips on that as well, where it trips already', () => {
    const draft = 'I ran the night rota! It was calm.';
    expect(withOpening(tellTalesIn(draft), draft, opened)).toEqual([
      {
        start: 0,
        end: 21,
        words: 'I ran the night rota!',
        why: ['an exclamation mark', 'an opening used before'],
      },
    ]);
  });

  it('never trips where another sentence opens that way, or the first opens otherwise', () => {
    const later = 'It was calm. I ran the night rota!';
    expect(withOpening(tellTalesIn(later), later, opened)).toEqual(tellTalesIn(later));
    expect(withOpening([], 'I ran the day rota.', opened)).toEqual([]);
    expect(withOpening([], '', opened)).toEqual([]);
  });
});
