import type { BrowserContext } from '@playwright/test';
import { expect, test } from './fixtures';
import { LINKEDIN, LINKEDIN_PERSON, openStandIn, panelBeside } from './sites';
import { putRecord, readStore } from './storage';

/*
 * Who finding people asks, watched across the browser: on an application's page, only the
 * posting's source and the company's own site, its home page and at most three pages it links to
 * named for people, however many it links to; from the side panel beside someone's LinkedIn page,
 * no one, as the page beside it is read where it is. No search, guess or check of an address
 * goes anywhere.
 */

/** The company's home page's links: six named for people, and more that aren't. */
const LINKS = ['team', 'about', 'people', 'leadership', 'founders', 'who-we-are'];
const OTHERS = ['careers', 'blog', 'news', 'contact', 'pricing', 'press'];

/** Every request the browser makes from now on, from any page or worker, by its address. */
function watch(context: BrowserContext): string[] {
  const asked: string[] = [];
  context.on('request', (request) => asked.push(request.url()));
  return asked;
}

/** The addresses asked that aren't fillfree's own files. */
const outside = (asked: readonly string[]) =>
  asked.filter((address) => !address.startsWith('chrome-extension://'));

test.describe('on an application’s page, with the company’s site allowed', () => {
  test.use({ grantedSites: ['https://*.harbourline.example/*'] });

  test('finding people asks only the posting’s source and the company’s site, four pages of it at most', async ({
    page,
    context,
    extensionId,
  }) => {
    await context.route('https://hacker-news.firebaseio.com/v0/item/4545.json', (route) =>
      route.fulfill({
        json: {
          by: 'esi_o',
          id: 4545,
          type: 'comment',
          text: 'Harbourline | Deck Officer | Accra<p>Questions? Email Ama Mensah at ama@harbourline.example.<p><a href="https:&#x2F;&#x2F;harbourline.example">https:&#x2F;&#x2F;harbourline.example</a>',
        },
      }),
    );
    await context.route('https://harbourline.example/**', (route) =>
      route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: route.request().url().endsWith('/team')
          ? '<!doctype html><main><h2>Our team</h2><h3>Ato Kwarteng</h3><p>Head of Talent</p></main>'
          : `<!doctype html><nav>${[...LINKS, ...OTHERS]
              .map((link) => `<a href="/${link}">${link}</a>`)
              .join('')}</nav><main><h1>Harbourline</h1></main>`,
      }),
    );
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/r1`);
    await putRecord(page, 'fillfree', 'jobs', {
      id: 'job-1',
      createdAt: 1,
      updatedAt: 1,
      source: 'hn-who-is-hiring',
      sourceId: '4545',
      title: 'Deck Officer',
      company: 'Harbourline',
      place: 'Accra, Ghana',
      listing: 'https://news.ycombinator.com/item?id=4545',
      application: { state: 'unknown' },
      alsoOn: [],
    });
    await putRecord(page, 'fillfree', 'records', {
      id: 'r1',
      createdAt: 1,
      updatedAt: 1,
      title: 'Deck Officer',
      jobId: 'job-1',
      company: 'Harbourline',
      stage: 'saved',
      moves: [],
      documents: [],
      answers: [],
      notes: '',
      steps: [],
      contacts: [],
    });
    const asked = watch(context);
    await page.reload();
    const find = page
      .getByRole('article', { name: 'Deck Officer' })
      .getByRole('region', { name: 'Contacts' })
      .getByRole('group', { name: 'Find people' });

    await find.getByRole('button', { name: 'Add Ama Mensah to contacts' }).click();
    await find.getByRole('button', { name: 'Look for people on harbourline.example' }).click();
    await find.getByRole('button', { name: 'Add Ato Kwarteng to contacts' }).click();
    await expect
      .poll(async () => {
        const kept = (await readStore(page, 'fillfree', 'records', 'r1')) as {
          contacts: { name: string; email?: string }[];
        };
        return kept.contacts.map(({ name, email }) => [name, email]);
      })
      .toEqual([
        ['Ama Mensah', 'ama@harbourline.example'],
        ['Ato Kwarteng', undefined],
      ]);

    // The searches are links, opened only when pressed: nothing asks LinkedIn or Google here.
    await expect(find.getByRole('link', { name: /LinkedIn/ }).first()).toBeVisible();
    expect(outside(asked).sort()).toEqual([
      'https://hacker-news.firebaseio.com/v0/item/4545.json',
      'https://harbourline.example/',
      'https://harbourline.example/about',
      'https://harbourline.example/people',
      'https://harbourline.example/team',
    ]);
  });
});

test('adding someone from their LinkedIn page asks no one: the page beside it is read where it is', async ({
  context,
  extensionId,
}) => {
  const { panel, job } = await panelBeside(context, extensionId, LINKEDIN);
  await panel.getByRole('button', { name: 'Save this job' }).click();
  await panel.getByRole('button', { name: 'Skip' }).click();

  // From the profile opening: the panel sees it, offers the press, reads it and adds them.
  const asked = watch(context);
  await openStandIn(job, LINKEDIN_PERSON);
  await panel.getByRole('button', { name: 'Add to an application' }).click();
  const card = panel.getByRole('region', { name: 'Add to an application' });
  await card.getByRole('button', { name: 'Add them' }).click();
  await expect(
    panel.getByRole('region', { name: 'Added to an application' }).getByRole('status'),
  ).toHaveText('Ama Mensah is a contact on Harbour Pilot at Practice Studio.');

  // The one request is the test's own, opening the page.
  expect(outside(asked)).toEqual([LINKEDIN_PERSON.address]);
});
