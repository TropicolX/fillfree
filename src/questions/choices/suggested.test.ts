import { describe, expect, it } from 'vitest';
import { ProviderError } from '../../ai/errors';
import { runTask, type Task } from '../../ai/run-task';
import { scriptedProvider, type ScriptStep } from '../../ai/scripted-provider';
import { AFTER } from './by-theme';
import { choicesFor, ownChoices } from './choices';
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
/** What the first of them is about, in order. */
const ABOUTS = THEIRS.moments.map((each) => each.moment);
/** Theirs, with the first thing they may have done said another way. */
const saying = (line: string): ModelMoments => ({
  moments: THEIRS.moments.map((each, at) =>
    at === 0 ? { ...each, did: [line, ...each.did.slice(1)] } : each,
  ),
});
const shownAs = (line: string, from: Partial<SuggestFrom> = {}) =>
  held(saying(line), from)[0]?.did[0];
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

  it('is none where it fails, as fillfree’s own are there', async () => {
    const { ask } = theirAi([
      { error: new ProviderError('unavailable', 'The model was removed.') },
    ]);

    expect(await momentsFor(FROM, ask)).toEqual([]);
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
    // What somebody said in it isn't a quote round all of it.
    for (const [line, shown] of [
      ['The bosun said “leave it for now”.', 'The bosun said “leave it for now”'],
      ['“Leave it” was all the bosun would say', '“Leave it” was all the bosun would say'],
      ['"Leave it" he said, so I did "nothing"', '"Leave it" he said, so I did "nothing"'],
    ] as const)
      expect(shownAs(line), line).toBe(shown);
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

  it('gives way in its own place, whichever of the four it is', () => {
    const [first, ...rest] = THEIRS.moments;
    for (const at of [0, 1, 2, 3] as const) {
      const without = (lines: string[]) => lines.with(at, 'No');
      const one = { ...moment('the ropes'), ...first };
      const [shown] = held({
        moments: [{ ...one, did: without(one.did), ended: without(one.ended) }, ...rest],
      });
      expect(shown?.did).toEqual(one.did.with(at, AFTER.disagreement.did[at]));
      expect(shown?.ended).toEqual(one.ended.with(at, AFTER.disagreement.ended[at]));
    }
  });

  it('can name what their resume names, a day, and what anybody at work says', () => {
    for (const line of [
      'I put the whole rota into Ropebook that night',
      'I asked if we could leave it until Thursday',
      'I asked HR how the VAT worked before I sent it',
      'The mate said I’d have to ask, so I did',
    ])
      expect(shownAs(line), line).toBe(line);
    const line = 'I put it all in Ropebook that night';
    for (const resume of [
      'Wrote the rota in Ropebook.',
      'Used Ropebook/Excel for the rota',
      'Used Excel-Ropebook for the rota',
      'Was Ropebook\x27s admin for the crew',
      'Wrote it in (Ropebook), then on paper',
    ])
      expect(shownAs(line, { resume }), resume).toBe(line);
    for (const resume of ['Deckhand', 'Wrote it in Ropebooks'])
      expect(shownAs(line, { resume }), resume).toBe(OWN);
    // And in the line: every name in a joined word has to be one.
    for (const word of ['Ropebook’s', 'Ropebook-based', 'non-Ropebook', 'Monday’s', 'HR’s'])
      expect(shownAs(`I made the ${word} list again`), word).toBe(`I made the ${word} list again`);
    for (const word of ['Knotwise’s', 'Knotwise-based', 'Ropebook-Knotwise'])
      expect(shownAs(`I made the ${word} list again`), word).toBe(OWN);
    const inC = 'I wrote the whole thing in C++ that night';
    expect(shownAs(inC, { resume: 'Wrote C++.' })).toBe(inC);
    expect(shownAs(inC, { resume: 'Wrote C.' })).toBe(OWN);
  });

  it('leaves out a moment that can’t be shown, and the steps written for it', () => {
    const named = { ...moment('the kettle'), moment: 'Femi and I didn’t agree about the kettle' };
    const moments = held({ moments: [named, ...THEIRS.moments.slice(1)] });
    expect(moments.map(({ about }) => about)).toEqual([
      // A name that starts a line can't be told from any other first word.
      'Femi and I didn’t agree about the kettle',
      ...ABOUTS.slice(1),
    ]);
    const asked = { ...named, moment: 'I didn’t agree with Femi about the kettle' };
    expect(held({ moments: [asked, ...THEIRS.moments.slice(1)] })).toEqual(held(THEIRS).slice(1));
    expect(held({ moments: [asked] })).toEqual([]);
  });

  it('is no more than four moments, each with its two steps of four', () => {
    expect(held({ moments: [...THEIRS.moments, moment('the kettle')] })).toEqual(held(THEIRS));
    const short = THEIRS.moments.map((each) => ({ ...each, ended: each.ended.slice(0, 3) }));
    expect(held({ moments: short })[1]?.ended).toEqual([
      ...(short[1]?.ended ?? []),
      AFTER.disagreement.ended[3],
    ]);
  });
});

describe('the choices at each step, with their AI’s among them', () => {
  const theirs = held(THEIRS);
  const own = ownChoices(QUESTION);
  const quiet = own.about.other;

  it('start with two of theirs and two of fillfree’s where it answered in time', () => {
    const { about, did, ended } = choicesFor(QUESTION, { theirs, work: 'service' });
    expect(about).toEqual({
      first: [...ABOUTS.slice(0, 2), ...BY_WORK.service.disagreement.slice(0, 2)],
      other: [...ABOUTS.slice(2), ...quiet.slice(0, 2)],
    });
    // Nothing's tapped yet.
    expect({ did, ended }).toEqual({ did: own.did, ended: own.ended });
  });

  it('are fillfree’s in every place it left', () => {
    const one = choicesFor(QUESTION, { theirs: theirs.slice(0, 1) });
    expect(one.about).toEqual({
      first: [ABOUTS[0], ...own.about.first.slice(0, 3)],
      other: quiet,
    });
    const three = choicesFor(QUESTION, { theirs: theirs.slice(0, 3) });
    expect(three.about.other).toEqual([ABOUTS[2], ...quiet.slice(0, 3)]);
  });

  it('go on from the moment they tapped, with fillfree’s behind “Something else”', () => {
    const { did, ended } = choicesFor(QUESTION, { theirs, about: ABOUTS[1] });
    expect(did).toEqual({ first: THEIRS.moments[1]?.did, other: own.did.first });
    expect(ended).toEqual({ first: THEIRS.moments[1]?.ended, other: own.ended.first });
    // One of fillfree's own goes on as it always does.
    expect(choicesFor(QUESTION, { theirs, about: quiet[0] }).did).toEqual(
      ownChoices(QUESTION, { about: quiet[0] }).did,
    );
  });

  it('keep fillfree’s four where it was late, and bring theirs for “Something else”', () => {
    const { about } = choicesFor(QUESTION, { theirs, isLate: true, work: 'service' });
    expect(about).toEqual({
      first: BY_WORK.service.disagreement,
      other: [...ABOUTS.slice(0, 2), ...quiet.slice(0, 2)],
    });
    // What they tap there goes on the same way.
    const told = { theirs, isLate: true, about: ABOUTS[1] };
    expect(choicesFor(QUESTION, told).did.first).toEqual(THEIRS.moments[1]?.did);
  });

  it('leave what they tapped behind “Something else” there, once theirs have come', () => {
    const own = ownChoices(QUESTION, { work: 'service' }).about;
    const [first = '', , , last = ''] = own.other;
    const other = (about: string, isLate: boolean) =>
      choicesFor(QUESTION, { theirs, isLate, about, work: 'service' }).about.other;
    for (const isLate of [true, false]) {
      expect(other(last, isLate)).toContain(last);
      expect(other(last, isLate)).toHaveLength(4);
      // One that’s there as it is changes nothing, and nor does one of the first four.
      expect(other(first, isLate)).toEqual(other('', isLate));
      expect(other(own.first[0], isLate)).toEqual(other('', isLate));
    }
    // Nor does one their AI came up with too, which is among the first four.
    const same = theirs.slice(0, 1).map((moment) => ({ ...moment, about: last }));
    const { about } = choicesFor(QUESTION, { theirs: same, about: last, work: 'service' });
    expect(about.first).toContain(last);
    expect(about.other).not.toContain(last);
  });

  it('never offer a line twice at one step', () => {
    // One thing they may have done is fillfree's own, as what it said there can't be shown.
    const mixed = held(saying('No'));
    for (const isLate of [false, true])
      for (const about of [undefined, ...mixed.map((each) => each.about)])
        for (const { first, other } of Object.values(
          choicesFor(QUESTION, { theirs: mixed, isLate, about }),
        ))
          expect(new Set([...first, ...other]).size).toBe(8);
  });

  it('are fillfree’s own where there’s nothing of theirs', () => {
    for (const isLate of [false, true])
      expect(choicesFor(QUESTION, { work: 'care', theirs: [], isLate })).toEqual(
        ownChoices(QUESTION, { work: 'care' }),
      );
  });
});
