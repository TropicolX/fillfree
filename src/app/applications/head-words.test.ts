import { describe, expect, it } from 'vitest';
import type { Card } from './board';
import { dayName, nextWords, sentWords } from './head-words';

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

describe('the Applications head’s words', () => {
  it('says the week’s sent applications as a number, or “none”', () => {
    expect(sentWords(0, null)).toBe('none');
    expect(sentWords(1, null)).toBe('1');
    expect(sentWords(1200, null, 'en-GB')).toBe('1,200');
  });

  it('says them against the goal where there’s one, none sent as 0', () => {
    expect(sentWords(4, 10)).toBe('4 of 10');
    expect(sentWords(0, 10)).toBe('0 of 10');
    expect(sentWords(12, 10)).toBe('12 of 10');
  });

  it('names the week’s first day', () => {
    expect(dayName(1, 'en-GB')).toBe('Monday');
    expect(dayName(7, 'en-GB')).toBe('Sunday');
    expect(dayName(6, 'en-GB')).toBe('Saturday');
  });

  it('names the soonest next step with a day, as its row says the day', () => {
    const cards = [
      card('a1', [step('s1', 'Send the references', '2026-12-18')]),
      card('a2', [step('s2', 'Follow up about the role.', '2026-12-15')]),
    ];
    expect(nextWords(cards, NOW, 1, false, 'en-GB')).toBe(
      'Next: Follow up about the role. Due 15\u00a0Dec.',
    );
    expect(
      nextWords(
        [card('a3', [step('s3', 'Call the crewing office', '2026-12-12')])],
        NOW,
        1,
        false,
        'en-GB',
      ),
    ).toBe('Next: Call the crewing office. Overdue since 12\u00a0Dec.');
  });

  it('adds no stop after a step that ends in its own question or exclamation mark', () => {
    const asked = [card('a1', [step('s1', 'Ask about the salary?', '2026-12-15')])];
    expect(nextWords(asked, NOW, 1, false, 'en-GB')).toBe(
      'Next: Ask about the salary? Due 15\u00a0Dec.',
    );
    const said = [card('a1', [step('s1', 'Say thank you!', '2026-12-15')])];
    expect(nextWords(said, NOW, 1, false, 'en-GB')).toBe('Next: Say thank you! Due 15\u00a0Dec.');
  });

  it('cuts a long step at a word', () => {
    const long =
      'Write to the crewing manager about the winter rota, the radar course and the start day ' +
      'they asked about';
    const said = nextWords([card('a1', [step('s1', long, '2026-12-16')])], NOW, 1, false, 'en-GB');
    expect(said).toBe(
      'Next: Write to the crewing manager about the winter rota, the radar course and the… Due 16\u00a0Dec.',
    );
  });

  it('says what’s counted where no step has a day', () => {
    expect(nextWords([card('a1', [])], NOW, 1, false, 'en-GB')).toBe(
      'Counted from Monday, sent by fillfree or by you.',
    );
    expect(nextWords([], NOW, 7, false, 'en-GB')).toBe(
      'Counted from Sunday, sent by fillfree or by you.',
    );
  });

  it('says the goal met first, before the step or what’s counted', () => {
    const cards = [card('a1', [step('s1', 'Book the medical check', '2026-12-16')])];
    expect(nextWords(cards, NOW, 1, true, 'en-GB')).toBe(
      'Goal met. Next: Book the medical check. Due 16\u00a0Dec.',
    );
    expect(nextWords([], NOW, 1, true, 'en-GB')).toBe(
      'Goal met. Counted from Monday, sent by fillfree or by you.',
    );
  });
});
