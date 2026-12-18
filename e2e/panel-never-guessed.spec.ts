import { API_SITES } from '../src/ai/sites';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { beside, card, NEVER_GUESSED, withResume } from './panel-page';
import { runStatus } from './sites';

/*
 * SPEC 2.4's wider list of questions fillfree never guesses, end to end: a form asking each one,
 * with an AI connected and nothing saved for any of them. Each stops for the person, and their
 * AI is asked nothing. Their AI is an Anthropic key's stand-in, so nothing reaches a real one.
 */

test.use({ grantedSites: [API_SITES.anthropic] });

test('asks the person each question on the wider list, with no saved answers, and asks their AI none', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  await connectAnthropic(page, extensionId);
  // Every request to their AI from here on, wherever in fillfree it's made.
  const asked: string[] = [];
  await context.route('https://api.anthropic.com/**', async (route) => {
    asked.push(route.request().postData() ?? '');
    await route.fulfill({ json: message([{ type: 'text', text: '{}' }]) });
  });
  const { panel, job } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/never',
  });

  await expect(runStatus(panel)).toHaveText(
    `Nothing here fillfree can fill. ${String(NEVER_GUESSED.length)} left for you.`,
  );
  // Each asked on a card of its own, in the form's order, and passed over.
  for (const [question] of NEVER_GUESSED) {
    await expect(card(panel).getByRole('heading')).toHaveText(question);
    await card(panel).getByRole('button', { name: 'Skip' }).click();
  }

  // Then each is the person's, as one fillfree never guesses, and nothing went in.
  const left = panel.getByRole('region', { name: 'Still to do on the page' });
  await expect(left.getByRole('listitem')).toHaveText(
    NEVER_GUESSED.map(([question]) => `${question}fillfree never guesses this.`),
  );
  for (const [question] of NEVER_GUESSED) await expect(job.getByLabel(question)).toHaveValue('');
  expect(asked).toEqual([]);
});
