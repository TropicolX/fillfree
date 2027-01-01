import { createElement, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { BankEntry } from '../bank/entry';
import '../ui/tokens.css';
import '../ui/base.css';
import { ApplicationsHead } from './applications/ApplicationsHead';
import type { Card } from './applications/board';
import { DocumentsHead } from './documents/DocumentsHead';
import { InterviewsHead } from './interviews/InterviewsHead';
import { ProfilesHead } from './profile/ProfilesHead';
import { StoriesHead } from './stories/StoriesHead';

/*
 * Each working page's head is its welcome, the full head with its picture, only while the page is
 * empty. While the page is read, where it can't be, and once it has something on it, it's the band.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const NOW = new Date(2026, 11, 16, 10).getTime();
const nothing = () => undefined;

const card: Card = {
  id: 'a1',
  stage: 'applied',
  title: 'Deck Officer',
  company: 'Harbourline',
  day: { sent: true, at: NOW },
  came: NOW,
  due: [],
};

const story = BankEntry.parse({
  id: 's1',
  createdAt: 1,
  updatedAt: 1,
  profileId: null,
  shelf: 'stories',
  label: 'Crossing s1',
  questionKinds: ['a-time-when', 'disagreement'],
  private: false,
});

const waiting = { unplaced: 0, unplacedComing: 0, calendars: 1 };

const applications = (shown: 'loading' | 'empty' | 'unread' | readonly Card[]) =>
  createElement(ApplicationsHead, { shown, now: NOW, onAdd: nothing });
const interviews = (empty: boolean) =>
  createElement(InterviewsHead, {
    shown: { coming: empty ? 0 : 1, done: 0, next: undefined, empty, ...waiting },
    now: NOW,
    onReady: nothing,
    onAdd: nothing,
  });
const profiles = (shown: Parameters<typeof ProfilesHead>[0]['shown']) =>
  createElement(ProfilesHead, { shown, onCheck: nothing, onNew: nothing, onAdd: nothing });
const stories = (kept: readonly BankEntry[] | undefined) =>
  createElement(StoriesHead, { kept, resume: true, said: '', base: 'p', onStart: nothing });
const documents = (shown: Parameters<typeof DocumentsHead>[0]['shown']) =>
  createElement(DocumentsHead, { shown, onStart: nothing });

const HEADS: [string, 'band' | 'full', ReactElement][] = [
  ['Applications, read', 'band', applications('loading')],
  ['Applications, unread', 'band', applications('unread')],
  ['Applications, empty', 'full', applications('empty')],
  ['Applications, with one', 'band', applications([card])],
  [
    'Interviews, read',
    'band',
    createElement(InterviewsHead, { shown: 'loading', now: NOW, onReady: nothing, onAdd: nothing }),
  ],
  [
    'Interviews, unread',
    'band',
    createElement(InterviewsHead, { shown: 'unread', now: NOW, onReady: nothing, onAdd: nothing }),
  ],
  ['Interviews, empty', 'full', interviews(true)],
  ['Interviews, with one', 'band', interviews(false)],
  ['Profiles, read', 'band', profiles('loading')],
  ['Profiles, unread', 'band', profiles('unread')],
  ['Profiles, none', 'full', profiles('none')],
  ['Profiles, with one', 'band', profiles({ toCheck: 0, profiles: 1, filled: 9 })],
  ['Stories, read', 'band', stories(undefined)],
  ['Stories, none', 'full', stories([])],
  ['Stories, with one', 'band', stories([story])],
  ['Documents, read', 'band', documents('loading')],
  ['Documents, unread', 'band', documents('unread')],
  ['Documents, no resume', 'full', documents('none')],
  ['Documents, nothing to set', 'full', documents('blank')],
  [
    'Documents, set',
    'band',
    documents({
      pages: 1,
      sentence: 'Your profile as a resume.',
      making: new Set(),
      made: new Set(),
      onDownload: nothing,
    }),
  ],
];

describe('a working page’s head', () => {
  it.each(HEADS)('%s: the %s head', (_, expected, head) => {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(head);
    });

    const drawn = host.querySelector('header');
    if (drawn === null) throw new Error('No head.');
    // The band says so, and has no picture: the full head's picture is its second part.
    expect(drawn.hasAttribute('data-band')).toBe(expected === 'band');
    expect(drawn.children).toHaveLength(expected === 'band' ? 1 : 2);
  });
});
