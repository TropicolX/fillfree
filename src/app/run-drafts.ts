import type { Drafted, OpenAsked } from '../agent/driver';
import type { BankEntry } from '../bank/entry';
import type { Profile } from '../profiles/profile';
import { trackOf } from '../questions/best-fit';
import type { QuestionKind } from '../questions/kind-names';
import { kindFromWording } from '../questions/kinds';
import type { Asking } from '../questions/missing';
import type { Checked } from '../writing/checked';
import { examplesFor, fromOpenEntries, type DraftChange } from '../writing/draft-change';
import { knownOf } from '../writing/known';
import { voiceFor, voiceLines, type Polish, type VoiceChoice } from '../writing/voice';
import type { Answering, Told } from '../writing/write';
import { entriesFor, storiesOf, storyEach } from './panel/drafts';

/*
 * A queued run's drafts (SPEC 4.14, "Ask only what's missing"): an open question on its page that
 * the person's stories and notes cover is written from the entry that fits it best, on their AI,
 * with the side panel's request and checks (`writeAnswer`), for code to fill before the model's
 * turn on the page, naming the entry for the bank to note the application on. One version, never
 * two, as there's no card to pick on; no story twice in one application; and each question asked
 * of their AI once a run, whatever came of it.
 */

/** At most this many entries are written from on a question their AI says one doesn't answer. */
const MOST_TRIED = 2;

/** What a run's drafts are written from, each read afresh as a page asks. */
export interface RunDrafting {
  /** The bank as it is now: one that can't be read sends nothing. */
  entries: () => Promise<readonly BankEntry[]>;
  /** The profile in use: whose entries count, the answer's tense, and what it names. */
  profile: () => Promise<Profile | undefined>;
  /** The job the application is for, where the queue took it from the feed: its why counts. */
  jobId?: string;
  /** How much their words are changed, and what they chose of how they write, in Settings. */
  polish: () => Promise<Polish | undefined>;
  chosen: () => Promise<VoiceChoice | undefined>;
  /** Their changes to drafts under a profile: examples of how they like an answer said. */
  changes: (profileId: string | null) => Promise<readonly DraftChange[]>;
  /**
   * The stories the application's runs wrote from, by question, and keeping one as it's used: so
   * a run carried on never tells one an earlier run told. Left out, only this run's are known.
   */
  stories?: {
    held: () => Promise<readonly { question: string; entryId: string }[]>;
    keep: (used: { question: string; entryId: string }) => Promise<unknown>;
  };
  /** How their answers to a question opened at other applications (`openingsFor`). */
  openings: (question: string, address: string, kind: QuestionKind) => Promise<readonly string[]>;
  /**
   * One answer written on their AI and checked in code (`writeAnswer`): none where it fails or is
   * let go with `signal`.
   */
  write: (answering: Answering, signal?: AbortSignal) => Promise<Checked | undefined>;
}

/** Whether the run is stopped: read afresh, as a stop can come during any request. */
const stoppedBy = (signal: AbortSignal | undefined) => signal?.aborted === true;

const notAnAnswer = (checked: Checked | undefined) =>
  checked?.ok === false && checked.why === 'not an answer to it';

/**
 * The run's drafts: given a page's open questions and its address, the words for each one the
 * bank covers. A draft that breaks a rule the form sets is left out, as nothing on the page would
 * say so: the run answers it as it does one nothing covers. The run's stop (`signal`) lets go of
 * the request under way and asks nothing more.
 */
export function runDrafts(sources: RunDrafting) {
  // Each question asked of their AI this run, by its words, and the story each was written from,
  // with those the application's earlier runs wrote from, read once a run.
  const tried = new Set<string>();
  const stories = new Map<string, string>();
  // What its drafts say, and the entry each came from, for a story on a later page to be told beside.
  const said: { words: string; from: string }[] = [];
  let earlier: Promise<void> | undefined;
  const heldBefore = () => {
    earlier ??= (async () => {
      const held = (await sources.stories?.held().catch(() => undefined)) ?? [];
      for (const { question, entryId } of held) {
        if (!stories.has(question)) stories.set(question, entryId);
      }
    })();
    return earlier;
  };
  return async (
    open: readonly OpenAsked[],
    address: string,
    signal?: AbortSignal,
  ): Promise<Drafted[]> => {
    const asked = open.filter(({ question }) => !tried.has(question));
    if (asked.length === 0) return [];
    await heldBefore();
    const [entries, profile, polish, chosen] = await Promise.all([
      sources.entries().catch(() => undefined),
      sources.profile().catch(() => undefined),
      sources.polish().catch(() => undefined),
      sources.chosen().catch(() => undefined),
    ]);
    if (entries === undefined) return [];
    const asking: Asking = {
      profileId: profile?.id ?? null,
      ...(sources.jobId === undefined ? {} : { jobId: sources.jobId }),
      ...(profile === undefined ? {} : { track: trackOf(profile) }),
    };
    const theirs = fromOpenEntries(
      await sources.changes(asking.profileId).catch(() => []),
      entries,
    );
    const voice = voiceLines(
      voiceFor(
        profile,
        entries,
        theirs.map(({ filled }) => filled),
      ),
      chosen,
    );
    const known = knownOf(profile);
    const each = storyEach(
      asked.map(({ question }) => question),
      entries,
      asking,
      stories,
    );
    const drafted: Drafted[] = [];
    for (const one of asked) {
      if (signal?.aborted === true) break;
      tried.add(one.question);
      const kind = kindFromWording(one.question);
      if (kind === undefined) continue;
      // The story `storyEach` gave this question, or an entry on another shelf, best fit first; then
      // the next, a story only where no other question of the application has it, given or written
      // from, this call's earlier questions' second tries too.
      const mine = each.get(one.question);
      const taken = new Set(
        [...each, ...stories].flatMap(([other, id]) => (other === one.question ? [] : [id])),
      );
      const fit = entriesFor(one.question, entries, asking, kind).filter(
        ({ id, shelf }) => shelf !== 'stories' || id === mine || !taken.has(id),
      );
      const at = fit.findIndex(({ id, shelf }) => shelf !== 'stories' || id === mine);
      const tries = at < 0 ? [] : fit.slice(at, at + MOST_TRIED);
      if (tries.length === 0) continue;
      const openings = await sources.openings(one.question, address, kind).catch(() => []);
      const changes = examplesFor(theirs, one.question, kind);
      const answering = (entry: Told): Answering => ({
        question: one.question,
        entry,
        ...(one.maxLength === undefined ? {} : { maxLength: one.maxLength }),
        ...(one.hint === undefined || one.hint === '' ? {} : { hint: one.hint }),
        ...(polish === undefined ? {} : { polish }),
        ...(voice.length === 0 ? {} : { voice }),
        ...(changes.length === 0 ? {} : { changes }),
        ...(openings.length === 0 ? {} : { openings }),
        ...known,
        shown: {
          stories: storiesOf(entry, fit),
          // As the bank is now: one made private or deleted since isn't shown.
          beside: said.flatMap(({ words, from }) =>
            entries.find(({ id }) => id === from)?.private === false ? [words] : [],
          ),
        },
      });
      for (const entry of tries) {
        const checked = await sources.write(answering(entry), signal).catch(() => undefined);
        if (stoppedBy(signal)) break;
        if (notAnAnswer(checked)) continue;
        // Nor one with a part of the question left for them: a queue has nobody there to add it.
        if (
          checked?.ok === true &&
          checked.broken.length === 0 &&
          (checked.left ?? []).length === 0
        ) {
          drafted.push({ id: one.id, words: checked.words, from: entry.id });
          said.push({ words: checked.words, from: entry.id });
          if (entry.shelf === 'stories') {
            stories.set(one.question, entry.id);
            await sources.stories
              ?.keep({ question: one.question, entryId: entry.id })
              .catch(() => undefined);
          }
        }
        break;
      }
    }
    return drafted;
  };
}
