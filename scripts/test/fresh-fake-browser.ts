/*
 * Run before each Node test file that shares its worker's module graph (`vitest.config.ts`). WXT's
 * fake browser is one for the whole worker there, so each file starts with it empty, as it would
 * isolated, in case the code under test reaches it without the test naming it
 * (`scripts/test/isolated.ts`).
 */
import { fakeBrowser } from 'wxt/testing/fake-browser';

fakeBrowser.reset();
