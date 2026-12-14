import type { AppDb } from '../storage/db';
import {
  EntityRepository,
  RecordNotFoundError,
  type RepositoryOptions,
} from '../storage/entity-repository';
import {
  BankEntry,
  defaultScope,
  type AnswerCategory,
  type BankEntryInput,
  type Shelf,
  type StoryFields,
} from './entry';
import { keptAmong, keptEntryFor, type Kept } from './kept';
import { standingEntry, standingKey, type Standing } from './standing';

/**
 * An entry's standing answer, if it has one. Reads aren't parsed, and answers saved before standing
 * answers existed have no field at all.
 */
const standingOf = (entry: BankEntry): Standing | null =>
  entry.shelf === 'answers' ? (entry.standing ?? null) : null;

/** The answer bank (SPEC 4.14): one store for every resume profile. */
export class BankRepository extends EntityRepository<BankEntry, BankEntryInput> {
  constructor(db: AppDb, options?: RepositoryOptions) {
    super(db.bank, BankEntry, options);
  }

  /** One shelf's entries, most recently changed first. */
  async onShelf(shelf: Shelf): Promise<BankEntry[]> {
    const entries = await this.table.where('shelf').equals(shelf).toArray();
    return entries.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /**
   * Entries offered under `profileId`: its own and every profile's. IndexedDB can't index null, so
   * this filters in memory; people keep tens or hundreds of entries, not more.
   */
  async forProfile(profileId: string): Promise<BankEntry[]> {
    const all = await this.list();
    return all.filter((entry) => entry.profileId === null || entry.profileId === profileId);
  }

  /** The standing answers saved so far (SPEC 4.1, step 5), one per question. */
  async standingAnswers(): Promise<Standing[]> {
    const entries = await this.onShelf('answers');
    return entries.flatMap((entry) => standingOf(entry) ?? []);
  }

  /**
   * Saves where the person can already work (SPEC 4.1, step 5): a work answer for each country they
   * named, in place of every earlier one, those to countries they've since left off included, and
   * of an older kind too. One transaction, so a form never reads half the change. A country listed
   * twice is refused, and nothing changes: which of its two answers is true is the person's to say,
   * and a form must never read either.
   */
  saveWorkRights(
    rows: readonly { country: string; choice: 'yes' | 'later' }[],
  ): Promise<BankEntry[]> {
    return this.table.db.transaction('rw', this.table, async () => {
      if (new Set(rows.map(({ country }) => country)).size < rows.length) {
        throw new Error('A country is listed twice.');
      }
      const earlier = (await this.onShelf('answers')).filter(
        (entry) => entry.shelf === 'answers' && entry.standing?.topic === 'work',
      );
      for (const entry of earlier) await this.delete(entry.id);
      const saved: BankEntry[] = [];
      for (const { country, choice } of rows) {
        saved.push(await this.create(standingEntry({ topic: 'work', country, choice })));
      }
      return saved;
    });
  }

  /**
   * Saves a standing answer, in place of an earlier answer to the same question. The search and the
   * write are one transaction, so two quick saves of one question keep one entry.
   */
  saveStanding(standing: Standing): Promise<BankEntry> {
    return this.table.db.transaction('rw', this.table, async () => {
      const key = standingKey(standing);
      const entries = await this.onShelf('answers');
      const earlier = entries.find((entry) => {
        const saved = standingOf(entry);
        return saved !== null && standingKey(saved) === key;
      });
      const input = standingEntry(standing);
      if (earlier === undefined) return this.create(input);
      const { category, question, words } = input;
      return this.update(earlier.id, (current) =>
        current.shelf === 'answers'
          ? { ...current, category, question, words, taps: [standing.choice], standing }
          : current,
      );
    });
  }

  /** The answers kept from forms, most recently changed first: never a standing one. */
  async keptAnswers(): Promise<Kept[]> {
    return keptAmong(await this.onShelf('answers'));
  }

  /**
   * Keeps an answer the person gave on a form, under the question as the form worded it, in
   * place of an earlier answer to the same words (SPEC 4.2). It's true about the person, so it's
   * offered under every profile. The search and the write are one transaction, so two quick
   * answers to one question keep one entry. Where the words name the company they were for, it's
   * marked as they write it (`company`, SPEC 4.14), and an earlier mark goes with its words.
   */
  keepAnswer({
    company = null,
    ...given
  }: {
    question: string;
    category: AnswerCategory;
    words: string;
    company?: string | null;
  }): Promise<BankEntry> {
    return this.table.db.transaction('rw', this.table, async () => {
      const earlier = keptEntryFor(given.question, await this.onShelf('answers'));
      if (earlier !== undefined) {
        return this.update(earlier.id, (current) =>
          current.shelf === 'answers'
            ? {
                ...current,
                category: given.category,
                words: given.words,
                company,
                source: 'typed',
              }
            : current,
        );
      }
      return this.create({ shelf: 'answers', profileId: null, source: 'typed', company, ...given });
    });
  }

  /**
   * What they want next as a profile is offered it: its own answer, else the one every profile
   * shares; nothing where they haven't said.
   */
  async nextRoleFor(profileId: string): Promise<BankEntry | undefined> {
    const said = (await this.onShelf('why')).filter(
      (entry) =>
        entry.shelf === 'why' &&
        entry.jobId === null &&
        entry.questionKinds.includes('what you want next'),
    );
    return (
      said.find((entry) => entry.profileId === profileId) ??
      said.find((entry) => entry.profileId === null)
    );
  }

  /**
   * Saves what the person wants from their next role (SPEC 4.1, step 7; 4.14's why shelf): one
   * entry a profile, in place of the one they gave before, with the taps it came from. The search
   * and the write are one transaction, so two quick saves keep one entry.
   */
  saveNextRole(answer: {
    profileId: string | null;
    words: string;
    taps: readonly string[];
    source: 'typed' | 'edited-draft';
  }): Promise<BankEntry> {
    return this.table.db.transaction('rw', this.table, async () => {
      const earlier = (await this.onShelf('why')).find(
        (entry) =>
          entry.shelf === 'why' && entry.jobId === null && entry.profileId === answer.profileId,
      );
      const fields = { words: answer.words, taps: [...answer.taps], source: answer.source };
      if (earlier !== undefined) return this.update(earlier.id, fields);
      return this.create({
        shelf: 'why',
        jobId: null,
        profileId: answer.profileId,
        label: 'What I want next',
        questionKinds: ['what you want next'],
        ...fields,
      });
    });
  }

  /**
   * Keeps a story as the story card is told it (SPEC 4.14): a new entry on the stories shelf the
   * first time, offered under every profile as what's true about the person is, then that same
   * entry as each step adds to it, so a card left half way keeps what it was given, once. What
   * else the entry holds, as the applications that used it, stays as it is.
   */
  keepStory(story: StoryFields, id?: string): Promise<BankEntry> {
    if (id === undefined) {
      return this.create({
        shelf: 'stories',
        profileId: defaultScope('stories', null),
        source: 'typed',
        ...story,
      });
    }
    return this.update(id, (current) => ({ ...current, ...story }));
  }

  /** The one tap that offers an entry under every profile. */
  shareWithAll(id: string): Promise<BankEntry> {
    return this.keepFor(id, null);
  }

  /**
   * Offers an entry under one profile alone, or under every profile (null): how "Keep it for
   * every profile" and "Keep it for <name> only" are kept (DESIGN 6, "For every profile").
   */
  keepFor(id: string, profileId: string | null): Promise<BankEntry> {
    return this.update(id, { profileId });
  }

  /**
   * Puts back entries as they were before they were deleted or merged, for "Undo": the same ids,
   * every field, and when each was made and last changed, so each goes back to its place in a
   * list. All of them in one transaction, or none.
   */
  async restore(...entries: BankEntry[]): Promise<void> {
    const parsed = entries.map((entry) => BankEntry.parse(entry));
    await this.table.db.transaction('rw', this.table, () => this.table.bulkPut(parsed));
  }

  /**
   * Merges one entry into another, for the Stories page's "merge": `make` is given both as the bank
   * holds them and returns the one that's kept, and the other is deleted. One transaction, so a
   * list never shows both with the merged one; where either isn't there, or `make` throws, nothing
   * changes. Gives back the two as they were, for "Undo".
   */
  merge(
    keptId: string,
    otherId: string,
    make: (kept: BankEntry, other: BankEntry) => BankEntry,
  ): Promise<[BankEntry, BankEntry]> {
    if (keptId === otherId) return Promise.reject(new Error('An entry can’t merge into itself.'));
    return this.table.db.transaction('rw', this.table, async () => {
      const kept = await this.table.get(keptId);
      const other = await this.table.get(otherId);
      if (!kept) throw new RecordNotFoundError(this.table.name, keptId);
      if (!other) throw new RecordNotFoundError(this.table.name, otherId);
      await this.update(keptId, make(kept, other));
      await this.delete(otherId);
      return [kept, other];
    });
  }

  /** Notes that an application used an entry, once per application. */
  recordUse(id: string, applicationId: string): Promise<BankEntry> {
    return this.update(id, (current) => ({
      ...current,
      uses: current.uses.some((use) => use.applicationId === applicationId)
        ? current.uses
        : [...current.uses, { applicationId, at: this.now() }],
    }));
  }
}
