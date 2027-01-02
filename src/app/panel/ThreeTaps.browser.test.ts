import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Steps, Where } from '../../bank/entry';
import type { Profile } from '../../profiles/profile';
import { ownChoices } from '../../questions/choices/choices';
import type { Moment } from '../../questions/choices/suggested';
import { fakeRecognition } from '../../speech/fake-recognition';
import type { Speech } from '../../ui/components/SayIt';
import { fromMenu, inMenu } from './more-menu.fixture';
import { wheresFrom } from './story';
import { choicesAt, type Begun } from './three-taps';
import { ThreeTaps } from './ThreeTaps';

/* The three-taps card on its own (SPEC 4.14), with what a made-up person taps and says. */

const QUESTION = 'Tell us about a time you disagreed with a teammate.';
const PROFILE = {
  experience: [
    { id: 'j1', company: 'Kelpline Ports', title: 'Backend Developer', current: true },
    { id: 'j2', company: 'Harbour Ferries', title: 'Nurse', start: '2019-02', end: '2021-03' },
  ],
} as unknown as Profile;
const SOFTWARE = ownChoices(QUESTION, { work: 'software' });
const [ABOUT] = SOFTWARE.about.first;
const [DID] = SOFTWARE.did.first;
const [ENDED] = SOFTWARE.ended.first;
const WHOLE =
  'My mate wanted to move the night sailing and I didn’t, so I rang him and we talked it through. In the end we moved it and it went fine.';

/** What their AI suggests for the job at Kelpline Ports. */
const moment = (about: string): Moment => ({
  about,
  did: [`${about}: I asked`, `${about}: I waited`, `${about}: I rang`, `${about}: I left it`],
  ended: [`${about}: fixed`, `${about}: half done`, `${about}: put off`, `${about}: no good`],
});
const THEIRS = ['A review', 'A rota', 'A release', 'A price'].map(moment);

let root: Root | undefined;

beforeEach(async () => {
  await page.viewport(414, 896);
});

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show({
  at = 'job:Kelpline Ports',
  writes = true,
  takeFocus = false,
  canTurnOff = true,
  speech,
  suggests = [],
  begun,
}: {
  at?: string | null;
  writes?: boolean;
  takeFocus?: boolean;
  canTurnOff?: boolean;
  speech?: Speech;
  suggests?: readonly Moment[];
  begun?: Begun;
} = {}) {
  const done: [Steps, Where | undefined][] = [];
  const typed: (Steps | undefined)[] = [];
  const notAsked: (Steps | undefined)[] = [];
  const said: string[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const kept: Begun[] = [];
  const draw = (theirs: readonly Moment[]) => {
    flushSync(() => {
      shown.render(
        createElement(ThreeTaps, {
          question: QUESTION,
          places: { ...wheresFrom(PROFILE), first: at ?? undefined },
          choicesAt: choicesAt(QUESTION, PROFILE),
          theirs,
          begun,
          onBegun: (now) => kept.push(now),
          writes,
          takeFocus,
          speech,
          onDone: (steps, where) => done.push([steps, where]),
          onSkip: () => said.push('skipped'),
          onType: (steps) => typed.push(steps),
          ...(canTurnOff ? { onNotAsked: (steps: Steps | undefined) => notAsked.push(steps) } : {}),
        }),
      );
    });
  };
  draw(suggests);
  /** Their AI's suggestions come, with the card up. */
  const comes = () => {
    draw(THEIRS);
  };
  return { done, typed, notAsked, said, kept, comes };
}

const press = (name: string | RegExp) => userEvent.click(page.getByRole('button', { name }));
const line = () => page.getByRole('textbox');
const choices = () =>
  page
    .getByRole('group')
    .getByRole('button')
    .elements()
    .map(({ textContent }) => textContent);
const soFar = () =>
  page
    .getByRole('list', { name: 'Your story so far' })
    .getByRole('button')
    .elements()
    .map(({ textContent }) => textContent);
const tap = (words: string) => ({ words, by: 'tap' });
const theirs = (words: string) => ({ words, by: 'them' });
const KELPLINE = { kind: 'job', name: 'Kelpline Ports' };

describe('a story told in three taps', () => {
  it('is what it was about, what they did and how it ended, and then it’s done', async () => {
    const { done } = show();
    await expect.element(page.getByText('Three taps, then I’ll write it.')).toBeVisible();
    await expect.element(page.getByText('1 of 3')).toBeVisible();
    await expect.element(page.getByRole('group', { name: 'What was it about?' })).toBeVisible();
    expect(choices()).toEqual([...SOFTWARE.about.first, 'Something else']);
    await press(ABOUT);
    await expect.element(page.getByRole('group', { name: 'What did you do?' })).toBeVisible();
    await expect.element(page.getByText('2 of 3')).toBeVisible();
    await expect.element(page.getByText('Three taps, then I’ll write it.')).not.toBeInTheDocument();
    // What comes next takes the keyboard.
    await expect.element(page.getByRole('button', { name: DID })).toHaveFocus();
    expect(soFar()).toEqual([`${ABOUT}Change`]);
    await press(DID);
    await expect.element(page.getByRole('group', { name: 'How did it end?' })).toBeVisible();
    expect(soFar()).toEqual([`${ABOUT}Change`, `${DID}Change`]);
    expect(done).toEqual([]);
    await press(ENDED);
    expect(done).toEqual([[{ started: tap(ABOUT), did: tap(DID), ended: tap(ENDED) }, KELPLINE]]);
    // It's past pressing, till the question's own card takes its place.
    expect(document.querySelector('section')?.inert).toBe(true);
  });

  it('has four quieter ones behind “Something else”, and then their own words', async () => {
    const { done } = show();
    await press('Something else');
    await expect.element(page.getByRole('button', { name: 'None of these' })).toBeVisible();
    expect(choices()).toEqual([...SOFTWARE.about.other, 'None of these']);
    await press('None of these');
    await expect.element(line()).toHaveFocus();
    await expect.element(line()).toHaveAttribute('placeholder', 'Tell it like you’d tell a friend');
    expect(document.querySelectorAll('[role="group"]')).toHaveLength(0);
    // As tall as a few lines, as it's all there is.
    expect(line().element().getBoundingClientRect().height).toBeGreaterThan(80);
    await press('Show the choices');
    await expect.element(page.getByRole('button', { name: 'Something else' })).toBeVisible();
    await press('Something else');
    const [quiet = ''] = SOFTWARE.about.other;
    await press(quiet);
    // What goes with a quieter moment comes first after one.
    const after = ownChoices(QUESTION, { work: 'software', about: quiet });
    await press(after.did.first[0]);
    // Back at it, the quieter ones are there with the one they tapped.
    await press(new RegExp(quiet));
    await expect.element(page.getByRole('button', { name: quiet })).toHaveFocus();
    expect(choices()).toContain('None of these');
    expect(document.querySelector('[data-picked]')?.textContent).toBe(quiet);
    await press('Keep it');
    await press(after.ended.first[0]);
    expect(done).toHaveLength(1);
  });

  it('takes their own words at any step, over a tap', async () => {
    const { done } = show();
    await expect.element(page.getByRole('button', { name: 'Next' })).not.toBeInTheDocument();
    await userEvent.fill(line(), '  the ramp iced over  ');
    await press('Next');
    await expect.element(page.getByText('2 of 3')).toBeVisible();
    await expect.element(line()).toHaveValue('');
    await press(DID);
    // Enter is its "Next", and with nothing in the line it's nothing.
    await userEvent.click(line());
    await userEvent.keyboard('{Enter}');
    expect(done).toEqual([]);
    await userEvent.keyboard('he was right{Enter}');
    expect(done).toEqual([
      [
        { started: theirs('the ramp iced over'), did: tap(DID), ended: theirs('he was right') },
        KELPLINE,
      ],
    ]);
  });

  it('is done at once where they tell it all in one go', async () => {
    const { Class, hears } = fakeRecognition();
    const { done } = show({
      speech: {
        Class,
        hearing: { kind: 'device' },
        agreed: true,
        onAgreed: () => undefined,
      },
    });
    await press('Say it');
    hears(WHOLE);
    await expect.element(line()).toHaveValue(WHOLE);
    await press('Next');
    expect(done).toEqual([[{ started: theirs(WHOLE), did: null, ended: null }, KELPLINE]]);
    // It stops listening as the card's done: nothing more goes in.
    hears(`${WHOLE} And another thing`);
    await expect.element(page.getByText(/^Listening/)).not.toBeInTheDocument();
    await expect.element(line()).toHaveValue(WHOLE);
  });

  it('goes back to a step from what they tapped, with the rest kept', async () => {
    const { done } = show();
    await press(ABOUT);
    await press(DID);
    await userEvent.fill(line(), 'he was');
    await press(new RegExp(ABOUT));
    await expect.element(page.getByText('1 of 3')).toBeVisible();
    await expect.element(page.getByRole('button', { name: ABOUT })).toHaveFocus();
    // The promise is for before they start.
    await expect.element(page.getByText('Three taps, then I’ll write it.')).not.toBeInTheDocument();
    const [, other] = SOFTWARE.about.first;
    await press(other);
    // What they did still fits, so it's on to how it ended, with what they'd begun to say.
    await expect.element(page.getByText('3 of 3')).toBeVisible();
    await expect.element(line()).toHaveValue('he was');
    expect(soFar()).toEqual([`${other}Change`, `${DID}Change`]);
    // Back once more, at the one they tapped, to say it themselves: what they'd begun is still there.
    await press(new RegExp(other));
    await expect.element(page.getByRole('button', { name: other })).toHaveFocus();
    await userEvent.fill(line(), 'the ramp iced over');
    await press('Next');
    await expect.element(line()).toHaveValue('he was');
    await press(ENDED);
    expect(done[0]?.[0]).toEqual({
      started: theirs('the ramp iced over'),
      did: tap(DID),
      ended: tap(ENDED),
    });
  });

  it('has no line for a step that what they said before it tells too', async () => {
    show();
    const said = 'My mate wanted to move the night sailing and I didn’t, and I rang him about it';
    await userEvent.fill(line(), said);
    await press('Next');
    await expect.element(page.getByText('3 of 3')).toBeVisible();
    expect(soFar()).toEqual([`${said}Change`]);
  });

  it('shows their own words again where they go back to them', async () => {
    show();
    await userEvent.fill(line(), 'the ramp iced over');
    await press('Next');
    await press(/the ramp iced over/);
    await expect.element(line()).toHaveValue('the ramp iced over');
    await expect.element(line()).toHaveFocus();
    expect(document.querySelector('[data-picked]')).toBeNull();
  });

  it('is at the job they have now, and at another where they say so', async () => {
    const { done } = show();
    await expect.element(page.getByText('At Kelpline Ports')).toBeVisible();
    await press('Somewhere else');
    await expect.element(page.getByRole('group', { name: 'Where was it?' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Kelpline Ports' })).toHaveFocus();
    await press('Harbour Ferries');
    await expect.element(page.getByText('At Harbour Ferries')).toBeVisible();
    // From the quieter four, too: another place has choices of its own, from the first of them.
    await press('Something else');
    await press('Somewhere else');
    await expect.element(page.getByRole('button', { name: 'Harbour Ferries' })).toHaveFocus();
    await press('Harbour Ferries');
    const nurse = ownChoices(QUESTION, { work: 'care' });
    expect(choices()).toEqual([...nurse.about.first, 'Something else']);
    await press('Somewhere else');
    await press('Outside work');
    await expect.element(page.getByText('Outside work')).toBeVisible();
    const anyones = ownChoices(QUESTION).about.first;
    await press(anyones[0]);
    await press(DID);
    await press(ENDED);
    expect(done[0]?.[1]).toEqual({ kind: 'outside-work', name: 'Outside work' });
  });

  it('is nowhere in particular with no job on their resume, unless they say', async () => {
    show({ at: null });
    expect(choices()).toEqual([...ownChoices(QUESTION).about.first, 'Something else']);
    await userEvent.fill(line(), 'the ramp iced over');
    await press('Next');
    // Asked where it was, the keyboard is at the first of the places.
    await press(/the ramp iced over/);
    await press('Say where it was');
    await expect.element(page.getByRole('button', { name: 'Kelpline Ports' })).toHaveFocus();
    // None of them fits: back, with it still nowhere.
    await press('Back');
    await expect.element(line()).toHaveFocus();
    await expect.element(line()).toHaveValue('the ramp iced over');
    await expect.element(page.getByRole('button', { name: 'Say where it was' })).toBeVisible();
    root?.unmount();

    // And with the step as it was: what they'd tapped still on show, and the box still open.
    show();
    const { other } = ownChoices(QUESTION, { work: 'software' }).about;
    const [quieter = ''] = other;
    await press('Something else');
    await press(quieter);
    await press(new RegExp(quieter));
    await press('Somewhere else');
    await press('Back');
    expect(choices()).toEqual([...other, 'None of these']);
    await expect.element(page.getByRole('button', { name: quieter })).toHaveFocus();
    await press('None of these');
    await press('Somewhere else');
    await press('Back');
    expect(choices()).toEqual([]);
    await expect.element(line()).toHaveFocus();
    root?.unmount();

    const { done } = show({ at: null });
    await userEvent.fill(line(), WHOLE);
    await press('Next');
    expect(done[0]?.[1]).toBeUndefined();
  });

  it('can be skipped: the card before anything’s told, and a step after', async () => {
    const first = show();
    await press('Skip');
    expect(first.said).toEqual(['skipped']);
    root?.unmount();

    const { done, said } = show();
    await press(ABOUT);
    await press('Skip');
    // A step they passed says so, and can still be answered.
    expect(soFar()).toEqual([`${ABOUT}Change`, 'What did you do?Answer']);
    const ticks = [...document.querySelectorAll('li')].map((each) => each.querySelector('svg'));
    expect(ticks.map((tick) => tick !== null)).toEqual([true, false]);
    await press(/What did you do/);
    await press(DID);
    await press('Skip');
    expect(done[0]?.[0]).toEqual({ started: tap(ABOUT), did: tap(DID), ended: null });
    expect(said).toEqual([]);
  });

  it('is the whole story at one press, where they’ve told it and it can’t tell', async () => {
    const { done } = show();
    const told = 'My mate wanted to sail on Friday and our checks weren’t finished yet';
    await userEvent.fill(line(), told);
    await press('Next');
    // It asks what they did, as that's nowhere plain in it.
    await expect.element(page.getByText('2 of 3')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
    await press('That’s the whole story');
    expect(done).toEqual([[{ started: theirs(told), did: null, ended: null }, KELPLINE]]);
    expect(document.querySelector('section')?.inert).toBe(true);
    root?.unmount();

    // What's in the line by then is the end of it.
    const more = show();
    await userEvent.fill(line(), told);
    await press('Next');
    await userEvent.fill(line(), 'We sailed on Saturday ');
    await press('That’s the whole story');
    expect(more.done[0]?.[0]).toEqual({
      started: theirs(told),
      did: theirs('We sailed on Saturday'),
      ended: null,
    });
  });

  it('is no story with one tap alone', async () => {
    const { done, said } = show();
    await press(ABOUT);
    await press('Skip');
    await press('Skip');
    expect(done).toEqual([]);
    expect(said).toEqual(['skipped']);
  });

  it('has the rarer ways past it in its menu', async () => {
    const taps = show();
    expect(await inMenu()).toEqual([
      'I’ll write the answer myself',
      'Don’t ask me for stories again',
    ]);
    await press(ABOUT);
    await press(DID);
    // Taps alone aren't the start of what they'd write.
    await fromMenu('I’ll write the answer myself');
    expect(taps.typed).toEqual([undefined]);
    root?.unmount();

    const { typed } = show({ canTurnOff: false });
    expect(await inMenu()).toEqual(['I’ll write the answer myself']);
    await press(ABOUT);
    await userEvent.fill(line(), 'I rang him ');
    await fromMenu('I’ll write the answer myself');
    const told = { started: tap(ABOUT), did: theirs('I rang him'), ended: null };
    expect(typed).toEqual([told]);
    root?.unmount();

    // Never asked again, they have the same of it: what they'd said, and no taps alone.
    const { notAsked } = show();
    await press(ABOUT);
    await userEvent.fill(line(), 'I rang him ');
    await fromMenu('Don’t ask me for stories again');
    root?.unmount();
    const bare = show();
    await fromMenu('Don’t ask me for stories again');
    expect([...notAsked, ...bare.notAsked]).toEqual([told, undefined]);
  });

  it('says what the taps come to where no AI writes it, and takes the keyboard where asked', async () => {
    show({ writes: false, takeFocus: true });
    await expect.element(page.getByText('Three taps, and there’s your answer.')).toBeVisible();
    await expect.element(page.getByRole('heading', { name: QUESTION })).toHaveFocus();
  });

  it('keeps inside a narrow panel, each thing to press a whole target tall', async () => {
    await page.viewport(320, 896);
    show();
    await press(ABOUT);
    await press(DID);
    const card = document.querySelector('section');
    // The menu's target reaches into the panel's margin, which the card alone hasn't here.
    const edge = (card?.getBoundingClientRect().right ?? 0) + 16;
    for (const each of card?.querySelectorAll('button, textarea') ?? []) {
      const { right, height } = each.getBoundingClientRect();
      expect(right, each.textContent).toBeLessThanOrEqual(edge);
      expect(height, each.textContent).toBeGreaterThanOrEqual(44);
    }
    // What they tapped is cut to its one line, not wrapped.
    const [took] = page.getByRole('list').getByRole('button').elements();
    expect(took?.getBoundingClientRect().height).toBe(44);
  });
});

describe('what their AI suggests', () => {
  const [OWN, NEXT] = SOFTWARE.about.first;

  it('is two of the first four, and goes on with what it wrote for the one they tap', async () => {
    const { done } = show({ suggests: THEIRS });
    expect(choices()).toEqual(['A review', 'A rota', OWN, NEXT, 'Something else']);
    await press('Something else');
    expect(choices().slice(0, 2)).toEqual(['A release', 'A price']);
    await press('A price');
    expect(choices()).toEqual([...moment('A price').did, 'Something else']);
    await press('A price: I rang');
    await press('A price: half done');
    expect(done[0]?.[0]).toEqual({
      started: tap('A price'),
      did: tap('A price: I rang'),
      ended: tap('A price: half done'),
    });
  });

  it('changes nothing on show where it comes late, and is behind “Something else”', async () => {
    const { comes } = show();
    comes();
    expect(choices()).toEqual([...SOFTWARE.about.first, 'Something else']);
    await press('Something else');
    expect(choices().slice(0, 2)).toEqual(['A review', 'A rota']);
    await press('A rota');
    expect(choices()).toEqual([...moment('A rota').did, 'Something else']);
    // Back at it, it's there with the one they tapped.
    await press('A rota Change');
    expect(document.querySelector('[data-picked]')?.textContent).toBe('A rota');
  });

  it('keeps what they tapped among the choices where it comes after', async () => {
    const { comes } = show();
    await press('Something else');
    const last = SOFTWARE.about.other[3] ?? '';
    await press(last);
    comes();
    // Asking for other choices takes up what came, which goes before the quieter ones.
    await press('Something else');
    await press(new RegExp(`${last}.*Change`, 'u'));
    expect(choices().slice(0, 2)).toEqual(['A review', 'A rota']);
    expect(document.querySelector('[data-picked]')?.textContent).toBe(last);
  });

  it('changes nothing where it comes with the quieter four on show', async () => {
    const { comes } = show();
    await press('Something else');
    comes();
    expect(choices()).toEqual([...SOFTWARE.about.other, 'None of these']);
    await press('None of these');
    await press('Show the choices');
    await press('Something else');
    expect(choices().slice(0, 2)).toEqual(['A review', 'A rota']);
  });

  it('is for the job it was taken to be at alone', async () => {
    show({ suggests: THEIRS });
    await press('Somewhere else');
    await press('Harbour Ferries');
    const nurse = ownChoices(QUESTION, { work: 'care' });
    expect(choices()).toEqual([...nurse.about.first, 'Something else']);
    await press('Somewhere else');
    await press('Kelpline Ports');
    expect(choices()[0]).toBe('A review');
  });

  it('leaves the first four as they were on a card they’re back at', () => {
    const first = show();
    first.comes();
    const left = first.kept.at(-1);
    expect(left?.isLate).toBe(true);
    root?.unmount();
    document.body.replaceChildren();
    const back = show({ suggests: THEIRS, ...(left === undefined ? {} : { begun: left }) });
    expect(choices()).toEqual([...SOFTWARE.about.first, 'Something else']);
    expect(back.kept.at(-1)?.isLate).toBe(true);
  });
});
