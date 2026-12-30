import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Answer, Ask } from './ask';
import { writeWhole } from './kept-files';
import { rulesIn } from './robots';

/*
 * The boards where an employer decides for itself whether programs may read its site. Each has a host
 * of its own there, with its own robots.txt, and up to one in fourteen closes it to all of them.
 * So that's asked for before anything else on it, and kept for a month, as its jobs are asked for
 * every few hours. On the other boards every employer's was seen to be the same.
 */
const EACH_DECIDES = ['hire.trakstar.com', 'pinpointhq.com', 'teamtailor.com'];
/** Whether a host is an employer's on one of them. */
export const decidesForItself = (hostname: string): boolean =>
  EACH_DECIDES.some((domain) => hostname.endsWith(`.${domain}`));

const LASTS = 30 * 24 * 60 * 60 * 1000;

/** Why a site wasn't asked for something: its robots.txt says not to. */
export const KEPT_OUT = 'its robots.txt keeps programs out';

/** What a site's robots.txt was when it was last read: nothing where there was none. */
interface Said {
  readAt: number;
  robots: string;
}

/**
 * Asks as `ask` does, but on those boards only for what an employer's own robots.txt lets a program.
 * What those said is kept in a file of the folder by this name, once it's saved.
 */
export function robotsFirst(
  ask: Ask,
  folder: string,
  name: string,
  now: number,
): { ask: Ask; save: () => void } {
  const at = join(folder, name);
  const kept = existsSync(at) ? (JSON.parse(readFileSync(at, 'utf8')) as Record<string, Said>) : {};
  const said = new Map(Object.entries(kept).filter(([, { readAt }]) => now - readAt < LASTS));
  /** Those being read, each once, however much of a site is asked for meanwhile. */
  const reading = new Map<string, Promise<Answer>>();

  const read = async (origin: string) => {
    const answer = await ask(`${origin}/robots.txt`, 'file');
    if (answer.kind !== 'failed') {
      const robots = answer.kind === 'answered' ? String(answer.data) : '';
      said.set(origin, { readAt: now, robots });
    }
    return answer;
  };
  return {
    ask: async (address, ...how) => {
      const { origin, hostname } = new URL(address);
      if (!decidesForItself(hostname)) return ask(address, ...how);
      if (!said.has(origin)) {
        const first = reading.get(origin) ?? read(origin);
        reading.set(origin, first);
        const answer = await first;
        // It can't be told whether it may be asked.
        if (answer.kind === 'failed') return answer;
      }
      const { mayAsk } = rulesIn(said.get(origin)?.robots ?? '', origin);
      return mayAsk(address) ? ask(address, ...how) : { kind: 'failed', why: KEPT_OUT };
    },
    save: () => {
      writeWhole(at, Object.fromEntries(said));
    },
  };
}
