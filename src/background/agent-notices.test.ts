import { describe, expect, it } from 'vitest';
import { agentNoticeId, agentNoticeTab, showApplication, type Showing } from './agent-notices';
import { reminderOpens } from './reminders';

/* A press on the agent's notification shows the application it's about. */

function showing(tabs: Record<number, number>) {
  const did: string[] = [];
  const stand: Showing = {
    openPanel: (tabId) => did.push(`panel beside ${tabId}`),
    bringForward: (tabId) => {
      const windowId = tabs[tabId];
      if (windowId === undefined) return Promise.reject(new Error(`No tab with id: ${tabId}`));
      did.push(`tab ${tabId} forward`);
      return Promise.resolve(windowId);
    },
    focusWindow: (windowId) => Promise.resolve(did.push(`window ${windowId} forward`)),
    openApplications: () => Promise.resolve(did.push('the Applications page')),
  };
  return { did, stand };
}

describe('the agent’s notifications', () => {
  it('carry the tab their application is in', () => {
    expect(agentNoticeTab(agentNoticeId(42))).toBe(42);
    expect(agentNoticeTab(agentNoticeId(undefined))).toBe('gone');
  });

  it('aren’t taken for another’s, nor another’s for them', () => {
    expect(agentNoticeTab('fillfree-queue-7')).toBeUndefined();
    expect(reminderOpens(agentNoticeId(42))).toBeUndefined();
  });

  it('bring the application forward at a press, with the panel beside it', async () => {
    const { did, stand } = showing({ 42: 7 });

    await showApplication(42, stand);

    // The panel first: the browser opens it only straight from the press.
    expect(did).toEqual(['panel beside 42', 'tab 42 forward', 'window 7 forward']);
  });

  it('open the Applications page where its tab has gone', async () => {
    const { did, stand } = showing({});

    await showApplication(42, stand);
    await showApplication('gone', stand);

    expect(did.slice(1)).toEqual(['the Applications page', 'the Applications page']);
  });
});
