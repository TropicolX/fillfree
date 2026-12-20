import { describe, expect, it } from 'vitest';
import type { Card } from './board';
import { countedOf, nextWords, weekSaid, weekWords } from './head-words';

/* A made-up deck officer's applications, as the Applications head speaks of them. */

const NOW = new Date(2026, 11, 15, 10).getTime();

const card = (id: string, due: Card['due']): Card => ({
  id,
  stage: 'applied',
  title: 'Deck Officer',
  company: 'Harbourline',
  day: { sent: true, at: NOW },
  came: NOW,
  due,
});

const step = (id: string, words: string, due: string, at = 1) => ({ id, words, due, at });

/** An application at `stage`, sent where `sent`. */
const at = (stage: Card['stage'], sent = false) => ({ stage, day: { sent, at: NOW } });

describe('the Applications head’s words', () => {
  it('counts what’s in play, from Applied to Offer, whatever was sent this week', () => {
    expect(
      countedOf([
        at('saved'),
        at('applied'),
        at('screening'),
        at('interviewing'),
        at('offer'),
        at('rejected'),
        at('withdrawn', true),
      ]),
    ).toEqual({ counted: 'play', count: 4 });
  });

  it('counts those sent so far where none is in play, as the tracker says they went', () => {
    // Rejected says it went; withdrawn went only where it has a day it was sent.
    expect(
      countedOf([at('rejected'), at('withdrawn', true), at('withdrawn'), at('saved')]),
    ).toEqual({ counted: 'sent', count: 2 });
    // Moved back to Saved, one fillfree saw go keeps its day: sent.
    expect(countedOf([at('saved', true), at('saved')])).toEqual({ counted: 'sent', count: 1 });
  });

  it('counts those saved where none was sent, a card withdrawn before it went not among them', () => {
    expect(countedOf([at('saved'), at('withdrawn'), at('saved')])).toEqual({
      counted: 'saved',
      count: 2,
    });
  });

  it('counts those withdrawn before they were sent where that’s all there is', () => {
    expect(countedOf([at('withdrawn'), at('withdrawn')])).toEqual({
      counted: 'withdrawn',
      count: 2,
    });
  });

  it('says the week against the goal, and when it’s met', () => {
    expect(weekWords(0, 10)).toBe('0 of 10 sent this week');
    expect(weekWords(4, 10)).toBe('4 of 10 sent this week');
    expect(weekWords(10, 10)).toBe('Goal met: 10 of 10 sent this week');
    expect(weekWords(12, 10)).toBe('Goal met: 12 of 10 sent this week');
  });

  it('says the week on its own without a goal, and nothing where none is sent', () => {
    expect(weekWords(1, null)).toBe('1 sent this week');
    expect(weekWords(1200, null, 'en-GB')).toBe('1,200 sent this week');
    expect(weekWords(0, null)).toBeUndefined();
  });

  it('says the week every week on a head: with none sent, that none has gone yet', () => {
    expect(weekSaid(0, null)).toBe('None sent yet this week');
    expect(weekSaid(2, null)).toBe('2 sent this week');
    expect(weekSaid(0, 10)).toBe('0 of 10 sent this week');
  });

  it('names the soonest next step with a day, as its row says the day', () => {
    const cards = [
      card('a1', [step('s1', 'Send the references', '2026-12-18')]),
      card('a2', [step('s2', 'Follow up about the role.', '2026-12-17')]),
    ];
    expect(nextWords(cards, NOW, 'play', 'en-GB')).toBe(
      'Next: Follow up about the role. Due 17\u00a0Dec.',
    );
    // On its day and the one before, said as today and tomorrow.
    expect(
      nextWords(
        [card('a4', [step('s4', 'Call the harbour master', '2026-12-15')])],
        NOW,
        'play',
        'en-GB',
      ),
    ).toBe('Next: Call the harbour master. Due today.');
    expect(
      nextWords(
        [card('a5', [step('s5', 'Call the harbour master', '2026-12-16')])],
        NOW,
        'play',
        'en-GB',
      ),
    ).toBe('Next: Call the harbour master. Due tomorrow.');
    expect(
      nextWords(
        [card('a3', [step('s3', 'Call the crewing office', '2026-12-12')])],
        NOW,
        'play',
        'en-GB',
      ),
    ).toBe('Next: Call the crewing office. Overdue since 12\u00a0Dec.');
  });

  it('adds no stop after a step that ends in its own question or exclamation mark', () => {
    const asked = [card('a1', [step('s1', 'Ask about the salary?', '2026-12-17')])];
    expect(nextWords(asked, NOW, 'play', 'en-GB')).toBe(
      'Next: Ask about the salary? Due 17\u00a0Dec.',
    );
    const said = [card('a1', [step('s1', 'Say thank you!', '2026-12-17')])];
    expect(nextWords(said, NOW, 'play', 'en-GB')).toBe('Next: Say thank you! Due 17\u00a0Dec.');
  });

  it('cuts a long step at a word', () => {
    const long =
      'Write to the crewing manager about the winter rota, the radar course and the start day ' +
      'they asked about';
    const said = nextWords([card('a1', [step('s1', long, '2026-12-17')])], NOW, 'play', 'en-GB');
    expect(said).toBe(
      'Next: Write to the crewing manager about the winter rota, the radar course and the… Due 17\u00a0Dec.',
    );
  });

  it('says what the line counts where no step has a day', () => {
    expect(nextWords([card('a1', [])], NOW, 'play', 'en-GB')).toBe(
      'Sent and still open, from Applied to Offer.',
    );
    expect(nextWords([], NOW, 'sent', 'en-GB')).toBe(
      'Sent by fillfree or by you, none in play now.',
    );
    expect(nextWords([], NOW, 'saved', 'en-GB')).toBe('Saved to apply to.');
    expect(nextWords([], NOW, 'withdrawn', 'en-GB')).toBe('Withdrawn before they were sent.');
  });
});
