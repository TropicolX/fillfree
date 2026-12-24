import { expect, test } from './fixtures';
import { LINKEDIN, LINKEDIN_PERSON, openStandIn, panelBeside } from './sites';
import { putRecord } from './storage';

/*
 * Adding someone whose LinkedIn page is open beside the side panel to an application: LinkedIn's
 * stand-ins, a job's page and a person's, served under the real hostname, so nothing reaches the
 * real site.
 */

test('on someone’s LinkedIn page, offers nothing with no application to add them to', async ({
  context,
  extensionId,
}) => {
  const { panel } = await panelBeside(context, extensionId, LINKEDIN_PERSON);

  await expect(
    panel.getByText(/Save a job, and you can add the people you find here/),
  ).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Add to an application' })).toHaveCount(0);
});

test('adds them to the one application at a press, and knows them after', async ({
  context,
  extensionId,
}) => {
  const { panel, job } = await panelBeside(context, extensionId, LINKEDIN);
  await panel.getByRole('button', { name: 'Save this job' }).click();
  await panel.getByRole('button', { name: 'Skip' }).click();

  await openStandIn(job, LINKEDIN_PERSON);
  await expect(panel.getByText(/and kept on Harbour Pilot at Practice Studio\.$/)).toBeVisible();
  await panel.getByRole('button', { name: 'Add them' }).click();

  const theirs = panel.getByRole('region', { name: 'Ama Mensah' });
  const said = theirs.getByRole('status');
  await expect(said).toHaveText(
    'Added. That’s your first contact on Harbour Pilot at Practice Studio.',
  );
  await expect(said).toBeFocused();
  await expect(theirs).toContainText('Second Officer at Island Lines');

  // Undone, the offer is back, and nothing's kept; then added again.
  await theirs.getByRole('button', { name: 'Undo' }).click();
  await expect(panel.getByRole('heading', { name: 'add this person.' })).toBeFocused();
  await panel.getByRole('button', { name: 'Add them' }).click();
  await expect(said).toHaveText(/^Added\. That’s your first contact/);

  // Their page opened again, after another: known from its address, with nowhere else to add them.
  await openStandIn(job, LINKEDIN);
  await expect(panel.getByRole('button', { name: 'Read Easy Apply' })).toBeVisible();
  await openStandIn(job, LINKEDIN_PERSON);
  await expect(
    theirs.getByText('A contact on Harbour Pilot at Practice Studio.', { exact: true }),
  ).toBeVisible();
  await expect(theirs.getByRole('button')).toHaveCount(0);
  const address = await theirs.getByRole('link', { name: 'Open it' }).getAttribute('href');

  const dashboard = await context.newPage();
  await dashboard.goto(address ?? '');
  const contacts = dashboard.getByRole('region', { name: 'Contacts' });
  await expect(contacts).toContainText('Ama Mensah');
  await expect(contacts).toContainText('Second Officer at Island Lines');
  await expect(contacts.getByRole('link', { name: /ama-mensah/ })).toHaveAttribute(
    'href',
    LINKEDIN_PERSON.address,
  );
});

test('chooses the application at the company they work at now, though another changed since', async ({
  context,
  extensionId,
}) => {
  const { panel, job } = await panelBeside(context, extensionId, LINKEDIN);
  const week = Date.now() - 7 * 24 * 60 * 60 * 1000;
  await putRecord(panel, 'fillfree', 'records', {
    id: 'ferry',
    createdAt: week,
    updatedAt: week,
    title: 'Deck Officer',
    company: 'Island Lines Ltd',
    stage: 'applied',
    moves: [],
    documents: [],
    answers: [],
    notes: '',
    steps: [],
    contacts: [],
  });
  await panel.getByRole('button', { name: 'Save this job' }).click();
  await panel.getByRole('button', { name: 'Skip' }).click();

  await openStandIn(job, LINKEDIN_PERSON);
  await panel.getByRole('button', { name: 'Add to an application' }).click();

  const theirs = panel.getByRole('region', { name: 'Ama Mensah' });
  await expect(theirs.getByRole('heading', { name: 'Ama Mensah' })).toBeFocused();
  await expect(theirs.getByRole('button', { name: /Application/ })).toContainText(
    'Deck Officer at Island Lines Ltd',
  );
  await theirs.getByRole('button', { name: 'Add them' }).click();
  await expect(theirs.getByRole('status')).toHaveText(
    'Added. That’s your first contact on Deck Officer at Island Lines Ltd.',
  );

  // Undone, the pick is back with the same one chosen.
  await theirs.getByRole('button', { name: 'Undo' }).click();
  await expect(theirs.getByRole('button', { name: /Application/ })).toContainText(
    'Deck Officer at Island Lines Ltd',
  );
});
