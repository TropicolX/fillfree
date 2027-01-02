import { describe, expect, it } from 'vitest';
import { answerFromTab, type SignInTabs } from './sign-in-tab';

type UpdatedListener = Parameters<SignInTabs['onUpdated']['addListener']>[0];
type RemovedListener = Parameters<SignInTabs['onRemoved']['addListener']>[0];

const PAGE = 'https://auth.example.com/sign-in';
const ANSWER = 'http://localhost:54321/callback?code=abc';

/**
 * Tabs where fillfree's page is tab 7 (unless it's in a side panel, which is no tab, beside
 * `beside`), the sign-in opens as tab 8, and the browser records what fillfree asked of it, in
 * order.
 */
function fakeTabs({
  fromPanel = false,
  beside,
  opening = Promise.resolve(),
}: { fromPanel?: boolean; beside?: number; opening?: Promise<unknown> } = {}) {
  const updated = new Set<UpdatedListener>();
  const removed = new Set<RemovedListener>();
  const asked: string[] = [];
  const tabs: SignInTabs = {
    create: async ({ url }) => {
      asked.push(`open ${url}`);
      // The browser's reply that the tab is open, which can come after the tab has moved on.
      await opening;
      return { id: 8 };
    },
    remove: (id) => {
      asked.push(`close ${String(id)}`);
      for (const listener of removed) listener(id);
      return Promise.resolve();
    },
    getCurrent: () => Promise.resolve(fromPanel ? undefined : { id: 7 }),
    ...(beside === undefined ? {} : { query: () => Promise.resolve([{ id: beside }]) }),
    update: (id, { active }) => {
      asked.push(`${active ? 'show' : 'hide'} ${String(id)}`);
      return Promise.resolve();
    },
    onUpdated: { addListener: (l) => updated.add(l), removeListener: (l) => updated.delete(l) },
    onRemoved: { addListener: (l) => removed.add(l), removeListener: (l) => removed.delete(l) },
  };
  /** The sign-in tab's address changes, as the browser reports it. */
  const goTo = (url: string) => {
    for (const listener of updated) listener(8, { url }, { url });
  };
  /** The person closes the sign-in tab. */
  const close = () => {
    for (const listener of removed) listener(8);
  };
  return { tabs, asked, goTo, close };
}

/** Lets the tab open, as the browser would before anything happens in it. */
const opened = () => new Promise((resolve) => setTimeout(resolve));

describe('signing in in a tab', () => {
  it('shows the page that started the sign-in again, then closes the tab', async () => {
    const { tabs, asked, goTo } = fakeTabs();

    const answer = answerFromTab(tabs, PAGE, 'http://localhost:54321/callback', () => new Error());
    await opened();
    goTo(PAGE);
    goTo(ANSWER);
    // The error page for the same address loads after it; the sign-in has already ended.
    goTo(ANSWER);

    await expect(answer).resolves.toBe(ANSWER);
    expect(asked).toEqual([`open ${PAGE}`, 'show 7', 'close 8']);
  });

  it('takes the answer that comes before the browser says which tab is the sign-in’s', async () => {
    const said = Promise.withResolvers<undefined>();
    const { tabs, asked, goTo } = fakeTabs({ opening: said.promise });

    const answer = answerFromTab(tabs, PAGE, 'http://localhost:54321/callback', () => new Error());
    await opened();
    // A page that sends the browser straight back, as for an account already signed in.
    goTo(PAGE);
    goTo(ANSWER);
    said.resolve(undefined);

    await expect(answer).resolves.toBe(ANSWER);
    expect(asked).toEqual([`open ${PAGE}`, 'show 7', 'close 8']);
  });

  it("closes the tab without showing anything else where there's no page tab, as in a side panel", async () => {
    const { tabs, asked, goTo } = fakeTabs({ fromPanel: true });

    const answer = answerFromTab(tabs, PAGE, 'http://localhost:54321/callback', () => new Error());
    await opened();
    goTo(ANSWER);

    await expect(answer).resolves.toBe(ANSWER);
    expect(asked).toEqual([`open ${PAGE}`, 'close 8']);
  });

  it('shows the page a side panel was beside as the sign-in started', async () => {
    const { tabs, asked, goTo } = fakeTabs({ fromPanel: true, beside: 5 });

    const answer = answerFromTab(tabs, PAGE, 'http://localhost:54321/callback', () => new Error());
    await opened();
    goTo(ANSWER);

    await expect(answer).resolves.toBe(ANSWER);
    expect(asked).toEqual([`open ${PAGE}`, 'show 5', 'close 8']);
  });

  it('gives a way to bring its tab in front, once it’s open', async () => {
    const said = Promise.withResolvers<undefined>();
    const { tabs, asked } = fakeTabs({ opening: said.promise });
    let show: (() => void) | undefined;
    const answer = answerFromTab(
      tabs,
      PAGE,
      'http://localhost:54321/callback',
      () => new Error('closed'),
      {
        onTab: (given) => {
          show = given;
        },
      },
    );
    await opened();
    expect(show).toBeUndefined();
    said.resolve(undefined);
    await opened();
    show?.();
    expect(asked).toEqual([`open ${PAGE}`, 'show 8']);
    await tabs.remove(8);
    await expect(answer).rejects.toThrow('closed');
  });

  it('leaves the browser where the person went when they close the tab themselves', async () => {
    const { tabs, asked, close } = fakeTabs();

    const answer = answerFromTab(
      tabs,
      PAGE,
      'http://localhost:54321/callback',
      () => new Error('closed'),
    );
    await opened();
    close();

    await expect(answer).rejects.toThrow('closed');
    expect(asked).toEqual([`open ${PAGE}`]);
  });
});
