import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ImportError, type ExportFile } from '../../storage/backup';
import { expectReportIt } from '../../errors/report-it.fixture';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { backupName, dayOf, YourData, type DataServices } from './YourData';

/* Settings' "Your data" on its own, over a stand-in for what fillfree keeps. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const FILE: ExportFile = {
  format: 'fillfree-export',
  version: 1,
  schemaVersion: 4,
  exportedAt: '2026-11-30T09:15:00.000Z',
  tables: { settings: [{ key: 'theme', value: 'dark' }] },
};

/** The section, with what it hands the browser to save kept, and what it was told to restore. */
function show(
  backUp: DataServices['backUp'] = () => Promise.resolve(FILE),
  {
    restore = () => Promise.resolve(),
    restored: news,
    wipe = () => Promise.resolve({ failed: [] }),
    isAiSignedOut = false,
  }: Partial<Pick<DataServices, 'restore' | 'restored' | 'wipe'>> & {
    isAiSignedOut?: boolean;
  } = {},
) {
  const saved: { name: string; text: string }[] = [];
  const restored: ExportFile[] = [];
  const wiped = { times: 0, startedOver: 0 };
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(YourData, {
        backUp,
        isAiSignedOut,
        restore: (backup: ExportFile) => {
          restored.push(backup);
          return restore(backup);
        },
        ...(news === undefined ? {} : { restored: news }),
        wipe: () => {
          wiped.times += 1;
          return wipe();
        },
        startOver: () => {
          wiped.startedOver += 1;
        },
        locale: 'en-GB',
        save: (name: string, text: string) => {
          saved.push({ name, text });
        },
      }),
    );
  });
  return { saved, restored, wiped };
}

/** Chooses a file as "Choose a backup" would hand it over, by its contents. */
async function chooseFile(contents: string, name = 'fillfree-backup-2026-11-30.json') {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) throw new Error('There is no file input.');
  await userEvent.upload(input, new File([contents], name, { type: 'application/json' }));
}

const dialog = () => page.getByRole('dialog', { name: 'Replace everything with this backup?' });
const problem = () => page.getByRole('alert');

const download = () => page.getByRole('button', { name: 'Download a backup' });

const deleting = () => page.getByRole('dialog', { name: 'Delete all your data?' });

/** A token's colour as the page computes it. */
function token(name: string) {
  const probe = document.createElement('i');
  probe.style.color = `var(${name})`;
  document.body.append(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}

describe('settings’ “Your data”', () => {
  it('asks before deleting everything, offering a backup first, and starts again once it’s all gone', async () => {
    const { saved, wiped } = show();

    await page.getByRole('button', { name: 'Delete all my data' }).click();

    await expect.element(deleting()).toBeVisible();
    expect(wiped.times).toBe(0);
    // A backup first, from the question itself: nothing is deleted by it.
    await deleting().getByRole('button', { name: 'Download a backup' }).click();
    await expect.poll(() => saved.map(({ name }) => name)).toEqual([backupName(FILE)]);
    expect(wiped.times).toBe(0);

    await deleting().getByRole('button', { name: 'Delete everything' }).click();

    await expect.poll(() => wiped).toEqual({ times: 1, startedOver: 1 });
  });

  it('marks the presses that delete or replace their data for good in red, and no others', async () => {
    show();
    const colour = (button: ReturnType<typeof page.getByRole>) =>
      getComputedStyle(button.element());
    const red = token('--destructive');
    expect(colour(page.getByRole('button', { name: 'Delete all my data' })).color).toBe(red);
    expect(colour(page.getByRole('button', { name: 'Choose a backup' })).color).not.toBe(red);
    expect(colour(download()).color).not.toBe(red);

    await page.getByRole('button', { name: 'Delete all my data' }).click();
    const yes = deleting().getByRole('button', { name: 'Delete everything' });
    await expect.element(yes).toBeVisible();
    expect(colour(yes).backgroundColor).toBe(red);
    expect(colour(deleting().getByRole('button', { name: 'Download a backup' })).color).not.toBe(
      red,
    );
    await userEvent.click(deleting().getByRole('button', { name: 'Cancel' }));
    await expect.element(deleting()).not.toBeInTheDocument();

    await chooseFile(JSON.stringify(FILE));
    const replace = dialog().getByRole('button', { name: 'Replace everything' });
    await expect.element(replace).toBeVisible();
    expect(colour(replace).backgroundColor).toBe(red);
  });

  it('deletes nothing where the person cancels', async () => {
    const { wiped } = show();
    await page.getByRole('button', { name: 'Delete all my data' }).click();

    await deleting().getByRole('button', { name: 'Cancel' }).click();

    await expect.element(deleting()).not.toBeInTheDocument();
    expect(wiped.times).toBe(0);
  });

  it('names what couldn’t be deleted, offers to try again, and starts again only when asked', async () => {
    let tries = 0;
    const { wiped } = show(undefined, {
      wipe: () => {
        tries += 1;
        return Promise.resolve({ failed: tries === 1 ? ['Your ChatGPT sign-in at OpenAI'] : [] });
      },
    });
    await page.getByRole('button', { name: 'Delete all my data' }).click();
    await deleting().getByRole('button', { name: 'Delete everything' }).click();

    const left = page.getByRole('dialog');
    await expect
      .element(left.getByRole('heading', { name: 'Some of it couldn’t be deleted' }))
      .toBeVisible();
    await expect
      .element(left.getByRole('listitem'))
      .toHaveTextContent('Your ChatGPT sign-in at OpenAI');
    await expectReportIt('E118', 'settings');
    expect(wiped.startedOver).toBe(0);

    await left.getByRole('button', { name: 'Try again' }).click();

    await expect.poll(() => wiped).toEqual({ times: 2, startedOver: 1 });
  });

  it('says what a backup holds, and that keys and sign-ins are never in it', async () => {
    show();
    await expect
      .element(page.getByRole('listitem').first())
      .toMatchTextContent(
        /^A backupYour profile, answers and settings in one file\. Keys and sign-ins are never in it\./,
      );
    await expect.element(download()).toHaveAccessibleDescription('A backup');
  });

  it('“Download a backup” hands the browser everything kept, as one file named for the day', async () => {
    const { saved } = show();
    await userEvent.click(download());

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(
        'Backup made: fillfree-backup-2026-11-30.json, 1 kB. Look for it in your browser’s downloads.',
      );
    expect(saved).toHaveLength(1);
    expect(saved[0]?.name).toBe('fillfree-backup-2026-11-30.json');
    // The file is what storage gave, whole: it reads back as the same backup.
    expect(JSON.parse(saved[0]?.text ?? '')).toEqual(FILE);
  });

  it('says it’s making it while storage is read, and takes one press at a time', async () => {
    const reading = Promise.withResolvers<ExportFile>();
    let asked = 0;
    const { saved } = show(() => {
      asked += 1;
      return reading.promise;
    });
    await userEvent.click(download());
    const making = page.getByRole('button', { name: 'Making it' });
    await expect.element(making).toHaveFocus();
    await making.click({ force: true });
    expect(asked).toBe(1);

    reading.resolve(FILE);
    await expect.element(page.getByRole('status')).toMatchTextContent(/^Backup made/);
    expect(saved).toHaveLength(1);
  });

  it('says so when the backup couldn’t be made, and hands the browser nothing', async () => {
    const { saved } = show(() => Promise.reject(new Error('IndexedDB closed')));
    await userEvent.click(download());

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('fillfree couldn’t make the backup. Try again.');
    await expectReportIt('E402', 'settings');
    expect(saved).toEqual([]);
  });

  it('“Choose a backup” reads the file first and asks, saying when it was made and what stays', async () => {
    const { restored } = show();
    await chooseFile(JSON.stringify(FILE));

    await expect.element(dialog()).toMatchTextContent(/It was made on 30 November 2026\./);
    await expect
      .element(dialog())
      .toMatchTextContent(/Keys and sign-ins aren’t in a backup, so the ones here stay\./);
    // Nothing is replaced until they say so, and "Cancel" leaves everything as it is.
    expect(restored).toEqual([]);
    await userEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    await expect.element(dialog()).not.toBeInTheDocument();
    expect(restored).toEqual([]);
  });

  it('“Replace everything” restores the backup chosen, whole', async () => {
    const restoring = Promise.withResolvers<undefined>();
    const { restored } = show(undefined, { restore: () => restoring.promise });
    await chooseFile(JSON.stringify(FILE));
    await userEvent.click(dialog().getByRole('button', { name: 'Replace everything' }));

    await expect.element(dialog().getByRole('button', { name: 'Restoring' })).toBeVisible();
    expect(restored).toEqual([FILE]);
    // A second press while it's restored restores nothing more.
    await dialog().getByRole('button', { name: 'Restoring' }).click({ force: true });
    expect(restored).toHaveLength(1);
    restoring.resolve(undefined);
  });

  it('says a file isn’t a backup, or is from a newer fillfree, without asking or changing anything', async () => {
    const { restored } = show();
    await chooseFile('holiday packing list', 'notes.json');
    await expect
      .element(problem())
      .toHaveTextContent('That file isn’t a fillfree backup. Nothing changed.');
    expect(dialog().elements()).toHaveLength(0);

    await chooseFile(JSON.stringify({ ...FILE, schemaVersion: 9_999 }));
    await expect
      .element(problem())
      .toHaveTextContent(
        'That backup comes from a newer fillfree, so nothing changed. Update fillfree, then try again.',
      );
    expect(dialog().elements()).toHaveLength(0);
    expect(restored).toEqual([]);
    // Theirs to change, so neither has a code.
    expect(page.getByRole('link', { name: 'Report it' }).all()).toHaveLength(0);
  });

  it('says so under the row when the restore itself is refused, and closes the question', async () => {
    show(undefined, {
      restore: () => Promise.reject(new ImportError('invalid', 'some records are damaged')),
    });
    await chooseFile(JSON.stringify(FILE));
    await userEvent.click(dialog().getByRole('button', { name: 'Replace everything' }));

    await expect.element(dialog()).not.toBeInTheDocument();
    await expect
      .element(problem())
      .toHaveTextContent('That backup couldn’t be read, so nothing changed.');
    await expectReportIt('E401', 'settings');
  });

  it('on the visit after a restore, says which backup it was, with the keyboard on the title', async () => {
    // As the dashboard tells it: news until the person moves on to another page.
    let news: string | undefined = '2026-11-28T10:00:00.000Z';
    const restored = () => news;
    show(undefined, { restored });
    await expect
      .element(page.getByText('Restored the backup', { exact: false }))
      .toHaveTextContent('Restored the backup made on 28 November 2026.');
    expect(document.activeElement?.textContent).toBe('Your data');
    expect(dayOf('2026-11-28T10:00:00.000Z', 'en-US')).toBe('November\u00a028,\u00a02026');

    // Shown again after they've been elsewhere: not said again, and the keyboard is left alone.
    root?.unmount();
    document.body.replaceChildren();
    news = undefined;
    show(undefined, { restored });
    await expect.element(download()).toBeVisible();
    expect(page.getByText('Restored the backup', { exact: false }).elements()).toHaveLength(0);
    expect(document.activeElement).toBe(document.body);
  });

  it('says after it that their AI is signed out, with the way to connect it again', async () => {
    show(undefined, { restored: () => '2026-11-28T10:00:00.000Z', isAiSignedOut: true });
    await expect
      .element(page.getByText('Restored the backup', { exact: false }))
      .toMatchTextContent(
        /2026\. Your AI is signed out, as a backup has no key or sign-in in it\. Connect it again$/,
      );
    await expect
      .element(page.getByRole('link', { name: 'Connect it again' }))
      .toHaveAttribute('href', '#/settings');
    root?.unmount();
    document.body.replaceChildren();
    // Without a restore, Your AI's own part says it.
    show(undefined, { isAiSignedOut: true });
    await expect.element(download()).toBeVisible();
    expect(page.getByText('signed out', { exact: false }).elements()).toHaveLength(0);
  });

  it('names a backup for the day it was made, where the person is', () => {
    // Half an hour before midnight in UTC, and half an hour after: one of them is another day
    // in every time zone but UTC's own, and each is named for the day here.
    for (const exportedAt of ['2027-01-05T23:30:00.000Z', '2027-01-06T00:30:00.000Z']) {
      const here = new Date(exportedAt);
      const day = [here.getFullYear(), here.getMonth() + 1, here.getDate()]
        .map((part) => String(part).padStart(2, '0'))
        .join('-');
      expect(backupName({ exportedAt })).toBe(`fillfree-backup-${day}.json`);
    }
    // A single-digit month and day keep their zeros.
    expect(backupName({ exportedAt: new Date(2027, 2, 4, 12).toISOString() })).toBe(
      'fillfree-backup-2027-03-04.json',
    );
  });
});
