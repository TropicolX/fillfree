import { postingAt, type Posting } from '../boards/posting';
import { jobOfTitle } from '../companies/job-named';
import { matchOf } from '../jobs/match';
import type { AppDb } from '../storage/db';
import { EntityRepository, type RepositoryOptions } from '../storage/entity-repository';
import { SettingsRepository } from '../storage/settings';
import { Totals } from '../totals/totals';
import type { Held } from './held';
import {
  ApplicationRecord,
  type Answered,
  Contact,
  MOST_MOVES,
  type RecordAtPage,
  type RecordInput,
  type Stage,
  Step,
  type Why,
} from './record';

/** The lists an application keeps of its own on its page, by what each holds. */
interface Lists {
  steps: Step;
  contacts: Contact;
}
export type List = keyof Lists;

/** What each list's items are read as, so an item added is as it's kept. */
const ITEMS: { [K in List]: { parse: (item: unknown) => Lists[K] } } = {
  steps: Step,
  contacts: Contact,
};

/** An item taken off an application's list, and where it stood, for Undo to give back. */
export interface Taken<K extends List> {
  id: string;
  list: K;
  item: Lists[K];
  index: number;
}

/** The stages that say an application was sent: all but Saved and Withdrawn. */
const SENT: ReadonlySet<Stage> = new Set([
  'applied',
  'screening',
  'interviewing',
  'offer',
  'rejected',
]);

/** Whether an application was sent: a day it went, or a stage that says it did. */
const isSent = ({ sentAt, stage }: ApplicationRecord) => sentAt !== undefined || SENT.has(stage);

/** Whether an application stood at Offer before: moved there, or added or imported at it. */
const atOfferBefore = ({ stage, moves, byHand, imported }: ApplicationRecord) =>
  stage === 'offer' ||
  byHand?.stage === 'offer' ||
  imported?.stage === 'offer' ||
  moves.some(({ to }) => to === 'offer');

/** When an application was sent and by whom, where it was: nothing where it wasn't. */
type Sent = Pick<ApplicationRecord, 'sentAt' | 'sentBy'>;

export const sentOf = ({ sentAt, sentBy }: Sent): Sent => ({
  ...(sentAt === undefined ? {} : { sentAt }),
  ...(sentBy === undefined ? {} : { sentBy }),
});

/** Whether fillfree's agent sent an application, not the person. */
export const sentByAgent = ({ by, sentAt, sentBy }: ApplicationRecord) =>
  sentAt !== undefined && (sentBy ?? by) === 'agent';

/** When an application moved to `to` at `at` was sent, as the board says it. */
function sentOnMove(was: Sent, to: Stage, at: number): Sent {
  // Moved to a stage that says it went, and it hadn't: they sent it then.
  if (was.sentAt === undefined) return SENT.has(to) ? { sentAt: at, sentBy: 'person' } : {};
  // Back to Saved, a day they gave is forgotten; one fillfree saw stays.
  return to === 'saved' && was.sentBy === 'person' ? {} : sentOf(was);
}

/** Whether a record still stands where `moved` left it: its stage, sent day, sender and moves. */
function standsAs(record: ApplicationRecord, moved: ApplicationRecord): boolean {
  const last = record.moves.at(-1);
  const left = moved.moves.at(-1);
  return (
    record.stage === moved.stage &&
    record.sentAt === moved.sentAt &&
    record.sentBy === moved.sentBy &&
    record.moves.length === moved.moves.length &&
    last?.to === left?.to &&
    last?.at === left?.at
  );
}

/** A move on the board: the record as it was, for Undo, and as it is now. */
export interface Moved {
  before: ApplicationRecord;
  after: ApplicationRecord;
}

/** Query parameters that only say how someone came to a page, not which page it is. */
const TRACKING = /^(utm_.*|gh_src|lever-source|lever-origin|ref)$/i;

/**
 * An application's page as the tracker keeps it, so one page is one record however it was
 * reached: its host in lower case (as a URL has it), with no fragment and no
 * tracking parameters, and the rest of its query in order. A parameter that names the job (an
 * embedded form's `token`, `gh_jid`) stays.
 */
export function pageOf(address: string): string {
  const url = new URL(address);
  url.hash = '';
  const kept = [...url.searchParams].filter(([name]) => !TRACKING.test(name));
  kept.sort(([a], [b]) => a.localeCompare(b));
  url.search = new URLSearchParams(kept).toString();
  return url.toString();
}

/**
 * How an application sent by hand was kept: its record, and what it was before. `none`, there
 * was no record, and one was made; `unsent`, it's now sent; `sent`, it was already, and stays as
 * it was.
 */
export interface SentByHand {
  record: ApplicationRecord;
  was: 'none' | 'unsent' | 'sent';
}

/**
 * What a form held at a send, over what was kept: each answer in place of one to the same
 * question, the one kept where it says the same, as it says where its answer came from; the rest
 * after, in the form's order. Each document in place of one of its kind. A form of steps holds
 * only its last at the send, so what it doesn't hold stays.
 */
export function heldOver(kept: Held, held: Held): Held {
  const said = new Map(held.answers.map((each) => [each.question, each]));
  const answers = kept.answers.map((each) => {
    const now = said.get(each.question);
    return now === undefined || now.answer === each.answer ? each : now;
  });
  const asked = new Set(kept.answers.map(({ question }) => question));
  const kinds = new Set(held.documents.map(({ kind }) => kind));
  return {
    answers: [...answers, ...held.answers.filter(({ question }) => !asked.has(question))].slice(
      0,
      300,
    ),
    documents: [...kept.documents.filter(({ kind }) => !kinds.has(kind)), ...held.documents].slice(
      0,
      10,
    ),
  };
}

/** An application added by hand: what they gave, and when they sent it, where they had. */
export interface ByHand {
  title: string;
  company?: string;
  /** The link to its posting, as `pageOf` keeps a page. */
  address?: string;
  stage: Stage;
  sentAt?: number;
}

/** How an add by hand went: the record made, or the one already kept for that job. */
export type AddedByHand = { added: ApplicationRecord } | { already: ApplicationRecord };

/** An application a CSV gave: its parts, and when it was sent, where the file said. */
export interface FromFile extends ByHand {
  notes?: string;
}

/** A job's key on its board, the same at each of its pages; none for a page that isn't a job. */
const jobKey = (page: string): string | undefined => {
  const posting = postingAt(page);
  return posting?.job === undefined
    ? undefined
    : JSON.stringify([posting.board, posting.company ?? null, posting.job, posting.eu ?? null]);
};

/** Whether two addresses are one application's: the same page, or the same job on its board. */
export function sameApplication(one: string, other: string): boolean {
  const [page, another] = [pageOf(one), pageOf(other)];
  const key = jobKey(page);
  return page === another || (key !== undefined && key === jobKey(another));
}

/**
 * What tells a job already kept, as an import reads it once: the pages kept, and each
 * application's title and company as one job's, as listings from two sources are matched.
 */
export interface KeptAlready {
  pages: readonly string[];
  matches: readonly string[];
}

/** An application as it's matched to those kept. */
type Named = Pick<ByHand, 'title' | 'company' | 'address'>;

/** Its title and company as one job's; none where either is missing, as that never matches. */
const matchKey = ({ title, company }: Pick<ByHand, 'title' | 'company'>): string =>
  matchOf({ title, company: company ?? '' });

/**
 * The jobs kept, by page and by job on a board, as `addByHand` matches one, and by title and
 * company for one with no link: one record a job.
 */
class KeptJobs {
  private readonly pages = new Set<string>();
  private readonly jobs = new Set<string>();
  private readonly matches: Set<string>;

  constructor({ pages, matches }: KeptAlready) {
    for (const page of pages) this.keepPage(page);
    this.matches = new Set(matches);
  }

  /** Whether it's a job kept: by its page where it has a link, else by its title and company. */
  has(named: Named): boolean {
    if (named.address !== undefined) {
      const page = pageOf(named.address);
      const key = jobKey(page);
      return this.pages.has(page) || (key !== undefined && this.jobs.has(key));
    }
    const match = matchKey(named);
    return match !== '' && this.matches.has(match);
  }

  keep(named: Named): void {
    if (named.address !== undefined) this.keepPage(pageOf(named.address));
    const match = matchKey(named);
    if (match !== '') this.matches.add(match);
  }

  private keepPage(page: string): void {
    this.pages.add(page);
    const key = jobKey(page);
    if (key !== undefined) this.jobs.add(key);
  }
}

/**
 * Which of these are jobs already kept, or an earlier one's in the list, as `importAll` leaves
 * them out.
 */
export function keptIn(already: KeptAlready, applications: readonly Named[]): boolean[] {
  const kept = new KeptJobs(already);
  return applications.map((named) => {
    if (kept.has(named)) return true;
    kept.keep(named);
    return false;
  });
}

/** The longest a job's title, or its company's name, is kept. */
const LONGEST_NAME = 300;

/** An application's title and company, from its page's title and address, as they're kept. */
export function namedFrom(title: string, address: string): { title: string; company?: string } {
  const named = jobOfTitle(title, address);
  const company = named.company?.slice(0, LONGEST_NAME);
  return {
    title: named.title.slice(0, LONGEST_NAME),
    ...(company === undefined ? {} : { company }),
  };
}

/** Whether two addresses are the same job on one board, whichever of its pages each is. */
const sameJob = (one: Posting, other: Posting | undefined) =>
  other?.board === one.board &&
  other.company === one.company &&
  other.job === one.job &&
  other.eu === one.eu;

/**
 * The tracker's records, one an application, however often it's filled and whichever of its job's
 * pages it's at: its posting, its form, or the page that thanks them (`keptFor`).
 */
export class RecordsRepository extends EntityRepository<ApplicationRecord, RecordInput> {
  private readonly totals: Totals;
  private readonly settings: SettingsRepository;

  constructor(db: AppDb, options?: RepositoryOptions) {
    super(db.records, ApplicationRecord, options);
    this.totals = new Totals(db, options);
    this.settings = new SettingsRepository(db);
  }

  /**
   * Keeps what's known of the application at a page: a new record, or the one already kept for
   * it, with what's known now in place of what was, but the page it was kept at and the job's
   * title and company it has. Where it stands and when it was sent stay as they were unless
   * they're said.
   */
  async keep(input: RecordAtPage): Promise<ApplicationRecord> {
    // A key passed as nothing says nothing: it never puts a kept value back to its default.
    const said = Object.fromEntries(
      Object.entries(input as Record<string, unknown>).filter(([, value]) => value !== undefined),
    ) as RecordAtPage;
    const address = pageOf(said.address);
    const { before, after } = await this.table.db.transaction('rw', this.table, async () => {
      const kept = await this.keptFor(address);
      const after =
        kept === undefined
          ? await this.create({ ...said, address })
          : await this.update(kept.id, (current) => {
              const company = current.company ?? said.company;
              return {
                ...current,
                ...said,
                address: current.address ?? address,
                title: current.title === '' ? said.title : current.title,
                ...(company === undefined ? {} : { company }),
              };
            });
      return { before: kept, after: await this.marked(kept, after) };
    });
    await this.counted(before, after);
    return after;
  }

  /**
   * Keeps an answer filled in with fillfree's side panel in the record of its application (SPEC
   * 4.11: "applications made through the extension are added automatically"): a new record,
   * filled by the panel and named from its page's title (`jobOfTitle`), where none is kept for
   * it; else the one kept, with this answer in place of
   * one to the same question, or after the rest. Nothing else on it changes. Who filled it stays,
   * so an application the agent sent still counts toward its daily cap; one saved before anything
   * was filled is now the panel's.
   */
  keepAnswered(
    { address, title }: { address: string; title: string },
    answered: Answered,
  ): Promise<ApplicationRecord> {
    const page = pageOf(address);
    return this.table.db.transaction('rw', this.table, async () => {
      const kept = await this.keptFor(page);
      if (kept === undefined) {
        return this.create({
          address: page,
          ...namedFrom(title, page),
          by: 'panel',
          answers: [answered],
        });
      }
      return this.update(kept.id, (current) => {
        const same = ({ question }: Answered) => question === answered.question;
        return {
          ...current,
          by: current.by ?? 'panel',
          answers: current.answers.some(same)
            ? current.answers.map((each) => (same(each) ? answered : each))
            : [...current.answers, answered],
        };
      });
    });
  }

  /**
   * How many applications fillfree's agent has sent since a moment: those it saw go, not those
   * the person said they sent, and one deleted since with them. Its daily cap counts these
   * (SPEC 4.9).
   */
  async sentByAgentSince(since: number): Promise<number> {
    const kept = await this.table
      .filter((record) => sentByAgent(record) && (record.sentAt ?? 0) >= since)
      .count();
    const deleted = await this.settings.get('deletedSends');
    return kept + deleted.filter((at) => at >= since).length;
  }

  /**
   * How many applications have gone out, as the day's totals count them (SPEC 2.9): sent by
   * fillfree, moved on from Saved, sent by hand or added as sent, and not imported. The rating
   * ask waits for a few (SPEC 4.16).
   */
  sentCount(): Promise<number> {
    return this.table.filter(({ totalled }) => totalled?.sent === true).count();
  }

  /**
   * The person sent the application at a page themselves ("I sent it"): it stands as applied,
   * from now, sent by them, with the answers it was kept with, as "what you told them" (SPEC
   * 2.4). One already sent stays as it was, and a page with no record keeps none, as fillfree
   * saw nothing of what it told them.
   */
  async sentByThem(address: string): Promise<ApplicationRecord | undefined> {
    const page = pageOf(address);
    const { before, after } = await this.table.db.transaction('rw', this.table, async () => {
      const kept = await this.keptFor(page);
      if (kept === undefined || kept.sentAt !== undefined) return { before: kept, after: kept };
      const after = await this.update(kept.id, (current) => ({
        ...current,
        stage: current.stage === 'saved' ? 'applied' : current.stage,
        sentAt: this.now(),
        sentBy: 'person',
      }));
      return { before: kept, after: await this.marked(kept, after) };
    });
    await this.counted(before, after);
    return after;
  }

  /**
   * The person sent the application at a page themselves, and the page said it went (SPEC 4.11):
   * it stands as applied, from now, sent by them. The record is the one at that page; else the
   * one for the same job on its board, saved at its posting, whose address isn't its form's on
   * Lever, Ashby and Workday; else a new one, named from the page's title (`jobOfTitle`). A stage that says it was
   * sent stays. It keeps what the form held at the send (SPEC 2.4: "what you told them"), over
   * what was kept. One already sent, by fillfree or by them, stays as it was.
   */
  async sentByHand({
    address,
    title,
    documents = [],
    answers = [],
  }: { address: string; title: string } & Partial<Held>): Promise<SentByHand> {
    const page = pageOf(address);
    const done = await this.table.db.transaction('rw', this.table, async () => {
      const kept = await this.keptFor(page);
      const at = this.now();
      if (kept === undefined) {
        const input = { address: page, ...namedFrom(title, page), documents, answers };
        const sent = { stage: 'applied' as const, sentAt: at, sentBy: 'person' as const };
        const record = await this.marked(undefined, await this.createAt({ ...input, ...sent }, at));
        return { sent: { record, was: 'none' as const } };
      }
      if (kept.sentAt !== undefined) {
        return { before: kept, sent: { record: kept, was: 'sent' as const } };
      }
      const record = await this.update(kept.id, (current) => ({
        ...current,
        ...heldOver(current, { documents, answers }),
        stage: SENT.has(current.stage) ? current.stage : 'applied',
        sentAt: at,
        sentBy: 'person',
      }));
      return {
        before: kept,
        sent: { record: await this.marked(kept, record), was: 'unsent' as const },
      };
    });
    await this.counted(done.before, done.sent.record);
    return done.sent;
  }

  /**
   * Adds an application by hand, at the stage they gave, sent by them where they said when. One
   * record a job: where a record is kept for its link's page, or for the same job on its board at
   * another of its pages, nothing is added and that one's given back.
   */
  async addByHand({ title, company, address, stage, sentAt }: ByHand): Promise<AddedByHand> {
    const page = address === undefined ? undefined : pageOf(address);
    const result = await this.table.db.transaction('rw', this.table, async () => {
      if (page !== undefined) {
        const kept = await this.keptFor(page);
        if (kept !== undefined) return { already: kept };
      }
      const added = await this.create({
        title,
        ...(company === undefined ? {} : { company }),
        ...(page === undefined ? {} : { address: page }),
        stage,
        byHand: { stage },
        ...(sentAt === undefined ? {} : { sentAt, sentBy: 'person' as const }),
      });
      return { added: await this.marked(undefined, added) };
    });
    if ('added' in result) await this.counted(undefined, result.added);
    return result;
  }

  /** What tells a job already kept, read once for an import to check its rows against. */
  keptAlready(): Promise<KeptAlready> {
    return this.table.db.transaction('r', this.table, async () => ({
      pages: await this.pages(),
      matches: await this.matches(),
    }));
  }

  /**
   * Adds the applications a CSV gave, all in one go or, where one can't be kept, none of them.
   * One record a job: one that's a job kept, or an earlier one's in the list (`keptIn`), is left
   * out. Each is kept as made now, marked imported at its stage.
   */
  importAll(applications: readonly FromFile[]): Promise<ApplicationRecord[]> {
    return this.table.db.transaction('rw', this.table, async () => {
      const kept = new KeptJobs({ pages: await this.pages(), matches: await this.matches() });
      const at = this.now();
      const records = applications.flatMap((application) => {
        if (kept.has(application)) return [];
        kept.keep(application);
        const { address, sentAt, notes, ...given } = application;
        const page = address === undefined ? undefined : pageOf(address);
        return [
          ApplicationRecord.parse({
            ...given,
            ...(page === undefined ? {} : { address: page }),
            ...(sentAt === undefined ? {} : { sentAt, sentBy: 'person' }),
            ...(notes === undefined ? {} : { notes }),
            imported: { stage: given.stage },
            id: this.newId(),
            createdAt: at,
            updatedAt: at,
          }),
        ];
      });
      await this.table.bulkAdd(records);
      return records;
    });
  }

  /** Takes off the applications an import added, all in one go. */
  deleteAll(ids: readonly string[]): Promise<void> {
    return this.table.bulkDelete([...ids]);
  }

  /**
   * Marks on an application, in its change's own transaction, what the day's totals have of it
   * now (SPEC 2.9): sent, where it wasn't; and an offer, the first time it's at Offer. A mark
   * stays through a move back and an Undo, so each is counted once.
   */
  private async marked(
    before: ApplicationRecord | undefined,
    after: ApplicationRecord,
  ): Promise<ApplicationRecord> {
    const sent = (before === undefined || !isSent(before)) && isSent(after);
    const offer = after.stage === 'offer' && (before === undefined || !atOfferBefore(before));
    if (!sent && !offer) return after;
    const totalled = {
      ...after.totalled,
      ...(sent && { sent: true as const }),
      ...(offer && { offer: true as const }),
    };
    await this.table.update(after.id, { totalled });
    return { ...after, totalled };
  }

  /** Counts in the day's totals what a change marked on an application, once it's kept. */
  private async counted(
    before: ApplicationRecord | undefined,
    after: ApplicationRecord | undefined,
  ) {
    if (after?.totalled?.sent === true && before?.totalled?.sent !== true) {
      await this.totals.count('applications sent');
    }
    if (after?.totalled?.offer === true && before?.totalled?.offer !== true) {
      await this.totals.count('offers');
    }
  }

  /** Each application's title and company as one job's, where it has both. */
  private async matches(): Promise<string[]> {
    const matches: string[] = [];
    await this.table.each((record) => {
      const match = matchKey(record);
      if (match !== '') matches.push(match);
    });
    return matches;
  }

  /** Every page an application is kept for, from the index on them. */
  private async pages(): Promise<string[]> {
    const pages = await this.table.orderBy('address').uniqueKeys();
    return pages.filter((page) => typeof page === 'string');
  }

  /**
   * The application kept for a page (`pageOf`): the one kept at it, else the one for the same job
   * at another of its pages on its board. One job is one application, so a job saved at its
   * posting is the one its form fills, and the page that thanks them for it makes no second.
   */
  private async keptFor(page: string): Promise<ApplicationRecord | undefined> {
    return (
      (await this.table.where('address').equals(page).first()) ?? (await this.forPostingAt(page))
    );
  }

  /**
   * The application kept for the job a board's page is, at another of its pages: one not sent
   * first, then the one changed last. None for a page that isn't a job on a board.
   */
  private async forPostingAt(page: string): Promise<ApplicationRecord | undefined> {
    const posting = postingAt(page);
    if (posting?.job === undefined) return undefined;
    const found = await this.table
      .filter(({ address }) => address !== undefined && sameJob(posting, postingAt(address)))
      .toArray();
    found.sort(
      (one, other) =>
        Number(one.sentAt !== undefined) - Number(other.sentAt !== undefined) ||
        other.updatedAt - one.updatedAt,
    );
    return found[0];
  }

  /**
   * Moves an application to a stage on the board, keeping the move with its day. One moved to a
   * stage that says it was sent, and not sent yet, was sent then, by them; one moved back to
   * Saved forgets a day they gave, never one fillfree saw. None where there's no record, and
   * nothing changes where it's at that stage already.
   */
  async move(id: string, to: Stage): Promise<Moved | undefined> {
    const moved = await this.table.db.transaction('rw', this.table, async () => {
      const before = await this.get(id);
      if (before === undefined) return undefined;
      if (before.stage === to) return { before, after: before };
      const at = this.now();
      const after = await this.update(id, (current) => {
        const { sentAt: _sentAt, sentBy: _sentBy, ...rest } = current;
        return {
          ...rest,
          ...sentOnMove(current, to, at),
          stage: to,
          moves: [...current.moves, { to, at }].slice(-MOST_MOVES),
        };
      });
      return { before, after: await this.marked(before, after) };
    });
    if (moved !== undefined) await this.counted(moved.before, moved.after);
    return moved;
  }

  /**
   * Puts an application back where it stood before a move, as Undo does: its stage, when it was
   * sent and by whom, and its moves, as they were. What else changed since stays. False, with
   * nothing changed, where there's no record, or it no longer stands as the move left it: sent by
   * fillfree since, say, or moved again in another tab, which Undo mustn't take back.
   */
  putBack({ before, after }: Moved): Promise<boolean> {
    return this.table.db.transaction('rw', this.table, async () => {
      const now = await this.get(before.id);
      if (now === undefined || !standsAs(now, after)) return false;
      await this.update(before.id, (current) => {
        const { sentAt: _sentAt, sentBy: _sentBy, ...rest } = current;
        return {
          ...rest,
          ...sentOf(before),
          stage: before.stage,
          moves: before.moves,
        };
      });
      return true;
    });
  }

  /**
   * Keeps what the person wrote about an application, and nothing else on it changes, so what the
   * agent writes to it meanwhile stays. False where there's no record.
   */
  note(id: string, notes: string): Promise<boolean> {
    return this.change(id, (current) => ({ ...current, notes }));
  }

  /**
   * Keeps what drew them to the job (`Why`), or with none, takes it off, so they're asked at the
   * question. Nothing else on it changes. False where there's no record.
   */
  why(id: string, why: Why | undefined): Promise<boolean> {
    return this.change(id, ({ why: _was, ...current }) =>
      why === undefined ? current : { ...current, why },
    );
  }

  /** Adds an item to the end of one of an application's lists, with its own id. */
  async add<K extends List>(
    id: string,
    list: K,
    item: Omit<Lists[K], 'id'>,
  ): Promise<Lists[K] | undefined> {
    // Read as the record will keep it, trimmed and with nothing it doesn't keep, so what this gives
    // back is what's kept.
    const added = ITEMS[list].parse({ ...item, id: this.newId() });
    return (await this.changeList(id, list, (items) => [...items, added])) ? added : undefined;
  }

  /**
   * Puts an item in place of the one with its id on an application's list. False where either is
   * gone.
   */
  replace<K extends List>(id: string, list: K, item: Lists[K]): Promise<boolean> {
    return this.changeList(id, list, (items) =>
      items.some((each) => each.id === item.id)
        ? items.map((each) => (each.id === item.id ? item : each))
        : undefined,
    );
  }

  /**
   * Takes an item off an application's list, saying where it stood, for Undo. None where it's
   * gone.
   */
  async take<K extends List>(id: string, list: K, itemId: string): Promise<Taken<K> | undefined> {
    let taken: Taken<K> | undefined;
    await this.changeList(id, list, (items) => {
      const index = items.findIndex((each) => each.id === itemId);
      const item = items[index];
      if (item === undefined) return undefined;
      taken = { id, list, item, index };
      return items.filter((each) => each.id !== itemId);
    });
    return taken;
  }

  /**
   * Gives an item taken off a list back where it stood, as Undo does, or last where the list is
   * shorter now. False where the record is gone, or the list has it again.
   */
  giveBack<K extends List>({ id, list, item, index }: Taken<K>): Promise<boolean> {
    return this.changeList(id, list, (items) =>
      items.some((each) => each.id === item.id)
        ? undefined
        : [...items.slice(0, index), item, ...items.slice(index)],
    );
  }

  /** Changes one of an application's lists, and nothing else on it. False where nothing changed. */
  private changeList<K extends List>(
    id: string,
    list: K,
    change: (items: readonly Lists[K][]) => Lists[K][] | undefined,
  ): Promise<boolean> {
    return this.change(id, (current) => {
      const next = change(current[list] as Lists[K][]);
      return next === undefined ? undefined : { ...current, [list]: next };
    });
  }

  /**
   * Changes an application's record as `change` says. False where there's none, or where it says
   * nothing.
   */
  private change(
    id: string,
    change: (current: ApplicationRecord) => ApplicationRecord | undefined,
  ): Promise<boolean> {
    return this.table.db.transaction('rw', this.table, async () => {
      const current = await this.get(id);
      const next = current === undefined ? undefined : change(current);
      if (next === undefined) return false;
      await this.update(id, () => next);
      return true;
    });
  }

  /** The record of an application for a job, where one is linked to it. */
  forJob(jobId: string): Promise<ApplicationRecord | undefined> {
    return this.table.filter((record) => record.jobId === jobId).first();
  }

  /** The record of the application at a page, however the page was reached, if there is one. */
  at(address: string): Promise<ApplicationRecord | undefined> {
    return this.keptFor(pageOf(address));
  }
}
