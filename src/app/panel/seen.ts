import type { PlantedInstruction } from '../../ai/planted-instructions';
import type { Mode } from '../../agent/policy';
import type { BankEntry, StoryFields } from '../../bank/entry';
import type { Kept } from '../../bank/kept';
import type { Settled } from '../../bank/settle';
import type { CompanyHere } from '../../companies/here';
import type { NoAiChoice } from '../../companies/no-ai-choice';
import type { Leftover, Theirs } from '../../companies/leftover';
import type { Topic } from '../../engine/classify';
import type { Answers, Step } from '../../engine/plan';
import type { FormPage } from '../../engine/run';
import type { FieldOption } from '../../page/snapshot/fields';
import type { Profile } from '../../profiles/profile';
import type { Moment } from '../../questions/choices/suggested';
import type { QuestionKind } from '../../questions/kind-names';
import type { Broken } from '../../questions/rules';
import type { SiteName } from '../../report/report';
import type { Sorted } from '../../questions/sort';
import type { PostingHooks } from '../../research/ai-hooks';
import type { SearchReading } from '../../research/search-reading';
import type { SiteReading } from '../../research/site-reading';
import type { Answered, Why } from '../../tracker/record';
import type { Sent } from '../../tracker/told';
import type { UsageApplication } from '../../ai/usage-log';
import type { PillChoice } from '../../ui/components/pill-choices';
import type { Checked } from '../../writing/checked';
import type { DraftChange, NewDraftChange } from '../../writing/draft-change';
import type { NotQuite } from '../../writing/not-quite';
import type { Polish, VoiceChoice } from '../../writing/voice';
import type { Answering, Told } from '../../writing/write';
import type { Filled } from '../onboarding/narrate';
import type { Totals } from '../../totals/totals';
import type { OpenedFor } from '../opened-for';
import type { Beside, Turned } from './beside';
import type { KeptOffer } from './cards';
import type { FitHere } from './fit-here';
import type { Proposed } from './proposed';
import type { Adding, RunState } from './run-words';
import type { Wheres } from './story';
import type { Begun, ChoicesAt } from './three-taps';
import type { AboutFacts } from './about-you';
import type { SkillFacts } from './skill-check';
import type { WhyParts } from './why-here';
import type { Hooks, SearchStep, SiteStep } from './HookTicks';
import type { TapQuestion } from './TapCard';
import type { OfferState } from './StoryOffer';
import type { Typed } from './offering';
import type { Whole } from './start';
import type { Ways } from './how-you-work';

/** The kinds of question a tap card asks. */
/**
 * What a question's own card can offer to tap (DESIGN 6, "Taps on a question's own card"): an
 * optional question's is read as its card shows; then the taps their AI gave, those their resume
 * shows apart from the rest, with what the question is likely after and the one question more.
 */
export type OwnTaps = { is: 'unread' } | { is: 'reading' } | TapsRead;

export interface TapsRead {
  is: 'read';
  onResume: readonly string[];
  others: readonly string[];
  after?: string;
  more?: string;
}

export type TapKind = 'how-you-work' | 'about-you' | 'opinion' | 'skill-check' | 'why';

/**
 * The tap kinds whose answers have a shelf in the bank. An opinion or a skill check is kept only
 * as its answer; so is why, at the question, until the panel knows the job it's for: on the why
 * shelf without one, it would read as what they want next.
 */
export type KeptTapKind = Exclude<TapKind, 'opinion' | 'skill-check' | 'why'>;

/*
 * What the side panel's controller is given, and what it shows: its two ends, apart from what
 * it does between them (`application.ts`).
 */

/** What the panel needs from the rest of fillfree, each a stand-in in tests. */
export interface PanelServices {
  /** What the panel is beside, now. */
  look: (at: number, asked: (tabId: number, page: string) => boolean) => Promise<Beside>;
  /**
   * Calls back whenever that may have changed: with nothing for another tab chosen or a tab
   * loaded, and with where it is for a form with another page at the same address. Returns a
   * function that stops it.
   */
  watch: (changed: (turned?: Turned) => void) => () => void;
  /** What the person has told fillfree: their profile and their saved answers. */
  answers: () => Promise<Answers>;
  /**
   * How many profiles the person keeps: with more than one, the ready line says which it fills
   * from. Left out, or where it can't be read, it says none.
   */
  profileCount?: () => Promise<number>;
  /**
   * Where the job at an address is posted, as country and region codes, from its employer's
   * board; nothing where that can't be told. Left out, no question is answered for the job's place.
   */
  whereIs?: (address: string) => Promise<readonly string[] | undefined>;
  /**
   * The company the application at an address is for (SPEC 4.14's company names), whose page has
   * this title: its job's, as the tracker knows it, else its posting's, else the title's; nothing
   * where none is known.
   */
  companyAt?: (address: string, title: string) => Promise<CompanyHere | undefined>;
  /**
   * The fit of the job at an address, whose page has this title, against the profile in use, as
   * the Jobs page gives it (`fitHere`). Left out, failing or none, the panel says nothing of it.
   */
  fitAt?: (address: string, title: string) => Promise<FitHere | undefined>;
  /**
   * Their cover letter for the job at an address, kept for the profile in use, as a file for a
   * form that asks for one (DESIGN 7, "Their cover letter at Fill it"). Left out, failing or
   * none, a form's cover letter is theirs to choose, on its card.
   */
  letterAt?: (address: string, profile: Profile) => Promise<Answers['coverLetter']>;
  /**
   * What drew them to the job at an address, where they said as they saved it: the why card at
   * its question opens with it (SPEC 4.14's why). Left out, failing or none, the card asks it.
   */
  whyAt?: (address: string) => Promise<Why | undefined>;
  /**
   * The applications sent to a company before, the latest first, never the one at this page
   * (`toldTo`): what they told it (SPEC 2.4). Left out, or failing, the panel says nothing of it.
   */
  told?: (company: CompanyHere, address: string) => Promise<readonly Sent[]>;
  /**
   * How far the agent goes by itself, as the person chose it in Settings (SPEC 4.9), for the line
   * under the agent's button. Left out, or failing, it's the default, "Review before submit".
   */
  agentMode?: () => Promise<Mode>;
  /**
   * Whether they've had fillfree fill a form, or its agent apply, before (DESIGN 7, "What goes
   * in, folded once they've filled a form"), and the way to say they have, as a fill starts. Left
   * out, or failing, every row of "What goes in" shows.
   */
  filled?: { before: () => Promise<boolean>; now: () => Promise<void> };
  /** The form in one frame of a tab, for a run. */
  formIn: (tabId: number, frame: string) => FormPage;
  /** Loads a tab again. */
  reload: (tabId: number) => void;
  /** Whether a tab's page holds anything a person put in (`holdsTyped`). */
  typedIn: (tabId: number) => Promise<boolean>;
  /** Opens an address in a tab, as a link pressed there does; left out where it can't. */
  go?: (tabId: number, address: string) => void;
  /** Keeps a profile's resume as a file, for the forms to come; left out where nothing is kept. */
  keepResume?: (profileId: string, file: File) => Promise<unknown>;
  /**
   * Keeps an answer given on a card, under its question as the form words it, for the next form
   * that asks the same (SPEC 4.2): the bank entry that keeps it. Left out where nothing is kept.
   */
  keepAnswer?: (given: {
    question: string;
    topic: Topic;
    words: string;
    /** Where the words name the company they were for, as they write it (`markedIn`). */
    company: string | null;
  }) => Promise<{ id: string }>;
  /**
   * The answers kept from earlier forms, each for the card of the question it answers to offer;
   * left out where nothing is kept.
   */
  kept?: () => Promise<readonly Kept[]>;
  /**
   * Whose names count where an answer is checked before it's put in (SPEC 4.14's company names):
   * the companies they're applying to but the application at this address, and those they've
   * worked at. Left out, none is checked.
   */
  theirs?: (address: string | undefined) => Promise<Theirs>;
  /**
   * The story card's side (SPEC 4.14): what the answer bank holds and the kinds the person turned
   * off, to know which question gets the card, and keeping what it's told, as one entry made the
   * first time and changed after (`id`). Left out, no question gets the card.
   */
  stories?: {
    /** Also whether the person has an AI, to write a draft on a question's card with. */
    asking: () => Promise<{
      entries: readonly BankEntry[];
      notAsked: readonly QuestionKind[];
      canHear: boolean;
      /** What they chose in Settings of how fillfree writes as them, for a draft. */
      chosen: VoiceChoice;
      /** How much a draft changes their words, as Settings has it. */
      polish: Polish;
    }>;
    keep: (story: StoryFields, id?: string) => Promise<{ id: string }>;
    /**
     * Keeps what a question's one tap question was told on the entry it asked about, by its ID
     * (DESIGN 6, "One thing first"). Left out, no question asks one.
     */
    settle?: (entryId: string, settled: Settled) => Promise<unknown>;
    /**
     * What their AI suggests could be tapped to tell a story for a question, from their resume and
     * the job (SPEC 4.14): `where` is where it's taken to be, in words. None where it fails. Its
     * request is logged against the application, where there's one.
     */
    suggest?: (
      question: string,
      where: string | undefined,
      application: UsageApplication | undefined,
    ) => Promise<readonly Moment[]>;
  };
  /**
   * The tap cards' side (SPEC 4.14; DESIGN 6): keeping what a how-you-work card gave on the bank's
   * how-I-work shelf, under the profile in use. Left out, no question gets a tap card. Which
   * question does is chosen from what `stories.asking` reads, as the story card's is.
   */
  taps?: {
    keep: (given: {
      kind: KeptTapKind;
      words: string;
      taps: readonly string[];
      profileId: string | null;
    }) => Promise<{ id: string }>;
    /**
     * Keeps an entry kept from a tap card for every profile (null) or for one profile alone
     * (DESIGN 6, "For every profile"). Left out, nothing offers to.
     */
    share?: (id: string, profileId: string | null) => Promise<void>;
  };
  /**
   * Writes the answer to a question from one entry on the person's AI, checked in code
   * (`writeAnswer`), for the draft on the question's card (SPEC 4.14; DESIGN 6, "A draft on the
   * question's card"): nothing where the request fails, is given up or is stopped. Its request is
   * logged against the application, where there's one. Left out, a question the bank covers is
   * offered the entry's own words.
   */
  write?: (
    answering: Answering,
    asked: { signal: AbortSignal; application?: UsageApplication },
  ) => Promise<Checked | undefined>;
  /**
   * The drafts they changed (DESIGN 6, "Their changes teach it"): one kept as they fill it in,
   * and those kept under the profile in use, newest first, read before each draft is written,
   * for how they write and as examples. Left out, none is kept and no request carries any.
   */
  changes?: {
    /** Keeps one, giving it back with its ID. */
    keep: (change: NewDraftChange) => Promise<DraftChange>;
    /** Drops one kept before, by its ID, as its card is filled in again. */
    drop: (id: string) => Promise<unknown>;
    under: (profileId: string | null) => Promise<readonly DraftChange[]>;
  };
  /**
   * What a "Not quite me" reason teaches, kept as their choice in Settings (DESIGN 6):
   * the end of a trait, or how much a draft changes their words. Left out, a reason still has the
   * draft written again, as one that can't be kept does, and nothing is said of it.
   */
  reasons?: {
    choose: (end: VoiceChoice) => Promise<unknown>;
    polish: (polish: Polish) => Promise<unknown>;
  };
  /**
   * The tracker's records (SPEC 4.11): a question's draft, as they fill it in, or a card's answer,
   * kept in its application's record, and the bank entry it came from (`from`, its ID), where
   * it's one, noting that application as one that used it (SPEC 4.14); and how their answers to
   * questions like it opened at other applications (`openingsFor`), read before its draft is
   * written, so it opens otherwise (SPEC 4.14); and what an application sent by hand was sent
   * with, for the answers typed on its page to be offered to keep. Left out, nothing is kept, no
   * draft is held to an opening, and nothing typed on a page is offered.
   */
  records?: {
    keep: (application: UsageApplication, answered: Answered, from?: string) => Promise<unknown>;
    openings: (
      question: string,
      address: string,
      kind?: QuestionKind,
    ) => Promise<readonly string[]>;
    /** The answers an application was sent with, by its record's ID; none where it isn't kept. */
    sent: (id: string) => Promise<readonly Answered[] | undefined>;
    /** Notes an application, by its record's ID, as one that used an entry (SPEC 4.14). */
    used: (entry: string, id: string) => Promise<unknown>;
  };
  /**
   * Turns a kind of question off, from any capture card's "Don't ask me this kind again" (SPEC
   * 4.14): kept as a setting, so no capture card opens for it until Settings asks it again.
   */
  turnOffKind?: (kind: QuestionKind) => Promise<unknown>;
  /**
   * Views a person could hold on an opinion question, from their AI (`viewsFor`), for the opinion
   * card to offer; none where there's no AI or it fails, and the card asks for their view in a
   * line. Left out, it always does. Its request is logged against the application the card is at,
   * where there's one (SPEC 4.14's request budget), as are the why card's below.
   */
  views?: (question: string, application?: UsageApplication) => Promise<readonly string[]>;
  /**
   * What a person might do on a way-of-working question, and what for, from their AI (`waysFor`),
   * for the how-you-work card to offer (DESIGN 6, "What they do, from their AI"); none where
   * there's no AI or it fails, and the card asks how they do it in a line. Left out, it always
   * does. Its request is logged against the application the card is at, as the views' is.
   */
  ways?: (question: string, application?: UsageApplication) => Promise<Ways>;
  /**
   * The kind of an open question whose wording doesn't say it, or asks a fact, and its taps, from
   * their AI in one request (SPEC 4.14; `sortQuestion`): nothing where there's no AI or the request
   * fails, and its own card then asks it with an empty box, and `held` where their AI is held, so
   * it can be read once it's let go. Left out, none is ever sorted. Its request is logged against
   * the application, as the views' is.
   */
  sort?: (question: string, application?: UsageApplication) => Promise<Sorted | 'held' | undefined>;
  /**
   * Each of a form's questions that a question of an answer kept before asks the same as, to that
   * question, from their AI in one request, questions only (`matchKept`; DESIGN 7, "Earlier
   * answers to a question asked another way"). It fails where the request does. Left out, none
   * is ever matched. Its request is logged against the application, as a sort's is.
   */
  match?: (
    now: readonly string[],
    earlier: readonly string[],
    application?: UsageApplication,
  ) => Promise<ReadonlyMap<string, string>>;
  /**
   * The company's hooks in the job's posting at this address (SPEC 4.14, "Company research for
   * "why us""; `hooksFor`), for the why card to offer: its own words, or what their AI finds in
   * it, checked, with the lines in it written for an AI where their AI read it. None where the
   * posting can't be read. Left out, the why card offers none.
   */
  hooks?: (
    address: string,
    application?: UsageApplication,
    /** Read in code alone, asking their AI nothing, where `withAi` is false (SPEC 2.4's hold). */
    how?: { withAi: boolean },
  ) => Promise<PostingHooks>;
  /**
   * An employer that asks applicants not to use AI (SPEC 2.4; DESIGN 6, "An employer that asks for
   * no AI"): the sentence in the job's posting at this address that asks it, read in code
   * (`noAiAsked`), none where it doesn't or can't be read; and what the person chose at a
   * company, none where they haven't. Left out, only the form's own words are read for it, and
   * what they choose holds for that application alone.
   */
  noAi?: {
    asked: (address: string) => Promise<string | undefined>;
    chosenAt: (company: string) => Promise<NoAiChoice | undefined>;
    /**
     * Keeps what they chose at a company, in place of what they chose there before: whether it
     * was kept, as it isn't for a name with no words.
     */
    keep: (company: string, choice: NoAiChoice) => Promise<boolean>;
  };
  /**
   * The company's own site, for the why card to read at a press (SPEC 4.14 with 2.7; `siteOf`,
   * `readSite`). Left out, or with no `hooks`, the card never asks.
   */
  site?: {
    /**
     * Where the job's posting at this address links to the company's site, and an AI is connected
     * to read it with: its domain, and whether the browser lets fillfree read it yet. None else.
     */
    find: (address: string) => Promise<{ domain: string; allowed: boolean } | undefined>;
    /**
     * Reads it: asks the browser first where it hasn't let fillfree yet, before anything is
     * awaited, as a browser asks only while it handles the press. What reading it gave, or that
     * the browser said no.
     */
    read: (address: string, application?: UsageApplication) => Promise<SiteReading | 'refused'>;
  };
  /**
   * A web search for the company, for the why card to run at a press (SPEC 4.14;
   * `searchCompany`). Left out, or with no `hooks`, the card never asks.
   */
  webSearch?: {
    /**
     * Where the job's posting at this address names the company and their AI's search quotes the
     * pages it finds: the company's name as the posting writes it, whose account pays for the
     * search by its provider's name, and about what, in US dollars (`searchPrice`). None else.
     */
    find: (
      address: string,
    ) => Promise<{ name: string; account: string; price?: number | undefined } | undefined>;
    /** Runs it: the hooks it found and the lines it quoted written for an AI, or nothing read. */
    run: (address: string, application?: UsageApplication) => Promise<SearchReading>;
  };
  /**
   * The day's totals (SPEC 2.9), where each run of "Fill it" is counted by its site. Left out,
   * nothing is counted.
   */
  totals?: Pick<Totals, 'count'>;
  /** Milliseconds between two fields of a run; none when left out. */
  pace?: () => number;
  now?: () => Date;
  /** Waits that long, in milliseconds; a test's own clock in tests. */
  wait?: (ms: number) => Promise<void>;
}

/** An employer's rule against AI at an application, and what the person chose (SPEC 2.4). */
export interface NoAiHere {
  /** The sentence that asks applicants not to use AI, as the posting or the form writes it. */
  said: string;
  /** The company, where it's known: what they choose is kept for it. */
  company?: string;
  /** What they chose there: to write the answers themselves, or to use their AI anyway. */
  chose?: NoAiChoice;
  /** They pressed "Change": the choices show again until they press one. */
  changing?: true;
}

/** What they told this company before (SPEC 2.4; DESIGN 6, "What you told them"). */
export interface ToldHere {
  /** The company, by the name fillfree puts in answers here, else its record's. */
  company: string;
  /** Each application sent to it, the latest first. */
  sent: readonly Sent[];
  /** The profile this form fills from, where there's one: one sent with another says so. */
  profileId?: string;
}

/** What the panel shows. */
export type Seen =
  /** Not looked yet: the panel has only just opened. */
  | { is: 'looking' }
  /** No application beside it: in the tab named, where there's one showing. */
  | { is: 'elsewhere'; tabId?: number }
  /** An application page the tab is still loading, and the job it was opened for, if one. */
  | { is: 'loading'; tabId: number; job?: OpenedFor }
  /**
   * A page opened to apply for a job, with no form on it that fillfree reads: where it can't see
   * the page (`hidden`), with an address on the site to ask for, if it's one to ask for.
   */
  | { is: 'opened'; tabId: number; job: OpenedFor; hidden: boolean; allow?: string }
  | { is: 'unread'; tabId: number }
  /** A page fillfree reads only when the person asks, not asked yet. */
  | { is: 'ask'; tabId: number; page: string }
  /** A page with a form on a site the person hasn't allowed fillfree on yet. */
  | { is: 'allow'; tabId: number; address: string }
  /** The page's script answered, and it went wrong. */
  | { is: 'failed' }
  | {
      is: 'application';
      tabId: number;
      /** The name the script in the form's frame answers under. */
      frame: string;
      title: string;
      /** The job, from the page's title less the board's words and the company's name (`jobNamed`). */
      job: string;
      /**
       * The site the page is on, as a report names it (a job board's name, or "another site"),
       * where the page's address is known: never the address itself.
       */
      site?: SiteName;
      /**
       * The address of the page the form is on (its frame's), where its application is kept and
       * its job is looked up and saved, where it's known.
       */
      address?: string;
      /** The form as it's planned now: as read, then as each fill and the run's end leave it. */
      steps: readonly Step[];
      /**
       * With no question read, whether the form is still expected: the address is a form's own, and
       * the panel is looking again by itself for the page to draw it.
       */
      coming?: true;
      /**
       * What a run will put in, from the plan as it stands, for the person to see before they
       * say "Fill it" (SPEC 4.7): before a run, or what's left of one after a stop.
       */
      proposed: readonly Proposed[];
      run: RunState;
      /** What fillfree filled on this visit to the page, for the log. */
      filled: readonly Filled[];
      /**
       * The fields a run filled on this visit that it isn't sure of, by their IDs: a value bent to
       * fit, as a year written as a whole date. They're marked on the page with what's left
       * (`rings.ts`).
       */
      unsure: readonly string[];
      /**
       * The questions set aside on this visit, by their fields' IDs: skipped, refused by the
       * page, or a list whose choices couldn't be read.
       */
      aside: readonly string[];
      /** Those of them they skipped, at its card's "Skip": the rest are for the page. */
      skipped: readonly string[];
      /**
       * What just went wrong with a question, until the next answer or skip: the page didn't take
       * its answer, or its list gave no choices when opened; or it's in the form and wasn't kept,
       * a story told for it wasn't, its kind wasn't turned off, or what they chose where the
       * employer asks for no AI wasn't kept for the next time.
       */
      said: {
        id: string;
        what:
          | 'refused'
          | 'unread'
          | 'unattached'
          | 'too-big'
          | 'unchanged'
          | 'unkept'
          | 'story-unkept'
          | 'still-asked'
          | 'choice-unkept';
      } | null;
      /**
       * The question whose list is being opened on the page now, to read its choices. Its card
       * waits until they're read.
       */
      opening: string | null;
      /**
       * The boxes that list only what's typed into them, by their fields' IDs: opened, they
       * showed nothing. Their cards search them (`search`).
       */
      typed: readonly string[];
      /** What the last search of such a box found: its field, the words searched, what it listed. */
      found: { id: string; words: string; options: readonly FieldOption[] } | null;
      /** Whether fillfree has the resume's own file: its card says so where it hasn't. */
      resumeKept: boolean;
      /**
       * The answers kept from earlier forms, as they were when the page was looked at: a card
       * offers the one to its question where "Fill it" can't put it in, and the one to a question
       * their AI matched its question to (`asked`).
       */
      kept: readonly KeptOffer[];
      /**
       * What an answer on a card is checked against before it's put in (SPEC 4.14's company
       * names): none where whose names count can't be read.
       */
      leftover: Leftover | null;
      /** Whether a run on this visit filled anything that can be asked to be taken out again. */
      undoable: boolean;
      /** Whether an answer was given on a card on this visit, and so can be gone back to. */
      changeable: boolean;
      /**
       * Whether a delicate question's card offers to say their answer again in a tone (SPEC 2.4):
       * their AI writes here.
       */
      canTone: boolean;
      /**
       * Where the employer asks applicants not to use AI and they have an AI connected (SPEC 2.4):
       * the sentence that asks it, as written; the company, where it's known; and what they chose
       * there, where they have. Until they choose their AI, nothing here goes to it. None else.
       */
      noAi: NoAiHere | null;
      /** Where they've sent an application to this company before, what they told it; else none. */
      told: ToldHere | null;
      /** The agent's mode as the person chose it when the page was looked at (SPEC 4.9). */
      agentMode: Mode;
      /** Whether they'd had fillfree fill a form, or apply, before the page was looked at. */
      filledBefore: boolean;
      /** The job's fit against the profile in use, where its posting gives one. */
      fit?: FitHere;
      /**
       * The company the application is for, by the name fillfree puts in answers here, where it's
       * known: over the heading.
       */
      company?: string;
      /**
       * The answer being gone back to: its question as it was asked, and what was answered. Its
       * card is shown again in place of the next one, until it's changed or kept.
       */
      changing: { step: Step; was: string } | null;
      /**
       * The questions the agent's run stopped for the person on, by their fields' IDs, while its
       * stop holds this form (DESIGN 6, "The agent's stop for the person's answers"): those alone
       * are asked on cards then, whatever the panel's own run has done. None at any other time.
       */
      held?: readonly string[];
      /**
       * The form's fields that still hold what fillfree put in before this view's own fill, by ID:
       * what the agent's runs filled on this visit (DESIGN 7, "The agent's run has a fill's ways
       * back"), and what an undo couldn't take out. Counted as filled with the panel's own in
       * every count of the form. Left out where there's nothing of either.
       */
      stillIn?: readonly string[];
      /**
       * The same of the jobs and schools the agent's runs put in whole, on a form that takes them one
       * at a time, by their places in the profile: counted beside the fields, as a fill's are.
       */
      wholeIn?: readonly Whole[];
      /**
       * The question that gets the story card (SPEC 4.14), by its field's ID and in the form's
       * words, with what the card offers: what can be tapped at each step, and where it could have
       * happened. Once the card is closed, what the person told it, which the question's own card
       * offers to use. None where no question gets the card.
       */
      story: {
        id: string;
        question: string;
        choicesAt: ChoicesAt;
        /** What their AI suggests could be tapped: none until it comes, or with no AI. */
        theirs: readonly Moment[];
        wheres: Wheres;
        /** Whether their AI writes the answer from it, or it's what they tapped. */
        writes: boolean;
        /** What the profile in use names, and its skills: nobody, where they say one themselves. */
        known: readonly string[];
        /**
         * The card as they left it, where they've begun: as it is now and not as this look found it,
         * as another card can take its place for a while with no new look ("Change my last answer").
         */
        begun: () => Begun | undefined;
        closed: boolean;
        told: string;
      } | null;
      /**
       * The questions whose capture card the person may ask for on their own card (DESIGN 6,
       * "Other ways to answer"), by field ID: the story card for "a time when", the tap card for
       * the others. None where the panel can't show the card.
       */
      tellable: Readonly<Record<string, 'story' | 'taps'>>;
      /**
       * The open questions whose own card can offer taps from their AI (DESIGN 6, "Taps on a
       * question's own card"), by field ID, with what it said. None for one that has a capture
       * card's kind, or that nothing came for.
       */
      ownTaps: Readonly<Record<string, OwnTaps>>;
      /**
       * The questions a draft may be written for from the resume (DESIGN 6, "Other ways to
       * answer"), by field ID: with their AI writing here, of a kind a resume speaks to, where a
       * line of it shares a word with the question. Their card offers it only while nothing from
       * the bank is in the box.
       */
      resumable: readonly string[];
      /**
       * The open questions an entry of theirs would answer but for one piece, each asking it in
       * its box's place (SPEC 4.14, "If one piece is missing, it asks one tap question"; DESIGN 6,
       * "One thing first"). None for a question with a draft, a capture card or an earlier form's
       * answer, nor one they said they'd type themselves.
       */
      oneTaps: readonly OneTap[];
      /**
       * The questions their AI is still matching to answers kept before, by field ID: an earlier
       * answer may come for each, and its card then shows no draft.
       */
      matching: readonly string[];
      /**
       * Whether a story was said not to answer one of these questions: no more is written ahead then
       * until a card is up, as they may leave the form before one is.
       */
      hasRefusal: boolean;
      /**
       * The question that gets the tap card for how you work (SPEC 4.14), by its field's ID and
       * in the form's words, with its tap questions, its line's label, the tools it offered and
       * the profile in use. Once it's closed, the question's own card asks it. None where no
       * question gets it: an application has one capture card at most, this or the story card.
       */
      tap: {
        id: string;
        question: string;
        kind: TapKind;
        asks: readonly TapQuestion[];
        lineLabel: string;
        /** What "Write it" says with nothing to write from, where the kind says otherwise. */
        emptyWords?: string;
        /** How you work: the tools it offered, the first the question's own. */
        offered: readonly string[];
        /** About you: what the resume and the bank give its draft. */
        about: AboutFacts;
        /** A skill check: the skill, the months the resume gives it, and the stories showing it. */
        skill?: SkillFacts;
        /**
         * Why: the company's hooks to tick, or that its job's posting is still read. None where
         * there's no posting to read.
         */
        hooks?: Hooks;
        /** Why: the lines in the job's posting written for an AI, where their AI read it. */
        planted?: readonly PlantedInstruction[];
        /**
         * Why: the company's own site, where the posting links to one and there's an AI to read
         * it with, and how far reading it has come.
         */
        site?: SiteStep;
        /**
         * Why: a web search for the company, where the posting names it and their AI's search
         * quotes the pages it finds, and how far it has come.
         */
        search?: SearchStep;
        /** Why: their AI writes the draft (`writeTaps`), where they have one; code, where not. */
        byAi?: true;
        /**
         * Why: the question's parts, and those what drew them answers; any other gets a box of its
         * own (DESIGN 6, "A part what drew them can't answer").
         */
        parts?: WhyParts;
        /** Why: the line they wrote as they saved the job, in its box as the card opens. */
        line?: string;
        profileId: string | null;
        /**
         * How you work, where they keep more than one profile: the name of the one forms get, which
         * the answer is kept for alone.
         */
        profileName?: string;
        closed: boolean;
      } | null;
      /**
       * "Keep this as a story?" (SPEC 4.14's passive capture): the new facts in an answer they
       * typed or a draft they changed, how they came, and where the offer stands. None where
       * nothing is offered.
       */
      storyOffer: { facts: readonly string[]; source: Typed; state: OfferState } | null;
      /**
       * The last how-you-work answer kept on this page for one profile alone, offered for every
       * profile (DESIGN 6, "For every profile"). None where they keep one profile.
       */
      shared?: Shared;
      /**
       * The open questions the answer bank covers (SPEC 4.14, "Ask only what's missing"), each with
       * the draft its own card offers, written from one entry.
       */
      drafts: readonly Draft[];
      /**
       * What the last undo left in: the fields whose answers it couldn't take out, each with its
       * question in the form's words, for the person to change on the page. None, where all of
       * it came out.
       */
      undone: readonly LeftIn[] | null;
      /** How many fields the last undo emptied, while `undone` says how it went. */
      emptied?: number;
      /** The jobs and schools it took out, on a form that takes them one at a time. */
      tookOut?: Adding;
    };

/** A field an undo couldn't take fillfree's answer out of: its ID and its question. */
export interface LeftIn {
  id: string;
  asked: string;
}

/** A how-you-work answer kept for one profile, and whether it's every profile's now. */
export interface Shared {
  /** The entry, by its ID. */
  id: string;
  /** The profile it was kept for, by name and ID. */
  name: string;
  profileId: string | null;
  /** Whether it's kept for every profile now. */
  every: boolean;
  /** Whether a change is being saved, or the last one failed and nothing changed. */
  state: 'done' | 'saving' | 'failed';
}

/**
 * A question's draft (DESIGN 6, "A draft on the question's card"), by its field's ID: the entry
 * it's written from, and how far it's come. One `waiting` is written once its card shows; `own` is
 * the entry's own words, without an AI, or where writing failed or code didn't take the draft.
 */
export interface Draft {
  id: string;
  /** The entry, by its name as the Stories page shows it (`nameOf`): empty for one with none. */
  from: { id: string; name: string; shelf: Told['shelf'] };
  /**
   * Waiting to be written, being written, written, or the entry's own words. A draft from the
   * resume may end with none: `unanswered` where their AI says the line doesn't
   * answer the question, `failed` where the request fails. Its box keeps what was in it.
   */
  state: 'waiting' | 'writing' | 'written' | 'own' | 'unanswered' | 'failed';
  words: string;
  /** The question's rules a written draft breaks, for the card to say (`brokenBy`). */
  broken: readonly Broken[];
  /**
   * On the story card's payoff, what else the story just told covers: its themes other than the
   * question's, by name ("helping someone"), none where it's on that alone.
   */
  covers?: readonly string[];
  /**
   * Where another ready story fits the question (DESIGN 6, "Another story"), for "Use another
   * story": whether this draft is from the best fit, or from a story swapped to.
   */
  swap?: 'best' | 'another';
  /**
   * A story's draft swapped away from and back to: what was in its box as they left it, their
   * changes too, apart from the draft's own words, so what they typed is still theirs.
   */
  box?: string;
  /**
   * The reason they gave with "Not quite me" (DESIGN 6), from when they give it: the card has no
   * more after it. What it taught is said once that's kept as their choice (`taught`).
   */
  notQuite?: { reason: NotQuite; taught: boolean };
  /**
   * Where nothing came of writing it ahead of its card (`aheadOf`): it waits for its card now, which
   * asks their AI once more.
   */
  missed?: true;
}

/**
 * A question's one tap question, by its field's ID: the entry its draft will be written from, by
 * its name as the Stories page shows it (`nameOf`), and the one piece it asks.
 */
export interface OneTap {
  id: string;
  from: { id: string; name: string; shelf: Told['shelf'] };
  /**
   * Where the story happened, of the places the story card offers; whether a fact heard in it is
   * right; or which of the two figures their entries give is, in the order they're kept.
   */
  ask:
    | { piece: 'where'; choices: readonly PillChoice[] }
    | { piece: 'fact'; fact: string }
    | { piece: 'which'; figures: readonly [string, string] };
  /** Whether keeping the last answer failed: the card says so, and asks it again. */
  failed: boolean;
}

/** An answer to a one tap question: a place by its choice's ID, yes or no, or a figure by place. */
export type OneTapAnswer =
  | { piece: 'where'; choice: string }
  | { piece: 'fact'; right: boolean }
  | { piece: 'which'; picked: 0 | 1 };

/** The panel beside an application page: what every thing it does there starts from. */
export type Applying = Extract<Seen, { is: 'application' }>;
