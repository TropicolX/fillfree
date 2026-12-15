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

test('adds them as a contact on the job saved, and knows them after', async ({
  context,
  extensionId,
}) => {
  const { panel, job } = await panelBeside(context, extensionId, LINKEDIN);
  await panel.getByRole('button', { name: 'Save this job' }).click();
  await panel.getByRole('button', { name: 'Done' }).click();

  await openStandIn(job, LINKEDIN_PERSON);
  await panel.getByRole('button', { name: 'Add to an application' }).click();

  const card = panel.getByRole('region', { name: 'Add to an application' });
  await expect(card.getByRole('heading', { name: 'Add to an application' })).toBeFocused();
  await expect(card).toContainText('Ama Mensah');
  await expect(card).toContainText('Second Officer at Island Lines');
  await expect(card.getByRole('button', { name: /Application/ })).toContainText(
    'Harbour Pilot at Practice Studio',
  );
  await card.getByRole('button', { name: 'Add them' }).click();

  const added = panel.getByRole('region', { name: 'Added to an application' });
  const said = added.getByRole('status');
  await expect(said).toHaveText('Ama Mensah is a contact on Harbour Pilot at Practice Studio.');
  await expect(said).toBeFocused();
  const address = await added.getByRole('link', { name: 'Open it' }).getAttribute('href');

  await added.getByRole('button', { name: 'Done' }).click();
  await panel.getByRole('button', { name: 'Add to an application' }).click();
  await expect(card.getByRole('status')).toHaveText(
    'Ama Mensah is a contact on Harbour Pilot at Practice Studio.',
  );
  await expect(card.getByRole('button', { name: 'Add them' })).toHaveCount(0);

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
  await panel.getByRole('button', { name: 'Done' }).click();

  await openStandIn(job, LINKEDIN_PERSON);
  await panel.getByRole('button', { name: 'Add to an application' }).click();

  const card = panel.getByRole('region', { name: 'Add to an application' });
  await expect(card.getByRole('button', { name: /Application/ })).toContainText(
    'Deck Officer at Island Lines Ltd',
  );
});
