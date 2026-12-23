import type { Connection } from '../../ai/connection';
import type { Provider } from '../../ai/provider';
import { logged } from '../../ai/logged';
import { movingOn } from '../../ai/moving';
import type { UsageLog } from '../../ai/usage-log';
import type { Task } from '../../ai/run-task';
import { runOnYourAi, yourAis, type YourConnections } from '../../ai/your-ai';
import { drivenPage, type Driving, type Names, type Where } from '../../agent/driver';
import type { AgentPage } from '../../agent/loop';
import type { Policy } from '../../agent/policy';
import type { NoAiChoice } from '../../companies/no-ai-choice';
import type { Answers } from '../../engine/plan';
import { companyKey } from '../../jobs/match';
import { createClient } from '../../messaging/protocol';
import { PageContract } from '../../page/contract';
import { withEveryJob } from '../../profiles/every-job';
import { formLocator, navigator, toFront } from './agent-tab';
import { recordOf, standsForForm, type LastSeen } from './agent-record';
import type { PanelServices } from './agent-panel';
import type { AgentServices } from './agent-run';
import type { RecordAtPage } from '../../tracker/record';
import { pageOf } from '../../tracker/records-repository';
import type { AgentRing } from './rings';
import { runJobsLike } from '../run-jobs-like';
import { runPicks } from '../run-picks';

/*
 * The auto-apply agent's run, as the side panel gives it what it needs: the person's
 * AI as the router picks it, their answers, the application's page in the tab beside the panel,
 * the site-access check, and the ring on the page in the frame the form was found in.
 */

/** The agent's requests, as the usage log names them (Settings' "Usage" says it in words). */
export const AGENT_TASK = 'apply';

/** How long their AI may take to pick a page's closed answers or name the jobs, as a draft may. */
const ASKING_TAKES_AT_MOST = 20_000;

/** Where nothing logs the requests. */
const NO_LOG: Pick<UsageLog, 'record'> = { record: () => Promise.resolve() };

/** What the side panel has to give. */
export interface AgentDeps {
  /** The tab the application is in. */
  tabId: number;
  /** The person's connections, their default, and what's used up for now. */
  connections: YourConnections;
  /** The provider a connection stands for, with this page's browser pieces (`providerFor`). */
  build: (connection: Connection) => Promise<Provider>;
  answers: () => Promise<Answers>;
  /** Whether fillfree may use a site yet: the access service's check (SPEC 2.7). */
  mayUse: (address: string) => Promise<boolean>;
  /** What the agent is acting on, in which frame of the tab, to ring; nothing once it's done. */
  ring: (acting: AgentRing | undefined) => void;
  /** How the page is driven; `drivenPage` unless a test says otherwise. */
  drive?: (driving: Driving) => AgentPage;
  /** Where the form is in the tab; `formLocator` unless a test says otherwise. */
  locate?: () => Promise<Where | undefined>;
  /** Brings the tab forward in its window; `toFront` unless a test says otherwise. */
  front?: () => Promise<unknown>;
  /** The application's title, as the panel shows it, for the tracker's record. */
  title?: string;
  /** The job the application is for, where the queue took it from the feed, for the record. */
  jobId?: string;
  /** Keeps the tracker's record of the application; left out where none is kept. */
  keepRecord?: (input: RecordAtPage) => Promise<unknown>;
  /**
   * The company the application at an address is for, where it's known, for the record: so
   * another application at the company finds what they were told (SPEC 2.4).
   */
  companyAt?: (address: string) => Promise<{ name?: string } | undefined>;
  /** How far the agent goes by itself, as the person set it; the default if not. */
  policy?: () => Promise<Policy>;
  /**
   * The usage log, where each of the agent's requests goes under its application (SPEC 4.9); left
   * out, nothing is logged.
   */
  log?: Pick<UsageLog, 'record'>;
  /**
   * The page the application is known by in the usage log, where it's known before the run: a
   * queued application's own page, so a run carried on later counts with the first. Otherwise,
   * the page the run starts on.
   */
  startsAt?: string;
  /** The day's totals, and the site the application is on, for its runs' counts (`AgentServices`). */
  totals?: AgentServices['totals'];
  site?: AgentServices['site'];
  filled?: AgentServices['filled'];
  /** Where the job at an address is posted, as the panel's fill asks it (`Driving.whereIs`). */
  whereIs?: (address: string) => Promise<readonly string[] | undefined>;
  /** The company the application at an address is for, and whose names count (`Driving`). */
  namesAt?: (address: string) => Promise<Names>;
  /** The answers the record at an address holds, with where each came from (`Driving`). */
  answeredAt?: Driving['answeredAt'];
  /**
   * The open questions the person's stories and notes cover, written for code to fill before the
   * model's turn (`Driving.drafts`): a queued run's, as nobody's at the side panel to see a draft.
   */
  drafts?: Driving['drafts'];
  /** Notes the bank entry each draft code put in was written from (`Driving.filledFrom`). */
  filledFrom?: Driving['filledFrom'];
  /** The questions a queued run stops for, as nothing asked them before the start (`Driving`). */
  asks?: Driving['asks'];
  /** What the side panel's runs in the tab have put into its page (`Driving.puts`). */
  puts?: Driving['puts'];
  /** How far apart what code fills goes in, as the person watches it (`Driving.pace`). */
  pace?: number;
  /**
   * An employer that asks for no AI (SPEC 2.4): the sentence in the job's posting at an address
   * that says so, the company the application there is for, what the person chose at a company,
   * and what they chose at the application at an address alone, where none is kept for its
   * company. Left out, nothing holds the run.
   */
  noAi?: {
    asked: (address: string) => Promise<string | undefined>;
    companyAt: (address: string) => Promise<{ name?: string } | undefined>;
    chosenAt: (company: string) => Promise<NoAiChoice | undefined>;
    chosenHere?: (address: string) => NoAiChoice | undefined;
  };
}

/** The agent's run's services, for one application in one tab. */
export function agentServices({
  tabId,
  connections,
  build,
  answers,
  mayUse,
  ring,
  drive = drivenPage,
  locate = formLocator(tabId),
  front = toFront(tabId),
  title = '',
  jobId,
  keepRecord,
  companyAt,
  policy,
  whereIs,
  namesAt,
  answeredAt,
  drafts,
  filledFrom,
  asks,
  puts,
  pace,
  noAi,
  log,
  startsAt,
  totals,
  site,
  filled,
}: AgentDeps): PanelServices {
  // Where the form was last found, so the ring is asked of the frame the IDs are from, and
  // "Show me" is sent there.
  let where: Where | undefined;
  // The form as the run last read it, for the tracker's record once it's over.
  let seen: LastSeen | undefined;
  // The page the application is known by: the one it was queued with, or the first the run read.
  // One page for the whole run, though it goes on to other pages or steps.
  let at = startsAt;
  // The profile the run fills from, for the record: the one in use as the run read its answers.
  let profile: Answers['profile'];
  const application = () =>
    at === undefined ? undefined : { address: pageOf(at), title: title.slice(0, 300) };
  /**
   * What the run asks the person's AI before the model's turn, as every run does, the side
   * panel's and the queue's: the closed questions the resume answers (`Driving.picks`), and the
   * resume's jobs like the role (`Driving.jobsLike`), from the profile the run fills from. Each
   * request is logged under the application, as the agent's are.
   */
  const askedOfYourAi = (given: Answers): Pick<Driving, 'picks' | 'jobsLike'> => {
    const run = <T>(task: Task<T>, stop?: AbortSignal) => {
      const here = application();
      return runOnYourAi(task, {
        connections,
        build,
        log: log ?? NO_LOG,
        ...(here === undefined ? {} : { application: here }),
        signal: AbortSignal.any([
          AbortSignal.timeout(ASKING_TAKES_AT_MOST),
          ...(stop === undefined ? [] : [stop]),
        ]),
      });
    };
    const resume = () => Promise.resolve(given.profile);
    return {
      picks: runPicks({ profile: resume, job: title, run }),
      // Their AI names jobs from all their resumes, as code counts years from all of them.
      jobsLike: runJobsLike({
        profile: () => Promise.resolve(withEveryJob(given.profile, given.profiles)),
        job: title,
        company: async (address) => (await companyAt?.(address))?.name,
        run,
      }),
    };
  };
  return {
    route: async (moved) => {
      const ais = await yourAis(connections, build);
      const connected =
        log === undefined
          ? ais.connected
          : ais.connected.map((each) => logged(each, log, AGENT_TASK, application));
      return movingOn({ strong: true, structured: true }, { ...ais, connected }, moved);
    },
    answers,
    page: (given) => {
      profile = given.profile;
      const page = drive({
        locate: async () => {
          where = await locate();
          return where;
        },
        answers: given,
        ...(whereIs === undefined ? {} : { whereIs }),
        ...(namesAt === undefined ? {} : { namesAt }),
        ...(answeredAt === undefined ? {} : { answeredAt }),
        ...(drafts === undefined ? {} : { drafts }),
        ...(filledFrom === undefined ? {} : { filledFrom }),
        ...askedOfYourAi(given),
        ...(asks === undefined ? {} : { asks }),
        ...(puts === undefined ? {} : { puts }),
        ...(pace === undefined ? {} : { pace }),
        navigate: navigator(tabId),
      });
      return {
        ...page,
        read: async () => {
          const read = await page.read();
          at ??= read.address;
          if (standsForForm(read)) seen = read;
          return read;
        },
      };
    },
    ...(keepRecord === undefined
      ? {}
      : {
          finished: async (ending) => {
            if (seen === undefined) return;
            const record = recordOf(seen, title, ending);
            // Its company by the page the application started on, as a later step's page may
            // not name it. One that can't be read is left out, as one not known is.
            const started = at ?? seen.address;
            const named = await companyAt?.(started).catch(() => undefined);
            const company = named?.name?.trim() ?? '';
            await keepRecord({
              ...record,
              ...(jobId === undefined ? {} : { jobId }),
              ...(company === '' ? {} : { company: company.slice(0, 300) }),
              ...(profile === undefined ? {} : { profile: { id: profile.id, name: profile.name } }),
            });
          },
        }),
    mayUse,
    ...(totals === undefined ? {} : { totals }),
    ...(site === undefined ? {} : { site }),
    ...(filled === undefined ? {} : { filled }),
    ...(policy === undefined ? {} : { policy }),
    ...(noAi === undefined
      ? {}
      : {
          // The form's sentence, else the posting's; then what they chose, at this application or
          // at its company, as the panel reads it. A choice that can't be read holds the run.
          heldBy: async (address: string, said: string | undefined) => {
            const rule = said ?? (await noAi.asked(address).catch(() => undefined));
            if (rule === undefined) return undefined;
            const name = (await noAi.companyAt(address).catch(() => undefined))?.name;
            const company = name === undefined || companyKey(name) === '' ? undefined : name;
            const chose =
              noAi.chosenHere?.(address) ??
              (company === undefined
                ? undefined
                : await noAi.chosenAt(company).catch(() => undefined));
            if (chose === 'their-ai') return undefined;
            const held = company === undefined ? { said: rule } : { said: rule, company };
            // Where they chose to write their own, the queue's row says so and asks nothing again.
            return chose === 'myself' ? { ...held, chose } : held;
          },
        }),
    acting: (acting) => {
      const frame = where?.frame;
      ring(acting === undefined || frame === undefined ? undefined : { tabId, frame, ...acting });
    },
    frame: () => where?.frame,
    show: async (id) => {
      if (where === undefined) return false;
      const send = createClient(PageContract, where.transport, { to: where.frame });
      await front().catch(() => undefined);
      // A frame that has gone, with the page it was on, answers nothing: the field is gone too.
      return (await send('showField', { id }).catch(() => ({ shown: false }))).shown;
    },
  };
}
