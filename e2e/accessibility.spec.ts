import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { RAIL, ROUTES, type Route } from '../src/app/router';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { putRecord } from './storage';

/*
 * The dashboard against WCAG 2.2 A and AA (SPEC 4.13): axe on every page, empty and with
 * content, and on what opens over them, in light and dark; and the keyboard's walk through every
 * page, where each stop draws a ring in the focus colour that stands out from what's behind it
 * and isn't hidden, and the walk leaves the page at its end, caught nowhere.
 */

const SCHEMES = ['light', 'dark'] as const;
/** Every rule axe has for WCAG 2.2 A and AA, whatever impact it gives them. */
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
const DAY = 86_400_000;
const CALENDARS = 'https://calendar.harbourline.example';

test.use({ grantedSites: [`${CALENDARS}/*`] });

/** A time as an iCal file writes it in UTC: "20261218T140000Z". */
const utc = (at: number) => `${new Date(at).toISOString().slice(0, 19).replace(/[-:]/gu, '')}Z`;
const IN_A_WEEK = Date.now() + 7 * DAY;

/** An interview on the board (Harbourline's) and one that names no application. */
const CALENDAR = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'X-WR-CALNAME:Ama Mensah',
  'BEGIN:VEVENT',
  'UID:deck-officer@harbourline.example',
  'SUMMARY:Deck officer interview, Harbourline',
  `DTSTART:${utc(IN_A_WEEK)}`,
  `DTEND:${utc(IN_A_WEEK + 45 * 60_000)}`,
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:first-call@brightwater.example',
  'SUMMARY:Interview, Brightwater Ports',
  `DTSTART:${utc(IN_A_WEEK + DAY)}`,
  `DTEND:${utc(IN_A_WEEK + DAY + 30 * 60_000)}`,
  'END:VEVENT',
  'END:VCALENDAR',
  '',
].join('\r\n');

const job = (id: string, title: string, company: string) => ({
  id,
  createdAt: 1,
  updatedAt: 1,
  source: 'lever',
  sourceId: `northwind/${id}`,
  title,
  company,
  place: 'Ystad, Sweden',
  listing: `https://jobs.lever.co/northwind/${id}`,
  application: { state: 'unknown' },
  alsoOn: [],
  // New since they last looked, so the rail counts them.
  firstSeenAt: Date.now() - DAY,
});

const application = (id: string, fields: Record<string, unknown>) => ({
  id,
  createdAt: Date.now() - 12 * DAY,
  updatedAt: Date.now() - 9 * DAY,
  address: `https://jobs.lever.co/northwind/${id}/apply`,
  stage: 'applied',
  moves: [],
  by: 'panel',
  documents: [],
  answers: [],
  notes: '',
  steps: [],
  contacts: [],
  ...fields,
});

const STORY = {
  id: 'story-1',
  createdAt: 4,
  updatedAt: 4,
  profileId: null,
  shelf: 'stories',
  label: 'Brought the ferry in on one engine',
  words: 'Two engines went down off the point on the last crossing of the day.',
  where: { kind: 'job', name: 'Harbour Ferries' },
  taps: [],
  facts: [{ id: 'fact-1', text: 'brought 40 people in on one engine', confirmed: true }],
  questionKinds: ['a-time-when', 'lead'],
  people: [],
  exactFigures: false,
  private: false,
  source: 'typed',
  uses: [],
};

/**
 * Something on every page to read: a profile from the resume, two new jobs, three applications
 * (one with the calendar's interview), a story, and a calendar added in Settings.
 */
async function fill(page: Page, context: BrowserContext, extensionId: string) {
  await context.route(`${CALENDARS}/**`, (route) =>
    route.fulfill({ contentType: 'text/calendar; charset=utf-8', body: CALENDAR }),
  );
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await putRecord(page, 'fillfree', 'jobs', job('job-1', 'Fleet Planner', 'Northwind Freight'));
  await putRecord(page, 'fillfree', 'jobs', job('job-2', 'Dock Scheduler', 'Island Lines'));
  for (const record of [
    application('record-1', {
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      jobId: 'job-1',
      stage: 'interviewing',
      sentAt: Date.now() - 9 * DAY,
    }),
    application('record-2', { title: 'Cabin Crew', company: 'Harbour Ferries', stage: 'saved' }),
    application('record-3', { title: 'Deck Officer', company: 'Harbourline' }),
  ]) {
    await putRecord(page, 'fillfree', 'records', record);
  }
  await putRecord(page, 'fillfree', 'bank', STORY);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  const calendars = page.getByRole('region', { name: 'Calendars' });
  await calendars
    .getByRole('textbox', { name: 'Private address' })
    .fill(`${CALENDARS}/ical/ama/private-k3y/basic.ics`);
  await calendars.getByRole('button', { name: 'Add calendar' }).click();
  await expect(calendars.getByRole('status')).toHaveText(/^Added\./u);
}

/** What each page shows once its content is in, so what's read is the page, not it loading. */
const SHOWN: Readonly<Record<Route, (page: Page) => Locator>> = {
  jobs: (page) => page.getByText('Fleet Planner', { exact: true }).first(),
  applications: (page) => page.getByText('Cabin Crew', { exact: true }).first(),
  interviews: (page) => page.getByRole('region', { name: 'Coming up' }),
  profiles: (page) => page.getByText('Alex Rivera').first(),
  stories: (page) => page.getByText(STORY.label).first(),
  documents: (page) => page.getByRole('group', { name: /^Page 1 of \d+$/u }),
  settings: (page) => page.getByText('Ama Mensah').first(),
  report: (page) => page.getByRole('heading', { level: 1 }),
};

/** Opens a page afresh, as its address does, once what it shows has loaded and its fonts too. */
async function open(page: Page, extensionId: string, route: Route, filled: boolean) {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/${route}`);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  if (filled) await expect(SHOWN[route](page)).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

/**
 * What axe finds against WCAG 2.2 A and AA, a line for each place: rule, impact and where. Read
 * once nothing is moving, as even with reduced motion a menu fades in, and its words read halfway
 * through the fade are fainter than the menu's.
 */
async function violations(page: Page): Promise<string[]> {
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().map(async ({ finished }) => finished));
  });
  const { violations: found } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return found.flatMap(({ id, impact, nodes }) =>
    nodes.map(({ target }) => `${id} (${impact ?? 'no impact'}): ${target.join(' ')}`),
  );
}

for (const filled of [false, true]) {
  test(`every page ${filled ? 'with content' : 'empty'} passes axe’s WCAG 2.2 A and AA rules, in light and dark`, async ({
    page,
    context,
    extensionId,
  }) => {
    test.setTimeout(180_000);
    if (filled) await fill(page, context, extensionId);
    for (const colorScheme of SCHEMES) {
      await page.emulateMedia({ colorScheme });
      for (const route of ROUTES) {
        await open(page, extensionId, route, filled);
        expect.soft(await violations(page), `${route}, ${colorScheme}`).toEqual([]);
      }
    }
  });
}

test('what opens over the pages passes axe’s WCAG 2.2 A and AA rules, in light and dark', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await fill(page, context, extensionId);
  for (const colorScheme of SCHEMES) {
    await page.emulateMedia({ colorScheme });
    await open(page, extensionId, 'applications', true);
    await page.getByRole('button', { name: 'Add application' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect.soft(await violations(page), `“Add application”, ${colorScheme}`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    await page.getByRole('button', { name: /^Move: Fleet Planner/u }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    expect.soft(await violations(page), `“Move”, ${colorScheme}`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();

    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/record-1`);
    await page.reload();
    await expect(page.getByRole('article', { name: 'Fleet Planner' })).toBeVisible();
    expect.soft(await violations(page), `an application’s page, ${colorScheme}`).toEqual([]);

    await open(page, extensionId, 'jobs', true);
    await page.getByText('Dock Scheduler', { exact: true }).first().click();
    await expect(page.getByRole('article', { name: 'Dock Scheduler' })).toBeVisible();
    expect.soft(await violations(page), `a job’s detail, ${colorScheme}`).toEqual([]);
  }
});

interface Stop {
  /** What the keyboard is on: its tag, role and name. */
  readonly label: string;
  /** Where the walk has been here before: its first stop, or one after. */
  readonly again: 'first' | 'later' | null;
  /** Whether its Tab drew a ring in the focus colour: on it, a wrapper, a part or beside it. */
  readonly ringed: boolean;
  /** The ring's contrast with what's behind it. */
  readonly contrast: number;
  /** Whether any of it can be seen: not wholly under something else. */
  readonly seen: boolean;
}

/**
 * Where the keyboard is after a Tab, read in the page; null once it has left the page. With
 * `start`, before the first Tab, it notes the rings already drawn instead, as a stop's ring is one
 * its Tab drew. Run in the page, so it's whole in itself.
 */
function readStop(start: boolean): Stop | null {
  const own = window as unknown as { walked?: Element[]; before?: Element[] };
  const probe = document.createElement('span');
  document.body.append(probe);
  const inRgb = (color: string) => {
    probe.style.color = '';
    probe.style.color = color;
    return getComputedStyle(probe).color;
  };
  // A ring is seen only on what's drawn: not on a visually hidden input, held in a 1px box that
  // clips it, whose label or a mark beside it draws the ring instead.
  const drawn = (node: Element) => {
    for (let up: Element | null = node; up !== null; up = up.parentElement) {
      const { width, height } = up.getBoundingClientRect();
      const style = getComputedStyle(up);
      const clips = up === node || style.overflow !== 'visible' || style.clipPath !== 'none';
      if (clips && (width <= 1 || height <= 1)) return false;
    }
    return true;
  };
  /** Every ring in the focus colour drawn on the page. */
  const rings = () =>
    Array.from(document.querySelectorAll('*')).filter((node) => {
      const style = getComputedStyle(node);
      return (
        style.outlineStyle !== 'none' &&
        Number.parseFloat(style.outlineWidth) >= 2 &&
        style.outlineColor === inRgb(style.getPropertyValue('--focus').trim()) &&
        drawn(node)
      );
    });
  try {
    if (start) {
      own.walked = [];
      own.before = rings();
      return null;
    }
    const at = document.activeElement;
    if (!(at instanceof HTMLElement) || at === document.body) return null;
    const name = (at.getAttribute('aria-label') ?? at.textContent).trim().slice(0, 60);
    const role = at.getAttribute('role');
    const label = `${at.tagName.toLowerCase()}${role === null ? '' : `[${role}]`} “${name}”`;
    own.walked ??= [];
    const before = own.walked.indexOf(at);
    if (before >= 0) {
      return {
        label,
        again: before === 0 ? 'first' : 'later',
        ringed: true,
        contrast: 0,
        seen: true,
      };
    }
    own.walked.push(at);
    const already = own.before ?? [];
    const drawnNow = rings().filter((node) => !already.includes(node));
    // Its ring: on it, a wrapper or a part of it where there's one, else the mark beside it.
    const ring =
      drawnNow.find((node) => node === at || node.contains(at) || at.contains(node)) ?? drawnNow[0];

    const channels = (color: string) => {
      const [r = 0, g = 0, b = 0, a = 1] = (color.match(/[\d.]+/gu) ?? []).map(Number);
      return { r, g, b, a };
    };
    let contrast = 0;
    if (ring !== undefined) {
      const style = getComputedStyle(ring);
      // An outline drawn outside the element sits on what's behind the element; one drawn
      // inside, on the element itself.
      const inside = Number.parseFloat(style.outlineOffset) < 0;
      const layers: { r: number; g: number; b: number; a: number }[] = [];
      for (
        let under = inside ? ring : ring.parentElement;
        under !== null;
        under = under.parentElement
      ) {
        const fill = channels(getComputedStyle(under).backgroundColor);
        if (fill.a > 0) layers.push(fill);
        if (fill.a >= 1) break;
      }
      const behind = layers.reduceRight(
        (below, layer) => ({
          r: layer.r * layer.a + below.r * (1 - layer.a),
          g: layer.g * layer.a + below.g * (1 - layer.a),
          b: layer.b * layer.a + below.b * (1 - layer.a),
          a: 1,
        }),
        { r: 255, g: 255, b: 255, a: 1 },
      );
      const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
        const linear = (value: number) => {
          const c = value / 255;
          return c <= 0.040_45 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
      };
      const [light, dark] = [luminance(channels(style.outlineColor)), luminance(behind)].sort(
        (x, y) => y - x,
      );
      contrast = ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
    }

    // Seen where a point inside it is on it, a part of it, or what holds it, not on something
    // over it.
    const box = (ring ?? at).getBoundingClientRect();
    const points = [
      [box.left + box.width / 2, box.top + box.height / 2],
      [box.left + 2, box.top + 2],
      [box.right - 2, box.top + 2],
      [box.left + 2, box.bottom - 2],
      [box.right - 2, box.bottom - 2],
    ] as const;
    const seen = points.some(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return (
        hit !== null &&
        (hit === at || at.contains(hit) || hit.contains(at) || (ring?.contains(hit) ?? false))
      );
    });
    return { label, again: null, ringed: ring !== undefined, contrast, seen };
  } finally {
    probe.remove();
  }
}

/** Tabs through the page from its top until the keyboard leaves it or comes round again. */
async function walk(page: Page): Promise<{ stops: Stop[]; ended: string }> {
  await page.evaluate(readStop, true);
  const stops: Stop[] = [];
  while (stops.length < 300) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(readStop, false);
    if (stop === null) return { stops, ended: 'left the page' };
    if (stop.again === 'first') return { stops, ended: 'came round to its first stop' };
    if (stop.again === 'later') return { stops, ended: `caught, back at ${stop.label}` };
    stops.push(stop);
  }
  return { stops, ended: 'still going after 300 stops' };
}

test('the keyboard reaches every page’s end, each stop ringed where it can be seen, in light and dark', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(240_000);
  await fill(page, context, extensionId);
  for (const colorScheme of SCHEMES) {
    await page.emulateMedia({ colorScheme });
    for (const route of ROUTES) {
      await open(page, extensionId, route, true);
      const { stops, ended } = await walk(page);
      const where = `${route}, ${colorScheme}`;
      expect.soft(ended, where).toMatch(/^(left the page|came round to its first stop)$/u);
      // The skip link and the rail's pages, then at least one of the page's own.
      expect.soft(stops.length, where).toBeGreaterThan(1 + RAIL.length);
      const unringed = stops.filter(({ ringed }) => !ringed).map(({ label }) => label);
      expect.soft(unringed, `${where}: no ring`).toEqual([]);
      const faint = stops
        .filter(({ ringed, contrast }) => ringed && contrast < 3)
        .map(({ label, contrast }) => `${label} ${contrast.toFixed(2)}:1`);
      // WCAG 2.2's 1.4.11: 3:1 for what shows a control's state.
      expect.soft(faint, `${where}: ring under 3:1`).toEqual([]);
      const hidden = stops.filter(({ seen }) => !seen).map(({ label }) => label);
      expect.soft(hidden, `${where}: hidden`).toEqual([]);
    }
  }
});
