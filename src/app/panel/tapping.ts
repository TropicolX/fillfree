import type { UsageApplication } from '../../ai/usage-log';
import type { BankEntry } from '../../bank/entry';
import { typedOf } from '../../bank/new-facts';
import type { Answers } from '../../engine/plan';
import type { PostingHooks } from '../../research/ai-hooks';
import { logger } from '../../lib/logger';
import type { Hook } from '../../research/hooks';
import type { Why } from '../../tracker/record';
import { stepsLeft } from '../../engine/run';
import type { Card } from './cards';
import type { Desk } from './desk';
import { searchHooks, siteHooks, type SearchStep, type SiteStep } from './HookTicks';
import { aboutDraft } from './about-you';
import { howAsks, howDraft, type Ways } from './how-you-work';
import { opinionAsks, opinionDraft } from './opinion';
import { skillDraft } from './skill-check';
import { tapFacts } from './tap-facts';
import { whyDraft, type PartWords } from './why-here';
import { applicationAt } from './drafts';
import type { Noting } from './noting';
import type { Typed } from './offering';
import type { Applying, PanelServices, Seen, TapKind } from './seen';
import type { Tapped } from './TapCard';

/** The tap card the panel shows. */
type Tap = NonNullable<Applying['tap']>;

/** What a tap card's draft is written from. */
type Drafting = Pick<
  Tap,
  'kind' | 'about' | 'offered' | 'skill' | 'hooks' | 'site' | 'search' | 'parts'
>;

/** A why card's hooks: the posting's, then the site's, then the search's, as the card lists them. */
const hooksOf = (tap: Drafting): readonly Hook[] => [
  ...(tap.hooks === undefined || tap.hooks === 'reading' ? [] : tap.hooks),
  ...siteHooks(tap.hooks, tap.site),
  ...searchHooks(tap.hooks, tap.site, tap.search),
];

/**
 * A tap card's draft, in code, as its kind writes one (SPEC 4.14), with what they said in a why
 * card's box for each part what drew them can't answer.
 */
export function tapDraft(
  tap: Drafting,
  tapped: Tapped,
  line: string,
  said: PartWords = {},
): string {
  if (tap.kind === 'about-you') return aboutDraft(tapped, line, tap.about);
  if (tap.kind === 'opinion') return opinionDraft(tapped, line);
  if (tap.kind === 'why') return whyDraft(tapped, line, hooksOf(tap), said, tap.parts);
  if (tap.kind === 'skill-check') {
    return tap.skill === undefined ? '' : skillDraft(tapped, line, tap.skill);
  }
  return howDraft(tapped, line, tap.offered);
}

/** Where a tap card was shown: the tab, the application's title there, and the question. */
const placeOf = (tabId: number, title: string, question: string): string =>
  JSON.stringify([tabId, title, question]);

/**
 * The tap card in the side panel (SPEC 4.14; DESIGN 6), for a how-you-work or about-you question:
 * what it shows, and what it does with their answer. Its answer goes into the form as any card's
 * does (`answer`), and is kept on its kind's shelf with what was tapped, for the next form. A
 * card closed, by an answer, by typing it themselves or by turning the kind off, stays closed for
 * the panel's life.
 */
export function tapping(
  desk: Pick<Desk, 'seen' | 'show'>,
  taps: PanelServices['taps'],
  /** Puts their answer in, with what they typed of it, for "Keep this as a story?". */
  answer: (id: string, words: string, typed: string, source: Typed) => Promise<void>,
  turnOffKind: PanelServices['turnOffKind'],
  views?: PanelServices['views'],
  ways?: PanelServices['ways'],
  hooks?: PanelServices['hooks'],
  site?: PanelServices['site'],
  webSearch?: PanelServices['webSearch'],
  /** Writes a why card's draft on their AI; left out, code writes every tap card's. */
  note?: Noting,
  /** Whether their AI is held for the application shown (SPEC 2.4); never, left out. */
  held: () => boolean = () => false,
) {
  const closed = new Set<string>();
  // What their AI gave is kept by whether it was held when asked (SPEC 2.4), so what came while
  // held isn't offered once they choose their AI, nor what it gave once they write their own.
  const slot = (key: string) => (held() ? `held ${key}` : key);
  // An opinion card's views from their AI, asked once by where the card is: none until they come.
  const viewed = new Map<string, readonly string[]>();
  const asked = new Set<string>();

  /** An opinion card with these views to offer, its line's label and words to match. */
  const withViews = (tap: Tap, found: readonly string[]): Tap => {
    const { asks, lineLabel, emptyWords } = opinionAsks(tap.question, found);
    const next: Tap = { ...tap, asks, lineLabel };
    // With views to pick, a tap can make a draft, so the card's usual words are right again.
    delete next.emptyWords;
    if (emptyWords !== undefined) next.emptyWords = emptyWords;
    return next;
  };

  /**
   * Asks their AI for an opinion card's views, once, for the application it's at, and shows them
   * where the card still is.
   */
  const askViews = (place: string, question: string, application?: UsageApplication) => {
    const at = slot(place);
    if (views === undefined || asked.has(at)) return;
    asked.add(at);
    void views(question, application)
      .catch((): readonly string[] => [])
      .then((found) => {
        viewed.set(at, found);
        const seen = desk.seen();
        if (found.length === 0 || seen.is !== 'application' || seen.tap === null) return;
        if (placeOf(seen.tabId, seen.title, seen.tap.question) !== place || seen.tap.closed) return;
        if (slot(place) !== at) return;
        desk.show({ ...seen, tap: withViews(seen.tap, found) });
      });
  };
  // A how-you-work card's ways of working from their AI, where it asks about one, asked once by
  // where the card is: none until they come (DESIGN 6, "What they do, from their AI").
  const wayed = new Map<string, Ways>();

  /** A how-you-work card about a way of working, with what their AI suggests they do to offer. */
  const withWays = (tap: Tap, found: Ways): Tap => {
    // No tool is offered on a card about a way of working, so none is looked for on the resume.
    const { asks, lineLabel } = howAsks(tap.question, undefined, undefined, found);
    return { ...tap, asks, lineLabel };
  };

  /**
   * Asks their AI what a person might do on a how-you-work card's way of working, once, for the
   * application it's at, and offers it where the card still is.
   */
  const askWays = (place: string, question: string, application?: UsageApplication) => {
    const at = slot(place);
    if (ways === undefined || wayed.has(at)) return;
    wayed.set(at, { does: [], uses: [] });
    void ways(question, application)
      .catch((): Ways => ({ does: [], uses: [] }))
      .then((found) => {
        wayed.set(at, found);
        const seen = desk.seen();
        if (found.does.length === 0 || seen.is !== 'application' || seen.tap === null) return;
        if (placeOf(seen.tabId, seen.title, seen.tap.question) !== place || seen.tap.closed) return;
        if (slot(place) !== at) return;
        desk.show({ ...seen, tap: withWays(seen.tap, found) });
      });
  };

  /** The tap card the panel shows now, and where. */
  const shown = () => {
    const seen = desk.seen();
    if (seen.is !== 'application' || seen.tap === null) return undefined;
    return { seen, tap: seen.tap, at: placeOf(seen.tabId, seen.title, seen.tap.question) };
  };

  // A why card's hooks, asked once by its job posting's address: read until they come. Each
  // why card's posting is kept by where the card is, so hooks only ever go on their own job's.
  const hooked = new Map<string, PostingHooks>();
  const reading = new Set<string>();
  const postingOf = new Map<string, string>();

  // The company's site a why card's posting links to, looked for once by the posting's address,
  // and how far reading it has come: none where there's no site of theirs to read, or no AI.
  const sites = new Map<string, SiteStep | null>();
  const finding = new Set<string>();
  // A web search for the company a why card's posting names, looked for once by the posting's
  // address, and how far it has come: none where their AI's search can't be checked, or no AI.
  const searches = new Map<string, SearchStep | null>();
  const seeking = new Set<string>();

  /** The card shown, where it's the why card of the posting at this address. */
  const shownFor = (address: string) => {
    const now = shown();
    return now !== undefined && postingOf.get(now.at) === address ? now : undefined;
  };

  /**
   * Reads a posting's hooks, once, for the application it's at, and offers them where its why
   * card still is.
   */
  const askHooks = (address: string, application?: UsageApplication) => {
    const at = slot(address);
    if (hooks === undefined || reading.has(at)) return;
    reading.add(at);
    void hooks(address, application)
      .catch((): PostingHooks => ({ hooks: [], planted: [] }))
      .then((found) => {
        hooked.set(at, found);
        const now = shownFor(address);
        if (now === undefined || slot(address) !== at) return;
        desk.show({ ...now.seen, tap: { ...now.tap, ...found } });
      });
  };
  /**
   * Where reading a posting's site has come to, kept as it was held when asked (`at`), shown where
   * its why card still is and still is so.
   */
  const siteNow = (address: string, at: string, step: SiteStep | null) => {
    sites.set(at, step);
    const now = shownFor(address);
    if (now !== undefined && step !== null && slot(address) === at)
      desk.show({ ...now.seen, tap: { ...now.tap, site: step } });
  };
  /** Looks for the site a posting links to, once, for its why card to ask to read. */
  const findSite = (address: string) => {
    const at = slot(address);
    if (site === undefined || finding.has(at)) return;
    finding.add(at);
    void site
      .find(address)
      .catch(() => undefined)
      .then((found) => {
        siteNow(address, at, found === undefined ? null : { ...found, step: 'ask' });
      });
  };
  /** Where a posting's web search has come to, kept and shown as a site's reading is. */
  const searchNow = (address: string, at: string, step: SearchStep | null) => {
    searches.set(at, step);
    const now = shownFor(address);
    if (now !== undefined && step !== null && slot(address) === at)
      desk.show({ ...now.seen, tap: { ...now.tap, search: step } });
  };
  /** Looks for a web search to offer for the company a posting names, once. */
  const findSearch = (address: string) => {
    const at = slot(address);
    if (webSearch === undefined || seeking.has(at)) return;
    seeking.add(at);
    void webSearch
      .find(address)
      .catch(() => undefined)
      .then((found) => {
        searchNow(address, at, found === undefined ? null : { ...found, step: 'ask' });
      });
  };
  /**
   * The panel as it's to be shown, with what came for its tap card as it came: the posting's
   * hooks, how far reading the company's site and its web search have come, and an opinion's
   * views, each kept here.
   * What waits on the page (a run, or a list opened for its choices) shows the panel as it found
   * it once it's done, and what came meanwhile would be lost. The same object where nothing has
   * come since.
   */
  const latest = (seen: Seen): Seen => {
    if (seen.is !== 'application' || seen.tap === null) return seen;
    const { tap } = seen;
    const place = placeOf(seen.tabId, seen.title, tap.question);
    const posting = postingOf.get(place);
    const found = posting === undefined ? undefined : hooked.get(slot(posting));
    const siteStep = posting === undefined ? undefined : sites.get(slot(posting));
    const searchStep = posting === undefined ? undefined : searches.get(slot(posting));
    const views = viewed.get(slot(place));
    let next = tap;
    if (tap.kind === 'why' && found !== undefined && tap.hooks !== found.hooks) {
      next = { ...next, ...found };
    }
    if (
      tap.kind === 'why' &&
      siteStep !== undefined &&
      siteStep !== null &&
      tap.site !== siteStep
    ) {
      next = { ...next, site: siteStep };
    }
    if (
      tap.kind === 'why' &&
      searchStep !== undefined &&
      searchStep !== null &&
      tap.search !== searchStep
    ) {
      next = { ...next, search: searchStep };
    }
    // Ways of working come once a card, so a card asking what they do has them already.
    const doing = wayed.get(slot(place));
    if (
      tap.kind === 'how-you-work' &&
      !tap.closed &&
      tap.offered.length === 0 &&
      doing !== undefined &&
      doing.does.length > 0 &&
      !tap.asks.some(({ id }) => id === 'what')
    ) {
      next = withWays(next, doing);
    }
    // Views come once a card, so a card asking which is closest has them already.
    if (
      tap.kind === 'opinion' &&
      !tap.closed &&
      views !== undefined &&
      views.length > 0 &&
      !tap.asks.some(({ id }) => id === 'view')
    ) {
      next = withViews(next, views);
    }
    return next === tap ? seen : { ...seen, tap: next };
  };

  /** Closes the card shown, for the question's own card to ask it, where it's still to answer. */
  const close = () => {
    const now = shown();
    if (now === undefined) return undefined;
    closed.add(now.at);
    desk.show({ ...now.seen, tap: { ...now.tap, closed: true } });
    return now;
  };

  return {
    latest,

    /** The tap card a look shows, on the question the application's capture went to. */
    tapOf: (
      {
        tabId,
        title,
        address,
        why,
      }: {
        tabId: number;
        title: string;
        /** Where the job's posting is read from, for a why card's hooks. */
        address?: string | undefined;
        /** What drew them to the job, where they said as they saved it: a why card opens with it. */
        why?: Why | undefined;
      },
      card: Card,
      answers: Answers,
      kind: TapKind,
      bank: {
        /** The answer bank's entries: a skill check offers the stories among them that show it. */
        entries: readonly BankEntry[];
        /** What they want next, in their own words, where the bank has it: for about you. */
        wants?: string | undefined;
        /** Whether they have an AI: a why card's draft is then their AI's. */
        canWrite?: boolean;
        /** Their AI's taps for the question, where it sorted it: a tool's uses. */
        taps?: readonly string[];
      } = { entries: [] },
    ): Applying['tap'] => {
      if (taps === undefined) return null;
      const facts = tapFacts(card.question, kind, {
        profile: answers.profile,
        profiles: answers.profiles,
        entries: bank.entries,
        wants: bank.wants,
        today: answers.today ?? new Date(),
        views: viewed.get(slot(placeOf(tabId, title, card.question))),
        taps: bank.taps,
        ways: wayed.get(slot(placeOf(tabId, title, card.question))),
        why,
      });
      if (facts === undefined) return null;
      // Each request their AI is asked for the card counts toward this application's (SPEC 4.14).
      const application = applicationAt(address, title);
      if (kind === 'opinion') {
        askViews(placeOf(tabId, title, card.question), card.question, application);
      }
      // A way of working: what they might do, where no tool on the resume is asked about.
      if (kind === 'how-you-work' && facts.offered.length === 0 && bank.canWrite === true) {
        askWays(placeOf(tabId, title, card.question), card.question, application);
      }
      // A why card's hooks, its company's site and a web search, where there's a posting to read.
      let offering: PostingHooks | { hooks: 'reading' } | undefined;
      let siteStep: SiteStep | undefined;
      let searchStep: SearchStep | undefined;
      if (kind === 'why' && hooks !== undefined && address !== undefined) {
        postingOf.set(placeOf(tabId, title, card.question), address);
        offering = hooked.get(slot(address)) ?? { hooks: 'reading' };
        askHooks(address, application);
        // The site's and the search's questions are the hooks' too, so they come only with them.
        siteStep = sites.get(slot(address)) ?? undefined;
        findSite(address);
        searchStep = searches.get(slot(address)) ?? undefined;
        findSearch(address);
      }
      return {
        id: card.id,
        question: card.question,
        kind,
        ...facts,
        ...offering,
        ...(siteStep === undefined ? {} : { site: siteStep }),
        ...(searchStep === undefined ? {} : { search: searchStep }),
        ...(kind === 'why' && note !== undefined && bank.canWrite === true
          ? { byAi: true as const }
          : {}),
        profileId: answers.profile?.id ?? null,
        ...(kind === 'how-you-work' &&
        answers.profile !== undefined &&
        (answers.profiles?.length ?? 0) > 1
          ? { profileName: answers.profile.name }
          : {}),
        closed: closed.has(placeOf(tabId, title, card.question)),
      };
    },

    /**
     * The why card's draft on their AI, as its "Write it" asks (`noting`): from the card shown now,
     * with the hooks it offers, what they said for each part what drew them can't answer, and its
     * field's limit and hint, logged against its application. Nothing where it has no AI to write
     * it, or the card has gone.
     */
    writeWhy: (
      tapped: Tapped,
      line: string,
      said: PartWords,
      signal: AbortSignal,
    ): Promise<string | undefined> => {
      const now = shown();
      if (note === undefined || now?.tap.byAi !== true) return Promise.resolve(undefined);
      const { seen, tap, at } = now;
      const field = seen.steps.find((step) => step.field.id === tap.id)?.field;
      const application = applicationAt(postingOf.get(at), seen.title);
      return note(
        {
          question: tap.question,
          tapped,
          line,
          said,
          hooks: hooksOf(tap),
          maxLength: field?.limits.maxLength,
          hint: field?.hint,
        },
        { signal, application },
      );
    },

    /**
     * Their answer from the card: into the form, as any card's goes, then, where it went in, the
     * card closed and the answer kept on its kind's shelf with what they tapped. Keeping it can
     * fail without the answer failing.
     */
    use: async ({
      words,
      tapped,
      line,
      drafted,
    }: {
      words: string;
      tapped: Tapped;
      line: string;
      drafted: string;
    }): Promise<void> => {
      const now = shown();
      if (now === undefined) return;
      // What they typed of it, for "Keep this as a story?": their line, and what they changed of
      // the draft the card wrote, whoever wrote it.
      const source: Typed = words === drafted.trim() ? 'typed' : 'edited-draft';
      // The answer goes in first, so the question's own card never shows for a moment meanwhile;
      // where the page refuses it, that card then asks it, with what went wrong.
      await answer(now.tap.id, words, typedOf(words, drafted, line), source);
      // Only an answer that went in closes the card and is kept. One that didn't (the panel busy,
      // or the page refusing it) leaves the card with their draft, or the question set aside to
      // answer on the page, as any card's refused answer is.
      const after = desk.seen();
      const took =
        after.is === 'application' &&
        !stepsLeft(after.steps).some(({ field }) => field.id === now.tap.id);
      if (!took) return;
      close();
      // An opinion, a skill check or why has no shelf here: it's kept as its answer, under its
      // question, as any card's is (`KeptTapKind`).
      const { kind } = now.tap;
      if (kind === 'opinion' || kind === 'skill-check' || kind === 'why') return;
      const kept = await taps
        ?.keep({
          kind,
          words,
          taps: Object.values(tapped).flat(),
          profileId: now.tap.profileId,
        })
        .catch(() => undefined);
      // Kept for the profile forms get alone, where there are others: offered for every one.
      const name = now.tap.profileName;
      if (kept === undefined || name === undefined || taps?.share === undefined) return;
      const later = desk.seen();
      if (later.is !== 'application' || later.tabId !== now.seen.tabId) return;
      if (later.title !== now.seen.title) return;
      desk.show({
        ...later,
        shared: { id: kept.id, name, profileId: now.tap.profileId, every: false, state: 'done' },
      });
    },

    /**
     * "Keep it for every profile" under the last how-you-work answer kept, or "Keep it for <name>
     * only" once it is: saved, then said; where it can't be, it stays as it was and says so.
     */
    share: async (every: boolean): Promise<void> => {
      const seen = desk.seen();
      if (seen.is !== 'application' || seen.shared === undefined || taps?.share === undefined)
        return;
      const was = seen.shared;
      if (was.state === 'saving') return;
      desk.show({ ...seen, shared: { ...was, state: 'saving' } });
      const saved = await taps.share(was.id, every ? null : was.profileId).then(
        () => true,
        () => false,
      );
      const after = desk.seen();
      if (after.is !== 'application' || after.shared?.id !== was.id) return;
      desk.show({
        ...after,
        shared: saved ? { ...was, every, state: 'done' } : { ...was, state: 'failed' },
      });
    },

    /**
     * The why card's press on its company's site: read once, the browser asked first where it
     * hasn't let fillfree yet, before anything is awaited, as a browser asks only while it
     * handles the press (`createSiteAccess`); asked again after a no. Its hooks come under the
     * posting's.
     */
    readSite: (): void => {
      const now = shown();
      const address = now === undefined ? undefined : postingOf.get(now.at);
      if (now === undefined || site === undefined || address === undefined) return;
      const at = slot(address);
      const step = sites.get(at);
      // Asked again after a no at the browser, as the question stays, and after it couldn't be read.
      if (step?.step !== 'ask' && step?.step !== 'refused' && step?.step !== 'failed') return;
      const { domain } = step;
      const read = site.read(address, applicationAt(address, now.seen.title));
      siteNow(address, at, { domain, step: 'reading' });
      void read
        .catch(() => ({ read: false }) as const)
        .then((result) => {
          siteNow(
            address,
            at,
            result === 'refused'
              ? { domain, step: 'refused' }
              : result.read
                ? { domain, step: 'read', hooks: result.hooks, planted: result.planted }
                : { domain, step: 'failed' },
          );
        });
    },

    /**
     * The why card's press on its web search: run once, on their AI, which charges for it. Its
     * hooks come under the posting's and the site's.
     */
    searchWeb: (): void => {
      const now = shown();
      const address = now === undefined ? undefined : postingOf.get(now.at);
      if (now === undefined || webSearch === undefined || address === undefined) return;
      const at = slot(address);
      const step = searches.get(at);
      if (step?.step !== 'ask' && step?.step !== 'failed') return;
      const { name, account, price } = step;
      searchNow(address, at, { name, step: 'searching' });
      void webSearch
        .run(address, applicationAt(address, now.seen.title))
        .catch(() => ({ read: false }) as const)
        .then((result) => {
          searchNow(
            address,
            at,
            result.read
              ? { name, step: 'read', hooks: result.hooks, planted: result.planted }
              : { name, step: 'failed', account, price },
          );
        });
    },

    /** Opens a tap card closed at a question again, as the person asked for it on its own card. */
    reopen: (tabId: number, title: string, question: string): void => {
      closed.delete(placeOf(tabId, title, question));
    },

    /** They'd rather write it themselves: the question's own card asks it. */
    type: (): void => {
      close();
    },

    /**
     * "Don't ask me this kind again": kept as a setting, and the question's own card asks it. Where
     * it can't be kept, the card stays, and says it'll ask again.
     */
    turnOff: async (): Promise<void> => {
      const now = shown();
      if (now === undefined) return;
      try {
        await turnOffKind?.(now.tap.kind);
      } catch (error) {
        logger.error('Panel: “Don’t ask me this kind again” wasn’t kept', error);
        const after = shown();
        if (after?.at === now.at) {
          desk.show({ ...after.seen, said: { id: now.tap.id, what: 'still-asked' } });
        }
        return;
      }
      if (shown()?.at === now.at) close();
      else closed.add(now.at);
    },
  };
}
