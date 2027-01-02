import { createElement, Fragment } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Added, Calendars, CalendarShown, Removed } from '../../calendars/calendars';
import { expectReportIt } from '../../errors/report-it.fixture';
import { seen } from '../../ui/components/row-ways.fixture';
import { Toasts } from '../../ui/components/Toast';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { CalendarsSetting } from './Calendars';

/* Settings' "Calendars" on its own, over made-up calendars and a stand-in for the service. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const MINUTE = 60_000;

const calendar = (id: string, shown: string, more: Partial<CalendarShown> = {}): CalendarShown => ({
  id,
  site: 'calendar.google.com',
  shown,
  addedAt: Date.now() - 60 * MINUTE,
  readAt: Date.now() - 5 * MINUTE,
  missing: false,
  allowed: true,
  ...more,
});

const AMA = calendar('ama', 'Ama Mensah · calendar.google.com');
const WORK = calendar('work', 'Harbour Ferries · outlook.office365.com', {
  site: 'outlook.office365.com',
});

const GOOGLE = 'https://calendar.google.com/calendar/ical/kofi%40example.com/private-k3y/basic.ics';

/** The section over these calendars, with a service that answers as said. */
function show(
  kept: readonly CalendarShown[] | Error,
  {
    add = () => Promise.resolve({ already: true }),
    removeFails = false,
    restore = () => Promise.resolve('back'),
    allow = () => Promise.resolve(true),
    opened,
    listing,
  }: Partial<Pick<Calendars, 'add' | 'restore' | 'allow'>> & {
    removeFails?: boolean;
    opened?: boolean;
    /** How the calendars are read, where it isn't at once. */
    listing?: Calendars['list'];
  } = {},
) {
  let list = kept instanceof Error ? [] : [...kept];
  const service: Calendars = {
    list: vi.fn(
      listing ?? (() => (kept instanceof Error ? Promise.reject(kept) : Promise.resolve(list))),
    ),
    add: vi.fn(add),
    remove: vi.fn((id: string) => {
      if (removeFails) return Promise.reject(new Error('IndexedDB closed'));
      const gone = list.find((each) => each.id === id);
      list = list.filter((each) => each.id !== id);
      return Promise.resolve(gone && { calendar: gone, address: GOOGLE });
    }),
    restore: vi.fn(async (removed: Removed) => {
      const restored = await restore(removed);
      if (restored === 'back') {
        list = [...list, { ...removed.calendar, missing: false, allowed: true }];
      }
      return restored;
    }),
    // Allowed, each calendar on the site is read just now.
    allow: vi.fn(async (site: string) => {
      const yes = await allow(site);
      if (yes) {
        list = list.map((each) => {
          if (each.site !== site) return each;
          const { failed: _failed, ...read } = each;
          return { ...read, allowed: true, readAt: Date.now() };
        });
      }
      return yes;
    }),
  };
  const host = document.createElement('div');
  // Below the fold, as it is under Settings' other sections.
  const above = document.createElement('div');
  above.style.height = '3000px';
  document.body.append(above, host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(
        Fragment,
        null,
        createElement(CalendarsSetting, { ...service, ...(opened !== undefined && { opened }) }),
        createElement(Toasts),
      ),
    );
  });
  return service;
}

const rows = () => page.getByRole('list', { name: 'Your calendars' }).getByRole('listitem');
const field = () => page.getByRole('textbox', { name: 'Private address' });
const addButton = () => page.getByRole('button', { name: 'Add calendar' });

describe('settings’ “Calendars”', () => {
  it('lists each calendar with when it was last read, and one from a backup with why it isn’t', async () => {
    const restored = calendar('backup', 'Kofi Asante · calendar.google.com', { missing: true });
    show([AMA, restored]);

    await expect.element(rows()).toHaveLength(2);
    await expect
      .element(rows().first())
      .toHaveTextContent('Ama Mensah · calendar.google.comRead 5 minutes agoRemove');
    await expect
      .element(rows().nth(1))
      .toHaveTextContent(
        'Kofi Asante · calendar.google.comIts address stays on the device it was added on. Remove it, then add it here.Remove',
      );
  });

  it('says why a row’s last read failed, with its code, in place of when it was read', async () => {
    const failed = [
      ['unreached', 'fillfree couldn’t reach it, and tries again every hour.', 'E607'],
      [
        'notCalendar',
        'Its address no longer opens a calendar. Remove it, then add the new one.',
        'E608',
      ],
      [
        'busyOnly',
        'It now shares only when you’re busy. Publish it with titles and locations.',
        'E609',
      ],
    ] as const;
    show(
      failed.map(([problem]) =>
        calendar(problem, `${problem} · calendar.google.com`, { failed: problem }),
      ),
    );

    await expect
      .poll(() =>
        rows()
          .elements()
          .map((row) => row.textContent),
      )
      .toEqual(
        failed.map(
          ([problem, words, code]) =>
            `${problem} · calendar.google.com${words}${code}\u00a0· Report it` + 'Remove',
        ),
      );
    expect(page.getByText(failed[0][1]).element()).toHaveStyle({
      color: getComputedStyle(document.documentElement).getPropertyValue('--error-text').trim(),
    });
  });

  it('asks for a calendar’s site again where its OK was taken back, in the body colour', async () => {
    show([calendar('ama', AMA.shown, { allowed: false, failed: 'refused' }), WORK]);

    await expect
      .element(rows().first())
      .toHaveTextContent(
        'Ama Mensah · calendar.google.comAllow fillfree on calendar.google.com to read it again?AllowRemove',
      );
    await expect
      .element(rows().nth(1))
      .toHaveTextContent('Harbour Ferries · outlook.office365.comRead 5 minutes agoRemove');
    expect(
      page.getByText('Allow fillfree on calendar.google.com to read it again?').element(),
    ).toHaveStyle({
      color: getComputedStyle(document.documentElement).getPropertyValue('--panel-text').trim(),
    });
    await expect
      .element(rows().first().getByRole('button', { name: 'Allow' }))
      .toHaveAccessibleDescription('Allow fillfree on calendar.google.com to read it again?');
  });

  it('keeps “Allow” in sight, and shows “Remove” only while the pointer is on its row', async () => {
    show([calendar('ama', AMA.shown, { allowed: false, failed: 'refused' })]);
    const allow = rows().first().getByRole('button', { name: 'Allow' });
    const remove = rows()
      .first()
      .getByRole('button', { name: `Remove ${AMA.shown}` });
    await expect.element(allow).toBeVisible();

    await userEvent.hover(field());
    await expect.poll(() => seen(remove.element())).toBe(0);
    expect(seen(allow.element())).toBe(1);
    await userEvent.hover(rows().first());
    await expect.poll(() => seen(remove.element())).toBe(1);
  });

  it('keeps “Remove” in sight where the row’s line asks for it', async () => {
    const restored = calendar('backup', 'Kofi Asante · calendar.google.com', { missing: true });
    const reset = calendar('work', WORK.shown, { site: WORK.site, failed: 'notCalendar' });
    show([restored, reset, AMA]);
    await expect.element(rows().nth(2)).toBeVisible();

    await userEvent.hover(field());
    const remove = (name: string) => page.getByRole('button', { name: `Remove ${name}` }).element();
    await expect.poll(() => seen(remove(AMA.shown))).toBe(0);
    expect(seen(remove(restored.shown))).toBe(1);
    expect(seen(remove(reset.shown))).toBe(1);
  });

  it('reads it at “Allow” once the browser says yes, the focus on its “Remove” as “Allow” goes', async () => {
    let yes: (allowed: boolean) => void = () => undefined;
    const service = show([calendar('ama', AMA.shown, { allowed: false, failed: 'refused' })], {
      allow: () =>
        new Promise((given) => {
          yes = given;
        }),
    });

    await rows().first().getByRole('button', { name: 'Allow' }).click();

    expect(service.allow).toHaveBeenCalledWith('calendar.google.com');
    await expect
      .element(rows().first())
      .toHaveTextContent('Ama Mensah · calendar.google.comReading itAllowRemove');
    // A second press while it's under way asks nothing more.
    await rows().first().getByRole('button', { name: 'Allow' }).click();
    expect(service.allow).toHaveBeenCalledTimes(1);
    yes(true);
    await expect
      .element(rows().first())
      .toHaveTextContent('Ama Mensah · calendar.google.comRead just nowRemove');
    await expect.element(page.getByRole('button', { name: `Remove ${AMA.shown}` })).toHaveFocus();
  });

  it('says so where a calendar allowed again couldn’t be kept, “Allow” there to try again', async () => {
    show([calendar('ama', AMA.shown, { allowed: false, failed: 'refused' })], {
      allow: () => Promise.reject(new Error('The disk is full.')),
    });
    const allow = rows().first().getByRole('button', { name: 'Allow' });
    await allow.click();
    await expect
      .element(rows().first().getByRole('status'))
      .toHaveTextContent('That didn’t save. Try again.E109 · Report it');
    await expect.element(allow).toHaveFocus();
  });

  it('says that of the calendar pressed alone, and no longer once the browser has said no', async () => {
    const refused = { allowed: false, failed: 'refused' } as const;
    const allow = vi
      .fn<Calendars['allow']>()
      .mockRejectedValueOnce(new Error('The disk is full.'))
      .mockResolvedValue(false);
    show(
      [
        { ...AMA, ...refused },
        { ...WORK, ...refused },
      ],
      { allow },
    );
    const first = rows().first();
    await first.getByRole('button', { name: 'Allow' }).click();
    await expect.element(first.getByRole('status')).toMatchTextContent(/^That didn’t save\./u);
    await expect.element(rows().nth(1)).not.toMatchTextContent(/didn’t save/u);

    await first.getByRole('button', { name: 'Allow' }).click();
    await expect
      .element(first.getByRole('status'))
      .toMatchTextContent(/^fillfree can’t read it without your OK/u);
  });

  it('says so with its code where the browser says no again, “Allow” there to ask once more', async () => {
    const service = show([calendar('ama', AMA.shown, { allowed: false, failed: 'refused' })], {
      allow: () => Promise.resolve(false),
    });
    const allow = rows().first().getByRole('button', { name: 'Allow' });

    await allow.click();

    await expect
      .element(rows().first().getByRole('status'))
      .toHaveTextContent(
        'fillfree can’t read it without your OK for calendar.google.com.E510 · Report it',
      );
    expect(
      page.getByText('fillfree can’t read it without your OK for calendar.google.com.').element(),
    ).toHaveStyle({
      color: getComputedStyle(document.documentElement).getPropertyValue('--error-text').trim(),
    });
    await expect.element(allow).toHaveFocus();
    await allow.click();
    expect(service.allow).toHaveBeenCalledTimes(2);
  });

  it('says the calendars can’t be read where they can’t once its site is allowed', async () => {
    const taken = calendar('ama', AMA.shown, { allowed: false, failed: 'refused' });
    const listing = vi
      .fn<Calendars['list']>()
      .mockResolvedValueOnce([taken])
      .mockRejectedValue(new Error('IndexedDB closed'));
    show([taken], { listing });

    await rows().first().getByRole('button', { name: 'Allow' }).click();

    await expect.element(page.getByText('fillfree couldn’t read these settings.')).toBeVisible();
  });

  it('says when it was last read where its site was allowed again in the browser’s settings', async () => {
    show([calendar('ama', AMA.shown, { failed: 'refused' })]);

    await expect
      .element(rows().first())
      .toHaveTextContent('Ama Mensah · calendar.google.comRead 5 minutes agoRemove');
  });

  it('shows what the hour’s read made of each row within the minute, leaving out one removed', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const service = show([AMA, WORK]);
      await expect.element(rows()).toHaveLength(2);
      await userEvent.click(page.getByRole('button', { name: `Remove ${WORK.shown}` }));
      await expect.element(rows()).toHaveLength(1);
      // Read before it was removed, and after AMA's hourly read failed.
      vi.mocked(service.list).mockResolvedValue([{ ...AMA, failed: 'unreached' }, WORK]);

      vi.advanceTimersByTime(MINUTE);

      await expect
        .element(rows().first())
        .toHaveTextContent(
          `${AMA.shown}fillfree couldn’t reach it, and tries again every hour.E607 · Report itRemove`,
        );
      expect(rows().elements()).toHaveLength(1);
      vi.mocked(service.list).mockResolvedValue([{ ...AMA, readAt: Date.now() }]);

      vi.advanceTimersByTime(MINUTE);

      await expect.element(rows().first()).toHaveTextContent(`${AMA.shown}Read just nowRemove`);
    } finally {
      vi.useRealTimers();
    }
  });

  it('adds a calendar at the press, reading it first, and keeps the focus in the field', async () => {
    let answer: (added: Added) => void = () => undefined;
    const service = show([], {
      add: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    await expect.element(field()).toBeVisible();
    await expect.element(rows()).not.toBeInTheDocument();

    await userEvent.fill(field(), ` webcal://calendar.google.com/calendar/ical/k/basic.ics `);
    await userEvent.click(addButton());

    await expect.element(page.getByRole('button', { name: 'Reading it' })).toBeDisabled();
    await expect.element(field()).toHaveFocus();
    expect(vi.mocked(service.add).mock.calls[0]?.[0].href).toBe(
      'https://calendar.google.com/calendar/ical/k/basic.ics',
    );
    answer({
      added: calendar('new', 'Kofi Asante · calendar.google.com', { readAt: Date.now() }),
      found: 2,
    });

    await expect.element(rows()).toHaveLength(1);
    await expect
      .element(rows().first())
      .toHaveTextContent('Kofi Asante · calendar.google.comRead just nowRemove');
    await expect.element(rows().first()).toHaveAttribute('data-landed');
    await expect.element(page.getByRole('status')).toHaveTextContent('Added. 2 interviews found.');
    await expect.element(field()).toHaveValue('');
    await expect.element(field()).toHaveFocus();
    await expect.element(addButton()).toBeEnabled();
  });

  it('adds one at Enter too', async () => {
    const service = show([AMA]);

    await userEvent.fill(field(), GOOGLE);
    await userEvent.keyboard('{Enter}');

    expect(service.add).toHaveBeenCalledTimes(1);
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('That calendar is added already.');
    await expect.element(field()).toHaveAccessibleDescription('That calendar is added already.');
  });

  it('asks them to paste the address itself where what’s typed isn’t one, reading nothing', async () => {
    const service = show([]);

    await userEvent.fill(field(), 'calendar.google.com/calendar');
    await userEvent.click(addButton());

    await expect.element(field()).toHaveAttribute('aria-invalid', 'true');
    await expect
      .element(field())
      .toHaveAccessibleDescription('Paste the address itself. It starts with https.');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Paste the address itself. It starts with https.');
    await expect.element(page.getByRole('link', { name: 'Report it' })).not.toBeInTheDocument();
    await expect.element(field()).toHaveFocus();
    expect(service.add).not.toHaveBeenCalled();

    // Typing again clears it.
    await userEvent.type(field(), '/x');
    await expect.element(field()).not.toHaveAttribute('aria-invalid');
  });

  const problems: [Added, string, string][] = [
    [
      { problem: 'refused', site: 'calendar.google.com' },
      'fillfree can’t read it without your OK for calendar.google.com. Add it again and allow it.',
      'E509',
    ],
    [
      { problem: 'unreached', site: 'calendar.google.com' },
      'fillfree couldn’t reach calendar.google.com. Check the address and try again.',
      'E604',
    ],
    [
      { problem: 'notCalendar', site: 'calendar.google.com' },
      'That address isn’t a calendar. Paste the one that ends in .ics.',
      'E605',
    ],
    [
      { problem: 'busyOnly', site: 'calendar.google.com' },
      'That calendar shares only when you’re busy. Publish it with titles and locations, then paste its address.',
      'E606',
    ],
  ];

  for (const [added, words, code] of problems) {
    it(`says ${code} under the field where a calendar wasn’t added, the address left to change`, async () => {
      show([], { add: () => Promise.resolve(added) });

      await userEvent.fill(field(), GOOGLE);
      await userEvent.click(addButton());

      await expect.element(page.getByRole('alert')).toHaveTextContent(words);
      await expect.element(field()).toHaveAccessibleDescription(words);
      await expect.element(field()).toHaveAttribute('aria-invalid', 'true');
      await expectReportIt(code, 'settings');
      await expect.element(field()).toHaveValue(GOOGLE);
      await expect.element(field()).toHaveFocus();
      await expect.element(page.getByText('Added.')).not.toBeInTheDocument();
    });
  }

  it('asks for the same address’s site again at a second press, as its words say to', async () => {
    const answers: Added[] = [{ problem: 'refused', site: 'calendar.google.com' }, { added: AMA }];
    const service = show([], {
      add: () => Promise.resolve(answers.shift() ?? { already: true }),
    });
    await userEvent.fill(field(), GOOGLE);
    await userEvent.click(addButton());
    await expect
      .element(page.getByRole('alert'))
      .toMatchTextContent(/Add it again and allow it\.$/);

    await userEvent.click(addButton());

    await expect.element(page.getByText('Added.')).toBeVisible();
    expect(service.add).toHaveBeenCalledTimes(2);
  });

  it('says it didn’t save where adding one fails', async () => {
    show([], { add: () => Promise.reject(new Error('IndexedDB closed')) });

    await userEvent.fill(field(), GOOGLE);
    await userEvent.click(addButton());

    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expectReportIt('E109', 'settings');
  });

  it('takes the field away at five, until one is removed', async () => {
    const five = ['a', 'b', 'c', 'd', 'e'].map((id) => calendar(id, `Calendar ${id}`));
    show(five);

    await expect.element(page.getByText('Remove one to add another.')).toBeVisible();
    await expect.element(field()).not.toBeInTheDocument();

    await userEvent.click(page.getByRole('button', { name: 'Remove Calendar c' }));
    await expect.element(field()).toBeVisible();
    await expect.element(page.getByText('Remove one to add another.')).not.toBeInTheDocument();
  });

  it('says the fifth is added as the field gives way, the focus on the section’s title', async () => {
    const four = ['a', 'b', 'c', 'd'].map((id) => calendar(id, `Calendar ${id}`));
    show(four, { add: () => Promise.resolve({ added: calendar('e', 'Calendar e') }) });

    await userEvent.fill(field(), GOOGLE);
    await userEvent.click(addButton());

    await expect.element(rows()).toHaveLength(5);
    await expect.element(field()).not.toBeInTheDocument();
    await expect.element(page.getByRole('status')).toHaveTextContent('Added.');
    await expect.element(page.getByRole('heading', { name: 'Calendars' })).toHaveFocus();
  });

  it('removes a calendar, the focus on its title, and “Undo” puts it back with the focus on it', async () => {
    const service = show([AMA, WORK]);

    await userEvent.click(page.getByRole('button', { name: `Remove ${AMA.shown}` }));
    await expect.element(rows()).toHaveLength(1);
    await expect.element(page.getByRole('heading', { name: 'Calendars' })).toHaveFocus();
    await expect.element(page.getByText('Calendar removed.')).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    expect(vi.mocked(service.restore).mock.calls[0]?.[0]).toEqual({
      calendar: AMA,
      address: GOOGLE,
    });
    await expect.element(rows()).toHaveLength(2);
    await expect.element(page.getByRole('button', { name: `Remove ${AMA.shown}` })).toHaveFocus();
    await expect.element(rows().filter({ hasText: AMA.shown })).toHaveAttribute('data-landed');
    await expect.element(rows().filter({ hasText: WORK.shown })).not.toHaveAttribute('data-landed');
  });

  it('says so where “Undo” is refused the calendar’s site, leaving it out', async () => {
    show([AMA], { restore: () => Promise.resolve('refused') });

    await userEvent.click(page.getByRole('button', { name: `Remove ${AMA.shown}` }));
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));

    await expect
      .element(
        page.getByText(
          'fillfree can’t read it without your OK for calendar.google.com. Add it again and allow it. Code E509.',
        ),
      )
      .toBeVisible();
    await expect.element(rows()).not.toBeInTheDocument();
  });

  it('says it stays removed where “Undo” comes once five are added again', async () => {
    show([AMA], { restore: () => Promise.resolve('full') });

    await userEvent.click(page.getByRole('button', { name: `Remove ${AMA.shown}` }));
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));

    await expect
      .element(page.getByText('Five calendars are added already, so it stays removed.'))
      .toBeVisible();
    await expect.element(rows()).not.toBeInTheDocument();
  });

  it('asks them to remove one where another page added the fifth meanwhile', async () => {
    show([AMA], { add: () => Promise.resolve({ full: true }) });

    await userEvent.fill(field(), GOOGLE);
    await userEvent.click(addButton());

    await expect.element(page.getByRole('alert')).toHaveTextContent('Remove one to add another.');
    await expect.element(field()).toHaveAccessibleDescription('Remove one to add another.');
    await expect.element(page.getByRole('link', { name: 'Report it' })).not.toBeInTheDocument();
  });

  it('keeps a calendar and says so where removing it fails', async () => {
    show([AMA], { removeFails: true });

    await userEvent.click(page.getByRole('button', { name: `Remove ${AMA.shown}` }));

    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expect.element(rows()).toHaveLength(1);
  });

  it('is brought into view with its title focused, once its calendars are read, where the page opened for it', async () => {
    let read: (kept: CalendarShown[]) => void = () => undefined;
    const reading = new Promise<CalendarShown[]>((resolve) => {
      read = resolve;
    });
    show([AMA], { opened: true, listing: () => reading });
    const title = page.getByRole('heading', { name: 'Calendars' });
    await expect.element(title).toBeInTheDocument();
    scrollTo(0, 0);
    expect(title.element().getBoundingClientRect().top).toBeGreaterThan(innerHeight);
    expect(document.activeElement).toBe(document.body);
    read([AMA]);

    await expect.element(title).toHaveFocus();
    const top = title.element().getBoundingClientRect().top;
    expect(top >= 0 && top < innerHeight).toBe(true);
  });

  it('leaves the focus and the page where they are where it wasn’t opened for', async () => {
    scrollTo(0, 0);
    show([AMA]);

    await expect.element(rows()).toHaveLength(1);
    expect(document.activeElement).toBe(document.body);
    expect(scrollY).toBe(0);
  });

  it('says so where the calendars can’t be read', async () => {
    show(new Error('IndexedDB closed'));

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read these settings.');
    await expectReportIt('E108', 'settings');
    await expect.element(field()).not.toBeInTheDocument();
  });
});
