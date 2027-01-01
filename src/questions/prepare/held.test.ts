import { describe, expect, it } from 'vitest';
import { stepsHeld } from './held';

const step = (
  choices: readonly (string | [name: string, scene: string])[],
  more: { prompt?: string; many?: boolean } = {},
) => ({
  prompt: 'The ferry bookings at Northwind: how were they put together?',
  many: true,
  choices: choices.map((one) =>
    typeof one === 'string' ? { name: one, scene: '' } : { name: one[0], scene: one[1] },
  ),
  ...more,
});
const names = (...given: Parameters<typeof step>) =>
  stepsHeld([step(...given)], 'Ran 28 crossings a week.')[0]?.choices.map(({ name }) => name);

const GOOD = 'every change gets its own preview link';
const ALSO = 'the crossing list has a module of its own';

describe('the steps a card asks', () => {
  it('has each choice on one line, with curly apostrophes and no full stop hanging on', () => {
    expect(names([`- ${GOOD}.`, "I  read the\nskipper's notes first", ALSO])).toEqual([
      GOOD,
      'I read the skipper’s notes first',
      ALSO,
    ]);
  });

  it('keeps a scene with its name, and a choice that’s only its words without one', () => {
    const told = 'Two crossings showed the same boat. It turned out the list was a day old.';
    expect(stepsHeld([step([['The list was old', told], GOOD])], '')[0]?.choices).toEqual([
      { name: 'The list was old', scene: told },
      { name: GOOD },
    ]);
  });

  it('offers nothing off a poster, and what somebody would say', () => {
    for (const poster of [
      'give timely feedback',
      'hand out small, well-defined tasks',
      'I say why, not just what to change',
      'ensuring every crossing is safe',
    ]) {
      expect(names([poster, GOOD, ALSO]), poster).toEqual([GOOD, ALSO]);
    }
    expect(names([['Late boats', 'We’re ensuring it’s seamless.'], GOOD, ALSO])).toEqual([
      GOOD,
      ALSO,
    ]);
  });

  it('offers no number they never gave, and one they did', () => {
    expect(names(['it took 45 minutes off the turnaround', GOOD, ALSO])).toEqual([GOOD, ALSO]);
    expect(names(['all 28 crossings are on one list', GOOD])).toEqual([
      'all 28 crossings are on one list',
      GOOD,
    ]);
    for (const counted of [
      'it cut late boats by 5%',
      'the list loads in 2.5 seconds',
      'it took fifteen minutes off the turnaround',
      'a dozen boats a day',
    ]) {
      expect(names([counted, GOOD, ALSO]), counted).toEqual([GOOD, ALSO]);
    }
    expect(names(['two lists, one for each pier', '4 of us read it', GOOD])).toHaveLength(3);
  });

  it('offers no address, no gap to fill in and no way out of its own', () => {
    for (const not of [
      'see https://kelpline.example',
      'I asked [name] to check it',
      'None of these',
      'None of the above happened',
      'Something else',
      'Other',
      'Other (please say)',
      'Other - please say',
      'N/A',
      'Skip this',
      '',
    ]) {
      expect(names([not, GOOD, ALSO]), not).toEqual([GOOD, ALSO]);
    }
  });

  it('keeps an answer that only starts as a way out does', () => {
    for (const real of [
      'other skippers see the plan before it goes out',
      'skip-level chats once a month',
      'Something else was using the berth',
    ]) {
      expect(names([real, GOOD]), real).toEqual([real, GOOD]);
    }
  });

  it('leaves out what’s too long to read at a glance', () => {
    expect(names(['a '.repeat(80), GOOD, ALSO])).toEqual([GOOD, ALSO]);
    expect(names([['A long one', 'and then '.repeat(40)], GOOD, ALSO])).toEqual([GOOD, ALSO]);
  });

  it('says each thing once', () => {
    expect(names([GOOD, `${GOOD.toUpperCase()}!`, ALSO])).toEqual([GOOD, ALSO]);
    const languages = ['never used C++', 'never used C#', 'never used C'];
    expect(names(languages)).toEqual(languages);
  });

  it('has six choices at most, three where each is a scene to pick one of, and two steps', () => {
    const eight = Array.from({ length: 8 }, (_, at) => `the ${'abcdefgh'.charAt(at)} list`);
    expect(names(eight)).toHaveLength(6);
    expect(names(eight, { many: false })).toHaveLength(6);
    const scenes = eight.map((name): [string, string] => [name, 'It was a day old.']);
    expect(names(scenes, { many: false })).toHaveLength(3);
    expect(names(scenes, { many: true })).toHaveLength(3);
    expect(
      stepsHeld([step([GOOD, ALSO]), step([GOOD, ALSO]), step([GOOD, ALSO])], ''),
    ).toHaveLength(2);
  });

  it('has a scene tapped alone, as it’s read whole before it’s said to be true', () => {
    const many = (...choices: Parameters<typeof step>[0]) =>
      stepsHeld([step(choices, { many: true })], '')[0]?.many;
    expect(many(GOOD, ALSO)).toBe(true);
    expect(many(GOOD, ALSO, ['Late boats', 'The list was a day old.'])).toBe(false);
    expect(stepsHeld([step([GOOD, ALSO], { many: false })], '')[0]?.many).toBe(false);
  });

  it('counts only the scenes it shows', () => {
    const plain = Array.from({ length: 6 }, (_, at) => `the ${'abcdef'.charAt(at)} list`);
    const scenes = ['Late boats', 'One berth', 'Old list', 'No skipper'].map(
      (name): [string, string] => [name, 'It was a day old.'],
    );
    const held = (...choices: Parameters<typeof step>[0]) => stepsHeld([step(choices)], '')[0];
    expect(held(...plain, ...scenes)).toMatchObject({ many: true, choices: { length: 6 } });
    expect(held(...plain.slice(3), ...scenes)).toMatchObject({
      many: false,
      choices: { length: 6 },
    });
    expect(held(...scenes, ...plain)?.choices.map(({ name }) => name)).toEqual([
      'Late boats',
      'One berth',
      'Old list',
    ]);
  });

  it('has only the question in a prompt, as the card says how to tap', () => {
    const prompt = (words: string) =>
      stepsHeld([step([GOOD, ALSO], { prompt: words })], '')[0]?.prompt;
    const asked = 'The crossing list: how was it put together?';
    for (const how of [
      'Tap everything that fits.',
      'Pick the closest match.',
      'Choose one',
      'Tap all that apply, or skip if none.',
      'Select all that apply.',
      'Tap everything that fits. Pick at least one.',
    ]) {
      expect(prompt(`${asked} ${how}`), how).toBe(asked);
    }
    for (const whole of [
      'How did you pick a berth for a late boat?',
      'How do you choose which boat goes first?',
      'How did the crew at Kelpline Inc. choose which boats went first?',
      'The late boats. Pick one: what did you do about it?',
      'How the crew at Kelpline Inc. choose a berth.',
      'The crossings planned in Ropebook Pick',
    ]) {
      expect(prompt(whole)).toBe(whole);
    }
  });

  it('asks nothing where fewer than two are left, or its own words can’t be shown', () => {
    expect(stepsHeld([step([GOOD])], '')).toEqual([]);
    for (const prompt of ['', 'x'.repeat(161), 'What did [name] do?']) {
      expect(stepsHeld([step([GOOD, ALSO], { prompt })], ''), prompt).toEqual([]);
    }
  });
});
