import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { API, backUp, chooseMode, idsOn, IN_OSLO, needsNoAnswer, setUp, test } from './agent-setup';
import {
  answerBoards,
  GREENHOUSE,
  GREENHOUSE_EDUCATION,
  panelBeside,
  runStatus,
  siteSaw,
} from './sites';

/*
 * What they told a company, kept and shown again (SPEC 2.4; DESIGN 6, "What you told them"):
 * fillfree's agent sends an application on the Greenhouse stand-in, its record keeps every answer
 * as the site took it, and the side panel beside a second posting at the same company shows them.
 * The real extension, its script on the page, and the model's turns played by the stand-in for
 * OpenRouter.
 */

/**
 * Practice Studio's postings as its board gives them: in Oslo, where the saved answers cover the
 * right to work, and with words that name the company, as fillfree finds a company's name.
 */
const POSTING = {
  ...IN_OSLO,
  content: '<p>At Practice Studio we keep 12 islands connected all year, in any weather.</p>'
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;'),
};

interface Kept {
  question: string;
  answer: string;
}

/**
 * Where the stand-in keeps each field's value, by the words of the field's label, without the
 * mark that says it's required. Read before the run: a form that's sent makes way for a line.
 */
const keysOn = (job: Page) =>
  job.evaluate(() => {
    const { state } = (window as unknown as { practiceStudio: { state: Record<string, string> } })
      .practiceStudio;
    return [...document.querySelectorAll<HTMLLabelElement>('label[for]')].flatMap((label) => {
      const control = document.getElementById(label.htmlFor);
      const key = control?.closest<HTMLElement>('[data-select]')?.dataset['select'] ?? control?.id;
      const words = [...label.childNodes]
        .filter(({ nodeType }) => nodeType === Node.TEXT_NODE)
        .map(({ textContent }) => textContent)
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      return key !== undefined && key in state ? [[words, key] as const] : [];
    });
  });

/**
 * "6 December", or "December 6" in American English: the day an application was sent, as the panel
 * says it, in its browser's language.
 */
const dayOf = (panel: Page, at: number) =>
  panel.evaluate(
    (when) =>
      new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' })
        .format(when)
        .replace(/\s/g, ' '),
    at,
  );

test('an application fillfree sent keeps every answer as the site took it, and the next one at that company shows them', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  await chooseMode(page, extensionId, 'Submit for me');
  await answerBoards(context, { [`${API}/4100`]: POSTING, [`${API}/4200`]: POSTING });

  // The first application at Practice Studio: nothing was sent there before.
  const first = await panelBeside(context, extensionId, GREENHOUSE);
  const apply = first.panel.getByRole('button', { name: 'Apply with my AI' });
  await expect(apply).toBeVisible();
  await expect(first.panel.getByText(/^You applied to /)).toHaveCount(0);
  const keys = await keysOn(first.job);
  await needsNoAnswer(first.job);
  const { submit } = await idsOn(serviceWorker, GREENHOUSE);
  openRouter.agentSteps.push({ action: 'click', id: submit });
  await apply.click();
  await expect(runStatus(first.panel)).toHaveText('Sent. The page said it went through.');
  const { submissions, state } = await siteSaw(first.job);
  expect(submissions).toBe(1);

  // What the site took, in the form's order: every field it holds a value for has a label here.
  const took = keys.flatMap(([question, key]) =>
    state[key] === '' || state[key] === undefined ? [] : [{ question, answer: state[key] }],
  );
  const labelled = new Set(keys.map(([, key]) => key));
  expect(Object.keys(state).filter((key) => state[key] !== '' && !labelled.has(key))).toEqual([]);
  expect(took.length).toBeGreaterThan(10);
  const { tables } = await backUp(page, extensionId);
  const [record] = (tables.records ?? []) as {
    title: string;
    company?: string;
    sentAt?: number;
    answers: Kept[];
  }[];
  // Its record, sent, for the company, under the profile their resume was read into, holds every
  // answer the site took, each as the site took it, in the form's order, and no other.
  expect(tables.profiles).toHaveLength(1);
  const [profile] = (tables.profiles ?? []) as { id: string; name: string }[];
  expect(record).toEqual(
    expect.objectContaining({
      company: 'Practice Studio',
      sentAt: expect.any(Number),
      profile: { id: profile?.id, name: profile?.name },
    }),
  );
  const kept = (record?.answers ?? []).map(({ question, answer }) => ({ question, answer }));
  expect(kept).toEqual(took);

  // The next application at the same company: the panel says they applied, and shows what the
  // record kept, question by question.
  await first.job.close();
  await first.panel.close();
  const second = await panelBeside(context, extensionId, GREENHOUSE_EDUCATION);
  const line = second.panel.getByText(/^You applied to /);
  const sentOn = await dayOf(second.panel, record?.sentAt ?? 0);
  await expect(line).toHaveText(`You applied to Practice Studio on ${sentOn}.`);
  await second.panel.getByRole('button', { name: 'See what you told them' }).click();
  const sent = second.panel.getByRole('region', {
    name: `${record?.title ?? ''}, ${sentOn}`,
  });
  await expect(sent.getByRole('term')).toHaveText(kept.map(({ question }) => question));
  await expect(sent.getByRole('definition')).toHaveText(kept.map(({ answer }) => answer));
});

test('a second application at a company, under another profile, names the profile the first went with', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  await chooseMode(page, extensionId, 'Submit for me');
  await answerBoards(context, { [`${API}/4100`]: POSTING, [`${API}/4200`]: POSTING });

  const first = await panelBeside(context, extensionId, GREENHOUSE);
  await needsNoAnswer(first.job);
  const { submit } = await idsOn(serviceWorker, GREENHOUSE);
  openRouter.agentSteps.push({ action: 'click', id: submit });
  await first.panel.getByRole('button', { name: 'Apply with my AI' }).click();
  await expect(runStatus(first.panel)).toHaveText('Sent. The page said it went through.');
  await first.job.close();
  await first.panel.close();
  const { tables } = await backUp(page, extensionId);
  const [record] = (tables.records ?? []) as { title: string; sentAt: number; answers: Kept[] }[];
  const [profile] = (tables.profiles ?? []) as { name: string }[];

  // A second profile, made from a copy of the first, and the one forms get from now on.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/profiles`);
  await page.getByRole('button', { name: 'New profile' }).click();
  const dialog = page.getByRole('dialog', { name: 'New profile' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Pilotage roles');
  await dialog.getByRole('button', { name: 'Make profile' }).click();
  await page.getByRole('button', { name: 'Use this one instead' }).click();
  await expect(page.getByText('Forms get this one.')).toBeVisible();

  const second = await panelBeside(context, extensionId, GREENHOUSE_EDUCATION);
  const day = await dayOf(second.panel, record?.sentAt ?? 0);
  await expect(second.panel.getByText(/^You applied to /)).toHaveText(
    `You applied to Practice Studio on ${day}, with your ${profile?.name ?? ''} profile.`,
  );
  await second.panel.getByRole('button', { name: 'See what you told them' }).click();
  const sent = second.panel.getByRole('region', {
    name: `${record?.title ?? ''}, ${day}, with your ${profile?.name ?? ''} profile`,
  });
  await expect(sent.getByRole('term')).toHaveText(
    (record?.answers ?? []).map(({ question }) => question),
  );
});
