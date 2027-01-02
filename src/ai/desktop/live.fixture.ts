import { DEFAULT_CAPABILITIES } from '../connections';
import type { Provider } from '../provider';
import { desktopClaude } from './claude';
import { Door } from './door';

/**
 * A Claude session that's really there, for the live checks. `where` is what LIVE_HELPER says: the
 * port a helper program has on this computer, and the origin and key of its `pair.json`, each after
 * a space. Nothing where it isn't given.
 */
export function liveDesktop(where = ''): Provider | undefined {
  const [port, origin, key] = where.split(' ');
  if (!port || !origin || !key) return undefined;
  const fromThere: typeof fetch = (input, init) =>
    fetch(input, { ...init, headers: { ...(init?.headers as Record<string, string>), origin } });
  return desktopClaude({
    id: 'live',
    door: new Door(key, fromThere, [Number(port)]),
    capabilities: DEFAULT_CAPABILITIES.desktop,
  });
}
