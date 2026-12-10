import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { Profile } from '../../profiles/profile';
import { SidePanel } from '../SidePanel';
import { field, panel, PERSON, settled } from './application-world';

/*
 * "Draft from my resume for now" in the side panel beside a made-up employer's form (DESIGN 6,
 * "Other ways to answer").
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const ROTA_QUESTION = 'Tell us about a time you changed how a rota worked.';
const WRITTEN = 'At Harbour Ferries I rebuilt the crew rota for 14 night crossings.';

/** A made-up deck officer, with a resume. */
const DECK_OFFICER = (): typeof PERSON => ({
  ...PERSON,
  profile: Profile.parse({
    ...PERSON.profile,
    experience: [
      {
        id: 'j2',
        company: 'Harbour Ferries',
        title: 'Deck officer',
        start: '2019-09',
        current: true,
        highlights: ['Rebuilt the crew rota for 14 night crossings, cutting overtime by a third.'],
      },
    ],
  }),
});

/** The side panel beside a form whose rota question nothing in the bank answers, run. */
async function besideAForm(before: (world: ReturnType<typeof panel>['world']) => void) {
  const made = panel(
    [field('e1', 'First name'), field('e5', ROTA_QUESTION, { kind: 'longText', required: false })],
    DECK_OFFICER(),
  );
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

const RESUME = 'Draft from my resume for now';

describe('a draft from the resume in the side panel', () => {
  it('is written from the resume’s line on a press, naming the job, the focus on the draft', async () => {
    const made = await besideAForm((world) => {
      // They have an AI.
      world.heard = [];
      world.written = { ok: true, words: WRITTEN, broken: [] };
    });
    await expect
      .element(page.getByRole('heading', { level: 2, name: ROTA_QUESTION }))
      .toBeVisible();

    await userEvent.click(page.getByRole('button', { name: RESUME }));

    await expect.element(page.getByRole('textbox', { name: ROTA_QUESTION })).toHaveValue(WRITTEN);
    await expect
      .element(
        page.getByText(
          'From your resume: Deck officer at Harbour Ferries. Telling me more would make it stronger.',
        ),
      )
      .toBeVisible();
    await expect.element(page.getByRole('button', { name: RESUME })).not.toBeInTheDocument();
    await expect.element(page.getByRole('textbox', { name: ROTA_QUESTION })).toHaveFocus();
    expect(made.world.writings).toHaveLength(1);
  });

  it('isn’t offered without an AI', async () => {
    await besideAForm((world) => {
      world.heard = undefined;
    });
    await expect
      .element(page.getByRole('heading', { level: 2, name: ROTA_QUESTION }))
      .toBeVisible();
    await expect.element(page.getByRole('button', { name: RESUME })).not.toBeInTheDocument();
  });
});
