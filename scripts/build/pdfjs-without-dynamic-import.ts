import type { WxtViteConfig } from 'wxt';

/** A Vite plugin, as WXT's own Vite takes it. */
type Plugin = Extract<NonNullable<WxtViteConfig['plugins']>[number], { name: string }>;

/** pdf.js's main build, which Vite bundles as a module. */
const MAIN = /[\\/]pdfjs-dist[\\/]build[\\/]pdf\.mjs$/;

/** The "fake worker", for browsers where no worker can start: it imports the worker by its URL. */
const FAKE_WORKER =
  'await import(\n      /*webpackIgnore: true*/\n      /*@vite-ignore*/\n      this.workerSrc)';
/** The image decoders' fallback where WebAssembly is missing: a script imported by its URL. */
const WASM_FALLBACK =
  /await\(import\(\n\/\*webpackIgnore: true\*\/\n\/\*@vite-ignore\*\/\n`\$\{WasmImage\.#\w+\}\$\{this\._noWasmFilename\}`\)\)/;

const refused = (why: string) => `await Promise.reject(new Error(${JSON.stringify(why)}))`;

/**
 * Takes pdf.js's two imports of a script named by a variable out of the build. Firefox's add-on
 * lint flags both (UNSAFE_VAR_ASSIGNMENT), as Mozilla's reviewers would, and fillfree needs
 * neither: it reads PDFs in a real worker, and reading text decodes no images. Each fails the build
 * when pdf.js changes, rather than quietly shipping the import again.
 */
export function pdfjsWithoutDynamicImport(): Plugin {
  let shipsPdfjs = false;
  return {
    name: 'fillfree:pdfjs-without-dynamic-import',
    transform(code, id) {
      const changed = withoutFakeWorker(code, id);
      if (changed !== null) shipsPdfjs = true;
      return changed;
    },
    generateBundle(_options, bundle) {
      withoutWorkerFallback(
        Object.values(bundle).flatMap((file) => (file.type === 'asset' ? [file] : [])),
        shipsPdfjs,
      );
    },
  };
}

/** An asset as the bundle holds it: a file name, and its contents. */
interface Asset {
  fileName: string;
  source: string | Uint8Array;
}

/**
 * Takes the decoder fallback out of pdf.js's worker, found by what it is (the script that defines
 * pdf.js's WorkerMessageHandler) rather than its name, which the bundler sets. The PDF reader
 * imports the worker as a file (`?url`), so it's an asset. A build that ships pdf.js but has no
 * such worker fails, rather than shipping the import unnoticed.
 */
export function withoutWorkerFallback(assets: readonly Asset[], shipsPdfjs: boolean): void {
  let found = false;
  for (const asset of assets) {
    if (!/\.m?js$/.test(asset.fileName)) continue;
    const source =
      typeof asset.source === 'string' ? asset.source : new TextDecoder().decode(asset.source);
    if (!source.includes('WorkerMessageHandler')) continue;
    asset.source = withoutWasmFallback(source);
    found = true;
  }
  if (shipsPdfjs && !found) {
    throw new Error(
      "pdf.js ships, but fillfree:pdfjs-without-dynamic-import found no pdf.js worker among the build's files.",
    );
  }
}

/** pdf.js's main build without its fake worker's import, or null for every other module. */
export function withoutFakeWorker(code: string, id: string): string | null {
  if (!MAIN.test(id)) return null;
  if (!code.includes(FAKE_WORKER)) {
    throw new Error(
      'pdf.js no longer sets up its fake worker as fillfree:pdfjs-without-dynamic-import expects.',
    );
  }
  return code.replace(FAKE_WORKER, refused('fillfree reads PDFs in a worker only.'));
}

/** pdf.js's worker without its image decoders' script fallback. */
export function withoutWasmFallback(code: string): string {
  if (!WASM_FALLBACK.test(code)) {
    throw new Error(
      'pdf.js no longer loads its decoder fallback as fillfree:pdfjs-without-dynamic-import expects.',
    );
  }
  return code.replace(WASM_FALLBACK, refused('fillfree decodes no images in PDFs.'));
}
