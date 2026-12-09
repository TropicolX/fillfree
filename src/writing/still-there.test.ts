import { describe, expect, it } from 'vitest';
import { BankEntry } from '../bank/entry';
import { doesNow, leftAsNow } from './still-there';
import type { Told } from './write';

/*
 * A job they've left, never told as theirs now (SPEC 4.14, with 2.4): a made-up deckhand who's
 * left Harbour Ferries for Coastal Crossings.
 */

describe('words that have them doing something now', () => {
  it('are "I" or "we" in the present, with words of how or when, or "am", between', () => {
    for (const now of [
      'I run the night rota.',
      'We also train every new deckhand.',
      'I always make sure the radar is checked.',
      'If I see a gap, I fill it.',
      'I’m the one who checks the radar.',
      'I am running the night crossings.',
      'We’re in charge of the rota.',
      'I then train every new deckhand.',
      'I never skip a radar check.',
      'I quickly check the radar.',
      'I rely on the skipper.',
      'I apply tested fixes to every rota.',
      'I rewrite the rota every week.',
      'I double-check every rota.',
      'I alone keep watch.',
      'We as a crew run every crossing that was late.',
      'I’m currently running the night crossings.',
    ]) {
      expect(doesNow(now)).toBe(true);
    }
  });

  it('are not what they did, might do, have done, don’t do, or think and feel', () => {
    for (const not of [
      'I ran the night rota.',
      'I also trained every new deckhand.',
      'I was the one who checked the radar.',
      'I quickly checked the radar.',
      'I then trained the crew.',
      'I never missed a crossing.',
      'I first noticed the gap in March.',
      'I learnt a lot from that night.',
      'I rang the skipper at dawn.',
      'I dug out the old charts.',
      'I withdrew the old rota.',
      'I upheld the rule on radios.',
      'I overheard the mate.',
      'I read the charts twice that night.',
      'I double-checked the radar.',
      'I re-ran the checks.',
      'I co-led the drill.',
      'I hand-picked the crew.',
      'I not only ran the rota but trained the crew.',
      'I myself rang the skipper.',
      'I alone kept watch.',
      'We as a crew ran it.',
      'We as a team of four ran it.',
      'We all ran it together.',
      'I wasn’t sure the rota would hold.',
      'I couldn’t reach the skipper.',
      'I can’t say it held.',
      'I’m not sure it held.',
      'I’d run it again.',
      'I would run it again.',
      'I’ve run rotas before.',
      'I don’t work there any more.',
      'I think about that night often.',
      'I’m proud of that crew.',
      'I’m something of a night owl.',
      'The skipper runs it.',
      'In the end it held.',
    ]) {
      expect(doesNow(not)).toBe(false);
    }
  });

  it('are read past a word of so, since or perhaps before the verb: "I therefore wrote" was', () => {
    for (const word of [
      'therefore',
      'thus',
      'hence',
      'further',
      'twice',
      'afterwards',
      'afterward',
      'meanwhile',
      'nevertheless',
      'nonetheless',
      'likewise',
      'indeed',
      'perhaps',
      'maybe',
      'next',
      'since',
      'earlier',
      'last',
    ]) {
      expect(doesNow(`I ${word} rewrote the rota.`), word).toBe(false);
      expect(doesNow(`We ${word} ran the rota.`), word).toBe(false);
      expect(doesNow(`I ${word} rewrite the rota.`), word).toBe(true);
    }
  });

  it('are not a moment that’s now, where the present is right in any story', () => {
    expect(doesNow('Now I always check the radar twice.')).toBe(false);
    expect(doesNow('These days I work at Coastal Crossings.')).toBe(false);
    expect(doesNow('Since then I check every rota myself.')).toBe(false);
  });
});

describe('the sentences that tell a job they’ve left as theirs now', () => {
  const jobs = { now: ['Coastal Crossings'], left: ['Harbour Ferries'] };
  const at = (name: string) =>
    BankEntry.parse({
      id: 'story-1',
      createdAt: 1,
      updatedAt: 1,
      profileId: null,
      shelf: 'stories',
      words: 'I ran the night rota.',
      where: { kind: 'job', name },
    }) as Told;
  const draft = 'I ran the night rota. I train every new deckhand. Now I check twice.';
  const asked = (entry: Told, known = true) => ({
    question: 'Tell us how you keep a crew organised.',
    entry,
    ...(known ? { jobs } : {}),
  });

  it('are found at a job they’ve left, where they sit', () => {
    expect(leftAsNow(draft, asked(at('Harbour Ferries')))).toEqual([
      { start: 22, end: 49, words: 'I train every new deckhand.' },
    ]);
  });

  it('are none at the job they’re in, or where the profile doesn’t say', () => {
    expect(leftAsNow(draft, asked(at('Coastal Crossings')))).toEqual([]);
    expect(leftAsNow(draft, asked(at('Harbour Ferries'), false))).toEqual([]);
  });
});
