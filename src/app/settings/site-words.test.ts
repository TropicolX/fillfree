import { describe, expect, it } from 'vitest';
import { siteName } from './site-words';

describe('siteName', () => {
  it('names a site by its host, and every address under a domain by the domain', () => {
    expect(siteName('https://openrouter.ai/*')).toBe('openrouter.ai');
    expect(siteName('https://*.myworkdayjobs.com/*')).toBe('myworkdayjobs.com');
    expect(siteName('http://localhost/*')).toBe('localhost');
  });
});
