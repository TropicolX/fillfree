import { describe, expect, it } from 'vitest';
import { isEmailAddress, isWebAddress, webAddressOf } from './addresses';

describe('addresses as a person writes them', () => {
  it('takes an email address with an at sign and a dotted domain, spaces round it aside', () => {
    expect(isEmailAddress(' ada@example.com ')).toBe(true);
    expect(isEmailAddress('ada@example')).toBe(false);
    expect(isEmailAddress('ada example.com')).toBe(false);
  });

  it('takes a web address with a dot and no spaces, with or without its scheme', () => {
    expect(isWebAddress('linkedin.com/in/ada')).toBe(true);
    expect(isWebAddress('https://example.com')).toBe(true);
    expect(isWebAddress('my page')).toBe(false);
  });

  it('opens one written without its scheme on https, and keeps one written with it', () => {
    expect(webAddressOf(' linkedin.com/in/ada ')).toBe('https://linkedin.com/in/ada');
    expect(webAddressOf('http://example.com/ada')).toBe('http://example.com/ada');
    expect(webAddressOf('example.com:8080/ada')).toBe('https://example.com:8080/ada');
  });

  it('opens none that isn’t one, or goes somewhere other than a web page', () => {
    expect(webAddressOf('my page')).toBeUndefined();
    expect(webAddressOf('mailto:ada@example.com')).toBeUndefined();
    expect(webAddressOf('javascript:alert(document.domain)')).toBeUndefined();
    expect(webAddressOf('ftp://example.com/ada')).toBeUndefined();
  });
});
