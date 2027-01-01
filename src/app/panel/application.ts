import { DEFAULT_POLICY } from '../../agent/policy';
import type { Steps, Where } from '../../bank/entry';
import { typedOf } from '../../bank/new-facts';
import { leftoverFor, workedFor } from '../../companies/leftover';
import { wordsFor } from '../../companies/here';
import { trackOf } from '../../questions/best-fit';
import { knownOf } from '../../writing/known';
import { withEntry, type AddedEntry } from '../../engine/in-turn';
import { plan, type Answers, type Step } from '../../engine/plan';
import { runOn } from '../../engine/run';
import { answering, withKnown } from './answering';
import type { Desk } from './desk';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import { companyKey } from '../../jobs/match';
import { noAiAsked } from '../../research/no-ai';
import { siteNamed } from '../../report/report';
import { holding } from './holding';
import { opening } from './opening';
import { offering, type Typed } from './offering';
import { placing } from './places';
import { noteKeptFills } from './kept-fills';
import { matching, type Matched } from './matching';
import { jobOfTitle } from '../../companies/job-named';
import { proposedOf } from './proposed';
import type { Applying, NoAiHere, PanelServices, Seen, ToldHere } from './seen';
import type { NoAiChoice } from '../../companies/no-ai-choice';
import { ticking } from './ticking';
import { searching } from './searching';
import { capturing } from './capturing';
import { cardNow, cardsFor, dealsCards, type KeptOffer } from './cards';
import { drafting } from './drafting';
import { resumableIn } from './drafts';
import { oneTapping } from './one-tap';
import { fromResume } from '../../writing/from-resume';
import { fromTaps } from '../../writing/from-taps';
import { isStillIn, standing } from './standing';
import {
  done,
  filledOf,
  filledRun,
  startOf,
  stoppedAt,
  withAdded,
  withFill,
  withStill,
} from './start';
import { noting } from './noting';
import { tapping } from './tapping';
import { telling } from './telling';
import { undoing, undoingRun, type RunPut } from './undoing';
import { keepingTyped } from './keeping-typed';
import { leftOnTabs, theirsIn } from './typed-answers';
import { formAt, formAway } from '../../boards/posting';

export type { PanelServices, Seen } from './seen';

/*
 * What the side panel knows about the page beside it, and what it does there: it looks, plans the
 * form with what the person has told fillfree, and fills it when they say. Plain code with no
 * screen of its own, so the panel's view only draws what this says. Looking and running are
 * here; answering a card, opening a list and undoing a run are each in a file of their own, and
 * share what's held of the page through a `Desk`.
 */

/**
 * How many more times the panel looks by itself at an application that shows no question, and
 * how far apart: about three seconds in all. Some pages draw their form after they load
 * (Ashby's does), and a panel that looked too soon would say there was no form and stay that
 * way.
 */
const LOOKS_FOR_A_FORM = 5;
const BETWEEN_LOOKS = 600;

/** The questions set aside, and which of those they skipped. */
type Aside = Pick<Applying, 'aside' | 'skipped'>;

/** What a look deals on an application's cards. */
type Dealt = Pick<
  Applying,
  'kept' | 'story' | 'tap' | 'tellable' | 'ownTaps' | 'drafts' | 'oneTaps' | 'matching'
>;

/**
 * The answers kept before as their cards offer them: each with this company's name in place of
 * another's it names, where that's known and isn't one they've worked at, else as it was, for
 * them to put right on its card (SPEC 4.14's company names).
 */
const keptShown = (offered: readonly KeptOffer[], read: Answers) =>
  offered.map((each) => ({
    question: each.question,
    words: wordsFor(each, read.company, workedFor(read)) ?? each.words,
    ...(each.asked === undefined ? {} : { asked: each.asked }),
  }));

/**
 * The panel's side of an application (SPEC 4.7): what's beside it, the form planned, and a run
 * when the person asks for one. A run fills only; nothing is ever submitted. While a run is on,
 * the page is left to it: a change of tab is looked at once the run is over.
 */
export function createApplication({
  look,
  watch,
  answers,
  profileCount,
  formIn,
  reload,
  typedIn,
  go,
  keepResume,
  keepAnswer,
  kept,
  theirs,
  whereIs,
  companyAt,
  fitAt,
  letterAt,
  whyAt,
  told,
  agentMode,
  filled,
  stories,
  taps,
  turnOffKind,
  views,
  ways,
  sort,
  match,
  hooks,
  site,
  webSearch,
  noAi,
  write,
  changes,
  reasons,
  records,
  totals,
  pace = () => 0,
  now = () => new Date(),
  wait = (ms) =>
    new Promise<void>((over) => {
      setTimeout(over, ms);
    }),
}: PanelServices) {
  let seen: Seen = { is: 'looking' };
  const placesOf = placing(whereIs, now);
  // The pages the person asked fillfree to read where it waits to be asked (SPEC 2.4), by tab.
  const askedPages = new Set<string>();
  const listeners = new Set<() => void>();
  // Where the agent's run stopped for the person's answers: its tab and frame, the questions it
  // stopped on (DESIGN 6, "The agent's stop for the person's answers"), the last look begun before
  // it, and whether a look begun since has read the form. None at any other time.
  let stopAt:
    | { tabId: number; frame: string; ids: readonly string[]; since: number; read: boolean }
    | undefined;
  // What the agent's runs put into a page, by its tab, frame and address, and the fields' IDs
  // (`AgentPanel.put`): a look at that form counts what still holds it (DESIGN 7, "The agent's run
  // has a fill's ways back"). None while a run is on, before one, or once it's taken out.
  let agentPut:
    | {
        tabId: number;
        frame: string;
        address: string;
        ids: ReadonlySet<string>;
        added: readonly AddedEntry[];
      }
    | undefined;
  /**
   * An application as shown: with the questions the agent's stop holds, on its form alone, once a
   * look begun after the stop has read it. Asked from an older read, a press could be undone by
   * that look as it lands.
   */
  const heldIn = (next: Seen): Seen => {
    if (next.is !== 'application') return next;
    if (stopAt?.read === true && stopAt.tabId === next.tabId && stopAt.frame === next.frame) {
      return { ...next, held: stopAt.ids };
    }
    const { held, ...rest } = next;
    return held === undefined ? next : rest;
  };
  const show = (next: Seen) => {
    // With what came for its capture card and its drafts meanwhile, which what waited on the page
    // didn't see.
    const wasChanging = seen.is === 'application' && seen.changing !== null;
    seen = draft.latest(story.latest(tap.latest(heldIn(next))));
    for (const listener of listeners) listener();
    // What their AI said while an answer was being changed waited for its end.
    if (wasChanging && seen.is === 'application' && seen.changing === null) {
      const { tabId, title } = seen;
      void whenFree(() => {
        dealNews({ tabId, title });
      });
    }
  };
  // The latest look is the only one that counts: an older one that answers late is dropped.
  let looks = 0;
  let running = false;
  // How many things have been done on the page: a look can miss one that began and ended in its wait.
  let worked = 0;
  // Asked afresh each time: a run can start while a look waits on the page.
  const busy = () => running;
  let stopping = false;
  let changedMeanwhile = false;
  // What's being done on the page now, over when it is. A press that comes meanwhile and can
  // wait its turn (an undo, going back to an answer) is done once the page is free, and never
  // dropped: after a card's answer the panel may be reading the next list for half a second,
  // and whoever presses "Undo the fill" then has still pressed it. Not during a run, though:
  // neither is offered while one is on, and a run has "Stop".
  let under: Promise<void> = Promise.resolve();
  let inRun = false;
  /**
   * Waits until the page is free, then does `then` at once: never while a run is on. The look
   * and the doing are one step. With a tick between them, the answer just finished would start
   * reading the next card's list in it, and the press would find the page busy again and be
   * dropped after all.
   */
  const whenFree = async (then: () => unknown): Promise<void> => {
    while (running && !inRun) await under;
    if (!running) await then();
  };
  // What was the person's on each tab's form, for what they type on its page (DESIGN 7).
  const left = leftOnTabs();
  const desk: Desk = {
    formIn,
    keepResume,
    keepAnswer,
    records,
    now,
    wait,
    seen: () => seen,
    show,
    busy,
    alone,
    lookNow: (shown) => lookNow(shown === undefined ? {} : { shown }),
    held: undefined,
    began: false,
    known: new Map(),
    put: [],
    added: [],
    answered: [],
    adds: [],
  };
  // Nothing of an application whose employer asks for no AI goes to their AI until they choose to
  // use it (SPEC 2.4): set at each look, for the application it's of.
  let aiHeld = false;
  const ai = holding(() => aiHeld, {
    stories,
    views,
    ways,
    sort,
    match,
    hooks,
    site,
    webSearch,
    write,
  });
  const { search, searchSchool } = searching(desk);
  const { open, settle } = opening(desk, searchSchool);
  const { answer, attach } = answering(desk, settle);
  const { tick, untick } = ticking(desk, settle);
  const undo = undoing(desk, pace);
  const undoRun = undoingRun(desk, undo);
  const story = telling(desk, ai.stories, turnOffKind);
  const offer = offering(desk, ai.stories);
  const typed = keepingTyped(desk, kept, left.on);
  // The bank and their choices of how it writes as them, read afresh before a draft is written:
  // an entry made private since is never sent, and a change in Settings reaches the next draft.
  const draft = drafting(
    desk,
    () => story.asking(),
    { write: ai.write, changes, reasons, records },
    (where) => {
      late(where);
    },
    (tabId, title) => cardShown(tabId, title),
  );
  const oneTap = oneTapping(desk, ai.stories, draft);
  /**
   * A card's answer into the form, with what's new in their words offered to keep as a story
   * once it went in: their words as typed, or what they typed of a draft.
   */
  const answerThen = (
    id: string,
    given: string | FieldOption,
    typed = typeof given === 'string' ? given : undefined,
    source: Typed = 'typed',
  ): Promise<void> => offer.answer(seen, id, typed, source, () => answer(id, given));
  // A why card's draft, on their AI, read afresh as a question's draft is.
  const note =
    ai.write === undefined ? undefined : noting(desk, ai.write, () => story.asking(), changes);
  const tap = tapping(
    desk,
    taps,
    answerThen,
    turnOffKind,
    ai.views,
    ai.ways,
    ai.hooks,
    ai.site,
    ai.webSearch,
    note,
    () => aiHeld,
  );
  /**
   * The question whose card the panel shows now at this application, by its field's ID, as
   * `ApplicationView` finds it: none until the run is done with what it can fill, while an answer
   * gone back to has the card, or where the panel is beside another application.
   */
  const cardShown = (tabId: number, title: string): string | undefined => {
    if (seen.is !== 'application' || seen.tabId !== tabId || seen.title !== title) return undefined;
    if (seen.changing !== null) return undefined;
    if (!dealsCards(seen)) return undefined;
    const { steps, aside, resumeKept, typed, held } = seen;
    return cardNow(steps, aside, {
      resumeKept,
      typed,
      ...(held === undefined ? {} : { only: held }),
    })?.id;
  };
  // Their AI's sorts and matches for a form, and the stories it says don't answer a question, as
  // they come, with the bank as it is now: what comes while a run is on waits for its end.
  const late = (where: { tabId: number; title: string }) => {
    void Promise.resolve(readAgain?.()).then(() =>
      whenFree(() => {
        dealLate(where);
      }),
    );
  };
  const capturesOf = capturing(
    story,
    tap,
    { stories: ai.stories, taps, sort: ai.sort },
    late,
    cardShown,
  );
  /**
   * The last look's cards dealt again with what their AI has sorted and matched since, at its
   * application; none where nothing has come, or the look was at another (`dealLate`).
   */
  let dealAgain: ((at: { tabId: number; title: string }) => Dealt | undefined) | undefined;
  /** Reads the bank again for the next of those. */
  let readAgain: (() => Promise<void>) | undefined;
  const likes = matching(ai.match, late, cardShown);

  /**
   * The sentence asking applicants not to use AI (SPEC 2.4): the form's own, in its questions and
   * their hints, else its job's posting's; none where neither asks, or the posting can't be read.
   */
  const noAiRule = async (address: string | undefined, fields: readonly Field[]) =>
    noAiAsked(fields.flatMap(({ group, label, hint }) => [group, label, hint])) ??
    (address === undefined ? undefined : await noAi?.asked(address).catch(() => undefined));

  // What they chose where an employer asks for no AI, for one application: where its company
  // isn't known, or keeping the choice for it failed (DESIGN 6). By the application's key.
  const chosenHere = new Map<string, NoAiChoice>();
  // The application whose employer asks for no AI, as the last look found it, and the one whose
  // choice they're changing: the choices show again there until they press one.
  let noAiAt: { key: string; company?: string } | undefined;
  let changingAt: string | undefined;

  /**
   * What they chose where an employer asks for no AI: at this application, where it was kept for
   * it alone, else at its company; nothing where they haven't.
   */
  const chosenAt = async (company: string | undefined, key: string) => {
    const kept =
      company === undefined ? undefined : await noAi?.chosenAt(company).catch(() => undefined);
    const chose = chosenHere.get(key) ?? kept;
    return chose === undefined ? {} : { chose };
  };

  /**
   * Keeps what they chose where an employer asks for no AI at an application: for its company,
   * else for the application alone, by its key. Writing their own holds their AI at once, and a
   * look begun before the press says nothing over it; the page is looked at again.
   */
  const chooseAt = async (at: { key: string; company?: string }, choice: NoAiChoice) => {
    looks += 1;
    changingAt = undefined;
    if (choice === 'myself') aiHeld = true;
    chosenHere.set(at.key, choice);
    let kept = true;
    if (at.company !== undefined && noAi !== undefined) {
      kept = await noAi.keep(at.company, choice).catch(() => false);
      if (kept) chosenHere.delete(at.key);
    }
    await lookNow();
    // It holds here either way: not kept for the company, its next application asks again.
    if (!kept && seen.is === 'application' && noAiAt?.key === at.key) {
      show({ ...seen, said: { id: '', what: 'choice-unkept' } });
    }
  };

  /** One thing done on the page at a time, and a fresh look if the page changed under it. */
  async function alone(work: () => Promise<void>): Promise<boolean> {
    running = true;
    let cut = false;
    let over: () => void = () => undefined;
    under = new Promise<void>((done) => {
      over = done;
    });
    try {
      await work();
    } catch {
      // The page went from under it (closed, or loaded again): look at what's there now.
      changedMeanwhile = true;
      cut = true;
    } finally {
      running = false;
      worked += 1;
      over();
    }
    if (!changedMeanwhile) return true;
    changedMeanwhile = false;
    // What it did there stands at the same form, unless it was cut short.
    await lookNow({ again: !cut });
    // The card to come there has its list opened, as after any run.
    await settle();
    return false;
  }

  /**
   * Looks at what's beside the panel; `sooner` is how many of its own looks came just before.
   * One a run or an answer overtook, on its way still or over already, is made again once it's
   * over, unless `overtaken` says what to do in its place. Made `again` so, what was done at the
   * form stands where it's the same form (`standing`); any other look begins it afresh. A form it
   * finds is shown as `shown` has it.
   */
  async function lookNow({
    sooner = 0,
    again = false,
    overtaken = () => {
      changedMeanwhile = true;
    },
    shown = (found) => found,
  }: {
    sooner?: number;
    again?: boolean;
    overtaken?: () => void;
    shown?: (found: Applying) => Applying;
  } = {}): Promise<void> {
    if (busy()) {
      overtaken();
      return;
    }
    const mine = ++looks;
    const workedBefore = worked;
    /**
     * Whether this look's answer is still wanted: it's the latest, and no run began while it
     * waited. One a run overtook says nothing over the run, a failure included. Where the run is
     * over already, nothing is left to make the look again after it, so it's made here.
     */
    const wanted = () => {
      if (mine !== looks) return false;
      if (!busy() && worked === workedBefore) return true;
      overtaken();
      if (!busy() && changedMeanwhile) {
        changedMeanwhile = false;
        void lookNow({ again: true, shown });
      }
      return false;
    };
    /**
     * Looks again in a moment without being asked: it counts only if nothing else has looked
     * meanwhile, and no run is on.
     */
    const lookSoon = (after: number) => {
      void wait(BETWEEN_LOOKS).then(() =>
        mine === looks && !busy() ? lookNow({ sooner: after }) : undefined,
      );
    };
    try {
      const [beside, answered, earlier, theirAi, mode, before] = await Promise.all([
        // When this look began, said with its reads: one a newer look overtakes may read the
        // page after it, and the page's script then knows to keep measuring from the newer.
        look(now().getTime(), (tabId, page) => askedPages.has(`${String(tabId)} ${page}`)),
        answers(),
        // What can't be read is left out: the form is still read and filled without it.
        kept?.().catch(() => []) ?? [],
        // As it is, not as a hold on the last application left it: whether they have an AI.
        stories?.asking().catch(() => undefined),
        // As Settings has it now, so a mode changed there is said at the next look.
        agentMode?.().catch(() => undefined),
        // Whether they've filled a form before: unknown is no, and every row shows.
        filled?.before().catch(() => false),
      ]);
      if (!wanted()) return;
      if (beside.is !== 'application') {
        aiHeld = false;
        noAiAt = undefined;
        show(beside);
        // The browser says when the tab has loaded, but fillfree's script is there before that,
        // while a slow page's pictures still come.
        if (beside.is === 'loading') lookSoon(0);
        return;
      }
      // Where the job is posted, from its board, for a question about the right to work that
      // names no country (`placesOf`); the company it's for, for an answer kept from it to mark;
      // and whose names count, but this application's, for the check before an answer goes in
      // (SPEC 4.14's company names); the job's fit; and what drew them to it,
      // where they said as they saved it, for the why card. A look that waited for them may be
      // overtaken.
      const address = beside.address;
      const { profile } = answered;
      const [jobIn, company, named, rule, profiles, fit, why, coverLetter] = await Promise.all([
        address === undefined ? undefined : placesOf(address),
        address === undefined
          ? undefined
          : companyAt?.(address, beside.title).catch(() => undefined),
        theirs?.(address).catch(() => undefined),
        noAiRule(address, beside.fields),
        profileCount?.().catch(() => 1),
        address === undefined ? undefined : fitAt?.(address, beside.title).catch(() => undefined),
        address === undefined ? undefined : whyAt?.(address).catch(() => undefined),
        // Their cover letter for this job, for "Fill it" to attach where the form asks for one.
        address === undefined || profile === undefined
          ? undefined
          : letterAt?.(address, profile).catch(() => undefined),
      ]);
      if (!wanted()) return;
      // Where the employer asks for no AI and they have one, what they chose at the company; and
      // until they chose their AI, it's held for this application, before anything is drafted.
      // An application is known by its address, else by its tab and title.
      const key = address ?? `${String(beside.tabId)} ${beside.title}`;
      // A company is named, and its choice kept, only where its name has a word to key it by.
      const name = company?.name;
      const at = {
        key,
        ...(name === undefined || companyKey(name) === '' ? {} : { company: name }),
      };
      // What they told this company before, where they've sent it an application (SPEC 2.4).
      const sent =
        company === undefined || address === undefined
          ? []
          : ((await told?.(company, address).catch(() => [])) ?? []);
      const [latest] = sent;
      const profileId = answered.profile?.id;
      const toldHere: ToldHere | null =
        latest === undefined
          ? null
          : {
              company: company?.name ?? latest.company,
              sent,
              ...(profileId !== undefined && { profileId }),
            };
      const here: NoAiHere | null =
        rule === undefined || theirAi?.canHear !== true
          ? null
          : {
              said: rule,
              ...(at.company === undefined ? {} : { company: at.company }),
              ...(await chosenAt(at.company, key)),
              ...(changingAt === key ? { changing: true as const } : {}),
            };
      if (!wanted()) return;
      noAiAt = here === null ? undefined : at;
      aiHeld = here !== null && here.chose !== 'their-ai';
      const asking = aiHeld && theirAi !== undefined ? { ...theirAi, canHear: false } : theirAi;
      // With the answers they kept from earlier forms, for "Fill it" to put in where this form
      // asks the same, each shown in "What goes in" first (SPEC 4.2; DESIGN 7, "Kept answers at
      // 'Fill it'"); the rest are offered on their cards.
      const read = {
        ...answered,
        kept: earlier,
        ...(jobIn === undefined ? {} : { jobIn }),
        ...(company === undefined ? {} : { company }),
        ...(named === undefined ? {} : { theirs: named }),
        ...(coverLetter === undefined ? {} : { coverLetter }),
      };
      const { tabId, frame, title } = beside;
      const found = plan(beside.fields, read);
      const stands = again
        ? standing(desk, seen, { tabId, frame, address, steps: found, adds: beside.adds ?? [] })
        : undefined;
      if (stands === undefined) {
        desk.began = false;
        desk.known = new Map();
        desk.put = [];
        desk.added = [];
        desk.answered = [];
      }
      // With the choices of the lists opened there, which a read of the page doesn't give.
      const steps = stands === undefined ? found : plan(withKnown(desk, beside.fields), read);
      // What's theirs on this form, for the answers they type on its page, offered to keep once
      // they send it (DESIGN 7, "Answers typed on the page"). A page with no form, as a send's
      // confirmation, leaves the form before it as it was.
      if (beside.fields.length > 0) {
        left.note(beside.tabId, {
          form: address ?? beside.title,
          theirs: theirsIn(steps),
          ...(company === undefined ? {} : { company }),
        });
      }
      desk.held = read;
      desk.adds = beside.adds ?? [];
      const writing = {
        profileId: read.profile?.id ?? null,
        ...knownOf(read.profile),
        ...(read.profile === undefined ? {} : { track: trackOf(read.profile) }),
      };
      // No story twice in one application, nor one their AI said doesn't answer its question
      // (SPEC 4.14's fit check): the capture card knows which are taken.
      // A question's kind here: its wording's, or their AI's where it sorted it.
      const kindOf = capturesOf.kindsAt({ tabId, title });
      const where = { tabId, title, address: beside.address };
      let bank = asking;
      const notForNow = () =>
        draft.notFor({ tabId, title }, cardsFor(steps), bank?.entries ?? [], writing, kindOf);
      // A story told on its card since is in the bank, and not among what this look read of it.
      readAgain = async () => {
        const now = await story.asking();
        if (now !== undefined && bank !== undefined) bank = { ...bank, entries: now.entries };
      };
      /**
       * The look's cards, from what their AI has matched here so far (DESIGN 7, "Earlier answers
       * to a question asked another way"): the answers kept before offered on their questions'
       * cards, those to questions asked here another way too; then the capture card, each
       * question's draft and the one-tap questions, none on a question it's still matching. And
       * no draft is begun on a question they're past, answered or set aside, by its field's ID: a
       * story is for one still to come.
       */
      const deal = (like: Matched, past: readonly string[]): Dealt => {
        const offered: KeptOffer[] = [...earlier, ...like.offers];
        const notFor = notForNow();
        const captures = capturesOf(
          { ...where, why },
          steps,
          read,
          bank,
          notFor,
          offered,
          like.held,
        );
        // The questions the bank covers, each drafted on its own card from one entry (SPEC
        // 4.14); the story card's question only from the story told there, as the card closes.
        const drafts = draft.draftsOf(
          where,
          cardsFor(steps),
          bank?.entries ?? [],
          writing,
          bank?.canHear === true,
          [captures.story?.id, ...past],
          kindOf,
        );
        // A question an entry of theirs would answer but for one piece asks it in its box's
        // place, where it has no draft, capture card or earlier form's answer (DESIGN 6, "One
        // thing first").
        const oneTaps = oneTap.of(
          { tabId, title },
          steps,
          bank?.entries ?? [],
          writing,
          notFor,
          kindOf,
          [
            ...drafts.map(({ id }) => id),
            ...cardsFor(steps, { kept: offered }).flatMap(({ id, last }) =>
              last === undefined ? [] : [id],
            ),
            ...like.held,
            ...[captures.story?.id, captures.tap?.id].filter((id) => id !== undefined),
          ],
        );
        return {
          kept: keptShown(offered, read),
          ...captures,
          drafts,
          oneTaps,
          matching: like.matching,
        };
      };
      const like = likes.look(where, steps, earlier, asking?.canHear === true);
      // What the cards are dealt from that their AI may say more of later: what it matched, what
      // it said of each question it read, and which of their stories don't answer one.
      const saidOf = (matched: Matched) => {
        const notFor = notForNow();
        const without = cardsFor(steps).map(({ question }) => notFor(question));
        return JSON.stringify([matched, capturesOf.heardAt(where), without]);
      };
      let dealtWith = saidOf(like);
      dealAgain = (at) => {
        if (at.tabId !== tabId || at.title !== title) return undefined;
        if (seen.is !== 'application') return undefined;
        const now = likes.matched(where, steps, earlier);
        if (saidOf(now) === dealtWith) return undefined;
        dealtWith = saidOf(now);
        const { steps: left, aside } = seen;
        const open = new Set(cardsFor(left).map(({ id }) => id));
        const past = cardsFor(steps).flatMap(({ id }) => (open.has(id) ? [] : [id]));
        return deal(now, [...past, ...aside]);
      };
      // What the agent's runs put into this form and it still holds: filled, as a fill's would be.
      const putHere =
        agentPut?.tabId === tabId && agentPut.frame === frame && agentPut.address === address
          ? agentPut
          : undefined;
      const stillIn = steps.flatMap(({ field, ...step }) =>
        step.by === 'nobody' && step.why === 'filled' && putHere?.ids.has(field.id) === true
          ? [field.id]
          : [],
      );
      const wholeIn = (putHere?.added ?? []).filter((each) => isStillIn(each, desk.adds));
      // No form there yet is said at once, and looked at again without being asked.
      const looksAgain = steps.length === 0 && sooner < LOOKS_FOR_A_FORM;
      const start = startOf(steps, read, desk.adds, (profiles ?? 1) > 1);
      const run = withStill(start, { stillIn, wholeIn }, steps.length);
      // The form the agent's stop holds, read by a look begun after the stop: asked from now on.
      if (stopAt?.tabId === tabId && stopAt.frame === frame && mine > stopAt.since) {
        stopAt.read = true;
      }
      show(
        shown({
          is: 'application',
          tabId,
          frame,
          title,
          job: jobOfTitle(title, address ?? '', company?.names).title,
          ...(address === undefined ? {} : { site: siteNamed(address), address }),
          steps,
          ...(looksAgain && address !== undefined && formAt(address)
            ? { coming: true as const }
            : {}),
          proposed: proposedOf(steps, read, desk.adds),
          run,
          filled: [],
          ...(stillIn.length > 0 ? { stillIn } : {}),
          ...(wholeIn.length > 0 ? { wholeIn } : {}),
          unsure: [],
          aside: [],
          skipped: [],
          said: null,
          opening: null,
          typed: [],
          found: null,
          resumeKept: read.resume !== undefined,
          leftover: leftoverFor(read) ?? null,
          undoable: false,
          undone: null,
          changeable: false,
          canTone: write !== undefined && asking?.canHear === true,
          resumable:
            ai.write !== undefined && asking?.canHear === true
              ? resumableIn(steps, read.profile, kindOf)
              : [],
          noAi: here,
          told: toldHere,
          agentMode: mode ?? DEFAULT_POLICY.mode,
          filledBefore: before ?? false,
          ...(fit === undefined ? {} : { fit }),
          ...(name === undefined ? {} : { company: name }),
          changing: null,
          storyOffer: null,
          hasRefusal: false,
          ...stands,
          ...deal(like, stands?.aside ?? []),
        }),
      );
      if (looksAgain) lookSoon(sooner + 1);
    } catch {
      if (wanted()) show({ is: 'failed' });
    }
  }

  /**
   * What their AI said of a form's questions after the look, dealt on its cards: a question's
   * kind, for the capture card (DESIGN 6, "A question whose wording doesn't say its kind"), and an
   * earlier answer it matched to one (DESIGN 7, "Earlier answers to a question asked another
   * way"). Before the person has pressed anything there, a look deals its cards again. After, the
   * cards the last look dealt are dealt again with what's come, the rest of the panel as it
   * stands: a look would begin the form afresh, and what they did there, a run's fills and its
   * status among it, would be gone.
   */
  function dealLate(where: { tabId: number; title: string }): void {
    if (seen.is !== 'application') return;
    if (seen.tabId !== where.tabId || seen.title !== where.title) return;
    if (!desk.began) {
      // Nothing changed on the page: one a press overtook deals them once it's over, as a look
      // made again would begin the form afresh.
      void lookNow({
        overtaken: () => {
          void whenFree(() => {
            dealLate(where);
          });
        },
      });
      return;
    }
    dealNews(where);
  }

  /**
   * An application's cards as the look dealt them, made again with what's come since: nothing
   * where nothing has. Not under a card they've gone back to change, as that's over (`show`).
   */
  function dealNews(where: { tabId: number; title: string }): void {
    if (seen.is !== 'application' || seen.changing !== null) return;
    if (seen.tabId !== where.tabId || seen.title !== where.title) return;
    const again = dealAgain?.(where);
    if (again !== undefined) show({ ...seen, ...again });
  }

  async function fill(): Promise<void> {
    const answers = desk.held;
    if (seen.is !== 'application' || busy() || answers === undefined) return;
    desk.began = true;
    stopping = false;
    // The application as the run leaves it, step by step: while a run is on, nothing else is shown.
    let filling: Applying = { ...seen, run: { state: 'filling' }, undone: null };
    const planned = filling.steps;
    // Counted by its site, as a report names it: one whose address isn't known is another site.
    const site = seen.site ?? 'another site';
    void totals?.count(`fills started: ${site}`);
    void filled?.now().catch(() => undefined);
    // What's filled on this visit already, by an earlier run stopped part way or the agent's, say:
    // not this run's.
    const earlier = filledOf(seen.filled, seen);
    inRun = true;
    // What answers kept from earlier forms put in, to note in the application's record after.
    const keptIn: Step[] = [];
    const stands = await alone(async () => {
      show(filling);
      const result = await runOn(formIn(filling.tabId, filling.frame), answers, {
        pace: pace(),
        wait,
        stopped: () => stopping,
        onAttached: (step, name) => {
          desk.put.push([step.field.id, name]);
          filling = {
            ...filling,
            steps: filling.steps.map((each) =>
              each.field.id === step.field.id ? done(each) : each,
            ),
            filled: [
              ...filling.filled,
              { topic: step.topic, from: 'file', at: now(), id: step.field.id },
            ],
          };
          show(filling);
        },
        onFilled: (step, value, { other }) => {
          desk.put.push([step.field.id, value]);
          if (step.kept !== undefined) keptIn.push(step);
          filling = withFill(filling, step, { other, at: now() });
          show(filling);
        },
        onAdded: (added) => {
          desk.added = withEntry(desk.added, added, desk.put);
          filling = withAdded(filling, added, now());
          show(filling);
        },
      });
      // What's in already on a form that takes jobs one at a time is said by its own buttons.
      if (result.added !== undefined) {
        const { adds } = formIn(filling.tabId, filling.frame);
        desk.adds = (await adds?.().catch(() => undefined)) ?? desk.adds;
      }
      // Counted against the form as the run left it, as an answer on a card is: the page may
      // ask more than when the panel looked, as a form's own "Add" makes it.
      const run = filledRun(filling.filled, filling, result.after);
      void totals?.count(`fields filled: ${site}`, filledOf(filling.filled, filling) - earlier);
      if (!result.stopped) {
        void totals?.count(`fills finished: ${site}`);
        void totals?.count(`fields left: ${site}`, run.yours);
      }
      show({
        ...filling,
        undoable: desk.put.length + desk.added.length > 0,
        undone: null,
        steps: result.after,
        proposed: proposedOf(result.after, answers, desk.adds),
        run: result.stopped ? stoppedAt(run) : run,
      });
      await noteKeptFills(desk.records, filling, keptIn, planned);
    }).finally(() => {
      inRun = false;
    });
    if (!stands) return;
    // With what their AI sorted and matched while the run was on.
    dealLate(filling);
    await settle();
  }

  /** Sets questions aside, or brings them all back, unless a run or an answer is under way. */
  const setAside = (change: (now: Aside) => Aside) => {
    if (seen.is !== 'application' || busy()) return;
    desk.began = true;
    show({ ...seen, ...change(seen), said: null });
    void settle();
  };

  // Each a function of its own, not a method, so the view can be handed one as it is.
  return {
    /** What the panel shows now: the same object until it changes. */
    seen: () => seen,
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Looks now, and again whenever the tab beside may have changed. Returns a function that stops. */
    start: (): (() => void) => {
      void lookNow();
      return watch((turned) => {
        // A form's next page counts only where it's the form shown. Another window's tab, or
        // another frame of this one (a cookie box drawn on an employer's page around a board's
        // form), would put the panel back to its start for nothing. Where the tab shows no form,
        // any frame of it that has one counts: a careers page draws its form in a new frame as
        // its "Application" tab is pressed, and nothing else says so.
        const shown =
          turned === undefined ||
          (seen.is === 'application' &&
            seen.tabId === turned.tabId &&
            (seen.frame === turned.frame || seen.steps.length === 0)) ||
          ((seen.is === 'elsewhere' || seen.is === 'opened') && seen.tabId === turned.tabId);
        if (shown) void lookNow();
      });
    },
    /** Fills what code can: the whole form, or the rest of it after a stop. */
    fill,
    /**
     * Takes out of the page what the runs on this visit put in, where it's still as they left
     * it: once whatever is being done there now is over.
     */
    undo: (): Promise<void> => whenFree(() => undo()),
    /**
     * Takes out what the agent's runs put into the page beside the panel, as `undo` takes out a
     * fill's, once whatever is being done there now is over; `began` hears it begin. Says whether
     * it was done.
     */
    undoRun: async (run: RunPut, began?: () => void): Promise<boolean> => {
      let took = false;
      await whenFree(async () => {
        took = await undoRun(run, began);
        // Taken out, it's counted no more: a field holding something there now is the person's.
        if (took) agentPut = undefined;
      });
      return took;
    },
    /**
     * Brings a field of the form beside the panel into view and flashes its ring, at "Show me":
     * whether it's on the page to show.
     */
    show: async (id: string): Promise<boolean> => {
      const seen = desk.seen();
      if (seen.is !== 'application') return false;
      const { show } = desk.formIn(seen.tabId, seen.frame);
      return show === undefined ? false : show(id).catch(() => false);
    },
    /** Stops a run before its next field. */
    stop: () => {
      stopping = true;
    },
    /**
     * Puts the person's answer to a card into the form: a choice of the form's, or their words,
     * whose new facts are then offered to keep as a story.
     */
    answer: (id: string, given: string | FieldOption) => answerThen(id, given),
    /**
     * A question's draft filled in, as they left it: what they typed of it is offered to keep as a
     * story, as a tap card's is, and the draft's own words never are. A draft their AI wrote that
     * they changed is kept as a change, to learn how they write from.
     */
    fillDraft: (id: string, words: string) => {
      draft.filled(id, words);
      const drafted =
        seen.is === 'application' ? (seen.drafts.find((each) => each.id === id)?.words ?? '') : '';
      return answerThen(
        id,
        words,
        typedOf(words, drafted, ''),
        words === drafted.trim() ? 'typed' : 'edited-draft',
      );
    },
    /** Puts a file the person chose on a card into the form's file input. */
    attach,
    /** Ticks a card's box on the page, or the boxes named of its group. */
    tick,
    /** Reads what a box that lists only what's typed into it offers for the person's words. */
    search,
    /** Unticks the tick being gone back to, so its question is asked afresh. */
    untick,
    /**
     * Goes back to the last answer given on a card, to change it: its card is shown again. At
     * once where the page is free, and else once the answer on its way there is in, which is
     * then the last.
     */
    change: () => {
      const goBack = () => {
        const last = desk.answered.at(-1);
        if (seen.is === 'application' && !busy() && last !== undefined) {
          show({ ...seen, changing: last, said: null });
        }
      };
      if (busy()) void whenFree(goBack);
      else goBack();
    },
    /** Keeps the answer gone back to as it is, and carries on from where the cards were. */
    keep: () => {
      if (seen.is === 'application' && !busy()) show({ ...seen, changing: null });
    },
    /** Sets a card's question aside, to be answered on the page, letting its draft's request go. */
    skip: (id: string) => {
      draft.stop(id);
      setAside(({ aside, skipped }) => ({
        aside: [...new Set([...aside, id])],
        skipped: [...new Set([...skipped, id])],
      }));
    },
    /** Brings back every question set aside, to be asked again, a list that gave nothing too. */
    askAgain: () => {
      for (const [id, choices] of desk.known) if (choices.length === 0) desk.known.delete(id);
      setAside(() => ({ aside: [], skipped: [] }));
    },
    /** Opens a card's list on the page to read its choices, when the person asks to see them. */
    open: async (id: string): Promise<void> => {
      if (await open(id, true)) await settle();
    },
    /** Keeps a story as it was told, its question's card drafted from it (the payoff). */
    tellStory: (steps: Steps, where: Where | undefined): Promise<void> =>
      story.tell(steps, where, draft.payoff),
    /** Holds the story card as it is now, for when they're back from another tab. */
    holdStory: story.hold,
    /** "Skip" on the story card, with nothing told: its question's card asks it. */
    skipStory: story.skip,
    /**
     * "I'll write the answer myself" on the story card: its question's card drafts nothing, and
     * offers what they'd said in their own words, where they had.
     */
    typeStory: story.type,
    /** "Don't ask me for stories again" on the story card, which offers the same. */
    turnOffStory: story.turnOff,
    /** Writes the draft of a question the bank covers, once its card shows. */
    writeDraft: draft.write,
    /** Has their AI read an optional question, once its card shows (`ownTaps`). */
    readCard: (id: string): void => {
      if (seen.is === 'application') capturesOf.readCard(seen, id);
    },
    /**
     * A tap on a question's one tap question (DESIGN 6, "One thing first"): kept on its entry,
     * and then the question's draft, or the entry's next missing piece.
     */
    answerOneTap: oneTap.answer,
    /** "I'll type it myself" on a question's one tap question: the empty box in its place. */
    typeOneTap: oneTap.type,
    /** "Make it brief and positive" on a delicate question's card, with their words in its box. */
    tone: draft.tone,
    /** "Use another story" on a question's card, with what's in its box as they left it. */
    swapDraft: draft.swap,
    /** "Not quite me" on a draft their AI wrote, with the one reason they gave. */
    notQuite: draft.notQuite,
    /** The tap card's answer: into the form, then kept on the how-I-work shelf. */
    useTaps: tap.use,
    /** The why card's draft on their AI, where it has one. */
    writeTaps: tap.writeWhy,
    /** They'd rather type the tap card's question themselves. */
    typeTaps: tap.type,
    /** The why card's press on its company's site: asks the browser where needed, then reads it. */
    readSite: tap.readSite,
    /** The why card's press on its web search: runs it on their AI. */
    searchWeb: tap.searchWeb,
    /** "Don't ask me this kind again" on the tap card. */
    turnOffTaps: tap.turnOff,
    /** "Keep it for every profile" under a how-you-work answer kept, or for its profile again. */
    shareKept: tap.share,
    /**
     * "Tell a story" or "Ask me a few questions" on a question's card (DESIGN 6, "Other ways to
     * answer"): its capture card, in the card's place. A press while the page is busy (an answer
     * going in, a list read) waits for it, as that work ends by showing the panel it started
     * from, and then counts only where its question's card is still the one shown.
     */
    tell: (id: string): Promise<void> =>
      whenFree(() => {
        if (seen.is !== 'application' || cardShown(seen.tabId, seen.title) !== id) return;
        const captures = capturesOf.tell(seen.tabId, seen.title, id);
        // Its capture card asks it now, in place of any one tap question.
        const oneTaps = seen.oneTaps.filter((one) => one.id !== id);
        if (captures !== undefined) show({ ...seen, ...captures, oneTaps });
      }),
    /**
     * "Draft from my resume for now" on a question's card (DESIGN 6, "Other ways to answer"): its
     * draft from the line of their resume that best answers it. A press while the page is busy
     * waits for it, as `tell` does, and counts only where its question's card is still the one
     * shown and may still have it.
     */
    resume: (id: string): Promise<void> =>
      whenFree(() => {
        if (seen.is !== 'application' || cardShown(seen.tabId, seen.title) !== id) return;
        const card = cardsFor(seen.steps).find((one) => one.id === id);
        if (card === undefined || !seen.resumable.includes(id)) return;
        const kind = capturesOf.kindsAt(seen)(card.question);
        const entry =
          kind === undefined ? undefined : fromResume(card.question, kind, desk.held?.profile);
        if (kind !== undefined && entry !== undefined) draft.press(card, kind, entry);
      }),
    /**
     * "Write it" on a question's card once they've tapped what's true for them (DESIGN 6, "Taps on
     * a question's own card"): its draft from what they tapped and typed. A press while the page is
     * busy waits for it, as `tell` does, and counts only where its question's card is still the one
     * shown and still has those taps.
     */
    writeTapped: (id: string, tapped: readonly string[], words: string): Promise<void> =>
      whenFree(() => {
        if (seen.is !== 'application' || cardShown(seen.tabId, seen.title) !== id) return;
        const card = cardsFor(seen.steps).find((one) => one.id === id);
        const taps = seen.ownTaps[id];
        if (card === undefined || taps?.is !== 'read' || tapped.length === 0) return;
        const kind = capturesOf.kindOnCard(seen, card.question);
        if (kind !== undefined) {
          draft.press(card, kind, fromTaps(tapped, words, desk.held?.profile));
        }
      }),
    /** "Change what I tapped" under a draft written from their taps. */
    untap: draft.untap,
    /**
     * "Write my own answers" or "Use my AI anyway" where an employer asks for no AI (DESIGN 6):
     * kept for its company, else for this application alone, and the page looked at again with
     * it. Writing their own holds their AI at once, before the look, and a look begun before the
     * press says nothing over it: one at another of the company's applications would read the
     * company's old choice while the new one is being kept.
     */
    chooseNoAi: async (choice: NoAiChoice): Promise<void> => {
      const at = noAiAt;
      if (at === undefined) return;
      await chooseAt(at, choice);
    },
    /**
     * The same, where the agent's run stopped for it (SPEC 2.4): for the company it named, else
     * for the application at the address it stopped at alone.
     */
    chooseNoAiFor: (address: string, company: string | undefined, choice: NoAiChoice) =>
      chooseAt({ key: address, ...(company === undefined ? {} : { company }) }, choice),
    /**
     * What they chose where an employer asks for no AI, at the application at this address alone:
     * where its company isn't known, or keeping it for the company failed. For the agent's run,
     * held as the panel is.
     */
    noAiChosenHere: (address: string): NoAiChoice | undefined => chosenHere.get(address),
    /** "Change" by what they chose: both choices again, their AI as it was until they press one. */
    changeNoAi: (): void => {
      if (noAiAt === undefined || seen.is !== 'application' || seen.noAi === null) return;
      changingAt = noAiAt.key;
      show({ ...seen, noAi: { ...seen.noAi, changing: true } });
    },
    /** "Keep it" on "Keep this as a story?". */
    keepOffer: offer.keep,
    /** "No thanks" on "Keep this as a story?". */
    dropOffer: offer.drop,
    /** The answers typed on the page of an application sent by hand in a tab, to offer to keep. */
    typedOffers: typed.offers,
    /** "Keep them" on the answers typed on the page: those chosen kept, as a card's answer is. */
    keepTyped: typed.keep,
    /** Looks at the page again, when asked. */
    again: () => lookNow(),
    /**
     * What the agent's runs put into a page, counted as filled where the panel looks at that form
     * from its next look on, or none (`AgentPanel.put`).
     */
    ranHere: (put: (RunPut & { address: string }) | undefined) => {
      agentPut =
        put === undefined
          ? undefined
          : {
              tabId: put.tabId,
              frame: put.frame,
              address: put.address,
              ids: new Set(put.put.map(([id]) => id)),
              added: put.added ?? [],
            };
    },
    /**
     * Holds the form where the agent's run stopped for the person's answers, its questions asked
     * on cards there and nowhere else, or lets it go where `at` is none (`AgentPanel.asked`).
     */
    hold: (at: { tabId: number; frame: string; ids: readonly string[] } | undefined) => {
      const same =
        stopAt?.tabId === at?.tabId &&
        stopAt?.frame === at?.frame &&
        stopAt?.ids.join('\n') === at?.ids.join('\n');
      if (same) return;
      stopAt = at === undefined ? undefined : { ...at, since: looks, read: false };
      show(seen);
      // The form as the run left it, read afresh before its questions are asked.
      if (at !== undefined) void lookNow();
    },
    /** Reads a page fillfree reads only when asked: the person asked, for this page. */
    readHere: () => {
      if (seen.is !== 'ask') return Promise.resolve();
      askedPages.add(`${String(seen.tabId)} ${seen.page}`);
      return lookNow();
    },
    /** Loads the page beside the panel again, which puts fillfree's script there. */
    reload: () => {
      if (seen.is === 'unread' || seen.is === 'application') reload(seen.tabId);
    },
    /** Whether the page beside the panel holds anything they put in. */
    isTypedIn: () => (seen.is === 'unread' ? typedIn(seen.tabId) : Promise.resolve(false)),
    /**
     * Opens the job's form in the tab, from its posting on a board where the form is a page of its
     * own (DESIGN 7, "A posting with its form elsewhere"). The tab's new page is looked at as any is.
     */
    goToForm: () => {
      if (seen.is !== 'application' || seen.address === undefined) return;
      const form = formAway(seen.address);
      if (form !== undefined) go?.(seen.tabId, form);
    },
  };
}

export type Application = ReturnType<typeof createApplication>;
