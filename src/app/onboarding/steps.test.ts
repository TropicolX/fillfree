import { describe, expect, it } from 'vitest';
import {
  addressOf,
  DOCUMENTS_RESUME_VISIT,
  FROM_DOCUMENTS,
  FROM_PROFILES,
  FROM_SETTINGS,
  nextStep,
  profilesShowing,
  resumeVisit,
  segmentOf,
  segmentsOn,
  shownFirst,
  stepOf,
  STEPS,
  stepWords,
  unfinished,
  visitFrom,
  visitInto,
} from './steps';

describe('onboarding steps', () => {
  it('runs from the welcome to "you\'re set", with six numbered steps between', () => {
    expect(STEPS.map(({ id }) => id)).toEqual([
      'welcome',
      'resume',
      'ai',
      'profile',
      'answers',
      'pin',
      'practice',
      'practice-done',
      'set',
    ]);
    expect(nextStep('welcome')).toBe('resume');
    expect(nextStep('practice-done')).toBe('set');
    expect(nextStep('set')).toBeUndefined();
  });

  it('says where a step is as the top bar does, and nothing for the brand screens', () => {
    expect(stepWords('resume')).toBe('Step 1 of 6\u00a0· Your resume');
    expect(stepWords('ai')).toBe('Step 2 of 6\u00a0· Your AI');
    expect(stepWords('practice-done')).toBe('Step 6 of 6\u00a0· Practice run');
    expect(stepWords('welcome')).toBeUndefined();
    expect(stepWords('set')).toBeUndefined();
  });

  it('knows when settings, Profiles or Documents opened onboarding, from its address', () => {
    expect(visitFrom(`?${FROM_SETTINGS}`)).toBe('settings');
    expect(visitFrom(`?${FROM_PROFILES}`)).toBe('profiles');
    expect(visitFrom(`?${FROM_DOCUMENTS}`)).toBe('documents');
    expect(visitFrom('')).toBeUndefined();
    expect(visitFrom('?from=elsewhere')).toBeUndefined();
  });

  it('carries the profile a visit from Profiles reads into, there and back', () => {
    const searchOf = (address: string) => new URL(address, 'https://fillfree.test').search;
    expect(resumeVisit()).toBe(`/onboarding.html?${FROM_PROFILES}#/resume`);
    const there = resumeVisit('profile 2');
    expect(visitFrom(searchOf(there))).toBe('profiles');
    expect(visitInto(searchOf(there))).toBe('profile 2');
    expect(visitInto(`?${FROM_PROFILES}`)).toBeUndefined();
    // Only a visit from Profiles reads into another profile.
    expect(visitInto(`?${FROM_SETTINGS}&profile=p2`)).toBeUndefined();
    expect(visitInto(`?${FROM_DOCUMENTS}&profile=p2`)).toBeUndefined();
    // A visit from Documents reads into the one forms get.
    expect(DOCUMENTS_RESUME_VISIT).toBe(`/onboarding.html?${FROM_DOCUMENTS}#/resume`);
    expect(visitFrom(searchOf(DOCUMENTS_RESUME_VISIT))).toBe('documents');

    expect(profilesShowing()).toBe('/dashboard.html#/profiles');
    expect(shownFirst(searchOf(profilesShowing('profile 2')))).toBe('profile 2');
    expect(shownFirst('')).toBeUndefined();
  });

  it('reads a step from its address, and nothing from an address that names none', () => {
    expect(stepOf(addressOf('profile'))).toBe('profile');
    expect(stepOf('#/connect/gemini')).toBeUndefined();
    expect(stepOf('')).toBeUndefined();
  });

  it("fills the top bar's segments with what's finished, and marks the step on screen", () => {
    expect(segmentsOn('ai', ['resume'])).toEqual([
      'done',
      'current',
      'upcoming',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    // A step finished out of order shows as done wherever the person is, and the step on screen as
    // where they are, finished or not.
    expect(segmentsOn('ai', ['resume', 'ai', 'pin'])).toEqual([
      'done',
      'current',
      'upcoming',
      'upcoming',
      'done',
      'upcoming',
    ]);
    // The practice run and its result share the last segment.
    expect(segmentsOn('practice-done', []).at(-1)).toBe('current');
  });

  it("finds a step's own segment, for its moment, and none for the brand screens", () => {
    expect(segmentOf('resume')).toBe(0);
    expect(segmentOf('ai')).toBe(1);
    expect(segmentOf('practice-done')).toBe(5);
    expect(segmentOf('welcome')).toBeUndefined();
  });

  it('lists the numbered steps left to finish, once each, in order', () => {
    expect(unfinished(['resume', 'pin']).map(({ id }) => id)).toEqual([
      'ai',
      'profile',
      'answers',
      'practice',
    ]);
  });
});
