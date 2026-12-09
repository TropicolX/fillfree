/**
 * Onboarding opens by itself on first install only (SPEC 4.1): never when fillfree updates, and
 * never when the browser does. The listener for `runtime.onInstalled`.
 */
export function openOnboardingOnInstall(open: () => void) {
  return ({ reason }: { reason: string }): void => {
    if (reason === 'install') open();
  };
}
