import { readFileSync } from 'node:fs';
import type { WxtViteConfig } from 'wxt';

/** A Vite plugin, as WXT's own Vite takes it. */
type Plugin = Extract<NonNullable<WxtViteConfig['plugins']>[number], { name: string }>;

const BLOCKING = 'blocking="render"';
/** A page's own script as Vite writes it into the page it builds. */
const BUILT_SCRIPT = '<script type="module" crossorigin src=';

/**
 * Keeps `blocking="render"` on the script of a page that has it. Vite writes the script's tag anew
 * without it. The browser then shows such a page once its script has run, not empty before, which a
 * fade from one page to the next needs (src/ui/between-pages.css): an empty first frame can come
 * before the page before it has been handed over, and then there's no fade at all.
 */
export function renderBlockingScripts(): Plugin {
  return {
    name: 'fillfree:render-blocking-scripts',
    transformIndexHtml: { order: 'post', handler: keepBlocking },
  };
}

/** The page `built` from the file at `filename`, its script blocking where the file's does. */
export function keepBlocking(
  built: string,
  { filename, server }: { filename: string; server?: unknown },
): string {
  // The development server gives an address, not a file, and keeps the tag as it's written, as the
  // pages built to go with it do.
  if (server !== undefined || built.includes(BLOCKING)) return built;
  if (!readFileSync(filename, 'utf8').includes(BLOCKING)) return built;
  // Fails the build when Vite writes it another way, rather than quietly losing the fade.
  if (!built.includes(BUILT_SCRIPT)) {
    throw new Error('Vite no longer writes a script as fillfree:render-blocking-scripts expects.');
  }
  return built.replace(BUILT_SCRIPT, `<script type="module" ${BLOCKING} crossorigin src=`);
}
