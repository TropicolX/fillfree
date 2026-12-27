import { describe, expect, it } from 'vitest';
import { newGradPage } from '../../boards/new-grad';
import { MessageError } from '../../messaging/protocol';
import type { Field } from '../../page/snapshot/fields';
import type { OpenedFor } from '../opened-for';
import {
  formIn,
  lookBeside,
  watchBeside,
  watchOpened,
  type Tabs,
  type Turned,
  type Turns,
} from './beside';

/* Which tab the side panel is beside, and which frame of it holds a form fillfree reads. */

const APPLICATION = 'https://job-boards.greenhouse.io/practice-studio/jobs/4100';
const PAGE = { title: 'Harbour Pilot at Practice Studio', fields: [] };
const nobody = () => new MessageError('NoReceiver', 'Nothing answered readPage.');

let ids = 0;
const question = (label: string): Field => ({
  id: `e${String((ids += 1))}`,
  kind: 'text',
  label,
  group: '',
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
});

/** What one frame's script answers, by the name it answers under. */
interface Frame {
  frame: string;
  title: string;
  fields: Field[];
  address?: string;
}

/**
 * A look at one showing tab whose frames' scripts are `frames(attempt)`: asked, the first one not
 * left out answers, as the browser hands back the first answer. What the look cost is kept: each
 * ask with the names it left out, and each wait. fillfree's script is put in by `putIn`, which by
 * default puts in nothing.
 */
function looking(
  tab: { id?: number; url?: string; pendingUrl?: string; status?: string } | undefined,
  frames: (attempt: number) => Frame[] = () => [{ frame: 'top', ...PAGE }],
  putIn: (tabId: number) => Promise<boolean> = () => Promise.resolve(false),
  toAllow: (tabId: number) => Promise<string | undefined> = () => Promise.resolve(undefined),
) {
  const seen = { asked: [] as string[][], waited: [] as number[] };
  const said: (number | undefined)[] = [];
  const look = lookBeside({
    putIn,
    toAllow,
    tabs: { query: () => Promise.resolve(tab === undefined ? [] : [tab]) },
    at: 1_700,
    read: (_tabId, notTo, at) => {
      seen.asked.push([...notTo]);
      said.push(at);
      const answer = frames(seen.waited.length + 1).find(({ frame }) => !notTo.includes(frame));
      return answer === undefined ? Promise.reject(nobody()) : Promise.resolve(answer);
    },
    wait: (ms) => {
      seen.waited.push(ms);
      return Promise.resolve();
    },
  });
  return { look, seen, said };
}

describe('looking at the tab beside the panel', () => {
  it('reads an application page: its title, its questions and the name its script answers under', async () => {
    const { look, seen, said } = looking({ id: 7, url: APPLICATION });

    // With the tab's address, which fillfree may see on a job board.
    expect(await look).toEqual({
      is: 'application',
      tabId: 7,
      frame: 'top',
      ...PAGE,
      address: APPLICATION,
    });
    // Asked once, then once more leaving that script out, to hear that no other is there.
    expect(seen).toEqual({ asked: [[], ['top']], waited: [] });
    // Each time saying when the look began.
    expect(said).toEqual([1_700, 1_700]);
  });

  it('reads the form’s own add buttons in its frame, and says none where it has none', async () => {
    const board = { frame: 'board', title: 'Job Application', fields: [question('Email')] };
    const asked: [number, string][] = [];
    const look = lookBeside({
      tabs: { query: () => Promise.resolve([{ id: 7 }]) },
      read: (_tabId, notTo) =>
        notTo.includes('board') ? Promise.reject(nobody()) : Promise.resolve(board),
      adds: (tabId, frame) => {
        asked.push([tabId, frame]);
        return Promise.resolve([{ id: 'e9', section: 'Work Experience' }]);
      },
    });

    expect(await look).toEqual({
      is: 'application',
      tabId: 7,
      ...board,
      adds: [{ id: 'e9', section: 'Work Experience' }],
    });
    expect(asked).toEqual([[7, 'board']]);
    // A form with none, or whose buttons can't be read, has no adds.
    const none = lookBeside({
      tabs: { query: () => Promise.resolve([{ id: 7 }]) },
      read: (_tabId, notTo) =>
        notTo.includes('board') ? Promise.reject(nobody()) : Promise.resolve(board),
      adds: () => Promise.reject(new Error('no script')),
    });
    expect(await none).toEqual({ is: 'application', tabId: 7, ...board });
  });

  it('leaves a LinkedIn page unread until the person asks, a page at a time', async () => {
    const job = 'https://www.linkedin.com/jobs/view/4100/?trk=feed';
    const reads: string[][] = [];
    const lookAt = (url: string, asked: (tabId: number, page: string) => boolean) =>
      lookBeside({
        tabs: { query: () => Promise.resolve([{ id: 7, url }]) },
        read: (_tabId, notTo) => {
          reads.push([...notTo]);
          return notTo.includes('top')
            ? Promise.reject(nobody())
            : Promise.resolve({ frame: 'top', ...PAGE });
        },
        adds: () => Promise.resolve([]),
        asked,
      });

    // Not asked: nothing is read, and the page is named without what's after its path.
    expect(await lookAt(job, () => false)).toEqual({
      is: 'ask',
      tabId: 7,
      page: 'https://www.linkedin.com/jobs/view/4100/',
    });
    expect(reads).toEqual([]);
    // Asked for this page of this tab: read as any application page.
    const asked = (tabId: number, page: string) =>
      tabId === 7 && page === 'https://www.linkedin.com/jobs/view/4100/';
    expect(await lookAt(job, asked)).toMatchObject({ is: 'application', frame: 'top' });
    // Another page of the tab is asked for again.
    expect(await lookAt('https://www.linkedin.com/jobs/view/4200/', asked)).toMatchObject({
      is: 'ask',
    });
  });

  it('judges a tab still loading by the page it’s going to, and a page read by where it is', async () => {
    const job = 'https://www.linkedin.com/jobs/view/4100/';
    const reads: string[][] = [];
    const lookAt = (tab: { id: number; url?: string; pendingUrl?: string }) =>
      lookBeside({
        tabs: { query: () => Promise.resolve([tab]) },
        read: (_tabId, notTo) => {
          reads.push([...notTo]);
          return notTo.includes('top')
            ? Promise.reject(nobody())
            : Promise.resolve({ frame: 'top', address: job, ...PAGE });
        },
        adds: () => Promise.resolve([]),
        asked: () => false,
      });

    // Loading, it has only where it's going (Chrome's): a LinkedIn page, so left unread.
    expect(await lookAt({ id: 7, pendingUrl: job })).toEqual({ is: 'ask', tabId: 7, page: job });
    expect(reads).toEqual([]);
    // With no address at all (Firefox's while it loads), the page read says where it is: asked
    // about, as it would have been, not shown as an application.
    expect(await lookAt({ id: 7 })).toEqual({ is: 'ask', tabId: 7, page: job });
  });

  it('takes each job picked in LinkedIn’s search for a page of its own', async () => {
    const lookAt = (url: string, asked: (tabId: number, page: string) => boolean) =>
      lookBeside({
        tabs: { query: () => Promise.resolve([{ id: 7, url }]) },
        read: () => Promise.reject(nobody()),
        adds: () => Promise.resolve([]),
        asked,
      });
    const search = 'https://www.linkedin.com/jobs/search/?currentJobId=4100&keywords=pilot';

    // The job open is part of the page; the search's other words aren't.
    expect(await lookAt(search, () => false)).toEqual({
      is: 'ask',
      tabId: 7,
      page: 'https://www.linkedin.com/jobs/search/?currentJobId=4100',
    });
    const asked = (_tabId: number, page: string) =>
      page === 'https://www.linkedin.com/jobs/search/?currentJobId=4100';
    expect(
      await lookAt('https://www.linkedin.com/jobs/search/?currentJobId=4200&keywords=pilot', asked),
    ).toMatchObject({ is: 'ask', page: 'https://www.linkedin.com/jobs/search/?currentJobId=4200' });
  });

  it('reads a board’s form in a frame of a page it can’t see the address of', async () => {
    // An employer's own careers page: no address for the panel, and one script, in the frame.
    const embedded = { frame: 'board', title: 'Job Application', fields: [question('Email')] };
    const { look } = looking({ id: 7 }, () => [embedded]);

    expect(await look).toEqual({ is: 'application', tabId: 7, ...embedded });
  });

  it('takes the address of the page the form is on, a frame’s before the tab’s', async () => {
    // An employer's careers page fillfree may see, holding a board's form in a frame.
    const at = 'https://job-boards.greenhouse.io/embed/job_app?for=northwind&token=4417702';
    const embedded = { frame: 'board', title: 'Job Application', fields: [question('Email')] };
    const careers = { id: 7, url: 'https://careers.northwind.example/jobs/pilot' };

    expect(await looking(careers, () => [{ ...embedded, address: at }]).look).toMatchObject({
      is: 'application',
      frame: 'board',
      address: at,
    });
    // One it can't see the address of.
    expect(await looking({ id: 7 }, () => [{ ...embedded, address: at }]).look).toMatchObject({
      address: at,
    });
  });

  it('of several frames that answer, takes the one with the most questions as the form', async () => {
    const top = { frame: 'top', title: 'Careers', fields: [] };
    const search = { frame: 'search', title: 'Search jobs', fields: [question('Keywords')] };
    const board = {
      frame: 'board',
      title: 'Job Application',
      fields: [question('First name'), question('Email')],
    };
    const { look, seen } = looking({ id: 7, url: APPLICATION }, () => [top, search, board]);

    expect(await look).toMatchObject({
      is: 'application',
      frame: 'board',
      title: 'Job Application',
    });
    expect(seen.asked).toEqual([[], ['top'], ['top', 'search'], ['top', 'search', 'board']]);
  });

  it('with no tab at all, asks nothing', async () => {
    const { look, seen } = looking(undefined);

    expect(await look).toEqual({ is: 'elsewhere' });
    expect(seen.asked).toEqual([]);
  });

  it.each([
    ['a page of a site fillfree can’t see, so with no address', { id: 7 }],
    ['a page that isn’t an application', { id: 7, url: 'https://example.com/careers' }],
  ])('asks %s twice, and when nothing answers it’s elsewhere, in that tab', async (_what, tab) => {
    const { look, seen } = looking(tab, () => []);

    expect(await look).toEqual({ is: 'elsewhere', tabId: 7 });
    expect(seen).toEqual({ asked: [[], []], waited: [150] });
  });

  it('puts fillfree’s script into a page of a site the person allowed where nobody answers, and reads it at once', async () => {
    const EMPLOYER = 'https://careers.practice-studio.example/jobs/harbour-pilot/apply';
    const form = { frame: 'top', ...PAGE, fields: [question('First name')], address: EMPLOYER };
    const put: number[] = [];
    let isIn = false;
    const { look, seen } = looking(
      { id: 7, url: EMPLOYER },
      () => (isIn ? [form] : []),
      (tabId) => {
        put.push(tabId);
        isIn = true;
        return Promise.resolve(true);
      },
    );

    expect(await look).toEqual({ is: 'application', tabId: 7, ...form });
    expect(put).toEqual([7]);
    // Read again at once: the first ask found nobody, the next the page, and the last nobody else.
    expect(seen).toEqual({ asked: [[], [], ['top']], waited: [] });
  });

  it('takes a page of an allowed site with no form on it for elsewhere, and a board’s for its application', async () => {
    const EMPLOYER = 'https://careers.practice-studio.example/about';
    const allowed = looking({ id: 7, url: EMPLOYER }, () => [
      { frame: 'top', ...PAGE, address: EMPLOYER },
    ]);
    expect(await allowed.look).toEqual({ is: 'elsewhere', tabId: 7 });

    const board = looking({ id: 7, url: APPLICATION }, () => [
      { frame: 'top', ...PAGE, address: APPLICATION },
    ]);
    expect(await board.look).toEqual({
      is: 'application',
      tabId: 7,
      frame: 'top',
      ...PAGE,
      address: APPLICATION,
    });
  });

  it('takes an employer’s list of jobs on a board for no application, whatever narrows it', async () => {
    const LIST = 'https://job-boards.greenhouse.io/practice-studio';
    const page = { frame: 'top', ...PAGE, fields: [question('Search'), question('Office')] };
    const list = looking({ id: 7, url: LIST }, () => [{ ...page, address: LIST }]);
    expect(await list.look).toEqual({ is: 'elsewhere', tabId: 7 });
    // Its script can say no address, as the tab's own is known.
    expect(await looking({ id: 7, url: LIST }, () => [page]).look).toEqual({
      is: 'elsewhere',
      tabId: 7,
    });
  });

  it('says there’s no form beside a list of jobs a closed job’s page led to', async () => {
    const LIST = 'https://job-boards.greenhouse.io/practice-studio?error=true';
    const job = { title: 'Harbour Pilot', company: 'Practice Studio', address: APPLICATION };
    const forgotten: number[] = [];
    const page = { frame: 'top', ...PAGE, address: LIST, fields: [question('Search')] };
    const look = lookBeside({
      tabs: { query: () => Promise.resolve([{ id: 7, url: LIST, status: 'complete' }]) },
      read: (_tabId, notTo) =>
        notTo.length === 0 ? Promise.resolve(page) : Promise.reject(nobody()),
      toAsk: () => Promise.resolve(false),
      opened: {
        of: () => Promise.resolve(job),
        forget: (tabId) => {
          forgotten.push(tabId);
          return Promise.resolve();
        },
      },
    });
    expect(await look).toEqual({ is: 'opened', tabId: 7, job, hidden: false });
    expect(forgotten).toEqual([]);
  });

  it('says nothing of the job a tab was opened for beside another employer’s list', async () => {
    const job = { title: 'Harbour Pilot', company: 'Practice Studio', address: APPLICATION };
    const opened = { of: () => Promise.resolve(job), forget: () => Promise.resolve() };
    const beside = (url: string) =>
      lookBeside({
        tabs: { query: () => Promise.resolve([{ id: 7, url, status: 'complete' }]) },
        read: (_tabId, notTo) =>
          notTo.length === 0
            ? Promise.resolve({ frame: 'top', ...PAGE, address: url, fields: [] })
            : Promise.reject(nobody()),
        toAsk: () => Promise.resolve(false),
        opened,
      });
    for (const list of [
      'https://job-boards.greenhouse.io/harbour-ferries',
      'https://job-boards.eu.greenhouse.io/practice-studio',
      'https://jobs.ashbyhq.com/harbour-ferries',
    ]) {
      expect(await beside(list), list).toEqual({ is: 'elsewhere', tabId: 7 });
    }
  });

  it('shows a posting with none of its fields, where all it has are the board’s own', async () => {
    const POSTING = 'https://harbour-ferries.teamtailor.com/jobs/4100-fleet-planner';
    const page = { frame: 'top', ...PAGE, address: POSTING };
    const box = question('Email address without domain');
    const posting = looking({ id: 7, url: POSTING }, () => [{ ...page, fields: [box] }]);
    expect(await posting.look).toEqual({ is: 'application', tabId: 7, ...page, fields: [] });

    // Its form opened in the posting's place, at the same address, beside that box.
    const form = ['Name', 'Phone', 'Town'].map(question);
    const fields = [...form, { ...box, apart: true as const }];
    const opened = looking({ id: 7, url: POSTING }, () => [{ ...page, fields }]);
    expect(await opened.look).toEqual({ is: 'application', tabId: 7, ...page, fields: form });

    // The same of a page whose script says no address, by the tab's.
    const unsaid = { frame: 'top', ...PAGE };
    const bare = looking({ id: 7, url: POSTING }, () => [{ ...unsaid, fields: [box] }]);
    expect(await bare.look).toMatchObject({ is: 'application', fields: [] });
    const beside = looking({ id: 7, url: POSTING }, () => [{ ...unsaid, fields }]);
    expect(await beside.look).toMatchObject({ is: 'application', fields: form });
  });

  it('takes for the form the frame with the most of an application’s own questions', async () => {
    const FORM = 'https://harbour-ferries.recruitee.com/o/fleet-planner/c/new';
    const filters = ['Search', 'Town', 'Team'].map((label) => ({
      ...question(label),
      apart: true as const,
    }));
    const form = { frame: 'form', ...PAGE, address: FORM, fields: [question('Name')] };
    const { look } = looking({ id: 7 }, () => [
      { frame: 'top', ...PAGE, address: FORM, fields: filters },
      form,
    ]);
    expect(await look).toEqual({ is: 'application', tabId: 7, ...form });
  });

  it('asks to be allowed beside a form on a site the person hasn’t allowed, as the icon’s press shows it', async () => {
    const EMPLOYER = 'https://careers.practice-studio.example/jobs/harbour-pilot/apply';
    const checked: number[] = [];
    const { look } = looking(
      { id: 7, url: EMPLOYER },
      () => [],
      undefined,
      (tabId) => {
        checked.push(tabId);
        return Promise.resolve(EMPLOYER);
      },
    );

    expect(await look).toEqual({ is: 'allow', tabId: 7, address: EMPLOYER });
    expect(checked).toEqual([7]);
  });

  it('asks nothing beside a page with no form there, or one whose address it can’t see', async () => {
    const checked: number[] = [];
    const toAllow = (tabId: number) => {
      checked.push(tabId);
      return Promise.resolve(undefined);
    };

    const noForm = looking(
      { id: 7, url: 'https://news.example/today' },
      () => [],
      undefined,
      toAllow,
    );
    expect(await noForm.look).toEqual({ is: 'elsewhere', tabId: 7 });
    expect(checked).toEqual([7]);

    checked.length = 0;
    const unseen = looking({ id: 7 }, () => [], undefined, toAllow);
    expect(await unseen.look).toEqual({ is: 'elsewhere', tabId: 7 });
    expect(checked).toEqual([]);
  });

  it('puts fillfree’s script in once a look, and only where nobody answers', async () => {
    const put: number[] = [];
    const putIn = (tabId: number) => {
      put.push(tabId);
      return Promise.resolve(false);
    };

    const nobody = looking({ id: 7, url: 'https://example.com/careers' }, () => [], putIn);
    expect(await nobody.look).toEqual({ is: 'elsewhere', tabId: 7 });
    expect(nobody.seen).toEqual({ asked: [[], []], waited: [150] });
    expect(put).toEqual([7]);

    put.length = 0;
    const answered = looking({ id: 7, url: APPLICATION }, undefined, putIn);
    expect((await answered.look).is).toBe('application');
    expect(put).toEqual([]);
  });

  it('asks again when the script isn’t there yet, as on a page that has only just loaded', async () => {
    const { look, seen } = looking({ id: 7, url: APPLICATION }, (attempt) =>
      attempt === 1 ? [] : [{ frame: 'top', ...PAGE }],
    );

    expect(await look).toEqual({
      is: 'application',
      tabId: 7,
      frame: 'top',
      ...PAGE,
      address: APPLICATION,
    });
    expect(seen.waited).toEqual([150]);
  });

  it('after three tries with no answer, an application page is one opened before fillfree was there', async () => {
    const { look, seen } = looking({ id: 7, url: APPLICATION }, () => []);

    expect(await look).toEqual({ is: 'unread', tabId: 7 });
    expect(seen).toEqual({ asked: [[], [], []], waited: [150, 150] });
  });

  it('while the tab is still loading, an application page nobody answers on is loading, not unread', async () => {
    const loading = { id: 7, pendingUrl: APPLICATION, status: 'loading' };
    const { look } = looking(loading, () => []);
    expect(await look).toEqual({ is: 'loading', tabId: 7 });

    // Its script is there before the page has all come: it's read then.
    const { look: early } = looking(loading);
    expect(await early).toMatchObject({ is: 'application', tabId: 7 });

    // Loaded, with still nobody there.
    const { look: loaded } = looking({ id: 7, url: APPLICATION, status: 'complete' }, () => []);
    expect(await loaded).toEqual({ is: 'unread', tabId: 7 });

    // A page that isn't an application's says nothing of its loading.
    const { look: other } = looking({ id: 7, status: 'loading' }, () => []);
    expect(await other).toEqual({ is: 'elsewhere', tabId: 7 });
  });

  it('names the job a tab was opened for, while it loads and where it has no form to read', async () => {
    const job = { title: 'Harbour Pilot', company: 'Practice Studio', address: APPLICATION };
    const asked: number[] = [];
    const at = (tab: { url?: string; status: string }, of?: () => Promise<OpenedFor | undefined>) =>
      lookBeside({
        tabs: { query: () => Promise.resolve([{ id: 7, ...tab }]) },
        read: () => Promise.reject(new MessageError('NoReceiver', 'Nobody.')),
        wait: () => Promise.resolve(),
        putIn: () => Promise.resolve(false),
        toAllow: () => Promise.resolve(undefined),
        toAsk: () => Promise.resolve(false),
        opened: {
          of:
            of ??
            ((tabId) => {
              asked.push(tabId);
              return Promise.resolve(job);
            }),
          forget: () => Promise.reject(new Error('Nothing was read.')),
        },
      });

    expect(await at({ url: APPLICATION, status: 'loading' })).toEqual({
      is: 'loading',
      tabId: 7,
      job,
    });
    // A page whose address the browser keeps to itself.
    expect(await at({ status: 'loading' })).toEqual({ is: 'loading', tabId: 7, job });
    expect(asked).toEqual([7, 7]);

    expect(await at({ url: APPLICATION, status: 'complete' })).toEqual({ is: 'unread', tabId: 7 });
    expect(await at({ status: 'complete' })).toEqual({ is: 'opened', tabId: 7, job, hidden: true });
    const seen = { url: 'https://careers.example/jobs/1', status: 'complete' };
    expect(await at(seen)).toEqual({ is: 'opened', tabId: 7, job, hidden: false });

    // Opened for no job, or what was kept can't be read: as it was.
    const none = () => Promise.resolve(undefined);
    const unread = () => Promise.reject(new Error('No storage.'));
    for (const of of [none, unread]) {
      expect(await at({ url: APPLICATION, status: 'loading' }, of)).toEqual({
        is: 'loading',
        tabId: 7,
      });
      expect(await at({ status: 'loading' }, of)).toEqual({ is: 'elsewhere', tabId: 7 });
      expect(await at({ status: 'complete' }, of)).toEqual({ is: 'elsewhere', tabId: 7 });
    }
  });

  it('asks for the site itself, beside a page “Apply” opened where fillfree isn’t allowed', async () => {
    const careers = 'https://careers.example/jobs/1/apply';
    const job = { title: 'Harbour Pilot', company: 'Practice Studio', address: careers };
    const at = (url: string | undefined, notAllowed: string[], opened = job) => {
      const counted: number[] = [];
      const look = lookBeside({
        tabs: {
          query: () =>
            Promise.resolve([{ id: 7, status: 'complete', ...(url === undefined ? {} : { url }) }]),
        },
        read: () => Promise.reject(nobody()),
        wait: () => Promise.resolve(),
        putIn: () => Promise.resolve(false),
        toAllow: (tabId) => {
          counted.push(tabId);
          return Promise.resolve(url);
        },
        toAsk: (address) => Promise.resolve(notAllowed.includes(address)),
        opened: { of: () => Promise.resolve(opened), forget: () => Promise.resolve() },
      });
      return look.then((beside) => ({ beside, counted }));
    };
    const opened = { is: 'opened', tabId: 7, job };

    // The browser keeps the page's address: the site "Apply" went to is asked for.
    expect(await at(undefined, [careers])).toEqual({
      beside: { ...opened, hidden: true, allow: careers },
      counted: [],
    });
    // It gives the address: that page's own site, which the tab may have gone on to.
    const forms = 'https://forms.example/apply/1';
    expect(await at(forms, [careers, forms])).toEqual({
      beside: { ...opened, hidden: true, allow: forms },
      counted: [],
    });
    // The site it went to is allowed, so the tab is on another, which the browser doesn't name.
    expect(await at(undefined, [])).toEqual({ beside: { ...opened, hidden: true }, counted: [] });
    // It went through the New Grad list's link, which only goes on: no form is ever on that site.
    const listed = { ...job, address: newGradPage('4k2') };
    expect(await at(undefined, [listed.address], listed)).toEqual({
      beside: { ...opened, job: listed, hidden: true },
      counted: [],
    });
    expect((await at(forms, [forms], listed)).beside).toMatchObject({ allow: forms });

    // Opened for no job, a page is asked about only once its form is counted.
    const none = lookBeside({
      tabs: { query: () => Promise.resolve([{ id: 7, url: forms, status: 'complete' }]) },
      read: () => Promise.reject(nobody()),
      wait: () => Promise.resolve(),
      putIn: () => Promise.resolve(false),
      toAllow: () => Promise.resolve(forms),
      toAsk: () => Promise.reject(new Error('Asked for no job.')),
      opened: { of: () => Promise.resolve(undefined), forget: () => Promise.resolve() },
    });
    expect(await none).toEqual({ is: 'allow', tabId: 7, address: forms });
  });

  it('says a site they allowed has no form yet, beside the job its page was opened for', async () => {
    const job = { title: 'Harbour Pilot', company: 'Practice Studio', address: APPLICATION };
    const address = 'https://careers.example/jobs/1';
    const look = lookBeside({
      tabs: { query: () => Promise.resolve([{ id: 7, url: address, status: 'complete' }]) },
      read: (_tabId, notTo) =>
        notTo.length === 0
          ? Promise.resolve({ frame: 'top', title: 'Careers', fields: [], address })
          : Promise.reject(nobody()),
      wait: () => Promise.resolve(),
      toAsk: () => Promise.resolve(false),
      opened: { of: () => Promise.resolve(job), forget: () => Promise.resolve() },
    });
    expect(await look).toEqual({ is: 'opened', tabId: 7, job, hidden: false });
  });

  it('doesn’t name the job over a page the tab goes on to', async () => {
    let kept: OpenedFor | undefined;
    const at = (tab: { url?: string; status: string }, fields?: Field[]) => {
      let answered = false;
      return lookBeside({
        tabs: { query: () => Promise.resolve([{ id: 7, ...tab }]) },
        read: () => {
          if (fields === undefined || answered) {
            return Promise.reject(new MessageError('NoReceiver', 'Nobody.'));
          }
          answered = true;
          return Promise.resolve({ frame: 'top', title: 'Harbour Pilot', fields });
        },
        adds: () => Promise.resolve([]),
        wait: () => Promise.resolve(),
        putIn: () => Promise.resolve(false),
        toAllow: () => Promise.resolve(undefined),
        opened: {
          of: () => Promise.resolve(kept),
          forget: (tabId) => {
            expect(tabId).toBe(7);
            kept = undefined;
            // Not forgetting is no reason to say nothing of the page.
            return Promise.reject(new Error('No storage.'));
          },
        },
      });
    };
    const job = { title: 'Harbour Pilot', company: 'Practice Studio', address: APPLICATION };
    const named = { is: 'loading', tabId: 7, job };
    const another = 'https://jobs.lever.co/practice-studio/2/apply';

    // Another job's page, before the first was read, there or at the same employer.
    kept = job;
    for (const url of [another, APPLICATION.replace('4100', '4200')]) {
      expect(await at({ url, status: 'loading' })).toEqual({ is: 'loading', tabId: 7 });
    }
    // The same job's other page, one that names no job, and one a job kept elsewhere leads to.
    const listing = APPLICATION.replace('/apply', '');
    expect(await at({ url: listing, status: 'loading' })).toEqual(named);
    expect(await at({ url: 'https://example.com/careers', status: 'loading' })).toEqual(named);
    kept = { ...job, address: 'https://example.com/careers/1' };
    expect(await at({ url: another, status: 'loading' })).toMatchObject({ job: kept });

    // Its page was read, so what loads in the tab after can be anything.
    kept = job;
    expect(await at({ url: APPLICATION, status: 'complete' }, [])).toMatchObject({
      is: 'application',
    });
    expect(await at({ url: APPLICATION, status: 'loading' })).toEqual({ is: 'loading', tabId: 7 });
    expect(await at({ status: 'loading' })).toEqual({ is: 'elsewhere', tabId: 7 });
  });

  it('doesn’t ask again when a script answered and it went wrong', async () => {
    const broke = new MessageError('ZodError', 'The page gave a field no kind.');
    let asked = 0;
    const look = lookBeside({
      tabs: { query: () => Promise.resolve([{ id: 7, url: APPLICATION }]) },
      read: () => {
        asked += 1;
        return Promise.reject(broke);
      },
      wait: () => Promise.resolve(),
    });

    await expect(look).rejects.toBe(broke);
    expect(asked).toBe(1);
  });

  it('stops asking a tab whose script keeps answering under new names', async () => {
    let made = 0;
    const look = lookBeside({
      tabs: { query: () => Promise.resolve([{ id: 7, url: APPLICATION }]) },
      read: () => Promise.resolve({ frame: `frame-${String((made += 1))}`, ...PAGE }),
      wait: () => Promise.resolve(),
    });

    expect(await look).toMatchObject({ is: 'application', frame: 'frame-1' });
    expect(made).toBe(12);
  });
});

/** The window the panel is in, in these tests. */
const OWN = 1;

/** The browser's tab events, to fire by hand, and a watch on them from a panel in window 1. */
function events() {
  type Activated = Parameters<Tabs['onActivated']['addListener']>[0];
  type Updated = Parameters<Tabs['onUpdated']['addListener']>[0];
  const activated = new Set<Activated>();
  const updated = new Set<Updated>();
  const tabs: Pick<Tabs, 'onActivated' | 'onUpdated'> = {
    onActivated: {
      addListener: (listener) => activated.add(listener),
      removeListener: (listener) => activated.delete(listener),
    },
    onUpdated: {
      addListener: (listener) => updated.add(listener),
      removeListener: (listener) => updated.delete(listener),
    },
  };
  const turned = new Set<Parameters<Turns>[0]>();
  const turns: Turns = (heard) => {
    turned.add(heard);
    return () => turned.delete(heard);
  };
  const heard: (Turned | undefined)[] = [];
  return {
    /** Starts watching, once the panel's window is known. */
    watch: async (windowOf = () => Promise.resolve<number | undefined>(OWN)) => {
      const stop = watchBeside((turn) => heard.push(turn), tabs, turns, windowOf);
      await Promise.resolve();
      return stop;
    },
    /** What the watch said, in turn: nothing for a tab chosen or loaded, else where a form turned. */
    heard,
    activate: (windowId = OWN) => {
      for (const listener of activated) listener({ tabId: 7, windowId });
    },
    turn: (where: Turned) => {
      for (const each of turned) each(where);
    },
    update: (...args: Parameters<Updated>) => {
      for (const listener of updated) listener(...args);
    },
    listening: () => activated.size + updated.size + turned.size,
  };
}

const showing = (id: number, windowId = OWN) => ({ id, active: true, windowId });

describe('watching the tab beside the panel', () => {
  it('says so when another tab is chosen, or the one showing loads or changes its address', async () => {
    const { watch, heard, activate, update } = events();
    await watch();

    activate();
    expect(heard).toHaveLength(1);
    update(7, { status: 'complete' }, showing(7));
    expect(heard).toHaveLength(2);
    // A form of several pages moves on without loading again.
    update(7, { url: `${APPLICATION}/application` }, showing(7));
    expect(heard).toEqual([undefined, undefined, undefined]);
  });

  it('says nothing for a tab that isn’t showing, or for a change that isn’t a new page', async () => {
    const { watch, heard, update } = events();
    await watch();

    update(8, { status: 'complete' }, { ...showing(8), active: false });
    update(7, { status: 'loading' }, showing(7));
    update(7, {}, showing(7));
    expect(heard).toEqual([]);
  });

  it('says nothing for a tab chosen or loaded in another window: it isn’t beside the panel', async () => {
    const { watch, heard, activate, update } = events();
    await watch();

    activate(2);
    update(9, { status: 'complete' }, showing(9, 2));
    expect(heard).toEqual([]);
  });

  it('counts every window’s tabs while its own window is unknown', async () => {
    const { watch, heard, activate, update } = events();
    await watch(() => Promise.reject(new Error('no window')));

    activate(2);
    update(9, { status: 'complete' }, showing(9, 2));
    expect(heard).toHaveLength(2);
  });

  it('says where, when fillfree’s script on a page says its form has another page', async () => {
    const { watch, heard, turn } = events();
    await watch();

    turn({ tabId: 7, frame: 'board' });
    turn({ tabId: 9, frame: 'employer' });
    // Whether it's the form shown is the panel's to say: it knows which tab and frame that is.
    expect(heard).toEqual([
      { tabId: 7, frame: 'board' },
      { tabId: 9, frame: 'employer' },
    ]);
  });

  it('stops when asked', async () => {
    const { watch, heard, activate, update, turn, listening } = events();
    const stop = await watch();
    expect(listening()).toBe(3);

    stop();
    activate();
    update(7, { status: 'complete' }, showing(7));
    turn({ tabId: 7, frame: 'board' });
    expect(heard).toEqual([]);
    expect(listening()).toBe(0);
  });
});

describe('watching for the job a tab was opened for', () => {
  const job = { title: 'Harbour Pilot', company: 'Practice Studio', address: APPLICATION };

  /** The panel beside tab 7, whose tabs and kept jobs answer as asked. */
  function beside(
    query: () => Promise<{ id?: number }[]> = () => Promise.resolve([{ id: 7 }]),
    of: () => Promise<OpenedFor | undefined> = () => Promise.resolve(job),
  ) {
    let looks = 0;
    let keep: (tabId: number) => void = () => undefined;
    let stopped = false;
    const stop = watchOpened(
      () => {
        looks += 1;
      },
      {
        of,
        watch: (heard) => {
          keep = heard;
          return () => {
            stopped = true;
          };
        },
      },
      { query },
    );
    return {
      stop,
      stopped: () => stopped,
      /** How many looks there have been, once a tab's job is kept. */
      kept: async (tabId: number) => {
        keep(tabId);
        await new Promise((done) => {
          setTimeout(done, 0);
        });
        return looks;
      },
    };
  }

  it('looks again as the tab beside the panel gets its job, and not as another does', async () => {
    const { kept, stop, stopped } = beside();
    expect(await kept(8)).toBe(0);
    expect(await kept(7)).toBe(1);
    expect(stopped()).toBe(false);
    stop();
    expect(stopped()).toBe(true);
  });

  it('doesn’t as the job is forgotten, whose page was just read, or where nothing can be asked', async () => {
    expect(await beside(undefined, () => Promise.resolve(undefined)).kept(7)).toBe(0);
    expect(await beside(() => Promise.resolve([])).kept(7)).toBe(0);
    expect(await beside(() => Promise.reject(new Error('No tabs.'))).kept(7)).toBe(0);
  });
});

describe('the form in a tab, for a run', () => {
  it('reads and fills through fillfree’s own messages to the tab’s script', async () => {
    const sent: unknown[] = [];
    const form = formIn(7, 'this-frame', (envelope) => {
      sent.push(envelope);
      const { type } = envelope as { type: string };
      return Promise.resolve(
        type === 'readPage'
          ? { ok: true, value: { frame: 'this-frame', ...PAGE, address: APPLICATION } }
          : type === 'readChoices'
            ? { ok: true, value: { options: [{ label: 'Yes', value: 'Yes', chosen: false }] } }
            : { ok: true, value: { done: true, value: 'Linnea' } },
      );
    });
    const fit = { kind: 'text' as const, text: 'Linnea', sure: true };

    expect(await form.read()).toEqual([]);
    expect(await form.fill('e1', fit)).toEqual({ done: true, value: 'Linnea' });
    expect(await form.choices?.('e2')).toEqual([{ label: 'Yes', value: 'Yes', chosen: false }]);
    // Each for that frame's script by name: a field's ID means something only where it was read.
    expect(sent).toEqual([
      // With no time: a run's read isn't a look, and moves nothing the page's script measures.
      { fillfree: 1, type: 'readPage', payload: {}, to: 'this-frame' },
      { fillfree: 1, type: 'fillField', payload: { id: 'e1', fit }, to: 'this-frame' },
      { fillfree: 1, type: 'readChoices', payload: { id: 'e2' }, to: 'this-frame' },
    ]);
  });

  it('reads a board’s form without what’s beside it, as a look does', async () => {
    const [name, search] = [question('Name'), { ...question('Search'), apart: true as const }];
    const at = (address: string) =>
      formIn(7, 'form', () =>
        Promise.resolve({
          ok: true,
          value: { ...PAGE, frame: 'form', address, fields: [search, name] },
        }),
      );

    expect(await at(APPLICATION).read()).toEqual([name]);
    expect(await at('https://careers.example/jobs/1').read()).toEqual([search, name]);
  });

  it('reads and presses the form’s add buttons through its frame’s script', async () => {
    const sent: unknown[] = [];
    const form = formIn(7, 'this-frame', (envelope) => {
      sent.push(envelope);
      const { type } = envelope as { type: string };
      return Promise.resolve(
        type === 'readAdds'
          ? { ok: true, value: { adds: [{ id: 'e9', section: 'Education' }] } }
          : { ok: true, value: { done: true, value: 'Education' } },
      );
    });

    expect(await form.adds?.()).toEqual([{ id: 'e9', section: 'Education' }]);
    expect(await form.add?.('e9')).toEqual({ done: true, value: 'Education' });
    expect(sent).toEqual([
      { fillfree: 1, type: 'readAdds', payload: {}, to: 'this-frame' },
      { fillfree: 1, type: 'pressAdd', payload: { id: 'e9' }, to: 'this-frame' },
    ]);
  });

  it('fails when the script has gone, so a run stops there', async () => {
    const form = formIn(7, 'this-frame', () => Promise.resolve(undefined));

    await expect(form.read()).rejects.toMatchObject({ remoteName: 'NoReceiver' });
  });
});
