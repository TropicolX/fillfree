import { expect } from './fixtures';
import { idsOn, QUESTION, setUp, test } from './agent-setup';
import { answerBoards, GREENHOUSE, panelBeside, runStatus, siteSaw } from './sites';

/*
 * fillfree's agent applying on a page from the side panel (SPEC 4.9): the person's
 * press, code first, the model's turns played by the stand-in for OpenRouter, the live lines,
 * and the run stopped before the submit for the person, with nothing sent. The real extension,
 * its script on the stand-in, and the real driver throughout.
 */

const SCREENSHOTS = process.env['AGENT_SCREENSHOTS'];

test('lets fillfree apply on a Greenhouse page: code first, the agent’s answer, and a stop before the submit', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  await answerBoards(context, {
    'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/4100': {
      location: { name: 'Oslo, Norway' },
    },
  });
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await expect(runStatus(panel)).toHaveText(/^Ready to fill/);
  const { why, submit } = await idsOn(serviceWorker, GREENHOUSE);
  openRouter.agentSteps.push(
    { action: 'fill', id: why, value: 'The harbour at first light.' },
    { action: 'click', id: submit },
  );

  await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();

  // Under review before submit, the default: it stops before the submit, for the person.
  await expect(runStatus(panel)).toHaveText('Ready to submit. Check it, then submit it yourself.');
  await expect(job.getByLabel(QUESTION)).toHaveValue('The harbour at first light.');
  // What code filled first, then the agent's answer, each a line of the log, folded once over.
  // Every field but the open question, with no request, told a group at a time as a fill's are.
  await panel.getByRole('button', { name: /^Show all/ }).click();
  const log = panel.getByRole('list', { name: 'What fillfree did' });
  await expect(log.getByRole('listitem').first()).toContainText('Attached your resume');
  await expect(log.getByText('Filled your name')).toBeVisible();
  await expect(log.getByText('Used your saved sponsorship answer')).toBeVisible();
  await expect(panel.getByText(`Filled “${QUESTION}”`)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Back to the form' })).toBeVisible();
  expect((await siteSaw(job)).submissions).toBe(0);
  // Two turns of the model: the answer, and the press it was stopped before.
  expect(openRouter.seen.agentRequests).toHaveLength(2);
  if (SCREENSHOTS !== undefined) {
    await panel.screenshot({ path: `${SCREENSHOTS}/agent-panel-ready.png` });
  }

  await panel.getByRole('button', { name: 'Back to the form' }).click();
  // Code's 13 and the agent's one, counted in the form's own view.
  await expect(runStatus(panel)).toHaveText(/^Filled 14 of 16 fields/);
  await expect(panel.getByRole('button', { name: 'Fill and answer with my AI' })).toBeVisible();

  // Settings' "Usage" counts the run's requests for the application (SPEC 4.9, "Show what's left").
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  const applications = page
    .getByRole('region', { name: 'Usage' })
    .getByRole('list', { name: 'Applications fillfree worked on' })
    .getByRole('listitem');
  await expect(applications).toHaveCount(1);
  await expect(applications).toContainText('2 requests');
});
