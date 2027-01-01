import { describe, expect, it } from 'vitest';
import type { Step } from '../../bank/entry';
import { ownChoices } from '../../questions/choices/choices';
import {
  choicesAt,
  mayBeWhole,
  nextStep,
  nothingYet,
  storyFrom,
  toldAlready,
  withStep,
  withoutStep,
  type Telling,
} from './three-taps';

/* A story told in three taps (SPEC 4.14): where its card is, and what it has to keep. */

const QUESTION = 'Tell us about a time you disagreed with a teammate.';
const PROFILE = {
  experience: [
    { id: 'j1', company: 'Kelpline Ports', title: 'Backend Developer', highlights: [] },
    { id: 'j2', company: 'Harbour Ferries', title: 'Nurse', highlights: [] },
  ],
} as unknown as Parameters<typeof choicesAt>[1];
const AT = { kind: 'job', name: 'Kelpline Ports' } as const;
const NOTHING_YET = nothingYet(QUESTION);
const choices = choicesAt(QUESTION, PROFILE);
const now = (about?: string) => choices({ where: AT, about });

/** A moment their AI suggested, with what they might have done and how it might have ended. */
const MOMENT = {
  about: 'We didn’t agree who’d ring the bridge',
  did: ['I rang it', 'I asked the mate to', 'I waited with them', 'I let it go'],
  ended: ['We sailed on time', 'We sailed late', 'We swapped berths', 'Nobody rang'],
} as const;
const suggested = (about?: string, isLate = false) =>
  choices({ where: AT, about, theirs: [MOMENT], isLate });

const tap = (words: string): Step => ({ words, by: 'tap' });
const theirs = (words: string): Step => ({ words, by: 'them' });
const first = (step: 'started' | 'did' | 'ended', about?: string) => now(about)[step].first[0];
const give = (telling: Telling, at: 'started' | 'did' | 'ended', step: Step) =>
  withStep(telling, at, step, now);

/** A whole story, as somebody would say it in one go. */
const WHOLE =
  'My mate wanted to move the night sailing and I didn’t, so I rang him and we talked it through. In the end we moved it and it went fine.';

describe('a story told in three taps', () => {
  it('has the choices of the work at the place it’s about', () => {
    const software = ownChoices(QUESTION, { work: 'software' });
    expect(now().started).toEqual(software.about);
    expect(now().did).toEqual(software.did);
    const nurse = choices({ where: { kind: 'job', name: 'Harbour Ferries' }, about: undefined });
    expect(nurse.started).toEqual(ownChoices(QUESTION, { work: 'care' }).about);
    expect(choices({ where: undefined, about: undefined }).started).toEqual(
      ownChoices(QUESTION).about,
    );
    // Their AI's, where it suggested any.
    expect(suggested().started.first[0]).toBe(MOMENT.about);
    // Behind "Something else" where the card was up before they came.
    expect(suggested(undefined, true).started.first).toEqual(software.about.first);
    expect(suggested(undefined, true).started.other[0]).toBe(MOMENT.about);
    expect(suggested().did).toEqual(software.did);
    // And what goes with one of those, once it's tapped.
    expect(suggested(MOMENT.about).did.first).toEqual(MOMENT.did);
    expect(suggested(MOMENT.about).ended.first).toEqual(MOMENT.ended);
  });

  it('asks what it was about, what they did and how it ended', () => {
    let telling = NOTHING_YET;
    const asked: unknown[] = [];
    for (let at = nextStep(telling); at !== undefined; at = nextStep(telling)) {
      asked.push(at);
      telling = give(telling, at, tap(first(at)));
    }
    expect(asked).toEqual(['started', 'did', 'ended']);
    expect(storyFrom(telling)).toEqual({
      started: tap(first('started')),
      did: tap(first('did')),
      ended: tap(first('ended')),
    });
  });

  it('asks nothing that what they said already tells', () => {
    const all = give(NOTHING_YET, 'started', theirs(WHOLE));
    expect(nextStep(all)).toBeUndefined();
    expect(toldAlready(all)).toEqual(['did', 'ended']);
    expect(storyFrom(all)).toEqual({ started: theirs(WHOLE), did: null, ended: null });
    // No end said, so it's asked how it ended, and only that.
    const half = give(
      NOTHING_YET,
      'started',
      theirs('My mate wanted to move the night sailing and I didn’t, and I rang him about it'),
    );
    expect(nextStep(half)).toBe('ended');
    // What they did can tell how it ended, and never what it was about.
    const after = give(NOTHING_YET, 'did', theirs(WHOLE));
    expect(toldAlready(after)).toEqual(['ended']);
    expect(nextStep(after)).toBe('started');
    expect(toldAlready(give(NOTHING_YET, 'ended', theirs(WHOLE)))).toEqual([]);
    const did = 'I told him our checks weren’t finished yet and asked for another two days';
    expect(toldAlready(give(NOTHING_YET, 'did', theirs(did)))).toEqual([]);
    // A few words are the step they're said at, whatever they have in them.
    const few = give(NOTHING_YET, 'started', theirs('I rang him and it went fine in the end'));
    expect(nextStep(few)).toBe('did');
    // And so is a tap, as it's written for its own step.
    expect(nextStep(give(NOTHING_YET, 'started', tap(WHOLE)))).toBe('did');
    // Only what was going on, however long: both are still asked.
    const going = give(
      NOTHING_YET,
      'started',
      theirs('My mate wanted to sail on Friday and our checks weren’t finished yet'),
    );
    expect(toldAlready(going)).toEqual([]);
    expect(nextStep(going)).toBe('did');
    // And a mistake is no answer to what they did about it, so that's asked, whatever they say.
    const wrong = theirs('I deleted the wrong table by accident and we lost a day of orders');
    const mistake = nothingYet('Tell us about a mistake you made.');
    expect(nextStep(give(mistake, 'started', wrong))).toBe('did');
    expect(nextStep(give(mistake, 'started', theirs(WHOLE)))).toBe('did');
    expect(toldAlready(give(mistake, 'did', theirs(WHOLE)))).toEqual(['ended']);
    expect(nextStep(give(withoutStep(mistake, 'did'), 'started', wrong))).toBe('ended');
    expect(nextStep(give(NOTHING_YET, 'started', wrong))).toBeUndefined();
    // So what they'd tapped for that stays, where they go back and say what went wrong.
    const fixed = give(mistake, 'did', tap(first('did')));
    expect(give(fixed, 'started', wrong).given.did).toEqual(tap(first('did')));
    // One given anyway isn't "told already".
    expect(toldAlready(give(all, 'ended', tap(first('ended'))))).toEqual(['did']);
  });

  it('may be told already where they’ve said it at length, at whatever step', () => {
    const going = 'My mate wanted to sail on Friday and our checks weren’t finished yet';
    expect(mayBeWhole(NOTHING_YET)).toBe(false);
    expect(mayBeWhole(give(NOTHING_YET, 'started', theirs(going)))).toBe(true);
    const tapped = give(NOTHING_YET, 'started', tap(first('started')));
    expect(mayBeWhole(give(tapped, 'did', theirs(going)))).toBe(true);
    // Not a few words, nor a tap, however long.
    expect(mayBeWhole(give(NOTHING_YET, 'started', theirs('The ramp iced over')))).toBe(false);
    expect(mayBeWhole(give(NOTHING_YET, 'started', tap(going)))).toBe(false);
  });

  it('asks nothing again that they passed, until they go back to it', () => {
    const started = give(NOTHING_YET, 'started', tap(first('started')));
    const passed = withoutStep(started, 'did');
    expect(nextStep(passed)).toBe('ended');
    expect(withoutStep(passed, 'did').passed).toEqual(['did']);
    const answered = give(passed, 'did', tap(first('did')));
    expect(answered.passed).toEqual([]);
    expect(nextStep(answered)).toBe('ended');
  });

  it('keeps the later taps that still fit, and all they said, where it’s about something else', () => {
    const [one, two] = now().started.first;
    let told = give(NOTHING_YET, 'started', tap(one));
    told = give(told, 'did', tap(first('did')));
    told = give(told, 'ended', theirs('he was right'));
    // The same four steps go with any of these.
    expect(give(told, 'started', tap(two)).given).toEqual({ ...told.given, started: tap(two) });
    // A tap from behind "Something else" stays as well.
    const quiet = give(told, 'did', tap(now().did.other[0] ?? ''));
    expect(give(quiet, 'started', tap(two)).given.did).toEqual(quiet.given.did);
    // One that goes with another moment alone goes, and comes through the same one tapped again.
    const theirMoment = withStep(
      give(told, 'started', tap(MOMENT.about)),
      'did',
      tap(MOMENT.did[0]),
      suggested,
    );
    const again = withStep(theirMoment, 'started', tap(MOMENT.about), suggested);
    expect(again.given.did).toEqual(tap(MOMENT.did[0]));
    expect(withStep(theirMoment, 'started', tap(two), suggested).given.did).toBeUndefined();
    // What they did given again takes nothing of how it ended with it.
    const ended = withStep(theirMoment, 'ended', tap(MOMENT.ended[0]), suggested);
    const redone = withStep(ended, 'did', tap(MOMENT.did[1]), suggested);
    expect(redone.given.ended).toEqual(tap(MOMENT.ended[0]));
    const odd = give(told, 'did', tap('I salted the ramp'));
    expect(give(odd, 'started', tap(two)).given).toEqual({
      started: tap(two),
      ended: theirs('he was right'),
    });
  });

  it('lets go of what they’d tapped where they now say it themselves', () => {
    let told = give(NOTHING_YET, 'started', tap(first('started')));
    told = give(told, 'did', tap(first('did')));
    told = give(told, 'ended', tap(first('ended')));
    expect(give(told, 'started', theirs(WHOLE)).given).toEqual({ started: theirs(WHOLE) });
    expect(give(told, 'did', theirs(WHOLE)).given).toEqual({
      started: tap(first('started')),
      did: theirs(WHOLE),
    });
    // What they'd said at a step stays theirs, and one they say nothing of is as it was.
    const said = give(told, 'ended', theirs('he was right'));
    expect(give(said, 'started', theirs(WHOLE)).given).toEqual({
      started: theirs(WHOLE),
      ended: theirs('he was right'),
    });
    expect(give(told, 'did', theirs('I rang him')).given.ended).toEqual(tap(first('ended')));
    expect(give(told, 'ended', theirs(WHOLE)).given.did).toEqual(tap(first('did')));
  });

  it('is a story with two of its steps, or with anything in their own words', () => {
    const started = give(NOTHING_YET, 'started', tap(first('started')));
    expect(storyFrom(NOTHING_YET)).toBeUndefined();
    expect(storyFrom(started)).toBeUndefined();
    expect(storyFrom(withoutStep(withoutStep(started, 'did'), 'ended'))).toBeUndefined();
    expect(storyFrom(give(started, 'ended', tap(first('ended'))))).toEqual({
      started: tap(first('started')),
      did: null,
      ended: tap(first('ended')),
    });
    expect(storyFrom(give(NOTHING_YET, 'started', theirs('the ramp iced over')))).toEqual({
      started: theirs('the ramp iced over'),
      did: null,
      ended: null,
    });
  });
});
