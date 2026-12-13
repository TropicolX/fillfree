/**
 * Whether the anonymous daily totals are on from install (SPEC 2.9): in Chrome and Edge they are;
 * in Firefox they wait for the person to allow them there.
 */
export const onFromInstall = (build: string = import.meta.env.BROWSER): boolean =>
  build !== 'firefox';
