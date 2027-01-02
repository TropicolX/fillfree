import { saveFile } from '../../lib/save-file';
import type { SecretStore } from '../../secrets/secret-store';
import { addOn } from './add-on';
import { PROGRAM_FILE } from './offered';
import { pairOf } from './pair';

/** As it's named in the person's downloads, with the ending Claude's app opens. */
const SAVED_AS = 'fillfree.mcpb';

interface Runtime {
  getURL: (path: '/helper.json' | '/icons/128.png' | '/') => string;
  getManifest: () => { version: string };
}

/** Makes the file a person adds to Claude, with this browser's own key in it, and saves it. */
export async function downloadAddOn(
  runtime: Runtime,
  secrets: Pick<SecretStore, 'get' | 'set'>,
  save: typeof saveFile = saveFile,
): Promise<void> {
  const shipped = async (path: Parameters<Runtime['getURL']>[0]) => fetch(runtime.getURL(path));
  const [program, icon, pair] = await Promise.all([
    shipped(`/${PROGRAM_FILE}`).then((file): Promise<Record<string, string>> => file.json()),
    shipped('/icons/128.png').then((file) => file.arrayBuffer()),
    pairOf(secrets, runtime.getURL('/').replace(/\/$/, '')),
  ]);
  const { version } = runtime.getManifest();
  const file = await addOn({ program, icon: new Uint8Array(icon), version, pair });
  save(SAVED_AS, file, 'application/octet-stream');
}
