/*
 * Lets Node load the extension's own modules as they're written: they import each other with no
 * extension (`./fit`), which the bundler resolves and Node alone doesn't. Given to Node with
 * `--import`, before the script that needs it.
 */
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:') === true) {
      const file = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(file))) return next(file.href, context);
    }
    return next(specifier, context);
  },
});
