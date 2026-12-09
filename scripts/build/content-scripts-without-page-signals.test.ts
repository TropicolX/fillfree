import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withoutPageSignals } from './content-scripts-without-page-signals';

const CONTEXT = resolve(
  realpathSync(resolve(import.meta.dirname, '../../node_modules/wxt')),
  'dist/utils/content-script-context.mjs',
);

describe('withoutPageSignals', () => {
  it("takes the announcement to the page out of WXT's content-script context", () => {
    const shipped = readFileSync(CONTEXT, 'utf8');
    // What it's there to remove: without these in WXT, the patch has nothing left to do.
    expect(shipped).toContain('document.dispatchEvent(new CustomEvent(');
    expect(shipped).toContain('window.postMessage(');

    const built = withoutPageSignals(shipped, CONTEXT);

    expect(built).not.toMatch(/postMessage|dispatchEvent/);
    // The method is still there to call, and does nothing; the rest of the context is as it was.
    expect(built).toContain('\tstopOldScripts() {\n\t}\n\tverifyScriptStartedEvent(');
    expect(built).toContain('listenForNewerScripts() {');
    expect(built?.length).toBeGreaterThan(shipped.length / 2);
  });

  it('leaves every other module alone', () => {
    expect(withoutPageSignals('window.postMessage(1);', '/src/page/fill/fill.ts')).toBeNull();
  });

  it('fails the build when WXT no longer announces a script as it expects', () => {
    expect(() => withoutPageSignals('export {}', CONTEXT)).toThrow(/WXT no longer/);
  });

  it('fails the build when a signal to the page is left after the patch', () => {
    const shipped = readFileSync(CONTEXT, 'utf8');
    const more = shipped.replace(
      'listenForNewerScripts() {',
      'listenForNewerScripts() {\n\t\twindow.postMessage("again", "*");',
    );

    expect(() => withoutPageSignals(more, CONTEXT)).toThrow(/WXT no longer/);
  });
});
