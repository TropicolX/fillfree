import type { Pair } from '../../../helper/door';
import { zipOf } from '../../documents/zip-writer';

interface AddOnFacts {
  /** The helper program's files, by name. */
  program: Readonly<Record<string, string>>;
  /** fillfree's own mark, a PNG, which Claude shows as it asks whether to install it. */
  icon: Uint8Array;
  version: string;
  pair: Pair;
}

/** The program's first file. */
const MAIN = 'main.mjs';

/**
 * The one file a person adds to Claude: an MCP bundle, a zip with the helper program, what Claude's
 * app needs to run it with the Node it has of its own, and the key this browser asks with. Made here
 * and saved by the browser, so the key goes nowhere but their own computer.
 */
export function addOn({ program, icon, version, pair }: AddOnFacts): Promise<Uint8Array> {
  const manifest = {
    manifest_version: '0.3',
    name: 'fillfree',
    display_name: 'fillfree',
    version,
    description: 'Writes your answers in fillfree on your own Claude plan.',
    long_description:
      'fillfree, in your browser, asks Claude for your answers and letters through this. It runs while Claude is open and talks only to fillfree, on this computer. Turn it off in fillfree’s settings, then uninstall it here.',
    author: { name: 'fillfree', url: 'https://fillfree.app' },
    homepage: 'https://fillfree.app',
    icon: 'icon.png',
    server: {
      type: 'node',
      entry_point: MAIN,
      mcp_config: { command: 'node', args: [`\${__dirname}/${MAIN}`] },
    },
    compatibility: { platforms: ['darwin', 'win32'], runtimes: { node: '>=20' } },
    license: 'AGPL-3.0-or-later',
  };
  const text = (words: string) => new TextEncoder().encode(words);
  return zipOf([
    { name: 'manifest.json', bytes: text(JSON.stringify(manifest, null, 2)) },
    { name: 'icon.png', bytes: icon },
    { name: 'pair.json', bytes: text(JSON.stringify(pair, null, 2)) },
    ...Object.entries(program).map(([name, code]) => ({ name, bytes: text(code) })),
  ]);
}
