import { browser } from 'wxt/browser';
import type { FormPage } from '../../engine/run';
import { onlyGoesOn } from '../../boards/new-grad';
import { postingAt, sameJob } from '../../boards/posting';
import { createClient, MessageError, type Transport } from '../../messaging/protocol';
import { listen, tabTransport } from '../../messaging/transports';
import { MARKS_LINE, PageContract, PageNews } from '../../page/contract';
import type { AddButton } from '../../page/fill/adds';
import type { Field } from '../../page/snapshot/fields';
import { isApplicationPage, isAskFirstPage, takesPageScript } from '../../permissions/hosts';
import { formToAllowIn, isToAsk, putPageScriptIn } from './page-script';
import type { OpenedFor, OpenedTabs } from '../opened-for';
import { isBarePosting, isJobList, ownFields } from './own-fields';
import type { RingLine } from './rings';

/*
 * What the side panel sits beside: the tab showing in its own window. The panel asks fillfree's
 * script there (`src/entrypoints/job-page.content.ts`) what the page holds, and puts nothing on
 * the page to find out (SPEC 2.6).
 */

/** What the panel is beside. */
export type Beside =
  /**
   * A page with no application on it that fillfree reads, in the page itself or in a frame: in
   * the tab named, where there's one showing.
   */
  | { is: 'elsewhere'; tabId?: number }
  /**
   * An application page the tab is still loading, with no script of fillfree's on it yet; or any
   * page still loading in a tab opened to apply for a job. `job` is that job.
   */
  | { is: 'loading'; tabId: number; job?: OpenedFor }
  /**
   * A page in a tab opened to apply for a job, loaded, with no form on it that fillfree reads.
   * `hidden` where fillfree can't see it, as on a site it isn't allowed on; `allow` is an address
   * on that site, to ask for it: the page's own, or the one "Apply" went to where the browser
   * keeps the page's from fillfree. Left out where that site is allowed, as the page moved on to
   * another.
   */
  | { is: 'opened'; tabId: number; job: OpenedFor; hidden: boolean; allow?: string }
  /**
   * An application page with none of fillfree's script on it to answer: one that was open before
   * fillfree was installed or updated. Loading it again puts the script there.
   */
  | { is: 'unread'; tabId: number }
  /**
   * A page whose form fillfree reads only when the person asks, a page at a time (LinkedIn's Easy
   * Apply; SPEC 2.4), not asked yet. `page` is its address without what's after the path, but
   * for the job it has open.
   */
  | { is: 'ask'; tabId: number; page: string }
  /**
   * A page with a form, on a site the person hasn't allowed fillfree on, which the browser shows
   * fillfree for a press of its icon alone: the panel asks to be allowed there. `address` is the
   * page's.
   */
  | { is: 'allow'; tabId: number; address: string }
  /**
   * An application, with its title and its questions as they stand: the tab's own page, or a
   * frame in it that holds a board's form (an employer's own careers page often does). `frame`
   * is the name fillfree's script there answers under, for everything asked of that form.
   * `adds` are the form's own buttons that add a group of questions, where it has any.
   */
  | {
      is: 'application';
      tabId: number;
      frame: string;
      title: string;
      fields: Field[];
      adds?: readonly AddButton[];
      /**
       * The address of the page the form is on, where the job is looked up: its frame's, which
       * on an employer's page is the board's, else the tab's where fillfree may see it.
       */
      address?: string;
    };

/** A tab as the browser describes it. Its address is there only for a site fillfree may use. */
interface Tab {
  id?: number;
  url?: string;
  /** Where a tab still loading is going, before its address is there (Chrome's alone). */
  pendingUrl?: string;
  /** Whether it's still loading its page: "loading", then "complete". */
  status?: string;
  active?: boolean;
  windowId?: number;
}

/** The part of the browser's tabs the panel uses, so a test can stand in for it. */
export interface Tabs {
  query: (which: { active: true; currentWindow: true }) => Promise<Tab[]>;
  onActivated: Listeners<(chosen: { tabId: number; windowId: number }) => void>;
  onUpdated: Listeners<
    (tabId: number, change: { status?: string; url?: string }, tab: Tab) => void
  >;
}

interface Listeners<Listener> {
  addListener: (listener: Listener) => void;
  removeListener: (listener: Listener) => void;
}

/** What one frame's script read. */
export interface FrameRead {
  frame: string;
  title: string;
  fields: Field[];
  /** The address of the frame's own page. */
  address?: string;
}

/**
 * Asks the scripts in a tab to read their page, leaving out the frames named: one message reaches
 * every frame's script and the first answer comes back, so each that has answered is left out of
 * the next ask. Fails with "nothing answered" when no script is left to. `at` is when the look
 * began, said with each read.
 */
export type Read = (tabId: number, notTo: readonly string[], at?: number) => Promise<FrameRead>;

export const readTab: Read = (tabId, notTo, at) =>
  createClient(PageContract, tabTransport(tabId), { notTo })(
    'readPage',
    at === undefined ? {} : { at },
  );

/**
 * The form in one frame of a tab, read and filled through fillfree's script there, for a run
 * (`runOn`). Everything is addressed to that frame's script by name, since a field's ID means
 * something only in the frame that read it. Each answer is checked against its shape on the way
 * back, as every message is.
 */
export function formIn(
  tabId: number,
  frame: string,
  transport: Transport = tabTransport(tabId),
): FormPage {
  const send = createClient(PageContract, transport, { to: frame });
  return {
    // A run's or an answer's read says no time: only the panel's looks move what a form's turn
    // is measured from. A page that turned while a run read it is still told.
    read: async () => ownFields(await send('readPage', {})),
    fill: (id, fit, over) =>
      send('fillField', { id, fit, ...(over === undefined ? {} : { over }) }),
    choices: async (id) => (await send('readChoices', { id })).options,
    lookUp: async (id, words) => (await send('lookUp', { id, words })).options,
    tick: (id, boxes) =>
      send('tickBoxes', { id, ...(boxes === undefined ? {} : { boxes: [...boxes] }) }),
    attach: (id, file) => send('attachFile', { id, file }),
    adds: async () => (await send('readAdds', {})).adds,
    add: (id) => send('pressAdd', { id }),
    putAway: (id) => send('putAway', { id }),
    takeOut: (section, line) => send('takeOut', { section, line }),
    empty: (id, was) => send('emptyField', { id, was }),
    show: async (id) => (await send('showField', { id })).shown,
  };
}

const pause = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

/** How a look goes, for tests: who is asked, how often, and how long between. */
export interface Look {
  tabs?: Pick<Tabs, 'query'>;
  read?: Read;
  /** How many times an application page's script is asked before the page counts as unread. */
  tries?: number;
  wait?: (ms: number) => Promise<void>;
  /** When the look began, by the panel's clock, said with each read. */
  at?: number;
  /** The add buttons of the form found, in its frame. */
  adds?: (tabId: number, frame: string) => Promise<readonly AddButton[]>;
  /** Whether the person has asked fillfree to read this page of this tab, where it waits to be. */
  asked?: (tabId: number, page: string) => boolean;
  /** Puts fillfree's script into the tab, where it may, and says whether it did. */
  putIn?: (tabId: number) => Promise<boolean>;
  /** The jobs tabs were opened for by a press of "Apply". */
  opened?: Pick<OpenedTabs, 'of' | 'forget'> | undefined;
  /** The address of the tab's page, where it holds a form on a site to allow (`formToAllowIn`). */
  toAllow?: (tabId: number) => Promise<string | undefined>;
  /** Whether the site at an address is one the person could allow and hasn't. */
  toAsk?: (address: string) => Promise<boolean>;
}

/**
 * An address without what's after its path, for telling one page from another; but for the job
 * it has open, which LinkedIn's job search and collections name in `currentJobId`, so each job
 * picked there is a page of its own.
 */
const pageOf = (address: string) => {
  const url = new URL(address);
  const job = url.searchParams.get('currentJobId');
  return `${url.origin}${url.pathname}${job === null ? '' : `?currentJobId=${job}`}`;
};

/** Asks the script in one frame of a tab for its form's add buttons. */
const addsIn = async (tabId: number, frame: string): Promise<readonly AddButton[]> =>
  (await createClient(PageContract, tabTransport(tabId), { to: frame })('readAdds', {})).adds;

/** Between two tries, in milliseconds. */
const BETWEEN_TRIES = 150;
/** More frames than a page of forms has: a stop for the asking, should a script answer twice. */
const MOST_FRAMES = 12;

const nobodyAnswered = (error: unknown) =>
  error instanceof MessageError && error.remoteName === 'NoReceiver';

/**
 * What every frame's script in a tab read, asked one after another until none is left to answer.
 * An error other than "nothing answered" is a fault in a script, and is thrown.
 */
export async function readFrames(tabId: number, read: Read, at?: number): Promise<FrameRead[]> {
  const frames: FrameRead[] = [];
  while (frames.length < MOST_FRAMES) {
    try {
      frames.push(
        await read(
          tabId,
          frames.map(({ frame }) => frame),
          at,
        ),
      );
    } catch (error) {
      if (!nobodyAnswered(error)) throw error;
      break;
    }
  }
  return frames;
}

/** Of the frames whose scripts read their page, the form: the one with the most questions. */
export const formOf = (frames: readonly FrameRead[]): FrameRead | undefined =>
  frames.reduce<FrameRead | undefined>(
    (most, each) => (most === undefined || each.fields.length > most.fields.length ? each : most),
    undefined,
  );

/**
 * Looks at the tab beside the panel, and reads the application on it: in the page itself, or in
 * a frame from a board's host, where an employer's own page holds the board's form (the panel
 * can't see that page's address, and needn't: SPEC 2.7). Of the frames that answer, the one with
 * the most questions is the form.
 *
 * The browser puts fillfree's script in a page once the page has settled, which can be a moment
 * after the tab says it has loaded, so when no script answers the tab is asked again: three
 * times in all for an application page, before it counts as one opened before fillfree was
 * there, or as loading while its tab says it is; twice for any other, which most often just has
 * no form on it. On a site the person allowed, nothing put the script in: it goes in as the
 * first ask finds nobody, and the page is read again at once. A page there with no form is
 * elsewhere. Beside a form on a site the person hasn't allowed, which the browser shows fillfree
 * for a press of its icon, the panel asks. In a tab opened to apply for a job it asks by itself, as
 * they're there for its form; that there's none is said only of a page fillfree has looked at.
 */
export async function lookBeside({
  tabs = browser.tabs,
  read = readTab,
  tries = 3,
  wait = pause,
  at,
  adds = addsIn,
  asked = () => false,
  putIn = putPageScriptIn,
  opened,
  toAllow = formToAllowIn,
  toAsk = isToAsk,
}: Look = {}): Promise<Beside> {
  const [tab] = await tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return { is: 'elsewhere' };
  // A tab still loading is judged by the page it's going to, which is what will be read.
  const url = tab.pendingUrl ?? tab.url;
  // A page fillfree reads only when asked is left unread until the person asks, this page.
  const askFirst = url !== undefined && isAskFirstPage(url);
  if (url !== undefined && askFirst && !asked(tab.id, pageOf(url))) {
    return { is: 'ask', tabId: tab.id, page: pageOf(url) };
  }
  const tabId = tab.id;
  const jobHere = async () => {
    // Not knowing the job is no reason to say nothing of the page.
    const kept = await opened?.of(tabId).catch(() => undefined);
    // The tab can have gone on to another job before the first was read. The same employer's list of
    // jobs is no other: a closed job's address leads there.
    const going = url === undefined ? undefined : postingAt(url);
    const theirs = kept === undefined ? undefined : postingAt(kept.address);
    if (going === undefined || theirs === undefined) return kept;
    return sameJob({ ...going, job: going.job ?? theirs.job }, theirs) ? kept : undefined;
  };
  const noForm = async (): Promise<Beside> => {
    const job = await jobHere();
    if (job === undefined) return { is: 'elsewhere', tabId };
    // The New Grad list's link only goes on to another site, which the browser didn't name.
    const site = url ?? (onlyGoesOn(job.address) ? undefined : job.address);
    if (site !== undefined && (await toAsk(site)))
      return { is: 'opened', tabId, job, hidden: true, allow: site };
    return { is: 'opened', tabId, job, hidden: url === undefined };
  };
  const itsOwnPage = askFirst || (url !== undefined && isApplicationPage(url));
  const asks = itsOwnPage ? tries : Math.min(tries, 2);
  let putTried = false;
  for (let attempt = 1; ; attempt++) {
    const frames = await readFrames(tab.id, read, at);
    const form = formOf(
      frames.map((each) => ({ ...each, fields: ownFields({ address: url, ...each }) })),
    );
    // One the tab gave no address for as it was looked at, which turned out to be such a page, is
    // asked about as it would have been, not shown as an application.
    const where = form?.address;
    if (where !== undefined && isAskFirstPage(where) && !asked(tab.id, pageOf(where))) {
      return { is: 'ask', tabId: tab.id, page: pageOf(where) };
    }
    // A page of an allowed site with no form on it is no application, as it was before fillfree's
    // script went in: the script there tells the panel when a form comes. Nor is a board's list of
    // an employer's jobs. A board's page of one job is its application, form or none, which says to
    // open the form.
    if (form?.fields.length === 0 && takesPageScript(form.address ?? '')) {
      return noForm();
    }
    if (form !== undefined && isJobList({ address: url, ...form })) return noForm();
    if (form !== undefined) {
      // A form whose buttons can't be read is still read and filled; it just adds nothing.
      const buttons = await adds(tab.id, form.frame).catch(() => []);
      // Its page is here, and says what the job is: what the tab shows next can be another's.
      void opened?.forget(tab.id).catch(() => undefined);
      // The form's own address comes after the tab's: an employer's page holds a board's form
      // in a frame, at the board's address, which is where the job is looked up.
      return {
        is: 'application',
        tabId: tab.id,
        ...(url === undefined ? {} : { address: url }),
        ...form,
        ...(isBarePosting({ address: url, ...form }) ? { fields: [] } : {}),
        ...(buttons.length === 0 ? {} : { adds: buttons }),
      };
    }
    if (!putTried) {
      putTried = true;
      if (await putIn(tab.id)) continue;
    }
    if (attempt >= asks) {
      if (tab.status === 'loading') {
        const job = await jobHere();
        if (job !== undefined) return { is: 'loading', tabId: tab.id, job };
        if (itsOwnPage) return { is: 'loading', tabId: tab.id };
      }
      if (itsOwnPage) return { is: 'unread', tabId: tab.id };
      const beside = await noForm();
      if (url === undefined || beside.is === 'opened') return beside;
      const address = await toAllow(tab.id);
      return address === undefined ? beside : { is: 'allow', tabId: tab.id, address };
    }
    await wait(BETWEEN_TRIES);
  }
}

/** Where a form has another page in place of the one read: a tab, and the frame in it by name. */
export interface Turned {
  tabId: number;
  frame: string;
}

/**
 * Hears fillfree's script on a page say the form in its frame has another page in place of the
 * one read. Returns a function that stops listening.
 */
export type Turns = (heard: (turned: Turned) => void) => () => void;

const turnsOnPages: Turns = (heard) =>
  listen(PageNews, {
    turned: ({ frame }, sender) => {
      if (sender.tab?.id !== undefined) heard({ tabId: sender.tab.id, frame });
      return undefined;
    },
  });

/** The window the panel is in, as the browser numbers it; nothing where it can't say. */
const ownWindow = async (): Promise<number | undefined> => (await browser.windows.getCurrent()).id;

/**
 * Calls `changed` whenever the tab beside the panel may be another page: another tab is chosen
 * in the panel's own window, or the one showing there finishes loading or changes its address
 * (as some forms of several pages do). A tab chosen or loaded in another window isn't beside
 * it, and a look would put the panel back to its start for nothing. A form with another page in
 * place of the last at the same address (as others do) calls it with the tab and frame it's in:
 * the panel acts on it only where that's what it shows. Returns a function that stops watching.
 */
export function watchBeside(
  changed: (turned?: Turned) => void,
  tabs: Pick<Tabs, 'onActivated' | 'onUpdated'> = browser.tabs,
  turns: Turns = turnsOnPages,
  windowOf: () => Promise<number | undefined> = ownWindow,
): () => void {
  // Every window's tabs report here. Until the panel's own window is known, each counts: one
  // look too many, never one missed.
  let mine: number | undefined;
  windowOf().then(
    (id) => {
      mine = id;
    },
    () => undefined,
  );
  const ours = (windowId: number | undefined) => mine === undefined || windowId === mine;
  const onActivated: Parameters<Tabs['onActivated']['addListener']>[0] = ({ windowId }) => {
    if (ours(windowId)) changed();
  };
  const onUpdated: Parameters<Tabs['onUpdated']['addListener']>[0] = (_tabId, change, tab) => {
    const loaded = change.status === 'complete' || change.url !== undefined;
    if (tab.active === true && ours(tab.windowId) && loaded) changed();
  };
  tabs.onActivated.addListener(onActivated);
  tabs.onUpdated.addListener(onUpdated);
  const stopTurns = turns(changed);
  return () => {
    tabs.onActivated.removeListener(onActivated);
    tabs.onUpdated.removeListener(onUpdated);
    stopTurns();
  };
}

/**
 * fillfree's line to a tab while fields are ringed on it: the rings are asked for over it,
 * and the page takes them off when it goes, as it does when the panel shuts.
 */
export function ringLine(tabId: number): RingLine {
  const port = browser.tabs.connect(tabId, { name: MARKS_LINE });
  // Its other end goes with the page: a load, or another page in the tab. Asked over then, the
  // port would throw, and nothing it asks could reach a page anyway.
  let gone = false;
  port.onDisconnect.addListener(() => {
    gone = true;
  });
  return {
    ask: (frame, ids, acting, onward) => {
      if (gone) return;
      try {
        port.postMessage({
          frame,
          ids: [...ids],
          ...(acting === undefined ? {} : { acting }),
          ...(onward === true ? { onward: true } : {}),
        });
      } catch {
        gone = true;
      }
    },
    letGo: () => {
      gone = true;
      port.disconnect();
    },
    gone: () => gone,
  };
}

/**
 * Hears the job of the tab beside the panel being kept, as the panel can open and look a moment
 * before. Only a job kept counts: one is forgotten as its page is read, which was a look itself.
 * Returns a function that stops listening.
 */
export const watchOpened = (
  changed: () => void,
  opened: Pick<OpenedTabs, 'of' | 'watch'>,
  tabs: Pick<Tabs, 'query'> = browser.tabs,
): (() => void) =>
  opened.watch((tabId) => {
    void Promise.all([tabs.query({ active: true, currentWindow: true }), opened.of(tabId)]).then(
      ([[beside], job]) => {
        if (beside?.id === tabId && job !== undefined) changed();
      },
      // Not known, it's as it was: the page's own changes are still heard.
      () => undefined,
    );
  });
