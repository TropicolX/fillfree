import { expect } from './fixtures';
import {
  API,
  backUp,
  chooseMode,
  idsOn,
  IN_OSLO,
  keepAnswer,
  QUESTION,
  setUp,
  test,
} from './agent-setup';
import {
  answerBoards,
  GREENHOUSE,
  GREENHOUSE_EDUCATION,
  panelBeside,
  runStatus,
  siteSaw,
} from './sites';
import { readStore } from './storage';

/*
 * fillfree's agent in each of its modes (SPEC 4.9), chosen in Settings' "Applying for
 * you" as a person chooses them, and run from the side panel on the Greenhouse stand-in: the real
 * extension, its script on the page, the real driver, and the model's turns played by the
 * stand-in for OpenRouter.
 */

test('“Submit for me” sends what fillfree’s own answers filled, keeps it as applied, and stops at the daily limit', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  // Two whole applications, one after the other, which take most of the usual half minute.
  test.setTimeout(60_000);
  await setUp(page, extensionId);
  // The open question's answer, kept from another company's form: this one asks it in the same
  // words, and only its page's title names the company it's for.
  await keepAnswer(page, {
    words: 'Harbour Ferries runs the boats I grew up beside.',
    company: 'Harbour Ferries',
  });
  await chooseMode(page, extensionId, 'Submit for me', '1');
  await answerBoards(context, { [`${API}/4100`]: IN_OSLO, [`${API}/4200`]: IN_OSLO });

  const first = await panelBeside(context, extensionId, GREENHOUSE);
  const { submit } = await idsOn(serviceWorker, GREENHOUSE);
  openRouter.agentSteps.push({ action: 'click', id: submit });
  // Under the button, what it will do here in the mode chosen: send it.
  await expect(
    first.panel.getByText(
      'It fills what it knows, answers the rest with your AI, and submits for you. If an answer isn’t from your profile or saved answers, it stops for you to check it first.',
    ),
  ).toBeVisible();
  await first.panel.getByRole('button', { name: 'Apply with my AI' }).click();

  await expect(runStatus(first.panel)).toHaveText('Sent. The page said it went through.');
  expect((await siteSaw(first.job)).submissions).toBe(1);
  await expect(
    first.job.getByRole('heading', { name: 'Your application has been submitted.' }),
  ).toBeVisible();

  // The tracker kept it as applied, with what the form held, by the agent.
  const { tables } = await backUp(page, extensionId);
  expect(tables.records).toEqual([
    expect.objectContaining({
      address: GREENHOUSE.address,
      stage: 'applied',
      by: 'agent',
      sentAt: expect.any(Number),
      documents: [{ kind: 'resume', name: 'alex-rivera.pdf' }],
      // Each with where it came from (SPEC 2.4).
      answers: expect.arrayContaining([
        { question: 'First Name', answer: 'Alex', came: { from: 'profile' } },
        { question: 'Email', answer: 'alex.rivera@example.com', came: { from: 'profile' } },
        // Answered from "answer once", for the job's own country, as its board says.
        {
          question: 'Are you legally authorised to work in the country this job is based in?',
          answer: 'Yes',
          came: { from: 'saved' },
        },
        {
          question: QUESTION,
          answer: 'Practice Studio runs the boats I grew up beside.',
          came: { from: 'kept', company: 'Harbour Ferries' },
        },
      ]),
    }),
  ]);
  // The kept answer names the application as one that used it, written after the application is.
  const [{ id }] = tables.records as [{ id: string }];
  const kept = tables.bank?.find(({ question }) => question === QUESTION) as { id: string };
  await expect
    .poll(() => readStore(page, 'fillfree', 'bank', kept.id))
    .toMatchObject({ uses: [{ applicationId: id }] });

  // Today’s limit of 1 is reached: the next job's submit is the person's. The first job's tab is
  // done with, as the person moves on.
  await first.job.close();
  await first.panel.close();
  const second = await panelBeside(context, extensionId, GREENHOUSE_EDUCATION);
  const next = await idsOn(serviceWorker, GREENHOUSE_EDUCATION);
  openRouter.agentSteps.push({ action: 'click', id: next.submit });
  await second.panel.getByRole('button', { name: 'Apply with my AI' }).click();

  // Code fills this posting's lists first, each waiting for what its words find, so it's longer,
  // as in the posting's own test.
  await expect(runStatus(second.panel)).toHaveText(
    'Ready to submit. That’s today’s limit of applications fillfree sends for you, so check this one, then submit it yourself.',
    { timeout: 15_000 },
  );
  expect((await siteSaw(second.job)).submissions).toBe(0);
});

test('“Submit for me” leaves an answer the model wrote to the person, and says why', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  await chooseMode(page, extensionId, 'Submit for me');
  await answerBoards(context, { [`${API}/4100`]: IN_OSLO });
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  const { why, submit } = await idsOn(serviceWorker, GREENHOUSE);
  openRouter.agentSteps.push(
    { action: 'fill', id: why, value: 'The harbour at first light.' },
    { action: 'click', id: submit },
  );

  await panel.getByRole('button', { name: 'Apply with my AI' }).click();

  await expect(runStatus(panel)).toHaveText(
    'Ready to submit. An answer here isn’t from your profile or saved answers, so check it, then submit it yourself.',
  );
  await expect(job.getByLabel(QUESTION)).toHaveValue('The harbour at first light.');
  expect((await siteSaw(job)).submissions).toBe(0);
});

test('“Review every step” asks before the model’s step, does it at the person’s OK, and stops at the submit', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  await chooseMode(page, extensionId, 'Review every step');
  await answerBoards(context, { [`${API}/4100`]: IN_OSLO });
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  const { why, submit } = await idsOn(serviceWorker, GREENHOUSE);
  const answer = { action: 'fill', id: why, value: 'The harbour at first light.' };
  // The model's answer, asked about; the same answer once it's OK'd; then the submit.
  openRouter.agentSteps.push(answer, answer, { action: 'click', id: submit });

  await expect(
    panel.getByText(
      'It fills what it knows, asks your OK before each step your AI takes, and stops before submitting.',
    ),
  ).toBeVisible();
  await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();

  // What code filled first went in without asking; the model's step waits for the person.
  await panel.getByRole('button', { name: /^Show all/ }).click();
  await expect(panel.getByText('Used your saved sponsorship answer')).toBeVisible();
  const card = panel.getByRole('region', { name: /^One for you/ });
  await expect(card).toContainText(`Fill “${QUESTION}” with “The harbour at first light.”?`);
  await expect(job.getByLabel(QUESTION)).toHaveValue('');
  await card.getByRole('button', { name: 'Do it' }).click();

  await expect(runStatus(panel)).toHaveText('Ready to submit. Check it, then submit it yourself.');
  await expect(job.getByLabel(QUESTION)).toHaveValue('The harbour at first light.');
  expect((await siteSaw(job)).submissions).toBe(0);
});
