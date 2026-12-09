import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * A throwaway self-signed certificate, for a local HTTPS stand-in that a browser reaches through
 * `--host-resolver-rules` and accepts with `--ignore-certificate-errors`. `remove` deletes its files.
 */
export async function throwawayTls(
  name: string,
): Promise<{ key: Buffer; cert: Buffer; remove: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), `fillfree-${name}-tls-`));
  const [key, cert] = [join(dir, 'key.pem'), join(dir, 'cert.pem')];
  await run('openssl', [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-days',
    '1',
    '-subj',
    `/CN=${name}`,
    '-keyout',
    key,
    '-out',
    cert,
  ]);
  return {
    key: await readFile(key),
    cert: await readFile(cert),
    remove: () => rm(dir, { recursive: true, force: true }),
  };
}
