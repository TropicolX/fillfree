import { useEffect, useState } from 'react';
import type { SettingsRepository } from '../../storage/settings';
import type { StepId } from './steps';

/** What's stored, then the steps this page finished that the store hasn't answered for yet. */
export function withShown(stored: readonly string[], shown: readonly string[]): readonly string[] {
  const missing = shown.filter((step) => !stored.includes(step));
  return missing.length === 0 ? stored : [...stored, ...missing];
}

/**
 * The onboarding steps the person has finished, for the bar's segments and "finish setting up",
 * and `finish` to mark one: it shows at once, and is added to what's stored now, not to this
 * page's copy, which another onboarding tab may have moved past. Whatever the store answers keeps
 * the steps this page finished, so a list read before a step was finished never takes it away
 * again, even for a moment (the AI step would take a connection it had for a new one, and play its
 * moment again).
 */
export function useFinishedSteps(settings: Pick<SettingsRepository, 'get' | 'update'>) {
  const [done, setDone] = useState<readonly string[]>([]);
  useEffect(() => {
    void settings
      .get('onboardingDone')
      .catch(() => [])
      .then((stored) => {
        setDone((shown) => withShown(stored, shown));
      });
  }, [settings]);
  const finish = async (step: StepId) => {
    setDone((shown) => (shown.includes(step) ? shown : [...shown, step]));
    try {
      const stored = await settings.update('onboardingDone', (now) =>
        now.includes(step) ? now : [...now, step],
      );
      setDone((shown) => withShown(stored, shown));
    } catch {
      // Progress that can't be saved only costs the person a step in "finish setting up".
    }
  };
  return { done, finish };
}
