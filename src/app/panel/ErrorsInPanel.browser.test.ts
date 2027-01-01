import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Answers } from '../../engine/plan';
import { ERRORS } from '../../errors/errors';
import { expectReportIt } from '../../errors/report-it.fixture';
import type { Field } from '../../page/snapshot/fields';
import { SidePanel } from '../SidePanel';
import { field, panel, PERSON, settled } from './application-world';

/*
 * What the side panel says when the page beside it doesn't do what fillfree asked of it, each
 * with its code, and "Report it" naming the board the page is on, never its address (SPEC 4.15).
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const WATER = 'What draws you to working on the water?';
/** A made-up employer's posting on Greenhouse. */
const ADDRESS = 'https://job-boards.greenhouse.io/harbourferries/jobs/4012';

/** The side panel beside `fields`, at `address` where there's one, run once. */
async function besideAForm(
  fields: Field[],
  before: (world: ReturnType<typeof panel>['world']) => void,
  address?: string,
) {
  const made = panel(fields);
  if (address !== undefined && made.world.beside.is === 'application') {
    made.world.beside = { ...made.world.beside, address };
  }
  before(made.world);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(SidePanel, { application: made.app, onAddResume: () => undefined }));
  });
  await settled();
  await made.app.fill();
  return made;
}

describe('the side panel’s errors on the page', () => {
  it('gives a field the page didn’t take in a run its code, under why it’s left', async () => {
    await besideAForm(
      [field('e1', 'First name'), field('e3', 'Email', { kind: 'email' })],
      (world) => {
        world.refuses = ['e3'];
      },
    );

    const left = page
      .getByRole('region', { name: 'Still to do on the page' })
      .getByRole('listitem');
    await expect.element(left.getByText('Email', { exact: true })).toBeVisible();
    await expect.element(left.getByText('fillfree couldn’t fill this one.')).toBeVisible();
    // No address known, so the report names no site.
    await expectReportIt('E306', 'form');
  });

  it('gives an answer the page didn’t take its code, with the board it’s on', async () => {
    const { app } = await besideAForm(
      [field('e1', 'First name'), field('e5', WATER, { kind: 'longText' })],
      (world) => {
        world.refuses = ['e5'];
      },
      ADDRESS,
    );

    await app.answer('e5', 'The tides, and the crew.');

    await expect
      .element(page.getByRole('status').filter({ hasText: 'The page didn’t take' }))
      .toHaveTextContent('The page didn’t take that answer. Answer it on the page itself.');
    await expectReportIt('E302', 'form', 'Greenhouse');
  });

  it('says what an undo couldn’t empty on a card that needs them, each field with “Show me”, then its code', async () => {
    const { app, world } = await besideAForm(
      [field('e1', 'First name'), field('e3', 'Email', { kind: 'email' })],
      (world) => {
        world.stuck = ['e1', 'e3'];
      },
      ADDRESS,
    );

    await app.undo();

    // The card of what needs the person, its title in "One for you"'s place (DESIGN 7, "An undo
    // that left fields in"), the error's words its sentence, said as they come.
    const still = page.getByRole('region', { name: 'Still filled in' });
    await expect
      .element(still.getByRole('status'))
      .toHaveTextContent('fillfree couldn’t empty these 2 fields. Change them on the page.');
    // Each field in the form's order and words, with its way to it on the page.
    const fields = still.getByRole('listitem');
    expect(fields.elements().map((each) => each.querySelector('span')?.textContent)).toEqual([
      '“First name”',
      '“Email”',
    ]);
    await userEvent.click(
      still
        .getByRole('listitem')
        .filter({ hasText: 'Email' })
        .getByRole('button', { name: 'Show me' }),
    );
    expect(world.shown).toEqual(['e3']);
    await expectReportIt('E307', 'form', 'Greenhouse');
    expect(still.element().lastElementChild?.textContent).toMatch(/^E307/);
  });

  it('names the one field an undo couldn’t empty once, in its words, and shows it from the card', async () => {
    const { app, world } = await besideAForm(
      [field('e1', 'First name'), field('e3', 'Email', { kind: 'email' })],
      (world) => {
        world.stuck = ['e3'];
      },
      ADDRESS,
    );

    await app.undo();

    const still = page.getByRole('region', { name: 'Still filled in' });
    await expect
      .element(still.getByRole('status'))
      .toHaveTextContent('fillfree couldn’t empty this field. Change it on the page.');
    // Named once, on its row.
    expect(still.element().textContent.split('Email')).toHaveLength(2);
    await userEvent.click(still.getByRole('button', { name: 'Show me' }));
    expect(world.shown).toEqual(['e3']);
  });

  it('says a field gone from the page in its “Show me”’s place', async () => {
    const { app, world } = await besideAForm(
      [field('e1', 'First name'), field('e3', 'Email', { kind: 'email' })],
      (world) => {
        world.stuck = ['e1', 'e3'];
      },
      ADDRESS,
    );

    await app.undo();
    // The page's form changes under the card: the email field goes.
    if (world.beside.is === 'application') {
      world.beside.fields.splice(1, 1);
    }
    const still = page.getByRole('region', { name: 'Still filled in' });
    await userEvent.click(
      still
        .getByRole('listitem')
        .filter({ hasText: 'Email' })
        .getByRole('button', { name: 'Show me' }),
    );
    await expect.element(still.getByText('Not on the page')).toBeVisible();
    expect(still.getByRole('button', { name: 'Show me' }).elements()).toHaveLength(1);

    // The panel drawn again, the undo unchanged: still said gone.
    flushSync(() => {
      root?.render(createElement(SidePanel, { application: app, onAddResume: () => undefined }));
    });
    await settled();
    await expect.element(still.getByText('Not on the page')).toBeVisible();
    expect(still.getByRole('button', { name: 'Show me' }).elements()).toHaveLength(1);
  });

  it('takes the card away as the next fill starts', async () => {
    const { app } = await besideAForm(
      [field('e1', 'First name'), field('e3', 'Email', { kind: 'email' })],
      (world) => {
        world.stuck = ['e3'];
      },
      ADDRESS,
    );

    await app.undo();
    await expect.element(page.getByRole('region', { name: 'Still filled in' })).toBeVisible();
    await app.fill();
    await expect
      .element(page.getByRole('region', { name: 'Still filled in' }))
      .not.toBeInTheDocument();
  });

  it('gives a card’s error the board too, as a story that couldn’t be kept', async () => {
    const last = 'What did you do on your last ship?';
    await besideAForm(
      [
        field('e1', 'First name'),
        field('e5', last, { kind: 'longText' }),
        field('e6', 'What else should we know?', { kind: 'longText' }),
      ],
      (world) => {
        world.answersInBank = true;
        world.cannotKeepStory = true;
      },
      ADDRESS,
    );

    await userEvent.fill(
      page.getByRole('textbox', { name: last }),
      'I like the sea. I mentored two juniors on the night watch.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));
    await page
      .getByRole('region', { name: 'Keep this as a story?' })
      .getByRole('button', { name: 'Keep it' })
      .click();

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t keep it. Try again.');
    await expectReportIt('E106', 'form', 'Greenhouse');
  });

  const LED = 'Tell us about a time you took the lead on a project.';
  const asksAStory = () => [
    field('e1', 'First name'),
    field('e5', LED, { kind: 'longText', required: true }),
  ];

  it('says a story told on its card isn’t kept for next time, and that it’s here for this one', async () => {
    const { app } = await besideAForm(
      asksAStory(),
      (world) => {
        world.cannotKeepStory = true;
      },
      ADDRESS,
    );
    const words = 'The ferry rota left the harbour short, so I swapped the shifts round.';
    await app.tellStory({ started: { words, by: 'them' }, did: null, ended: null }, undefined);

    await expect
      .element(
        page.getByText(
          'fillfree couldn’t keep that story for next time. Your words are still here for this answer.',
        ),
      )
      .toBeVisible();
    await expectReportIt('E713', 'form', 'Greenhouse');
  });

  it('says it’ll ask for stories again, where that they said not to wasn’t kept', async () => {
    const { app } = await besideAForm(
      asksAStory(),
      (world) => {
        world.cannotTurnOff = true;
      },
      ADDRESS,
    );
    await app.turnOffStory(undefined, undefined);

    await expect
      .element(page.getByText('fillfree couldn’t save that, so it’ll ask again. Try again.'))
      .toBeVisible();
    await expectReportIt('E714', 'form', 'Greenhouse');
  });

  it('says their profile couldn’t be read, and looks again at “Try again”', async () => {
    const answers: Answers = { ...PERSON, profile: undefined, profileUnread: true };
    const made = panel([field('e1', 'First name')], answers);
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(SidePanel, { application: made.app, onAddResume: () => undefined }),
      );
    });
    await expect
      .element(page.getByText(ERRORS.profileUnread.words.split('. ')[0] ?? '', { exact: false }))
      .toBeVisible();
    await expectReportIt(ERRORS.profileUnread.code, 'form');
    // Nothing to fill it with is known, so nothing offers to.
    expect(page.getByRole('button', { name: /^Fill/u }).elements()).toEqual([]);

    Object.assign(answers, PERSON, { profileUnread: undefined });
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.element(page.getByRole('button', { name: /^Fill/u })).toBeVisible();
    await expect.element(page.getByRole('heading').first()).toHaveFocus();
  });
});
