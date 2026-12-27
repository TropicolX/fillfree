import type { UsageApplication } from '../../ai/usage-log';
import type { Mode } from '../../agent/policy';
import type { Counted } from '../../totals/totals';
import type { Answers } from '../../engine/plan';
import type { FormPage } from '../../engine/run';
import type { BankEntry, StoryFields } from '../../bank/entry';
import type { Settled } from '../../bank/settle';
import type { CompanyHere } from '../../companies/here';
import type { NoAiChoice } from '../../companies/no-ai-choice';
import type { Theirs } from '../../companies/leftover';
import type { FieldOption } from '../../page/snapshot/fields';
import type { QuestionKind } from '../../questions/kind-names';
import type { Sorted } from '../../questions/sort';
import type { PostingHooks } from '../../research/ai-hooks';
import type { Hook } from '../../research/hooks';
import type { SearchReading } from '../../research/search-reading';
import type { SiteReading } from '../../research/site-reading';
import type { Answered, Why } from '../../tracker/record';
import type { Sent } from '../../tracker/told';
import type { Checked } from '../../writing/checked';
import type { DraftChange } from '../../writing/draft-change';
import type { Polish, VoiceChoice } from '../../writing/voice';
import type { Answering, Versions } from '../../writing/write';
import type { Beside, Turned } from './beside';
import type { FitHere } from './fit-here';
import type { Said } from '../../bank/entry';
import type { Ways } from './how-you-work';

/** What a test's stand-ins hold and were asked. */
export interface World {
  beside: Beside;
  /** How many profiles the person keeps; null where that can't be read. */
  profiles: number | null;
  /** Answers for the next looks, in turn, in place of `beside`: a look a test holds open. */
  pending: Promise<Beside>[];
  looks: number;
  fills: string[];
  /** Which tab and frame each run's form was asked for. */
  forms: [number, string][];
  reloaded: number[];
  /** The addresses opened in a tab, as `go` was asked. */
  went: { tabId: number; address: string }[];
  changed: (turned?: Turned) => void;
  watching: boolean;
  /** Called before each fill goes in; a test's own, to act mid-run. */
  beforeFill: (id: string) => void;
  /** A test's own wait before each fill goes in, to look at the panel mid-run; none by default. */
  fillHeld: Promise<unknown> | null;
  gone: boolean;
  /** Lists that don't have the person's school, by ID: the page takes their "Other". */
  others: string[];
  /** Fields the page refuses to fill, and fields it says it filled and leaves empty, by ID. */
  refuses: string[];
  forgets: string[];
  /** The choices each shut list shows when it's opened, by field ID, and each list opened. */
  lists: Record<string, FieldOption[]>;
  opened: string[];
  /** What a list waits for before it shows its choices; nothing, unless a test holds it. */
  listWait: Promise<void>;
  /**
   * What each box that lists only what's typed into it holds, by field ID: a search finds those
   * that hold its words. Each search, as the field's ID and the words; and each pick put in by
   * a search, as the field's ID, the pick and the words.
   */
  typeahead: Record<string, string[]>;
  searched: [string, string][];
  picks: [string, string, string][];
  /** Whether the page can look things up in such a box; it can, unless a test says. */
  canLookUp: boolean;
  /** A page of the test's own, in place of the one that holds `fields`. */
  page: FormPage | null;
  /** Each tick asked for, as the field's ID and then the words of each box named. */
  ticks: string[][];
  /** Each file put into a file input, as its field's ID and the file's name. */
  attached: [string, string][];
  /** Each resume kept for a profile, as the profile's ID and the file's name. */
  kept: [string, string][];
  /** Each answer kept from a card: its question, and the words kept. */
  keptAnswers: [string, string][];
  /** The company each answer kept names as the one it was for, in order: null where none. */
  marked: (string | null)[];
  /** The company the application at each address is for, where the tracker or posting says. */
  companies: Record<string, CompanyHere>;
  /** The job's fit at each address, as the Jobs page gives it, where it has one. */
  fits: Record<string, FitHere>;
  /** What drew them to the job at each address, where they said as they saved it. */
  whys: Record<string, Why>;
  /** Each address and page title a fit was asked for. */
  fitsAsked: [string, string][];
  /** The cover letter kept for the job at each address, as the file a run attaches. */
  letters: Record<string, NonNullable<Answers['coverLetter']>>;
  /** Each address and profile ID a cover letter was asked for. */
  lettersAsked: [string, string][];
  /** Whether keeping an answer fails, as a store that can't be written to would. */
  cannotKeep: boolean;
  /**
   * Whether an answer kept goes into `bank` too, as the real bank's does: a test that reads the
   * bank after an answer says so.
   */
  answersInBank: boolean;
  /**
   * The answers kept from earlier forms, as [question, words] and the company their words were
   * marked as for, if any, or that they can't be read.
   */
  earlier: [string, string, string?][] | 'unreadable';
  /** Whose names count where an answer is checked before it's put in, or that they can't be read. */
  theirs: Theirs | 'unreadable';
  /** The page each read of whose names count was asked to leave out. */
  theirsLeaving: (string | undefined)[];
  /** Each fill sent over an earlier answer, as the field's ID and what it was said to hold. */
  overs: [string, string][];
  /** Each field asked to be emptied, as its ID and what it was said to hold. */
  emptied: [string, string][];
  /** Fields that can't be emptied (a custom list's choice, say), by ID. */
  stuck: string[];
  /** Files the site took out of their inputs, by name, each with the ID of what shows it now. */
  taken: Record<string, string>;
  /** Each field "Show me" was pressed for, by its ID. */
  shown: string[];
  /** A field the page fails to answer about when asked to empty it, though it's still there. */
  breaksAt: string | null;
  /**
   * What the site writes into the form by itself a moment after a file is attached, by field ID:
   * there from the second read after the attaching.
   */
  siteWrites: Record<string, string>;
  /**
   * How many reads a file the site sends off takes to show in the new empty box it draws at once;
   * none, and it shows in the box it went in, at once.
   */
  sendsOff: number;
  /** Each wait the panel asked for, in milliseconds, and how to end the ones still on. */
  waited: number[];
  /** What the day's totals were given, each name with how many. */
  counted: [Counted, number][];
  waiting: (() => void)[];
  /** How far apart a fill's and an undo's fields go, in milliseconds. */
  pace: number;
  /** The answer bank as the story card's question is chosen from it, or that it can't be read. */
  bank: BankEntry[] | 'unreadable';
  /** The kinds of question the person said not to ask about again. */
  notAsked: QuestionKind[];
  /** What they chose in Settings of how fillfree writes as them, and how much it changes. */
  chosen: VoiceChoice;
  polish: Polish;
  /** Each story kept, as what it says and the entry it changes (none for the first). */
  stories: [StoryFields, string | undefined][];
  /** Whether keeping a story fails, as a store that can't be written to would. */
  cannotKeepStory: boolean;
  /**
   * Whether a story kept goes into `bank` too, as the real bank's does: a test of the story card's
   * payoff says so.
   */
  storiesInBank: boolean;
  /** Each story's save, held until the test lets it go; none is held where it's `null`. */
  storiesHeld: (() => void)[] | null;
  /** What each one tap question kept, on the entry by its ID, in `bank` as the real bank does. */
  settled: [string, Settled][];
  /** Whether keeping what a one tap question was told fails, as a store that can't be written to. */
  cannotSettle: boolean;
  /** What the person's AI hears in a story, that it fails, or that they have none (`undefined`). */
  heard: readonly string[] | 'fails' | undefined;
  /** Each story their AI was asked to hear. */
  hearings: string[];
  /** Who the people in each story heard were, as the person said, hearing by hearing. */
  heardWho: (readonly Said[])[];
  /** The application each story was heard for, hearing by hearing: none where it wasn't known. */
  heardFor: (UsageApplication | undefined)[];
  /** What each tap card gave, kept for the bank. */
  tapsKept: {
    kind: 'how-you-work' | 'about-you';
    words: string;
    taps: readonly string[];
    profileId: string | null;
  }[];
  /**
   * Each tap card's entry kept for every profile (null) or for one again, by its ID, as
   * `kept-<n>` names the n-th kept.
   */
  shares: [id: string, profileId: string | null][];
  /** Whether keeping an entry for every profile, or for one again, fails. */
  shareFails: boolean;
  /** Each kind they said not to ask about again. */
  turnedOff: QuestionKind[];
  /** The views their AI suggests for an opinion question, or that it fails. */
  views: readonly string[] | 'fails';
  /** Each opinion question their AI was asked for views on. */
  viewsAsked: string[];
  /** Where a test holds the views back: how to let each go, in the order they were asked. */
  viewsHeld: (() => void)[] | null;
  /** What their AI suggests a person might do on a way-of-working question, or that it fails. */
  ways: Ways | 'fails';
  /** Each way-of-working question their AI was asked about. */
  waysAsked: string[];
  /** What their AI says of each question it's asked to sort, by the question, or that it fails. */
  sorts: Record<string, Sorted | 'fails'>;
  /** Each question their AI was asked to sort. */
  sortsAsked: string[];
  /** Where a test holds the sorts back: how to let each go, in the order they were asked. */
  sortsHeld: (() => void)[] | null;
  /**
   * The earlier question their AI matches each of a form's questions to, by the form's question,
   * or that it fails.
   */
  matches: Record<string, string> | 'fails';
  /** Each request to match: the form's questions, and the earlier questions sent with them. */
  matchesAsked: [now: readonly string[], earlier: readonly string[]][];
  /** Where a test holds the matches back: how to let each go, in the order they were asked. */
  matchesHeld: (() => void)[] | null;
  /**
   * The company's hooks in each job posting, by its address, with the lines in it written for an
   * AI where a test gives them, or that it can't be read.
   */
  postings: Record<string, readonly Hook[] | PostingHooks | 'fails'>;
  /** Each posting read for a why card's hooks, by its address. */
  hooksAsked: string[];
  /** Whether each read for hooks could ask their AI, in order (SPEC 2.4's hold). */
  hooksWithAi: boolean[];
  /** The sentence in the posting at each address that asks for no AI, where one does. */
  noAiSaid: Record<string, string>;
  /** What the person chose at each company where it asked for no AI, by its name. */
  noAiChosen: Record<string, NoAiChoice>;
  /** Each choice kept at a company, in order: the company's name and what they chose. */
  noAiKept: [string, NoAiChoice][];
  /** The applications sent to the company before, as the tracker gives them; or a failed read. */
  sentBefore: Sent[] | 'fails';
  /** Each read of what they told a company: its name, and the page it was read at. */
  toldAsked: [string, string][];
  /** How far the agent goes by itself, as Settings has it; or a failed read. */
  agentMode: Mode | 'fails';
  /** Whether they've had fillfree fill a form before, as Settings has it; or a failed read. */
  filledBefore: boolean | 'fails';
  /** Where a test holds a choice's keeping back: how to let each go, in the order they were made. */
  noAiKeepHeld: (() => void)[] | null;
  /** Where a test holds the reads back: how to let each go, in the order they were asked. */
  hooksHeld: (() => void)[] | null;
  /** The company's site each job's posting links to, by the posting's address, or that it fails. */
  sites: Record<string, { domain: string; allowed: boolean } | 'fails'>;
  /** What reading each site gives, by its posting's address: the browser's no, or that it fails. */
  siteReads: Record<string, SiteReading | 'refused' | 'fails'>;
  /** Each posting a site was looked for, and each site read, by the posting's address. */
  sitesFound: string[];
  sitesRead: string[];
  /** Where a test holds the sites' reads back: how to let each go. */
  sitesHeld: (() => void)[] | null;
  /** The web search each job's posting gives, by the posting's address, or that it fails. */
  searches: Record<string, { name: string; account: string; price?: number } | 'fails'>;
  /** What each search gives, by its posting's address, or that their AI fails. */
  searchRuns: Record<string, SearchReading | 'fails'>;
  /** Each posting a search was looked for, and each search run, by the posting's address. */
  searchesFound: string[];
  searchesRun: string[];
  /** Where a test holds the searches back: how to let each go. */
  searchesHeld: (() => void)[] | null;
  /**
   * The application each tap card's request to their AI was for, in turn: views, a sort, hooks, a
   * site read or a search, and the application, none where it wasn't known.
   */
  askedFor: [
    'views' | 'ways' | 'sort' | 'match' | 'hooks' | 'site' | 'search',
    UsageApplication | undefined,
  ][];
  /** What the person's AI writes for a question's draft, checked, or that the request fails. */
  written: Checked | 'fails';
  /** Each draft their AI was asked to write: what from, for which application, and its signal. */
  writings: { answering: Answering; application?: UsageApplication; signal: AbortSignal }[];
  /** Where a test holds the writing back: how to let each go. */
  writingsHeld: (() => void)[] | null;
  /**
   * Whether a writing comes back even once its card is stopped, as a rewrite let go is mended
   * rather than given up; otherwise nothing comes, as `writeAnswer` gives none.
   */
  writtenLate: boolean;
  /**
   * How many cards have shown two versions to pick from: three unless a test says otherwise, so
   * a draft is one, as it is once the person has seen three.
   */
  twoShown: number;
  /** The two versions their AI writes, checked, for the lines asked for, or that it fails. */
  twoWritten: ((versions: Versions) => readonly [Checked, Checked]) | 'fails';
  /** Each request for two versions: what from, how each sounds, and for which application. */
  twoWritings: { answering: Answering; versions: Versions; application?: UsageApplication }[];
  /** Each version's pick kept as their choice, and whether keeping one fails. */
  versionPicks: VoiceChoice[];
  cannotPick: boolean;
  /** Where a test holds keeping a reason back: how to let each go, in the order given. */
  reasonsHeld: (() => void)[] | null;
  /**
   * The drafts they changed, newest first, as the store keeps them, every profile's; or that
   * they can't be read.
   */
  changes: DraftChange[] | 'unreadable';
  /** Each profile the changes were read under, in turn. */
  changesRead: (string | null)[];
  /** Each answer filled in from a draft, kept in its application's record, and its entry's ID. */
  answersKept: { application: UsageApplication; answered: Answered; from?: string }[];
  /**
   * How their answers to a question like the one asked opened at other applications, as the
   * records give them, or that the records can't be read.
   */
  openings: readonly string[] | 'unreadable';
  /** Each question and page the openings were read for, in turn. */
  openingsRead: [string, string][];
  /** The kind each was read with, in turn: its wording's, or their AI's where it sorted it. */
  openingsKinds: (QuestionKind | undefined)[];
  /**
   * What each application sent by hand was sent with, by its record's ID, or that the records
   * can't be read.
   */
  sentWith: Record<string, Answered[]> | 'unreadable';
  /** Each entry noted as used by an application, by its record's ID, in turn. */
  uses: [entry: string, id: string][];
}
