/*
 * The job board's files where they're hosted, and its companies' logos: files alone, which anyone may
 * ask for, each layout's in a folder of its own.
 */

const JOBS = 'https://jobs.fillfree.app/';
const LOGOS = 'https://logos.fillfree.app/';
/** How long a file has to come whole. */
const LONGEST = 2 * 60 * 1000;

/** Asks for a file. No cookies: nothing says who's asking. */
async function askFor(send: typeof fetch, address: string, how: RequestInit): Promise<Response> {
  const signal = AbortSignal.timeout(LONGEST);
  const answer = await send(address, { credentials: 'omit', signal, ...how });
  if (!answer.ok) throw new Error(`${address} answered ${String(answer.status)}`);
  return answer;
}

/**
 * Asks for one of the job board's files. One of a low priority gives way to others that are asked for
 * beside it.
 */
export const askHosted = (
  send: typeof fetch,
  path: string,
  cache: RequestCache,
  priority: RequestPriority = 'auto',
): Promise<Response> => askFor(send, `${JOBS}${path}`, { cache, priority });

/** Asks for a pack of logos (`logo-packs.ts`), which the browser keeps for as long as it's told to. */
export async function askLogos(send: typeof fetch, path: string): Promise<unknown> {
  const answer = await askFor(send, `${LOGOS}${path}`, {});
  return unzipped(new Uint8Array(await answer.arrayBuffer()));
}

/**
 * What a file holds, told as it comes how much of it has, 0 to 1, where its host says how big it is.
 */
export async function bytesOf(
  answer: Response,
  onShare: (share: number) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  const size = Number(answer.headers.get('content-length') ?? 0);
  if (answer.body === null || size === 0) return new Uint8Array(await answer.arrayBuffer());
  const reader = answer.body.getReader();
  const pieces: Uint8Array<ArrayBuffer>[] = [];
  let came = 0;
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    pieces.push(read.value);
    came += read.value.length;
    onShare(Math.min(1, came / size));
  }
  return new Uint8Array(await new Blob(pieces).arrayBuffer());
}

/** What a gzipped file holds. */
export async function unzipped(bytes: Uint8Array<ArrayBuffer>): Promise<unknown> {
  const whole = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return (await new Response(whole).json()) as unknown;
}
