import { describe, expect, it } from 'vitest';
import { entriesFor } from '../app/panel/drafts';
import { foundIn, voiceFor, voiceOf, writingOf, type Trait } from '../writing/voice';
import { FROM_THE_BANK } from './sample-drafting';
import { PEOPLE } from './made-up-people';
import { SAMPLE_QUESTIONS } from './sample-set';

/*
 * The made-up people: each sounds as they're written to, from what they told fillfree and
 * from the writing of theirs it never saw, which is about life outside work; no two sound alike;
 * each keeps one entry private; and each has told fillfree enough to draft each of the set's
 * questions a draft comes from what they told it for, with no card. A why question at a new job
 * comes through its card, as what they want next doesn't answer it (`forThisJob`), and so do
 * opinions and skill checks.
 */

/** The companies the set's questions are for: no made-up person worked at one. */
const ASKED_FOR = ['Northwind', 'Harbour Ferries', 'Practice Studio'];

const sentencesOf = (text: string): string[] =>
  text.split(/(?<=[.!?])\s+/).map((sentence) => sentence.trim());

/** Words long enough to name a subject, five letters or more, in lower case. */
const longWordsOf = (text: string): string[] => text.toLowerCase().match(/\p{L}{5,}/gu) ?? [];

describe.each(PEOPLE)('$name', ({ sounds, profile, bank, samples }) => {
  it('sounds as written, from what they told fillfree and their resume', () => {
    expect(foundIn(voiceFor(profile, bank))).toEqual(sounds);
  });

  it('sounds the same in the writing of theirs fillfree never saw', () => {
    expect(foundIn(voiceOf(samples))).toEqual(sounds);
  });

  it('has told fillfree enough to draft each of the set’s questions from it, with no card', () => {
    for (const { asked, kind } of FROM_THE_BANK) {
      expect(entriesFor(asked, bank, { profileId: profile.id }, kind), asked).not.toEqual([]);
    }
  });

  it('keeps one entry private, and their voice isn’t measured from it', () => {
    const kept = bank.filter((entry) => entry.private);
    expect(kept).toHaveLength(1);
    expect(writingOf(profile, bank)).not.toContain(kept[0]?.words);
  });

  it('tells each story at a job on their resume', () => {
    const jobs = profile.experience.map(({ company }) => company);
    for (const entry of bank.filter(({ shelf }) => shelf === 'stories')) {
      expect(jobs, entry.label).toContain(entry.where?.name);
    }
  });

  it('wrote none of the writing fillfree never saw in what they told it', () => {
    const told = new Set(bank.flatMap(({ words }) => sentencesOf(words)));
    for (const sample of samples) {
      for (const sentence of sentencesOf(sample)) expect(told).not.toContain(sentence);
    }
  });

  it('wrote the writing fillfree never saw about life outside work, with no word from their jobs or schooling', () => {
    const resume = new Set(
      longWordsOf(
        [
          ...profile.experience.flatMap(({ company, title, highlights }) => [
            company,
            title,
            ...highlights,
          ]),
          ...profile.education.flatMap(({ institution, degree, field, highlights }) => [
            institution,
            degree,
            field,
            ...highlights,
          ]),
        ].join(' '),
      ),
    );
    for (const sample of samples) {
      expect(
        longWordsOf(sample).filter((word) => resume.has(word)),
        sample,
      ).toEqual([]);
    }
  });

  it('never worked at a company the set’s questions are for', () => {
    const everything = JSON.stringify({ profile, bank, samples });
    for (const company of ASKED_FOR) expect(everything).not.toContain(company);
  });
});

describe('the made-up people', () => {
  it('each sound unlike the others in two ways or more', () => {
    for (const [at, one] of PEOPLE.entries()) {
      for (const other of PEOPLE.slice(at + 1)) {
        const differ = (Object.keys(one.sounds) as Trait[]).filter(
          (trait) => one.sounds[trait] !== other.sounds[trait],
        );
        expect(differ.length, `${one.name} and ${other.name}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('are each asked the set’s 14 questions drafted from what they told fillfree', () => {
    expect(FROM_THE_BANK).toHaveLength(14);
  });

  it('are kept apart from the companies the set’s questions are for, each one a company there', () => {
    const asked = JSON.stringify(SAMPLE_QUESTIONS);
    for (const company of ASKED_FOR) expect(asked).toContain(company);
  });
});
