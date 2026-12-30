import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { pressInRow, seen } from '../../ui/components/row-ways.fixture';
import type { Connection } from '../../ai/connection';
import { expectReportIt } from '../../errors/report-it.fixture';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { REQUIRED_HOSTS } from '../../permissions/hosts';
import type { SitesInUse } from '../../permissions/sites-in-use';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { Sites } from './Sites';

/* Settings' "Sites fillfree may use" on its own, over a stand-in for the browser's list. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const CAME_WITH = REQUIRED_HOSTS.map(({ pattern }) => pattern);
const CAREERS = 'https://careers.example.com/*';
const GEMINI = 'https://generativelanguage.googleapis.com/*';
const LINKEDIN = 'https://www.linkedin.com/*';

const GEMINI_KEY: Connection = {
  id: 'gemini-1',
  kind: 'gemini',
  model: 'gemini-2.5-flash',
  capabilities: DEFAULT_CAPABILITIES.gemini,
};

/**
 * The browser's list of sites, as the section sees it: removing and asking change it and say so,
 * as can the browser's own settings (`allow`, `takeAway`). Where `keeps`, it won't give a site
 * back; where `unread`, the list can't be read; `answer` is how the person or the browser answers
 * a request.
 */
function browserSites(
  granted: readonly string[],
  {
    keeps = false,
    unread = false,
    answer = 'yes',
  }: { keeps?: boolean; unread?: boolean; answer?: 'yes' | 'no' | 'fails' } = {},
) {
  const now = new Set(granted);
  const listeners = new Set<() => void>();
  const changed = () => {
    for (const listener of listeners) listener();
  };
  const asked: string[] = [];
  const services: SitesInUse = {
    allowed: () =>
      unread ? Promise.reject(new Error('Permissions unavailable.')) : Promise.resolve([...now]),
    remove: (pattern) => {
      if (keeps) return Promise.reject(new Error('The browser kept it.'));
      now.delete(pattern);
      changed();
      return Promise.resolve();
    },
    request: (pattern) => {
      asked.push(pattern);
      if (answer === 'fails') return Promise.reject(new Error('Another prompt is open.'));
      if (answer === 'no') return Promise.resolve(false);
      now.add(pattern);
      changed();
      return Promise.resolve(true);
    },
    onChange: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return {
    services,
    asked,
    allow: (pattern: string) => {
      now.add(pattern);
      changed();
    },
    takeAway: (pattern: string) => {
      now.delete(pattern);
      changed();
    },
  };
}

function show(sites: SitesInUse, connected: readonly Connection[] = []) {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(Sites, {
        sites,
        connections: { list: () => Promise.resolve([...connected]) },
      }),
    );
  });
}

const allowed = () => page.getByRole('list', { name: 'Sites you allowed' }).getByRole('listitem');
const cameWith = () => page.getByRole('list', { name: 'Sites it came with' }).getByRole('listitem');

describe('settings’ “Sites fillfree may use”', () => {
  it('shows a site’s “Remove” only while the pointer is on its row', async () => {
    show(browserSites([...CAME_WITH, CAREERS]).services);
    const remove = page.getByRole('button', { name: 'Remove careers.example.com' });
    await expect.element(allowed()).toHaveLength(1);

    await userEvent.hover(page.getByRole('heading', { name: 'Sites you allowed' }));
    await expect.poll(() => seen(remove.element())).toBe(0);
    await userEvent.hover(allowed().first());
    await expect.poll(() => seen(remove.element())).toBe(1);
  });

  it('lists the sites the person allowed, with the AI that uses one, and removes one at its press', async () => {
    const browser = browserSites([...CAME_WITH, GEMINI, CAREERS]);
    show(browser.services, [GEMINI_KEY]);

    await expect.element(allowed()).toHaveLength(2);
    await expect.element(allowed().first()).toHaveTextContent('careers.example.comRemove');
    await expect
      .element(allowed().last())
      .toHaveTextContent('generativelanguage.googleapis.comFor your Gemini keyRemove');
    // There before it has anything to say, as a screen reader says only what changes in it.
    const status = page.getByRole('status');
    await expect.element(status).toBeEmptyDOMElement();

    await pressInRow(page.getByRole('button', { name: 'Remove careers.example.com' }));

    await expect.element(allowed()).toHaveLength(1);
    await expect
      .element(status)
      .toHaveTextContent('Removed careers.example.com. fillfree asks before it uses it again.');
    await expect.element(page.getByRole('heading', { name: 'Sites you allowed' })).toHaveFocus();
  });

  it('says what every site is for where they allowed that, and what goes with it', async () => {
    show(browserSites([...CAME_WITH, 'https://*/*']).services);

    await expect
      .element(allowed().first())
      .toHaveTextContent(
        'Every websiteTo show a job’s posting from its employer’s own site. fillfree still asks before it fills in a form on a new one.Remove',
      );
    await pressInRow(page.getByRole('button', { name: 'Remove every website' }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(
        'Removed every website. fillfree asks before it shows a posting from an employer’s own site again.',
      );
  });

  it('says no such thing of every site without https, which no posting is read by', async () => {
    show(browserSites([...CAME_WITH, 'http://*/*']).services);

    await expect.element(allowed().first()).toHaveTextContent('Every website without httpsRemove');
    await pressInRow(page.getByRole('button', { name: 'Remove every website without https' }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(
        'Removed every website without https. fillfree asks before it uses it again.',
      );
  });

  it('says there are none yet where the person hasn’t allowed a site', async () => {
    show(browserSites(CAME_WITH).services);

    await expect
      .element(
        page.getByText(
          'None yet. When an application is on a site that isn’t listed here, fillfree asks you there.',
        ),
      )
      .toBeVisible();
    await expect
      .element(page.getByRole('list', { name: 'Sites you allowed' }))
      .not.toBeInTheDocument();
  });

  it('shows the sites it came with at a press, each with what it’s for, and hides them again', async () => {
    show(browserSites(CAME_WITH).services);

    const toggle = page.getByRole('button', { name: `Show all ${String(CAME_WITH.length)}` });
    await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);

    await expect.element(cameWith()).toHaveLength(CAME_WITH.length);
    await expect
      .element(cameWith().first())
      .toHaveTextContent('boards-api.greenhouse.ioGreenhouse job boards, for the feed');
    await expect
      .element(cameWith().nth(CAME_WITH.indexOf('https://*.myworkdayjobs.com/*')))
      .toHaveTextContent('myworkdayjobs.comApplying on Workday');
    await expect
      .element(page.getByRole('button', { name: /^Allow again: / }))
      .not.toBeInTheDocument();

    await userEvent.click(page.getByRole('button', { name: 'Hide them' }));
    await expect
      .element(page.getByRole('list', { name: 'Sites it came with' }))
      .not.toBeInTheDocument();
  });

  it('lists any of those turned off in the browser, and asks for one again at its press', async () => {
    const browser = browserSites(CAME_WITH.filter((pattern) => pattern !== LINKEDIN));
    show(browser.services);
    const off = () =>
      page
        .getByRole('list', { name: 'Turned off in your browser’s settings:' })
        .getByRole('listitem');

    await expect.element(off()).toHaveLength(1);
    await expect
      .element(off().first())
      .toHaveTextContent(
        'www.linkedin.comEasy Apply, Ask AI and saving a job or person, each when you start itAllow again',
      );
    await userEvent.click(page.getByRole('button', { name: /^Show all/ }));
    await expect
      .element(cameWith().last())
      .toHaveTextContent(
        'www.linkedin.comEasy Apply, Ask AI and saving a job or person, each when you start it. Turned off in your browser’s settings',
      );

    await userEvent.click(page.getByRole('button', { name: 'Allow again: www.linkedin.com' }));

    expect(browser.asked).toEqual([LINKEDIN]);
    await expect
      .element(page.getByRole('list', { name: 'Turned off in your browser’s settings:' }))
      .not.toBeInTheDocument();
    await expect
      .element(cameWith().last())
      .toHaveTextContent(
        'www.linkedin.comEasy Apply, Ask AI and saving a job or person, each when you start it',
      );
  });

  it('says so where the person turns the request down, or the browser can’t ask', async () => {
    const off = CAME_WITH.filter((pattern) => pattern !== LINKEDIN);
    show(browserSites(off, { answer: 'no' }).services);
    await userEvent.click(page.getByRole('button', { name: 'Allow again: www.linkedin.com' }));
    await expect
      .element(page.getByRole('status').last())
      .toHaveTextContent('www.linkedin.com is still turned off.');

    root?.unmount();
    document.body.replaceChildren();
    show(browserSites(off, { answer: 'fails' }).services);
    await userEvent.click(page.getByRole('button', { name: 'Allow again: www.linkedin.com' }));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'fillfree couldn’t ask your browser for www.linkedin.com. Try again, or allow it in your browser’s settings.',
      );
    await expectReportIt('E503', 'settings');
  });

  it('follows the browser’s list as it changes in the browser’s own settings', async () => {
    const browser = browserSites(CAME_WITH);
    show(browser.services);
    await expect.element(page.getByText(/^None yet\./)).toBeVisible();

    browser.allow(CAREERS);
    await expect.element(allowed()).toHaveLength(1);

    browser.takeAway(CAREERS);
    await expect.element(page.getByText(/^None yet\./)).toBeVisible();
  });

  it('says so where the browser kept a site, which stays listed', async () => {
    show(browserSites([...CAME_WITH, CAREERS], { keeps: true }).services);

    await pressInRow(page.getByRole('button', { name: 'Remove careers.example.com' }));

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'fillfree couldn’t remove careers.example.com. Try again, or remove it in your browser’s settings.',
      );
    await expectReportIt('E502', 'settings');
    await expect.element(allowed()).toHaveLength(1);
  });

  it('says so where the list couldn’t be read', async () => {
    show(browserSites(CAME_WITH, { unread: true }).services);

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'fillfree couldn’t read which sites it may use. Reload the page to try again.',
      );
    await expectReportIt('E504', 'settings');
    await expect.element(page.getByRole('button', { name: /^Show all/ })).not.toBeInTheDocument();
  });
});
