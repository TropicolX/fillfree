import type { AppDb } from '../storage/db';
import { EntityRepository, type RepositoryOptions } from '../storage/entity-repository';
import { ApplicationRecord, type Answered, type RecordInput } from './record';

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

/** The tracker's records, one an application's page, however often it's filled. */
export class RecordsRepository extends EntityRepository<ApplicationRecord, RecordInput> {
  constructor(db: AppDb, options?: RepositoryOptions) {
    super(db.records, ApplicationRecord, options);
  }

  /**
   * Keeps what's known of the application at a page: a new record, or the one already kept for
   * that page, with what's known now in place of what was. Where it stands and when it was sent
   * stay as they were unless they're said.
   */
  keep(input: RecordInput): Promise<ApplicationRecord> {
    // A key passed as nothing says nothing: it never puts a kept value back to its default.
    const said = Object.fromEntries(
      Object.entries(input as Record<string, unknown>).filter(([, value]) => value !== undefined),
    ) as RecordInput;
    const address = pageOf(said.address);
    return this.table.db.transaction('rw', this.table, async () => {
      const kept = await this.table.where('address').equals(address).first();
      return kept === undefined
        ? this.create({ ...said, address })
        : this.update(kept.id, (current) => ({ ...current, ...said, address }));
    });
  }

  /**
   * Keeps an answer filled in with fillfree's side panel in the record of its application (SPEC
   * 4.11: "applications made through the extension are added automatically"): a new record,
   * filled by the panel, where its page has none; else the one kept, with this answer in place of
   * one to the same question, or after the rest. Nothing else on it changes. Who filled it stays,
   * so an application the agent sent still counts toward its daily cap.
   */
  keepAnswered(
    { address, title }: { address: string; title: string },
    answered: Answered,
  ): Promise<ApplicationRecord> {
    const page = pageOf(address);
    return this.table.db.transaction('rw', this.table, async () => {
      const kept = await this.table.where('address').equals(page).first();
      if (kept === undefined) {
        return this.create({ address: page, title, by: 'panel', answers: [answered] });
      }
      return this.update(kept.id, (current) => {
        const same = ({ question }: Answered) => question === answered.question;
        return {
          ...current,
          answers: current.answers.some(same)
            ? current.answers.map((each) => (same(each) ? answered : each))
            : [...current.answers, answered],
        };
      });
    });
  }

  /**
   * How many applications fillfree's agent has sent since a moment: those it saw go, not those
   * the person said they sent. Its daily cap counts these (SPEC 4.9).
   */
  sentByAgentSince(since: number): Promise<number> {
    return this.table
      .filter(
        ({ by, sentAt, sentBy }) =>
          sentAt !== undefined && sentAt >= since && (sentBy ?? by) === 'agent',
      )
      .count();
  }

  /**
   * The person sent the application at a page themselves ("I sent it"): it stands as applied,
   * from now, sent by them, with the answers it was kept with, as "what you told them" (SPEC
   * 2.4). One already sent stays as it was, and a page with no record keeps none, as fillfree
   * saw nothing of what it told them.
   */
  sentByThem(address: string): Promise<ApplicationRecord | undefined> {
    const page = pageOf(address);
    return this.table.db.transaction('rw', this.table, async () => {
      const kept = await this.table.where('address').equals(page).first();
      if (kept === undefined || kept.sentAt !== undefined) return kept;
      return this.update(kept.id, (current) => ({
        ...current,
        stage: current.stage === 'saved' ? 'applied' : current.stage,
        sentAt: this.now(),
        sentBy: 'person',
      }));
    });
  }

  /** The record of the application at a page, however the page was reached, if there is one. */
  at(address: string): Promise<ApplicationRecord | undefined> {
    return this.table.where('address').equals(pageOf(address)).first();
  }
}
