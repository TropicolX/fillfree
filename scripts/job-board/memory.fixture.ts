import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

setFlagsFromString('--expose-gc');
const collectGarbage = runInNewContext('gc') as () => void;

/** The memory in use, in megabytes, once what nothing needs is let go. */
export function memoryHeld(): number {
  collectGarbage();
  return process.memoryUsage().heapUsed / 1e6;
}

/** Words that take as many megabytes, not shared with any other's. */
export const megabytes = (many: number): string =>
  JSON.parse(JSON.stringify('x'.repeat(many * 1e6))) as string;
