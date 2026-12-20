import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KeptInterviews } from '../../calendars/kept-interviews';
import { JobsRepository } from '../../jobs/jobs-repository';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import { RecordsRepository } from '../../tracker/records-repository';
import { sentInWeek } from '../applications/weekly-goal';
import { sendsFrom } from './finish-week';
import { searchView } from './search-glance';

/*
 * The finish card's week as the side panel reads it from fillfree's records (DESIGN 7, "The
 * finish", its week): the page's application, and "I sent it" moving the week. A made-up board.
 */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const FORM = 'https://jobs.ashbyhq.com/tidewater/7d1c2e/application';
const MONDAY = 1;

describe('the finish card’s sends, read from the records', () => {
  it('reads the page’s application as kept, and once “I sent it” is pressed, as sent, with the week moved', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const records = new RecordsRepository(db);
    const search = searchView(
      records,
      new JobsRepository(db),
      new KeptInterviews(db),
      new SettingsRepository(db),
    );
    const sends = sendsFrom(records, search);
    const here = sends.keptAt(FORM);
    const elsewhere = sends.keptAt('https://jobs.ashbyhq.com/tidewater/9f0a11/application');
    const stops = [here, elsewhere, search].map((view) => view.subscribe(() => undefined));
    const sentNow = () => {
      const read = search.value();
      return typeof read === 'object' ? sentInWeek(read.cards, Date.now(), MONDAY) : undefined;
    };

    await vi.waitFor(() => {
      expect(here.value()).toBe('none');
    });
    // A fill keeps its application, at the form's page.
    await records.keep({ address: FORM, title: 'Deck Officer', by: 'panel' });
    await vi.waitFor(() => {
      expect(here.value()).toBe('kept');
    });
    expect(sentNow()).toBe(0);

    await sends.sentByThem(FORM);
    await vi.waitFor(() => {
      expect(here.value()).toBe('sent');
      expect(sentNow()).toBe(1);
    });
    expect(elsewhere.value()).toBe('none');
    for (const stop of stops) stop();
  });
});
