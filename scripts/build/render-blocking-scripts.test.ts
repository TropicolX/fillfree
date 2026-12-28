import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { keepBlocking } from './render-blocking-scripts';

const written = (page: string) =>
  resolve(import.meta.dirname, `../../src/entrypoints/${page}/index.html`);
const page = (script: string) => `<!doctype html><head>${script}</head><body></body>`;
const BUILT = page('<script type="module" crossorigin src="/chunks/tide.js"></script>');

describe('keepBlocking', () => {
  it.each(['dashboard', 'onboarding'])('puts it back on the script of the %s', (name) => {
    expect(keepBlocking(BUILT, { filename: written(name) })).toBe(
      page('<script type="module" blocking="render" crossorigin src="/chunks/tide.js"></script>'),
    );
  });

  it('leaves a page that didn’t ask for it alone', () => {
    expect(keepBlocking(BUILT, { filename: written('sidepanel') })).toBe(BUILT);
  });

  it('leaves the development server’s pages alone, which come from an address, not a file', () => {
    const filename = 'http://localhost:3000/dashboard.html';
    expect(keepBlocking(BUILT, { filename, server: {} })).toBe(BUILT);
    // And the ones built to go with it, whose tag is as it was written.
    const kept = page('<script type="module" blocking="render" src="./main.tsx"></script>');
    expect(keepBlocking(kept, { filename: written('dashboard') })).toBe(kept);
  });

  it('fails the build when Vite no longer writes the script as it expects', () => {
    expect(() => keepBlocking(page(''), { filename: written('dashboard') })).toThrow(
      /Vite no longer/,
    );
  });
});
