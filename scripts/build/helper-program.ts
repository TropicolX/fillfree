import { readdirSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';

/**
 * The helper program (`helper/`) as Node runs it: each file under its own name with the types taken
 * out and blanks left where they were, so what a person installs reads line for line like what's
 * here. Nothing is bundled or made smaller, and it uses nothing but Node's own modules.
 */
export function helperProgram(folder: string): Record<string, string> {
  const names = readdirSync(folder).filter((name) => /^[\w-]+\.ts$/.test(name));
  return Object.fromEntries(
    names.sort().map((name) => [
      name.replace(/\.ts$/, '.mjs'),
      stripTypeScriptTypes(readFileSync(join(folder, name), 'utf8'))
        // What's imported is written by its file here, and so it is there.
        .replaceAll(/(from '\.\/[\w-]+)\.ts'/g, "$1.mjs'"),
    ]),
  );
}
