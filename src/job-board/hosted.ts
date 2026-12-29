/*
 * The job board's files where they're hosted: files alone, which anyone may ask for, each layout's in
 * a folder of its own.
 */

const HOSTED = 'https://jobs.fillfree.app/';
/** How long a file has to come whole. */
const LONGEST = 2 * 60 * 1000;

/**
 * Asks for a file. No cookies: nothing says who's asking. One of a low priority gives way to others
 * that are asked for beside it.
 */
export async function askHosted(
  send: typeof fetch,
  path: string,
  cache: RequestCache,
  priority: RequestPriority = 'auto',
): Promise<Response> {
  const answer = await send(`${HOSTED}${path}`, {
    cache,
    credentials: 'omit',
    priority,
    signal: AbortSignal.timeout(LONGEST),
  });
  if (!answer.ok) throw new Error(`${path} answered ${String(answer.status)}`);
  return answer;
}

/** What a gzipped file holds. */
export async function unzipped(bytes: Uint8Array<ArrayBuffer>): Promise<unknown> {
  const whole = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return (await new Response(whole).json()) as unknown;
}
