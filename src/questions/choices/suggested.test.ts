import { describe, expect, it } from 'vitest';
import { ProviderError } from '../../ai/errors';
import { runTask, type Task } from '../../ai/run-task';
import { scriptedProvider, type ScriptStep } from '../../ai/scripted-provider';
import { AFTER } from './by-theme';
import { choicesFor, ownChoices } from './choices';
import { FOR_ANYONE } from './for-anyone';
import { BY_WORK } from './line-of-work';
import {
  momentsFor,
  momentsHeld,
  suggestTask,
  type ModelMoments,
  type SuggestFrom,
} from './suggested';

/* What their AI suggests they can tap (SPEC 4.14: "The AI can suggest choices, but only as choices"). */

const QUESTION = 'Tell us about a time you disagreed with a teammate.';
const FROM: SuggestFrom = {
  question: QUESTION,
  resume: 'Deckhand at Kelp Ferries\n- Wrote the crew’s rota in Ropebook',
};

/** A moment about something, with its eight lines. */
const moment = (about: string) => ({
  moment: `The mate and I didn’t agree about ${about}`,
  did: [
    `I drew ${about} on the back of a chart`,
    `I asked the bosun how he’d do ${about}`,
    `I tried ${about} their way for a day`,
    `I let it go and left ${about} as it was`,
  ],
  ended: [
    `We changed ${about} and it held up fine`,
    `We kept half of ${about} and dropped the rest`,
    `They were right about ${about} in the rain`,
    `We never did sort out ${about}`,
  ],
});
const THEIRS: ModelMoments = {
  moments: ['the ropes', 'the rota', 'the ramp', 'the tannoy'].map(moment),
};
const held = (value: ModelMoments, from: Partial<SuggestFrom> = {}) =>
  momentsHeld(value, { ...FROM, ...from });
/** Theirs, with the first thing they may have done said another way. */
const saying = (line: string): ModelMoments => ({
  moments: THEIRS.moments.map((each, at) =>
    at === 0 ? { ...each, did: [line, ...each.did.slice(1)] } : each,
  ),
});
const shownAs = (line: string, from: Partial<SuggestFrom> = {}) =>
  held(saying(line), from)?.[0].did[0];
const OWN = AFTER.disagreement.did[0];

/** Their AI, as a script, and how the panel asks it for a task. */
function theirAi(steps: ScriptStep[]) {
  const provider = scriptedProvider(steps, { id: 'lark', ref: { kind: 'anthropic' } });
  const ask = (task: Task<ModelMoments>) =>
    runTask(task, {
      connected: [provider],
      log: { record: () => Promise.resolve() },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
    });
  return { provider, ask };
}

describe('what their AI is asked for, to suggest what to tap', () => {
  it('is all three steps at once, from the question, their resume and the job', async () => {
    const { provider, ask } = theirAi([{ value: THEIRS }]);

    const moments = await momentsFor(
      {
        ...FROM,
        where: 'Deckhand at Kelp Ferries',
        job: {
          title: 'Night Mate',
          company: 'Harbour Pilots',
          posting: `Calm.${'x'.repeat(9_000)}`,
        },
      },
      ask,
    );

    expect(moments).toEqual(held(THEIRS));
    expect(provider.requests).toHaveLength(1);
    const [request] = provider.requests;
    expect(request?.thinking).toBe('off');
    const sent = request?.messages[1]?.content ?? '';
    for (const part of [QUESTION, FROM.resume, 'Night Mate, at Harbour Pilots', 'Calm.'])
      expect(sent).toContain(part);
    expect(sent).toContain('source="where all four moments happened"');
    expect(sent).not.toContain('x'.repeat(3_001));
  });

  it('says nothing of a job or a place that isn’t known', async () => {
    const { provider, ask } = theirAi([{ value: THEIRS }]);

    await momentsFor(FROM, ask);

    const sent = provider.requests[0]?.messages[1]?.content ?? '';
    for (const source of ['the job', 'its posting', 'where all four'])
      expect(sent, source).not.toContain(`source="${source}`);
  });

  it('is a task for an AI that writes well, in Usage as “Suggest what to tap”', () => {
    const { name, needs } = suggestTask(FROM);

    expect(name).toBe('suggest what to tap');
    expect(needs).toMatchObject({ strong: true, structured: true });
  });

  it('is nothing where it fails, as fillfree’s own are there', async () => {
    const { ask } = theirAi([
      { error: new ProviderError('unavailable', 'The model was removed.') },
    ]);

    expect(await momentsFor(FROM, ask)).toBeUndefined();
  });
});

describe('what of their AI’s suggestions can be tapped', () => {
  it('is each as it’s said, with no full stop or quotes, and a capital first', () => {
    expect(held(THEIRS)).toEqual(
      THEIRS.moments.map(({ moment: about, did, ended }) => ({ about, did, ended })),
    );
    expect(shownAs('  “i moved   it a day, and didn\x27t ask.” ')).toBe(
      'I moved it a day, and didn’t ask',
    );
  });

  it('gives way to fillfree’s own line at that place where it can’t be shown', () => {
    for (const line of [
      // More than a pill holds, and less than says anything.
      `I asked ${'and asked '.repeat(10)}`,
      'I asked them',
      // Figures, which only they can give.
      'I checked all 40 of the ropes first',
      // More than one plain sentence.
      'I stopped. I rang the mate about it',
      'I asked one thing: what would they do',
      'I asked the mate; he didn’t know',
      'I asked the mate — he didn’t know',
      'I asked the mate - he didn’t know',
      'I asked the mate (he didn’t know)',
      'I asked the mate and/or the bosun about it',
      'Why don’t we ask the mate first?',
      // Somebody or something their resume doesn't name.
      'I rang Femi and asked about the ropes',
      'I looked it up in Knotwise before the crossing',
      // A machine's way of putting it.
      'I leveraged the rota to ensure a seamless crossing',
      // Said already.
      'The mate and I didn’t agree about the ropes',
      '',
    ])
      expect(shownAs(line), line).toBe(OWN);
  });

  it('can name what their resume names, and a day', () => {
    for (const line of [
      'I put the whole rota into Ropebook that night',
      'I asked if we could leave it until Thursday',
      'The mate said I’d have to ask, so I did',
    ])
      expect(shownAs(line), line).toBe(line);
    expect(shownAs('I put it all in Ropebook that night', { resume: 'Deckhand' })).toBe(OWN);
  });

  it('is four moments whatever it sent, with fillfree’s own in the gaps', () => {
    const two = { moments: THEIRS.moments.slice(0, 2) };
    const moments = held(two);
    expect(moments?.map(({ about }) => about)).toEqual([
      ...two.moments.map((each) => each.moment),
      ...FOR_ANYONE.disagreement.slice(2),
    ]);
    expect(moments?.[2]).toMatchObject(AFTER.disagreement);
    // From their own line of work, where that's known.
    expect(held(two, { work: 'service' })?.[3].about).toBe(BY_WORK.service.disagreement[3]);
    // A step it left short.
    const short = THEIRS.moments.map((each) => ({ ...each, ended: each.ended.slice(0, 3) }));
    expect(held({ moments: short })?.[1].ended[3]).toBe(AFTER.disagreement.ended[3]);
    // And no more than four, however many it sent.
    expect(held({ moments: [...THEIRS.moments, moment('the kettle')] })).toEqual(held(THEIRS));
  });

  it('is nothing where only one of its moments can be shown', () => {
    expect(held({ moments: THEIRS.moments.slice(0, 1) })).toBeUndefined();
    expect(held({ moments: [] })).toBeUndefined();
  });
});

describe('the choices at each step, with their AI’s among them', () => {
  const theirs = held(THEIRS);
  const own = ownChoices(QUESTION);

  it('are theirs first where it answered in time', () => {
    const { about, did, ended } = choicesFor(QUESTION, { theirs });
    expect(about).toEqual({
      first: THEIRS.moments.map((each) => each.moment),
      other: own.about.other,
    });
    // Nothing's tapped yet.
    expect({ did, ended }).toEqual({ did: own.did, ended: own.ended });
  });

  it('go on from the moment they tapped, with fillfree’s behind “Something else”', () => {
    const { did, ended } = choicesFor(QUESTION, { theirs, about: THEIRS.moments[1]?.moment });
    expect(did).toEqual({ first: THEIRS.moments[1]?.did, other: own.did.first });
    expect(ended).toEqual({ first: THEIRS.moments[1]?.ended, other: own.ended.first });
    // One of fillfree's own goes on as it always does.
    const quiet = own.about.other[0];
    expect(choicesFor(QUESTION, { theirs, about: quiet }).did).toEqual(
      ownChoices(QUESTION, { about: quiet }).did,
    );
  });

  it('keep fillfree’s four where it was late, and bring theirs for “Something else”', () => {
    const { about } = choicesFor(QUESTION, { theirs, isLate: true, work: 'service' });
    expect(about).toEqual({
      first: BY_WORK.service.disagreement,
      other: THEIRS.moments.map((each) => each.moment),
    });
    // What they tap there goes on the same way.
    const told = { theirs, isLate: true, about: THEIRS.moments[3]?.moment };
    expect(choicesFor(QUESTION, told).did.first).toEqual(THEIRS.moments[3]?.did);
  });

  it('never offer a line twice at one step', () => {
    // The third and fourth moments are fillfree's own, and so is one thing they may have done.
    const mixed = held({ moments: saying('No').moments.slice(0, 2) });
    for (const isLate of [false, true])
      for (const about of [undefined, ...(mixed ?? []).map((each) => each.about)])
        for (const { first, other } of Object.values(
          choicesFor(QUESTION, { theirs: mixed, isLate, about }),
        )) {
          expect(new Set([...first, ...other]).size).toBe(8);
        }
  });

  it('are fillfree’s own where there’s nothing of theirs', () => {
    expect(choicesFor(QUESTION, { work: 'care' })).toEqual(ownChoices(QUESTION, { work: 'care' }));
  });
});
