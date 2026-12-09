import { describe, expect, it, vi } from 'vitest';
import { openOnboardingOnInstall } from './first-run';

describe('opening onboarding', () => {
  it('opens it on first install, and never on an update of fillfree or the browser', () => {
    const open = vi.fn();
    const listener = openOnboardingOnInstall(open);

    for (const reason of ['update', 'chrome_update', 'browser_update', 'shared_module_update']) {
      listener({ reason });
    }
    expect(open).not.toHaveBeenCalled();

    listener({ reason: 'install' });
    expect(open).toHaveBeenCalledTimes(1);
  });
});
