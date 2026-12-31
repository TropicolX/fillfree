import type { BrowserContext } from '@playwright/test';

import { type KeptAsLeft, LIST_AS_LEFT } from '../src/job-board/list-as-left';
import { violations } from './accessibility';
import { hostBoard, madeUp } from './board-files';
import { expect, test } from './fixtures';
import { putSetting, settled } from './onboarding-steps';
import { putRecord, readStore } from './storage';

test('the job board’s jobs come to the Jobs page once countries are chosen in Settings', async ({
  context,
  page,
  extensionId,
}) => {
  const files = {
    SE: madeUp(30, 'Ystad, Sweden', { countries: ['SE'] }),
    DE: madeUp(20, 'Kiel, Germany', { countries: ['DE'] }),
    EU: madeUp(5, 'Remote, EU', { regions: ['EU'] }),
  };
  const asked = await hostBoard(context, files);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await expect(page.getByText('Everywhere', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Change countries' }).click();
  expect(asked).toEqual(['index.json']);
  await expect(page.getByRole('combobox', { name: 'Find a country' })).toBeFocused();
  expect(await violations(page)).toEqual([]);
  await page.getByRole('option', { name: /^Everywhere/ }).click();
  await page.getByRole('option', { name: /^Sweden/ }).click();
  await page.getByRole('option', { name: /^Germany/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Sweden and Germany', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Jobs', exact: true }).click();
  // Those open to all of the EU come with theirs.
  await expect(page.getByText('55 jobs', { exact: true })).toBeVisible();
  // They're gone over in a thread of their own.
  const threads = page.workers().map((worker) => new URL(worker.url()).pathname);
  expect(threads).toEqual(['/job-list.js']);
  await page.getByRole('textbox', { name: 'Where', exact: true }).fill('Kiel');
  await expect(page.getByText('20 of 55 jobs')).toBeVisible();

  // Here already, so nothing's asked for again.
  const before = asked.length;
  await page.reload();
  await expect(page.getByText('20 of 55 jobs')).toBeVisible();
  expect(asked).toHaveLength(before);
});

test('a company whose job board is empty is said to be, with nothing asked that says its name', async ({
  context,
  page,
  extensionId,
}) => {
  const asked = await hostBoard(
    context,
    { SE: madeUp(30, 'Ystad, Sweden', { countries: ['SE'] }) },
    { none: ['Kelpline B.V.', 'Pilot & Söner'] },
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await putSetting(page, 'boardPlaces', ['SE']);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await expect(page.getByText('30 jobs', { exact: true })).toBeVisible();
  const role = page.getByRole('textbox', { name: 'Role or company' });
  await role.fill('harbour ferries');
  await expect(page.getByText('3 of 30 jobs')).toBeVisible();

  asked.length = 0;
  await role.fill('kelpline');
  await expect(
    page.getByText('Kelpline B.V. has nothing on its job board right now.'),
  ).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await role.fill('pilot soner');
  await expect(page.getByText('No jobs match this search.')).toBeVisible();
  await role.fill('PILOT & soner');
  await expect(
    page.getByText('Pilot & Söner has nothing on its job board right now.'),
  ).toBeVisible();
  expect(asked).toEqual(['index.json', 'none-0123456789ab.json.gz']);
});

/** Hosts a made-up employer on one job board, by this name there, and gives what the boards are asked. */
async function hostKelpline(context: BrowserContext, name: string): Promise<string[]> {
  const boards: string[] = [];
  const BOARDS =
    /^https:\/\/[^/]*(greenhouse|lever|ashbyhq|workable|recruitee|teamtailor|personio)\./;
  await context.route(BOARDS, async (route) => {
    const address = route.request().url();
    boards.push(address);
    if (!address.includes('ashbyhq') || !address.includes(`/${name}?`)) {
      await route.fulfill({ status: 404 });
      return;
    }
    const jobs = ['Purser', 'Lamplighter'].map((title, at) => ({
      ...{ id: String(at), title, location: 'Ystad, Sweden', isListed: true },
      descriptionHtml: `<p>${title}, at sea.</p>`,
    }));
    await route.fulfill({ json: { jobs } });
  });
  return boards;
}

test('a company fillfree doesn’t know is looked for when asked, and its jobs are listed', async ({
  context,
  page,
  extensionId,
}) => {
  await hostBoard(context, { SE: madeUp(30, 'Ystad, Sweden', { countries: ['SE'] }) });
  const boards = await hostKelpline(context, 'kelpline');
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await putSetting(page, 'boardPlaces', ['SE']);
  await putSetting(page, 'feedEmployers', []);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await expect(page.getByText('30 jobs', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Role or company' }).fill('kelpline');
  await expect(
    page.getByText('If Kelpline is a company, fillfree can look for its jobs.'),
  ).toBeVisible();
  expect(await violations(page)).toEqual([]);
  expect(boards).toEqual([]);

  await page.getByRole('button', { name: 'Look for them' }).click();
  const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(page.getByText('Kelpline added. Its 2 open jobs are in your list.')).toBeVisible();
  await expect(page.getByText('2 of 32 jobs')).toBeVisible();
  expect(boards).toHaveLength(9);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Look for them' })).toBeVisible();
});

test.describe('a company its name alone doesn’t find', () => {
  // The browser's own question can't be answered in a test: it's let look there beforehand.
  test.use({ grantedSites: ['https://*.klp.example/*'] });

  test('is found by the job board its own website leads to', async ({
    context,
    page,
    extensionId,
  }) => {
    await hostBoard(context, { SE: madeUp(30, 'Ystad, Sweden', { countries: ['SE'] }) });
    const boards = await hostKelpline(context, 'klp');
    const read: string[] = [];
    await context.route('https://*.klp.example/**', async (route) => {
      const { hostname, pathname } = new URL(route.request().url());
      read.push(hostname + pathname);
      const to = pathname === '/' ? '/work-with-us' : 'https://jobs.ashbyhq.com/klp';
      await route.fulfill({ contentType: 'text/html', body: `<a href="${to}">Open roles</a>` });
    });
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
    await putSetting(page, 'boardPlaces', ['SE']);
    await putSetting(page, 'feedEmployers', []);
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
    await expect(page.getByText('30 jobs', { exact: true })).toBeVisible();
    await page.getByRole('textbox', { name: 'Role or company' }).fill('kelpline');
    await page.getByRole('button', { name: 'Look for them' }).click();
    const where = page.getByRole('textbox', { name: 'Its website or careers page' });
    await expect(where).toBeFocused();
    expect(await violations(page)).toEqual([]);
    expect(read).toEqual([]);
    boards.length = 0;

    await where.fill('www.klp.example');
    await where.press('Enter');
    const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
    await expect(rows).toHaveCount(2);
    await expect(page.getByText('Kelpline added. Its 2 open jobs are in your list.')).toBeVisible();
    expect(read).toEqual(['www.klp.example/', 'www.klp.example/work-with-us']);
    expect(boards).toHaveLength(1);
  });
});

test('a country named in “Where” has its jobs, whether or not it’s one they look in', async ({
  context,
  page,
  extensionId,
}) => {
  const files = {
    SE: madeUp(3, 'Ystad', { countries: ['SE'] }),
    DE: madeUp(4, 'Kiel', { countries: ['DE'] }),
  };
  await hostBoard(context, files);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await putSetting(page, 'boardPlaces', ['SE']);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await expect(page.getByText('3 jobs', { exact: true })).toBeVisible();
  const where = page.getByRole('textbox', { name: 'Where', exact: true });
  await where.fill('Germany');
  // Each says only its town, and is found by its country all the same.
  await expect(page.getByText('4 of 7 jobs', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sweden', exact: true })).toBeVisible();

  // One that says nothing of where is for Sweden's, and says how many more there are.
  await where.fill('');
  await page.getByRole('textbox', { name: 'Role or company' }).fill('engineer');
  await expect(page.getByText('4 more in other countries.', { exact: true })).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await page.getByRole('button', { name: 'Show them' }).click();
  await expect(page.getByText('7 of 7 jobs', { exact: true }).first()).toBeVisible();
  await expect(where).toHaveValue('All countries');
});

test('the first visit to the Jobs page lists every job, those where they can work first', async ({
  context,
  page,
  extensionId,
}) => {
  // A few, as each row is measured by the scan below.
  const files = {
    SE: madeUp(3, 'Ystad, Sweden', { countries: ['SE'] }),
    DE: madeUp(2, 'Kiel, Germany', { countries: ['DE'] }),
  };
  let up = false;
  const asked = await hostBoard(context, files, {
    until: async (name) => {
      if (name.startsWith('DE')) await expect.poll(() => up, { timeout: 20_000 }).toBe(true);
      return undefined;
    },
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await putSetting(page, 'workIn', ['SE']);
  await page.reload();
  // Settings says which they see, and downloads no job.
  await expect(page.getByText('Everywhere', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change countries' })).toBeEnabled();
  expect(new Set(asked)).toEqual(new Set(['index.json']));

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await expect(page.getByText('3 jobs and counting.')).toBeVisible();
  const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(page.getByText('no jobs yet.')).toHaveCount(0);
  expect(await violations(page)).toEqual([]);
  up = true;
  await expect(page.getByText('5 jobs', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'all countries', exact: true })).toBeVisible();
  await expect(page.getByText('and counting.')).toHaveCount(0);
});

test('the countries are named over the jobs, and changed there', async ({
  context,
  page,
  extensionId,
}) => {
  // A few, as each row is measured by the scans below.
  const files = {
    SE: madeUp(3, 'Ystad, Sweden', { countries: ['SE'] }),
    DE: madeUp(2, 'Kiel, Germany', { countries: ['DE'] }),
  };
  // Germany's can't be had yet, which isn't said to someone who hasn't chosen it.
  let up = false;
  await hostBoard(context, files, {
    until: (name) => Promise.resolve(up || !name.startsWith('DE') ? undefined : 'fails'),
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putSetting(page, 'boardPlaces', ['SE']);
  await page.reload();
  const jobs = page.getByText('3 jobs', { exact: true });
  await expect(jobs).toBeVisible();
  await expect(page.getByText(/^Code E/)).toHaveCount(0);

  // Once they have, the list stays, and says so.
  await page.getByRole('button', { name: 'Sweden', exact: true }).click();
  await page.getByRole('option', { name: /^Germany/ }).click();
  expect(await violations(page)).toEqual([]);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Code E611 · Report it')).toBeVisible();
  await expect(jobs).toBeVisible();
  // Off the rows: one under the mouse shows a link that goes as the page is scrolled to measure it.
  await page.mouse.move(0, 0);
  await settled(page);
  expect(await violations(page)).toEqual([]);

  up = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('5 jobs', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sweden and Germany' })).toBeVisible();
});

test('a job on the New Grad list says it has no posting, and is applied to by the list’s link', async ({
  context,
  page,
  extensionId,
}) => {
  const [first] = madeUp(1, 'Kelpwick, WA', { countries: ['US'] });
  const employer = { board: 'new-grad' as const, name: 'harbour', company: 'Harbour Ferries' };
  const jobs = (first?.jobs ?? []).map(({ asks: _, ...job }) => ({
    ...job,
    job: '4k2',
    title: 'Engineer',
  }));
  await hostBoard(context, { US: [{ employer, jobs }] });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putSetting(page, 'boardPlaces', ['US']);
  await page.reload();
  const apply = page.getByRole('link', { name: 'Apply: Engineer' });
  await expect(apply).toHaveAttribute('href', 'https://go.vansh.nyc/4k2');

  await page.getByRole('link', { name: 'Engineer', exact: true }).click();
  await expect(
    page.getByText(
      'The list it’s on gives only the title, so there’s no fit to work out. The rest is on its page at Harbour Ferries.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'the New Grad list' }).first()).toHaveAttribute(
    'href',
    'https://github.com/vanshb03/New-Grad-2027',
  );
  await page.mouse.move(0, 0);
  await settled(page);
  expect(await violations(page)).toEqual([]);
});

test('a job on its employer’s own site shows its fit, and leads there', async ({
  context,
  page,
  extensionId,
}) => {
  const [first] = madeUp(1, 'Ystad, Sweden', { countries: ['SE'] });
  const site = 'careers.harbour-ferries.example';
  const employer = { board: 'careers' as const, name: site, company: 'Harbour Ferries' };
  const jobs = (first?.jobs ?? []).map((job) => ({ ...job, job: 'jobs/7', title: 'Engineer' }));
  await hostBoard(context, { SE: [{ employer, jobs }] });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putSetting(page, 'boardPlaces', ['SE']);
  await page.reload();
  const apply = page.getByRole('link', { name: 'Apply: Engineer' });
  await expect(apply).toHaveAttribute('href', `https://${site}/jobs/7`);
  await page.getByRole('button', { name: 'Found on' }).click();
  await expect(page.getByRole('option', { name: /^Employers’ own sites/ })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('link', { name: 'Engineer', exact: true }).click();
  await expect(
    page.getByText('The whole posting is on its page at Harbour Ferries.'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Read it there' })).toHaveAttribute(
    'href',
    `https://${site}/jobs/7`,
  );
  await expect(page.getByRole('link', { name: site }).first()).toBeVisible();
  await page.mouse.move(0, 0);
  await settled(page);
  expect(await violations(page)).toEqual([]);
});

test('a job on a system many employers’ sites are on opens with its posting', async ({
  context,
  page,
  extensionId,
}) => {
  const [first] = madeUp(1, 'Ystad, Sweden', { countries: ['SE'] });
  const site = 'harbour-ferries.bamboohr.com';
  const employer = { board: 'careers' as const, name: site, company: 'Harbour Ferries' };
  const jobs = (first?.jobs ?? []).map((job) => ({ ...job, job: 'careers/7', title: 'Engineer' }));
  await hostBoard(context, { SE: [{ employer, jobs }] });
  // Answered with no leave for any other page to read it: only the site's own gets past that.
  await context.route(`https://${site}/**`, async (route) => {
    const description = '<p>We sail every night.</p>';
    await (new URL(route.request().url()).pathname === '/careers/7/detail'
      ? route.fulfill({
          json: { result: { jobOpening: { jobOpeningStatus: 'Open', description } } },
        })
      : route.fulfill({ status: 404, body: '' }));
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putSetting(page, 'boardPlaces', ['SE']);
  await page.reload();
  await page.getByRole('link', { name: 'Engineer', exact: true }).click();
  await expect(page.getByText('We sail every night.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Apply: Engineer' })).toHaveAttribute(
    'href',
    `https://${site}/careers/7`,
  );
  await page.mouse.move(0, 0);
  await settled(page);
  expect(await violations(page)).toEqual([]);
});

test.describe('where the browser lets fillfree into every site', () => {
  test.use({ grantedSites: ['https://*/*'] });

  test('a job on an employer’s own site shows what its page there says, once that’s allowed', async ({
    context,
    page,
    extensionId,
  }) => {
    const [first] = madeUp(1, 'Ystad, Sweden', { countries: ['SE'] });
    const site = 'jobs.harbour-ferries.example';
    const employer = { board: 'careers' as const, name: site, company: 'Harbour Ferries' };
    const jobs = (first?.jobs ?? []).map((job) => ({ ...job, job: 'jobs/7', title: 'Engineer' }));
    await hostBoard(context, { SE: [{ employer, jobs }] });
    const says = '<p>We sail every night, and mend the boats by day.</p>'.repeat(5);
    await context.route(`https://${site}/jobs/7`, (route) =>
      route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><nav>Boats</nav><h1>Engineer</h1>${says}<footer>Kelp</footer>`,
      }),
    );
    // A test can't answer the browser's prompt, so the leave is there and isn't told of until it's
    // asked for.
    await page.addInitScript(() => {
      const real = chrome.permissions.contains.bind(chrome.permissions);
      let allowed = false;
      chrome.permissions.contains = (asked: chrome.permissions.Permissions) =>
        allowed || asked.origins?.[0] !== 'https://*/*' ? real(asked) : Promise.resolve(false);
      const ask = chrome.permissions.request.bind(chrome.permissions);
      chrome.permissions.request = (asked: chrome.permissions.Permissions) => {
        allowed = true;
        return ask(asked);
      };
    });
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
    await putSetting(page, 'boardPlaces', ['SE']);
    await page.reload();
    await page.getByRole('link', { name: 'Engineer', exact: true }).click();
    const showIt = page.getByRole('button', { name: 'Show it here' });
    await expect(showIt).toBeVisible();
    await page.mouse.move(0, 0);
    await settled(page);
    expect(await violations(page)).toEqual([]);
    await showIt.click();
    await expect(page.getByText('We sail every night, and mend the boats by day.')).toHaveCount(5);
    await expect(page.getByText('Kelp', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/The whole posting is on its page/)).toHaveCount(0);
  });
});

test('a job on Himalayas opens with its posting, and is applied to there', async ({
  context,
  page,
  extensionId,
}) => {
  const [first] = madeUp(1, 'Remote', { countries: ['SE'] });
  const employer = { board: 'himalayas' as const, name: 'harbour', company: 'Harbour Ferries' };
  const jobs = (first?.jobs ?? []).map((job) => ({ ...job, job: 'engineer', title: 'Engineer' }));
  await hostBoard(context, { SE: [{ employer, jobs }] });
  // As its API answers: for no other page, which only the site's leave gets past.
  await context.route('https://himalayas.app/jobs/api/**', async (route) => {
    const asked = new URL(route.request().url()).pathname;
    await (asked === '/jobs/api/companies/harbour/jobs/engineer'
      ? route.fulfill({ json: { job: { description: '<p>We sail every night.</p>' } } })
      : route.fulfill({ status: 404, body: '' }));
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putSetting(page, 'boardPlaces', ['SE']);
  await page.reload();
  const listing = 'https://himalayas.app/companies/harbour/jobs/engineer?utm_source=api';
  const apply = page.getByRole('link', { name: 'Apply on Himalayas: Engineer' });
  await expect(apply).toHaveAttribute('href', listing);

  await page.getByRole('link', { name: 'Engineer', exact: true }).click();
  await expect(page.getByText('We sail every night.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Himalayas (job board)' }).first()).toHaveAttribute(
    'href',
    listing,
  );
  await expect(apply.first()).toHaveAttribute('href', listing);
  await page.mouse.move(0, 0);
  await settled(page);
  expect(await violations(page)).toEqual([]);
});

test('a job on Work at a Startup opens with all its page there says, and is applied to there', async ({
  context,
  page,
  extensionId,
}) => {
  const [first] = madeUp(1, 'Ystad, Sweden', { countries: ['SE'] });
  const employer = {
    ...{ board: 'work-at-a-startup' as const, name: 'harbour', company: 'Harbour Ferries' },
  };
  const jobs = (first?.jobs ?? []).map((job) => ({ ...job, job: '4021', title: 'Rope Engineer' }));
  await hostBoard(context, { SE: [{ employer, jobs }] });
  const listing = 'https://www.workatastartup.com/jobs/4021';
  const drawnFrom = {
    job: {
      descriptionHtml: '<h2>What you’ll do</h2><p>Splice every rope aboard.</p>',
      ...{ skills: ['Sonar'], minExperience: '3+ years', sponsorsVisa: 'Will sponsor' },
    },
    company: { description: 'Ferries that sail by night' },
  };
  // A page anyone's browser gets, with what it's drawn from in it.
  const data = JSON.stringify({ props: drawnFrom }).replaceAll('"', '&quot;');
  const body = `<!DOCTYPE html><div id="app" data-page="${data.replaceAll('<', '&lt;')}"></div>`;
  await context.route(listing, (route) =>
    route.fulfill({ body, contentType: 'text/html; charset=utf-8' }),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putSetting(page, 'boardPlaces', ['SE']);
  await page.reload();
  await page.getByRole('link', { name: 'Rope Engineer', exact: true }).click();
  for (const said of [
    ...['Splice every rope aboard.', '3+ years of experience', 'Visa: Will sponsor'],
    'Ferries that sail by night',
  ]) {
    await expect(page.getByText(said)).toBeVisible();
  }
  for (const name of ['Work at a Startup', 'Apply on Work at a Startup: Rope Engineer']) {
    const link = page.getByRole('link', { name, exact: true });
    await expect(link.first()).toHaveAttribute('href', listing);
  }
  await page.mouse.move(0, 0);
  await settled(page);
  expect(await violations(page)).toEqual([]);
});

test('every country’s jobs come with the first one chosen, and none again as that’s changed', async ({
  context,
  page,
  extensionId,
}) => {
  const swedish = madeUp(30, 'Ystad, Sweden', { countries: ['SE'] });
  const files = {
    SE: swedish,
    everywhere: [...swedish, ...madeUp(12, 'Nairobi, Kenya', { countries: ['KE'] })],
  };
  const asked = await hostBoard(context, files);
  // The list names the countries too, so what's under it is read once it's gone.
  const done = async () => {
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('listbox', { name: 'Countries' })).toHaveCount(0);
  };
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await page.getByRole('button', { name: 'Change countries' }).click();
  await page.getByRole('option', { name: /^Everywhere/ }).click();
  await page.getByRole('option', { name: /^Sweden/ }).click();
  await done();
  await expect(page.getByRole('link', { name: 'Jobs and reminders Sweden' })).toBeVisible();
  await expect(page.getByRole('paragraph').filter({ hasText: /^Sweden$/ })).toBeVisible();
  await expect.poll(() => asked).toContain('others-0123456789ab.json.gz');

  asked.length = 0;
  await page.getByRole('button', { name: 'Change countries' }).click();
  await page.getByRole('option', { name: /^Everywhere/ }).click();
  expect(await violations(page)).toEqual([]);
  await done();
  await expect(page.getByText('Everywhere', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Jobs', exact: true }).click();
  await expect(page.getByText('42 jobs', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'all countries' })).toBeVisible();

  // Every country is ticked with it, and one unticked is left out.
  await page.getByRole('button', { name: 'all countries' }).click();
  await expect(page.getByRole('option', { selected: false })).toHaveCount(0);
  await page.getByRole('option', { name: /^Sweden/ }).click();
  await expect(page.getByRole('option', { selected: false })).toHaveText([
    /^Everywhere/,
    /^Sweden/,
  ]);
  await done();
  await expect(page.getByText('12 jobs', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('12 jobs', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'all countries but Sweden' })).toBeVisible();

  // The indexes are asked about again, and no file is.
  expect(asked.filter((name) => name !== 'index.json')).toEqual([]);
});

test('the list is there as the page opens again, before its jobs have been gone over', async ({
  context,
  page,
  extensionId,
}) => {
  await hostBoard(context, { SE: madeUp(30, 'Ystad, Sweden', { countries: ['SE'] }) });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await putSetting(page, 'boardPlaces', ['SE']);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await expect(page.getByText('30 jobs', { exact: true })).toBeVisible();
  const leftNow = () => readStore(page, 'fillfree', 'board', LIST_AS_LEFT);
  await expect.poll(leftNow).toBeDefined();
  // From a page without the list, as that one keeps it more than once and would write over this.
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/set`);
  // With a count of its own, to tell it from the one that takes its place.
  const left = (await leftNow()) as KeptAsLeft;
  const page_ = { ...left.page, found: 29 };
  await putRecord(page, 'fillfree', 'board', {
    ...left,
    page: page_,
    all: { ...left.all, count: 29 },
  });

  // What the head has counted since the page opened.
  await page.addInitScript(() => {
    const counts: string[] = [];
    Object.assign(globalThis, { counts });
    new MutationObserver(() => {
      const said = /^\d+ jobs/.exec(document.querySelector('main p')?.textContent ?? '')?.[0];
      if (said !== undefined && counts.at(-1) !== said) counts.push(said);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await expect(page.getByText('30 jobs', { exact: true })).toBeVisible();
  const counts = await page.evaluate(() => (globalThis as unknown as { counts: string[] }).counts);
  expect(counts).toEqual(['29 jobs', '30 jobs']);
});
