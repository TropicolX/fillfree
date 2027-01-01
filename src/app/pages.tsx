import { lazy, Suspense, type ReactNode } from 'react';
import type { Connection } from '../ai/connection';
import type { Connections } from '../ai/connections';
import type { UsageLog } from '../ai/usage-log';
import type { Shown } from '../errors/Failure';
import type { SitesInUse } from '../permissions/sites-in-use';
import type { SignIn } from './ai-sign-in/use-sign-in';
import type { AllowanceToday } from './applications/allowance-words';
import { ApplicationsPage, type Deleting } from './applications/ApplicationsPage';
import type { InterviewsRead } from './interviews/interviews-read';
import {
  type ByHandChanges,
  type InterviewChanges,
  InterviewsPage,
} from './interviews/InterviewsPage';
import type { StartAsking } from './applications/BeforeStart';
import type { QueueActions } from './applications/queue-actions';
import type { Adding } from './applications/AddApplication';
import type { Importing } from './applications/ImportApplications';
import type { GoalServices } from './applications/WeeklyGoal';
import type { QueueControl } from './applications/queue-control';
import type { Lined } from './applications/queue-view';
import type { Opened, Reading } from './applications/application-view';
import type { WritingToThem } from './applications/writing-to-them';
import type { PostingPeople, SiteLook } from './applications/people-reads';
import type { Site } from '../research/site';
import type { Card } from './applications/board';
import type { ApplicationChanges } from './applications/application-changes';
import type { Moving } from './applications/board-moves';
import type { DocumentServices } from './documents/DocumentsPage';
import { JobsPage, type FeedServices } from './feed/JobsPage';
import type { Live } from './live';
import { ProfilesPage, type ProfileServices } from './profile/ProfilesPage';
import { ReportPage } from './report/ReportPage';
import type { Route } from './router';
import type { AgentSettingsServices } from './settings/ApplyingForYou';
import type { KeyChange } from './settings/ChangeKey';
import type { HowYouWriteServices } from './settings/HowYouWrite';
import type { NotAskedServices } from './settings/QuestionsNotAsked';
import type { ReminderServices } from './settings/Reminders';
import type { AnonymousTotalsServices } from './settings/AnonymousTotals';
import type { SavedAnswersServices } from './settings/SavedAnswersSetting';
import type { StartupJobsKey } from './settings/startup-jobs-key';
import type { JobFeedServices } from './settings/JobFeed';
import type { ModelChange } from './settings/ChangeModel';
import type { DataServices } from './settings/YourData';
import type { Standing } from './settings/standing';
import { SettingsPage } from './SettingsPage';
import type { Stocking } from './stories/WayIn';
import { StoriesPage } from './stories/StoriesPage';
import type { StoryChanges } from './stories/changes';
import type { Applications } from './stories/used-in';
import type { BankEntry } from '../bank/entry';
import type { Microphone } from '../speech/microphone';
import type { Calendars } from '../calendars/calendars';
import type { KeptInterview } from '../calendars/kept-interviews';

/** Each page's name in the rail and its heading, in sentence case as a working surface's words are. */
export const TITLES: Readonly<Record<Route, string>> = {
  jobs: 'Jobs',
  applications: 'Applications',
  interviews: 'Interviews',
  profiles: 'Profiles',
  stories: 'Stories',
  documents: 'Documents',
  settings: 'Settings',
  report: 'Report a problem',
};

/** Where an error on each page is reported from: the pages with a step of their own. */
export const SHOWN_ON: Readonly<Partial<Record<Route, Shown>>> = {
  jobs: { step: 'jobs' },
  applications: { step: 'applications' },
  interviews: { step: 'interviews' },
  profiles: { step: 'profiles' },
  stories: { step: 'stories' },
  documents: { step: 'documents' },
  settings: { step: 'settings' },
};

/**
 * The Documents page, read the first time it opens: the PDF and font code it brings is most of the
 * dashboard's, which every other page would wait for.
 */
const DocumentsPage = lazy(() =>
  import('./documents/DocumentsPage').then(({ DocumentsPage: page }) => ({ default: page })),
);

/** What the dashboard's pages work with. */
export interface PageServices {
  connections: Pick<Connections, 'list' | 'connected' | 'default' | 'makeDefault' | 'save'>;
  /** Asks a connection one small question, as settings' "Test it" does. */
  test: (connection: Connection, signal: AbortSignal) => Promise<void>;
  /**
   * Removes a connection and its key, as settings' "Remove" does; the ChatGPT plan's sign-in is
   * ended at OpenAI first, and `confirmed` says whether OpenAI confirmed it.
   */
  remove: (connection: Connection) => Promise<{ confirmed: boolean }>;
  /** A connection's other models, and a change to one of them, as settings' "Change model" does. */
  modelChange: ModelChange;
  /** A new key for a connection, tried before it's kept, as settings' "Change key" does. */
  keyChange: KeyChange;
  /** Signing in again on a connection's own page, as settings does for one that's signed out. */
  signInTo: (connection: Connection) => SignIn;
  /** A backup of everything fillfree keeps, as settings' "Your data" offers it. */
  data: DataServices;
  /** Opens setup's AI step from settings, which leads back to settings. */
  connectAi: () => void;
  /** What fillfree asked each AI for, as settings' "Usage" lists it. */
  usage: Pick<UsageLog, 'summary' | 'recent' | 'applications'>;
  /** How far the agent goes, and its daily limit, as settings' "Applying for you" sets them. */
  agent: AgentSettingsServices;
  /** The kinds of question turned off on a card, as settings lists them to ask again. */
  notAsked: NotAskedServices;
  /** "Answer once"'s questions, as settings' "Saved answers" opens them and counts what's left. */
  savedAnswers: SavedAnswersServices;
  /** How fillfree writes as them, as settings' "How fillfree writes as you" shows and changes it. */
  voice: HowYouWriteServices;
  /** The employers whose boards the feed reads, as settings' "Job feed" edits them. */
  employers: JobFeedServices;
  /** Whether next steps are reminded on their day, as settings' "Reminders" turns it. */
  reminders: ReminderServices;
  /**
   * The anonymous daily totals, as settings' "Anonymous totals" turns them and lists what was
   * sent.
   */
  totals: AnonymousTotalsServices;
  /** The calendars interviews are read from, as settings' "Calendars" adds and removes them. */
  calendars: Calendars;
  /** The sites fillfree may use, as settings lists them, each allowed one removable. */
  sites: SitesInUse;
  /** How each part of settings stands now, for its tile. */
  standing: Standing;
  /** The microphone, for settings' "Microphone": where it stands, and asking for it. */
  microphone: Microphone;
  /**
   * The section the dashboard was opened for, where its address names one: Settings'
   * "?focus=microphone", from the side panel's "Allow the microphone", or the Applications page's
   * "?focus=next-steps", from a reminder of several steps due.
   */
  opensAt?: 'microphone' | 'next-steps';
  /** This build's version, for settings' about line and a report. */
  version: string;
  /** This browser and its system ("Chrome 150 on macOS"), for a report. */
  browser: string | undefined;
  /** The feed's jobs, and its new ones (SPEC 4.3). */
  feed: FeedServices;
  /** Their own key for Startup Jobs, for the job board: none where there's no way to keep one. */
  startupJobs?: StartupJobsKey;
  /** The agent's queue, as it works through it (SPEC 4.9). */
  queue: Live<readonly Lined[] | 'unread' | undefined>;
  /** Every application on the tracker's board, read again as they change (SPEC 4.11). */
  board: Live<readonly Card[] | 'unread' | undefined>;
  /** Each application on its own page, kept read by its id (SPEC 4.11). */
  application: (id: string) => Live<Reading>;
  /** Each application's interviews, found in their calendars (SPEC 4.12). */
  interviews: (id: string) => Live<readonly KeptInterview[] | 'unread' | undefined>;
  /** Reads every interview with its application, for each visit to the Interviews page (SPEC 4.12). */
  allInterviews: () => Live<InterviewsRead | 'unread' | undefined>;
  /** Reads the calendars not read lately, as the Interviews page opens (`readAsItOpens`). */
  readCalendars: () => void;
  /** What's changed under the Interviews page's "Not on your board". */
  interviewChanges: InterviewChanges;
  /** Adding an interview by hand on the Interviews page, and Undo. */
  interviewsByHand: ByHandChanges;
  /** Moving an application on the board, and putting it back with "Undo". */
  boardMoves: Moving;
  /** What's changed on an application's own page (SPEC 4.11). */
  applicationChanges: ApplicationChanges;
  /** Starting and stopping the queue. */
  queueControl: QueueControl;
  /** The profile in use, read and changed as the Profiles page shows it (SPEC 4.2). */
  profile: ProfileServices;
  /** The profile in use as a resume, previewed and saved as a PDF on the Documents page. */
  documents: DocumentServices;
  /** The stories in the answer bank, newest first, as the Stories page lists them (SPEC 4.14). */
  stories: Live<readonly BankEntry[] | 'unread' | undefined>;
  /** Stocking up's ways to add a story there (SPEC 4.14). */
  stocking: Stocking;
  /** What names the applications a story was used in (SPEC 4.14). */
  applications: Applications;
  /** Saves what the person changes in a story on the Stories page (SPEC 4.14). */
  storyChanges: StoryChanges;
  /** The person's ways on with a queued application that needs them. */
  queueActions: QueueActions;
  /** What the queue asks before it starts (SPEC 4.9). */
  queueAsking: StartAsking;
  /** What's left of today's free allowance, beside the queue's Start (SPEC 4.9). */
  queueAllowance: () => Promise<AllowanceToday>;
  /** The weekly goal at the head of the board, kept as it's set (SPEC 4.11). */
  weeklyGoal: GoalServices;
  /** Adding an application by hand on the Applications page, and Undo (SPEC 4.11). */
  adding: Adding;
  /** Deleting an application from its page, and putting it back with "Undo". */
  deleting: Deleting;
  /** The CSV of every application, for "Download CSV" (SPEC 4.11). */
  applicationsCsv: () => Promise<string>;
  /** Importing applications from a CSV, and Undo (SPEC 4.11). */
  importing: Importing;
  /** Who an application's posting names to reach, and its company's site (SPEC 4.10). */
  postingPeople: (opened: Opened) => Promise<PostingPeople>;
  /** Looks for people on a company's site, at the person's press (SPEC 4.10). */
  sitePeople: (site: Site) => Promise<SiteLook>;
  /** Writing to someone on an application, from their row on its page (SPEC 4.10). */
  writingToThem: WritingToThem;
}

/** What each page shows. */
export const pagesFor = (services: PageServices): Readonly<Record<Route, ReactNode>> => ({
  jobs: (
    <JobsPage
      {...services.feed}
      employers={services.employers.read}
      board={services.board}
      weeklyGoal={services.weeklyGoal}
    />
  ),
  applications: (
    <ApplicationsPage
      queue={services.queue}
      board={services.board}
      application={services.application}
      interviews={services.interviews}
      interviewChanges={services.interviewChanges}
      moving={services.boardMoves}
      changes={services.applicationChanges}
      control={services.queueControl}
      actions={services.queueActions}
      asking={services.queueAsking}
      allowance={services.queueAllowance}
      stepsOpened={services.opensAt === 'next-steps'}
      goal={services.weeklyGoal}
      adding={services.adding}
      deleting={services.deleting}
      csv={services.applicationsCsv}
      importing={services.importing}
      people={services.postingPeople}
      look={services.sitePeople}
      writing={services.writingToThem}
    />
  ),
  interviews: (
    <InterviewsPage
      interviews={services.allInterviews}
      readCalendars={services.readCalendars}
      changes={services.interviewChanges}
      adding={services.adding}
      byHand={services.interviewsByHand}
    />
  ),
  profiles: <ProfilesPage {...services.profile} />,
  stories: (
    <StoriesPage
      stories={services.stories}
      stocking={services.stocking}
      applications={services.applications}
      changes={services.storyChanges}
    />
  ),
  documents: (
    <Suspense fallback={null}>
      <DocumentsPage {...services.documents} />
    </Suspense>
  ),
  settings: <SettingsPage {...services} />,
  report: <ReportPage version={services.version} browser={services.browser} />,
});
