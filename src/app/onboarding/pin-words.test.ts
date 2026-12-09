import { describe, expect, it } from 'vitest';
import { PIN_STEPS, whichBrowser } from './pin-words';

describe('which browser, for its own words', () => {
  it('takes the Firefox build for Firefox, and tells Edge from Chrome by its brand', () => {
    expect(whichBrowser('firefox', [])).toBe('firefox');
    expect(whichBrowser('edge', [])).toBe('edge');
    const edge = [{ brand: 'Not.A/Brand' }, { brand: 'Chromium' }, { brand: 'Microsoft Edge' }];
    expect(whichBrowser('chrome', edge)).toBe('edge');
    expect(whichBrowser('chrome', [{ brand: 'Chromium' }, { brand: 'Google Chrome' }])).toBe(
      'chrome',
    );
  });

  it("gives any other Chromium browser Chrome's words", () => {
    expect(whichBrowser('chrome', [])).toBe('chrome');
    expect(whichBrowser('opera', [{ brand: 'Opera' }])).toBe('chrome');
  });

  it("names each browser's own control for pinning", () => {
    expect(PIN_STEPS.chrome[1]).toContain('the pin');
    expect(PIN_STEPS.edge[1]).toContain('“Show in toolbar”');
    expect(PIN_STEPS.firefox[1]).toContain('“Pin to Toolbar”');
    for (const [where] of Object.values(PIN_STEPS)) expect(where).toContain('Extensions');
  });
});
