import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import { BankEntry } from '../../bank/entry';
import { Profile } from '../../profiles/profile';
import { fakeRecognition } from '../../speech/fake-recognition';
import { field, panel, PERSON, settled } from './application-world';

/* The tap card in the side panel, beside a made-up employer's form (SPEC 4.14; DESIGN 6). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const PRIORITISE = 'How do you prioritise when everything is urgent?';
const LINE = 'I list everything, then ask the skipper what matters most';
const DRAFT = `${LINE}. It’s a habit for me.`;

/** The side panel beside a form whose one question for the person is `asked`, run. */
async function besideAForm(
  asked = PRIORITISE,
  answers = PERSON,
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
  onAllowMicrophone?: () => void,
) {
  const made = panel(
    [field('e1', 'First name'), field('e5', asked, { kind: 'longText', required: true })],
    answers,
  );
  before(made.world);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, {
        application: made.app,
        onAddResume: () => undefined,
        ...(onAllowMicrophone === undefined ? {} : { onAllowMicrophone }),
      }),
    );
  });
  await settled();
  await made.app.fill();
  return made;
}

/**
 * Whether the card holding `heading` waits to rise, as the card that comes as a fill ends does
 * (DESIGN 7, "The rows stay while a card asks").
 */
const waits = (heading: Element) =>
  [...document.querySelectorAll('[data-at="5"]')].some((at) => at.contains(heading));

describe('the tap card in the side panel', () => {
  it('asks how they work with taps, and puts the draft they keep into the form', async () => {
    const { world, fields } = await besideAForm();

    await expect.element(page.getByRole('heading', { level: 2, name: PRIORITISE })).toBeVisible();
    await userEvent.click(page.getByRole('radio', { name: 'A habit' }));
    await userEvent.fill(page.getByLabelText('In a line, how you do it'), LINE);
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    await expect.element(page.getByLabelText('The answer')).toHaveValue(DRAFT);
    await userEvent.click(page.getByRole('button', { name: 'Use this' }));

    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(DRAFT);
    expect(world.tapsKept.map(({ words, taps }) => [words, taps])).toEqual([[DRAFT, ['A habit']]]);
  });

  it('offers to keep the answer for every profile where they keep two, and to keep it for this one again', async () => {
    const ferryCrew = Profile.parse({ ...PERSON.profile, id: 'p2', name: 'Ferry crew' });
    const { world } = await besideAForm(PRIORITISE, {
      ...PERSON,
      profiles: [PERSON.profile ?? ferryCrew, ferryCrew],
    });

    await userEvent.click(page.getByRole('radio', { name: 'A habit' }));
    await userEvent.fill(page.getByLabelText('In a line, how you do it'), LINE);
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    await userEvent.click(page.getByRole('button', { name: 'Use this' }));

    await expect
      .element(page.getByText('Your answer on how you work is kept for Harbour work.'))
      .toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Keep it for every profile' }));
    await expect.element(page.getByText('Kept for every profile.')).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Keep it for Harbour work only' }));
    await expect
      .element(page.getByText('Your answer on how you work is kept for Harbour work.'))
      .toBeVisible();
    expect(world.shares).toEqual([
      ['kept-1', null],
      ['kept-1', 'p1'],
    ]);
  });

  it('lets them say the line where the browser can hear, and puts the draft into the form', async () => {
    // The browser's recognition, as the side panel finds it for itself.
    const { Class, hears } = fakeRecognition();
    Object.assign(window, { SpeechRecognition: Class });
    try {
      const { fields } = await besideAForm();

      await userEvent.click(page.getByRole('radio', { name: 'A habit' }));
      await userEvent.click(page.getByRole('button', { name: 'Say it' }));
      await expect
        .element(
          page
            .getByText('Listening on this device… fillfree keeps your words, never the sound.', {
              exact: true,
            })
            .first(),
        )
        .toBeVisible();
      hears(LINE);
      await expect.element(page.getByLabelText('In a line, how you do it')).toHaveValue(LINE);
      await userEvent.click(page.getByRole('button', { name: 'Stop' }));
      await userEvent.click(page.getByRole('button', { name: 'Write it' }));
      await userEvent.click(page.getByRole('button', { name: 'Use this' }));

      await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(DRAFT);
    } finally {
      Reflect.deleteProperty(window, 'SpeechRecognition');
    }
  });

  it('sends them to allow the microphone where the side panel is refused it', async () => {
    const { Class, refuses } = fakeRecognition();
    Object.assign(window, { SpeechRecognition: Class });
    const allowing: true[] = [];
    try {
      await besideAForm(PRIORITISE, PERSON, undefined, () => allowing.push(true));

      await userEvent.click(page.getByRole('button', { name: 'Say it' }));
      refuses();
      await expect
        .element(page.getByRole('alert'))
        .toHaveTextContent(
          'fillfree can’t use the microphone here yet. Allow it once in Settings, or type it.',
        );
      await userEvent.click(page.getByRole('button', { name: 'Allow the microphone' }));

      expect(allowing).toEqual([true]);
      // Typing is still a way in.
      await expect.element(page.getByLabelText('In a line, how you do it')).toBeEnabled();
    } finally {
      Reflect.deleteProperty(window, 'SpeechRecognition');
    }
  });

  it('hands over to the question’s own card where they’d rather type it, at once', async () => {
    const { world } = await besideAForm();
    // The tap card came as the fill ended, so it waited for the steps' rings.
    const heading = page.getByRole('heading', { level: 2, name: PRIORITISE });
    await expect.element(heading).toBeVisible();
    expect(waits(heading.element())).toBe(true);

    await userEvent.click(page.getByRole('button', { name: 'I’ll type it myself' }));

    // The question's own card takes the keyboard as every card does, at its question, and comes
    // as the tap card goes, waiting for nothing.
    await expect.element(heading).toHaveFocus();
    expect(waits(heading.element())).toBe(false);
    await expect.element(page.getByRole('textbox', { name: PRIORITISE })).toHaveValue('');
    expect(world.tapsKept).toEqual([]);
  });

  it('makes a short answer about them from taps alone, and puts it into the form', async () => {
    const ABOUT_YOU = 'Tell us a little about yourself.';
    const SHORT = 'I work at Harbour Ferries as Deck officer. I’m good at Radar and Tide tables.';
    const { fields } = await besideAForm(ABOUT_YOU, {
      ...PERSON,
      profile: Profile.parse({
        ...PERSON.profile,
        experience: [
          {
            id: 'j1',
            company: 'Harbour Ferries',
            title: 'Deck officer',
            start: '2021',
            end: null,
            current: true,
          },
        ],
        skills: [
          { id: 's1', name: 'Radar' },
          { id: 's2', name: 'Tide tables' },
        ],
      }),
    });

    await userEvent.click(page.getByRole('button', { name: 'What I do now' }));
    await userEvent.click(page.getByRole('button', { name: 'What I’m good at' }));
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    await expect.element(page.getByLabelText('The answer')).toHaveValue(SHORT);
    await userEvent.click(page.getByRole('button', { name: 'Use this' }));

    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(SHORT);
  });

  it('asks their level with a skill, the resume’s years picked already, and never claims more', async () => {
    const LEVEL = 'What is your level of experience with radar?';
    const DRAFTED =
      'I know radar well. I’ve worked with it for 2 years. One example: crossed in fog on radar alone.';
    // Two whole years with radar on the resume, from 2018 to 2020, and a story about it.
    const { fields } = await besideAForm(
      LEVEL,
      {
        ...PERSON,
        profile: Profile.parse({
          ...PERSON.profile,
          experience: [
            {
              id: 'j1',
              company: 'Harbour Ferries',
              title: 'Deck officer',
              start: '2018-01',
              end: '2020-01',
              highlights: ['Plotted every crossing on the radar'],
            },
          ],
        }),
      },
      (world) => {
        world.bank = [
          BankEntry.parse({
            id: 's1',
            createdAt: 1,
            updatedAt: 1,
            profileId: null,
            shelf: 'stories',
            label: 'Crossed in fog on radar alone',
          }),
        ];
      },
    );

    // The resume's span, picked already and said under it; none longer is offered.
    await expect.element(page.getByRole('radio', { name: '1 to 2 years' })).toBeChecked();
    await expect
      .element(page.getByRole('radiogroup', { name: 'How long?' }))
      .toHaveAccessibleDescription('2 years on your resume');
    expect(document.body.textContent).not.toContain('3 to 5 years');
    await userEvent.click(page.getByRole('radio', { name: 'Strong' }));
    await userEvent.click(page.getByRole('radio', { name: 'Crossed in fog on radar alone' }));
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    await expect.element(page.getByLabelText('The answer')).toHaveValue(DRAFTED);
    await userEvent.click(page.getByRole('button', { name: 'Use this' }));

    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(DRAFTED);
  });

  it('asks what drew them to the job, and never writes the pay', async () => {
    const WHY = 'Why do you want to work at Practice Studio?';
    const { fields } = await besideAForm(WHY);

    // The card asks the form's question once, says the pay stays out before they tap, and the
    // pay alone writes nothing.
    await expect
      .element(page.getByRole('toolbar', { name: WHY }))
      .toHaveAccessibleDescription('The pay stays out of your answer.');
    expect(document.body.textContent).not.toContain('What drew you to it?');
    await userEvent.click(page.getByRole('button', { name: 'The pay' }));
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    await expect.element(page.getByRole('alert')).toHaveTextContent('Tap one, or write a line.');
    await userEvent.click(page.getByRole('button', { name: 'The product' }));
    await userEvent.click(page.getByRole('button', { name: 'Remote' }));
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    const DRAFT = 'What draws me here is the product and working remotely.';
    await expect.element(page.getByLabelText('The answer')).toHaveValue(DRAFT);
    await userEvent.click(page.getByRole('button', { name: 'Use this' }));

    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(DRAFT);
  });

  it('opens with what drew them as they saved the job, and still never writes the pay', async () => {
    const WHY = 'Why do you want to work at Practice Studio?';
    const PAGE = 'https://jobs.example/practice-studio/12';
    const { fields } = await besideAForm(WHY, PERSON, (world) => {
      if (world.beside.is === 'application') world.beside = { ...world.beside, address: PAGE };
      world.whys[PAGE] = {
        drew: ['The mission', 'The pay'],
        line: 'I crossed on their night boat every summer.',
      };
    });

    const pressed = (name: string) => page.getByRole('button', { name, exact: true });
    await expect.element(pressed('The mission')).toHaveAttribute('aria-pressed', 'true');
    await expect.element(pressed('The pay')).toHaveAttribute('aria-pressed', 'true');
    await expect.element(pressed('The product')).toHaveAttribute('aria-pressed', 'false');
    await expect
      .element(page.getByRole('toolbar', { name: WHY }))
      .toHaveAccessibleDescription(
        'Tapped as you saved the job. The pay stays out of your answer.',
      );
    await expect
      .element(page.getByLabelText('In your own words (optional)'))
      .toHaveValue('I crossed on their night boat every summer.');
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    const DRAFT = 'What draws me here is the mission. I crossed on their night boat every summer.';
    await expect.element(page.getByLabelText('The answer')).toHaveValue(DRAFT);
    await userEvent.click(page.getByRole('button', { name: 'Use this' }));

    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(DRAFT);
  });

  it('writes no opinion they didn’t give, and asks whether they’ve used the product first', async () => {
    const PRODUCT = 'If you could change one thing about our app, what would it be?';
    const { fields } = await besideAForm(PRODUCT);

    await expect.element(page.getByText('Have you used it?')).toBeVisible();
    await userEvent.click(page.getByRole('radio', { name: 'Yes' }));
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    await expect.element(page.getByRole('alert')).toHaveTextContent('Write your view in a line.');
    expect(document.body.textContent).not.toContain('The answer');

    await userEvent.fill(
      page.getByLabelText('Your view, in a line'),
      'The timetable takes too many taps',
    );
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    const draft = 'I’ve used it. The timetable takes too many taps.';
    await expect.element(page.getByLabelText('The answer')).toHaveValue(draft);
    await userEvent.click(page.getByRole('button', { name: 'Use this' }));
    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(draft);
  });

  it('offers the views their AI suggests, and writes only the one they picked and their line', async () => {
    const PAIRING = 'What is your take on pair programming?';
    const { fields } = await besideAForm(PAIRING, PERSON, (world) => {
      world.views = ['For it, with limits', 'Best for hard bugs'];
    });

    await expect.element(page.getByText('Which is closest?')).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    await expect.element(page.getByRole('alert')).toHaveTextContent('Tap one, or write a line.');

    await userEvent.click(page.getByRole('radio', { name: 'Best for hard bugs' }));
    await userEvent.fill(
      page.getByLabelText('Why, in a line'),
      'Two heads find the odd ones sooner',
    );
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    const draft = 'Best for hard bugs. Two heads find the odd ones sooner.';
    await expect.element(page.getByLabelText('The answer')).toHaveValue(draft);
    await userEvent.click(page.getByRole('button', { name: 'Use this' }));
    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(draft);
  });

  it('offers what their AI suggests they do on a way of working, and writes only what they tapped and their example', async () => {
    const { fields } = await besideAForm(PRIORITISE, PERSON, (world) => {
      world.heard = [];
      world.ways = {
        does: ['Sort by deadline', 'Ask the skipper first'],
        uses: ['Keeping a crossing on time', 'Keeping the crew calm'],
      };
    });

    await expect.element(page.getByText('What do you do?')).toBeVisible();
    await expect.element(page.getByText('What for?')).toBeVisible();
    // The taps say how, so the example is a line of one row, not the answer's heart.
    const example = page.getByLabelText('A real example (optional)');
    await expect.element(example).toHaveAttribute('rows', '1');

    await userEvent.click(page.getByRole('button', { name: 'Sort by deadline' }));
    await userEvent.click(page.getByRole('button', { name: 'Keeping a crossing on time' }));
    await userEvent.click(page.getByRole('radio', { name: 'A habit' }));
    await userEvent.fill(example, 'Last winter I moved the refit so the morning run kept going');
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    const draft =
      'I sort by deadline, for keeping a crossing on time. It’s a habit for me. Last winter I moved the refit so the morning run kept going.';
    await expect.element(page.getByLabelText('The answer')).toHaveValue(draft);
    await userEvent.click(page.getByRole('button', { name: 'Use this' }));
    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(draft);
  });
});
