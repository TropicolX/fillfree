import { useSyncExternalStore } from 'react';

/** From this width a job's detail opens beside the list, which keeps its place. */
const WIDE = '(width >= 1440px)';

function subscribe(changed: () => void): () => void {
  const wide = matchMedia(WIDE);
  wide.addEventListener('change', changed);
  return () => {
    wide.removeEventListener('change', changed);
  };
}

/** Whether the window is wide enough now, for what runs outside a render. */
export const isWide = () => matchMedia(WIDE).matches;

/** Whether the window is wide enough for a job's detail beside the list, as it changes. */
export function useWide(): boolean {
  return useSyncExternalStore(subscribe, isWide);
}
