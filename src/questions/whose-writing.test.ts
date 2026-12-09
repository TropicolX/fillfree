import { describe, expect, it } from 'vitest';
import { scriptedProvider } from '../ai/scripted-provider';
import { PEOPLE, type MadeUpPerson } from './made-up-people';
import { whoseWriting } from './whose-writing';

const named = (writer: string) => ({ value: { writer, why: 'The short sentences.' } });
const ANSWER = 'I sorted the rota out in a week. Nobody missed a shift after that.';

/** What the judge read for one answer, with the name it gave back, given it answered `writer`. */
async function judged(at: number, writer = 'A', people: readonly MadeUpPerson[] = PEOPLE) {
  const judge = scriptedProvider([named(writer)]);
  const { named: who } = await whoseWriting(judge, people, ANSWER, at);
  const read = judge.requests[0]?.messages.map(({ content }) => content).join('\n') ?? '';
  return { who, read };
}

/** The letter someone's writing was under, in what the judge read. */
const letterOf = (read: string, { samples }: MadeUpPerson) =>
  ['A', 'B', 'C', 'D'].find((letter) =>
    read.includes(`Writing by ${letter}:\n\n${samples.join('\n\n')}`),
  );

describe('whoseWriting', () => {
  it('turns the letters round, so each person is under each letter once in four answers', async () => {
    for (const person of PEOPLE) {
      const letters = [];
      for (const at of [0, 1, 2, 3, 4]) letters.push(letterOf((await judged(at)).read, person));
      expect(new Set(letters.slice(0, 4)), person.name).toEqual(new Set(['A', 'B', 'C', 'D']));
      expect(letters[4], person.name).toBe(letters[0]);
    }
  });

  it('puts the first person under A for the first answer and B for the next', async () => {
    const [first] = PEOPLE;
    if (first === undefined) throw new Error('The set has no people.');
    expect(letterOf((await judged(0)).read, first)).toBe('A');
    expect(letterOf((await judged(1)).read, first)).toBe('B');
  });

  it('names the person whose writing was under the letter it gave, whatever the turn', async () => {
    for (const at of [0, 1, 2, 3]) {
      for (const letter of ['A', 'B', 'C', 'D']) {
        const { who, read } = await judged(at, letter);
        expect(who).toBe(PEOPLE.find((person) => letterOf(read, person) === letter)?.name);
      }
    }
  });

  it('isn’t told whose answer it is, nor anyone’s name', async () => {
    const { read } = await judged(1);
    expect(read).toContain(ANSWER);
    for (const { name, profile } of PEOPLE) {
      expect(read).not.toContain(name);
      expect(read).not.toContain(profile.contact.fullName);
    }
  });

  it('names no one where the letter it gives is no one’s', async () => {
    expect((await judged(0, 'D', PEOPLE.slice(0, 3))).who).toBe('');
  });
});
