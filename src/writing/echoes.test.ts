import { describe, expect, it } from 'vitest';
import { echoesIn } from './echoes';
import { EXAMPLES } from './examples';
import { habitsIn } from './habits';
import { sentencesOf } from './tell-tales';

/*
 * An answer's words are its own (SPEC 4.14): none of an example's reach it, nor another answer's.
 * The examples are the ones that ship; the rest is made up.
 */

const GIVEN = 'The ramp was wet. I put salt down. The cars had to wait.';
const examples = EXAMPLES;

describe('the examples an AI is shown', () => {
  it('read as a person’s, with what each is about in its own words', () => {
    for (const { words, about, themes } of EXAMPLES) {
      expect(habitsIn(words), words).toEqual([]);
      expect(themes).not.toEqual([]);
      for (const one of about)
        expect(words.toLowerCase()).toContain([one].flat()[0]?.toLowerCase());
    }
  });

  it('reach no answer: not a sentence of one, a part of a sentence, nor what it’s about', () => {
    for (const { words, about } of EXAMPLES) {
      for (const sentence of sentencesOf(words)) {
        const all = sentence.words.split(' ');
        for (const part of [all, all.slice(0, 4), all.slice(-4)]) {
          const answer = `The ramp was wet. ${part.join(' ')} The cars had to wait.`;
          expect(echoesIn(answer, { examples, given: GIVEN }), answer).not.toEqual([]);
        }
      }
      for (const ways of about.map((one) => [one].flat()))
        for (const said of ways.flatMap((one) => [one, `${one}s`, one.toUpperCase()]))
          expect(echoesIn(`I salted the ${said} ramp.`, { examples, given: GIVEN }), said).toEqual([
            ways[0],
          ]);
    }
    for (const [said, one] of [
      ['I sent apologies to the crew.', 'apology'],
      ['I discounted the salt.', 'discount'],
      ['I put a PR in.', 'PR'],
      ['I apologised to them.', 'apology'],
      ['It went to 400 people.', '400'],
      ['Calls came 20 minutes later.', '20 minute'],
    ] as const) {
      expect(echoesIn(said, { examples, given: GIVEN }), said).toEqual([one]);
      // And in any form they gave it, it's theirs.
      expect(echoesIn(said, { examples, given: `There were ${one}s.` }), said).toEqual([]);
      const asked = `Tell us about ${one}s.`;
      expect(echoesIn(said, { examples, given: GIVEN, asked }), said).toEqual([]);
    }
  });

  it('are no echo where the person gave the same thing themselves', () => {
    const given = 'I got a discount on the salt after some back and forth with the shop.';
    const answer = 'There was a discount on the salt, after some back and forth.';
    expect(echoesIn(answer, { examples, given: GIVEN })).toEqual(['discount', 'back and forth']);
    expect(echoesIn(answer, { examples, given })).toEqual([]);
  });

  it('are no echo in a number the person gave, however it’s written', () => {
    const said = (answer: string, given: string) => echoesIn(answer, { examples, given });
    expect(said('We had 1,400 users.', 'We had 1400 users.')).toEqual([]);
    expect(said('We had 400 users.', 'We had four hundred users.')).toEqual([]);
    expect(said('We had 400 users.', 'We had 1,400 users.')).toEqual(['400']);
    expect(said('It took twenty minutes.', GIVEN)).toEqual(['20 minute']);
  });

  it('are no echo in a word the person gave in full, or in short', () => {
    const said = (answer: string, given: string) => echoesIn(answer, { examples, given });
    expect(said('I opened a PR with the fix.', 'I opened a pull request with it.')).toEqual([]);
    expect(said('I opened a pull request.', 'I opened a PR.')).toEqual([]);
    expect(said('I opened two pull requests.', GIVEN)).toEqual(['PR']);
  });

  it('are no echo in the words round what the person gave', () => {
    const given = 'I wanted to rewrite our checkout page.';
    const said = (answer: string) => echoesIn(answer, { examples, given });
    expect(said('We wanted to rewrite our checkout page and more.')).toEqual([]);
    // Words that only join a sentence up are nobody's, so they don't split a phrase that's copied.
    expect(
      echoesIn('It broke, and we got a new code.', {
        examples,
        given: 'The shop shut and we got a taxi home.',
      }),
    ).toEqual(['and we got a new code']);
    // But a phrase of them that the person gave is theirs.
    for (const own of ['I didn’t because we had a deadline.', 'I left because we had a deadline.'])
      expect(echoesIn(own, { examples, given: own }), own).toEqual([]);
    // The rest of a phrase that's partly theirs is still held to it.
    expect(
      said('We wanted to rewrite our checkout page and I didn’t, because we had a release.'),
    ).toEqual(["and i didn't because we had a release"]);
  });
});

describe('another answer', () => {
  const other = 'I didn’t want anybody going over on the wet ramp, so I shut the gate first.';

  it('is echoed by a phrase of five words or more, each as long as it goes', () => {
    const said = (answer: string, given = GIVEN) => echoesIn(answer, { answers: [other], given });
    expect(said('I shut it. I didn\x27t want anybody going over on the way to the car.')).toEqual([
      "i didn't want anybody going over on the",
    ]);
    expect(said('I didn’t want anybody hurt, so I shut it.')).toEqual([]);
    // Five in a row are enough, and four aren't.
    expect(said('It was a wet ramp, so I left.')).toEqual([]);
    expect(said('It was the wet ramp so I left.')).toEqual(['the wet ramp so i']);
    // Once, however often it's there.
    expect(said('So I shut the gate first. I told you, so I shut the gate first.')).toEqual([
      'so i shut the gate first',
    ]);
    // Words the person gave are for any answer to use.
    expect(said('I put salt down so I shut the gate first.')).toEqual(['so i shut the gate first']);
    expect(said('So I shut the gate first.', 'It was icy, so I shut the gate first.')).toEqual([]);
    expect(said('It was icy so I shut the gate first.', 'I shut the gate first.')).toEqual([]);
  });

  it('is echoed by a long phrase with words in it that any story has', () => {
    const both = 'I told him straight it was a bad idea then';
    expect(
      echoesIn(`${both}, so I left.`, {
        answers: [`${both} and shut it.`],
        given: 'It was a busy shift.',
      }),
    ).toEqual([both.toLowerCase()]);
  });

  it('isn’t by the question said back', () => {
    for (const [asked, both] of [
      [
        'Tell me about a time when you disagreed with a colleague.',
        'a time when I disagreed with a colleague',
      ],
      ['Why do you want to join our team?', 'I want to join your team'],
    ] as const) {
      const [one, other] = [`It was ${both} once.`, `That was ${both}, so I went.`];
      expect(echoesIn(one, { answers: [other], given: GIVEN }), both).not.toEqual([]);
      expect(echoesIn(one, { answers: [other], given: GIVEN, asked }), both).toEqual([]);
    }
  });

  it('isn’t by how anybody joins a sentence up', () => {
    const joined = 'In the end it was all of them, and that was it for the day.';
    expect(
      echoesIn('In the end it was fine. And that was it.', { answers: [joined], given: GIVEN }),
    ).toEqual([]);
  });

  it('is nothing with none beside it', () => {
    expect(echoesIn('I put salt down.', { given: GIVEN })).toEqual([]);
    expect(echoesIn('', { examples, answers: [other], given: '' })).toEqual([]);
  });
});
