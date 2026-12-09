import type { WxtViteConfig } from 'wxt';

/** A Vite plugin, as WXT's own Vite takes it. */
type Plugin = Extract<NonNullable<WxtViteConfig['plugins']>[number], { name: string }>;

/** An npm package with code or files in a build: its name and the folder it was read from. */
export interface BundledPackage {
  name: string;
  dir: string;
}

/** Helpers the bundler writes into every build, and the packages they come from. */
const VIRTUAL_HELPERS: Record<string, string> = { 'rolldown/': 'rolldown', 'vite/': 'vite' };

/**
 * The npm package a module or file belongs to, or undefined for fillfree's own. `resolveDir` finds
 * the folder of a bundler's own package, for the helpers it writes into the build.
 */
export function packageOf(
  id: string,
  resolveDir: (name: string) => string,
): BundledPackage | undefined {
  const path = id.replaceAll('\\', '/').replace(/[?#].*$/, '');
  if (path.startsWith('\0')) {
    const helper = Object.entries(VIRTUAL_HELPERS).find(([prefix]) =>
      path.slice(1).startsWith(prefix),
    );
    return helper && { name: helper[1], dir: resolveDir(helper[1]) };
  }
  const marker = '/node_modules/';
  const at = path.lastIndexOf(marker);
  if (at === -1) return undefined;
  const [scope = '', rest = ''] = path.slice(at + marker.length).split('/');
  const name = scope.startsWith('@') ? `${scope}/${rest}` : scope;
  return { name, dir: path.slice(0, at + marker.length) + name };
}

/**
 * Records every npm package whose code or files end up in a build, for THIRD_PARTY_NOTICES.md:
 * modules with code in the output (tree-shaken ones aren't shipped), and files copied from a
 * package (the fonts). WXT runs a build per group of entrypoints; every one adds to `found`.
 */
export function bundledPackages(
  found: Map<string, BundledPackage>,
  resolveDir: (name: string) => string,
): Plugin {
  return {
    name: 'fillfree:bundled-packages',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        const sources =
          output.type === 'chunk'
            ? Object.entries(output.modules)
                .filter(([id, module]) => module.renderedLength > 0 || id.endsWith('.css'))
                .map(([id]) => id)
            : output.originalFileNames;
        for (const id of sources) {
          const bundled = packageOf(id, resolveDir);
          if (bundled) found.set(bundled.name, bundled);
        }
      }
    },
  };
}
