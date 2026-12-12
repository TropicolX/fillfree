/*
 * Email and web addresses as a person writes them, checked alike wherever fillfree asks for one,
 * and said alike where one isn't.
 */

/** An email address as a person writes one: something, an at sign, and a domain with a dot. */
const EMAIL_ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A web address as a person writes one, with or without "https://": no spaces, and a dot. */
const WEB_ADDRESS = /^\S+\.\S+$/;

/** What to do where an email address isn't one. */
export const NOT_AN_EMAIL = 'Write an email address, like ada@example.com.';

/** What to do where a web address isn't one. */
export const NOT_A_WEB_ADDRESS = 'Write a web address, like example.com/ada.';

export const isEmailAddress = (text: string) => EMAIL_ADDRESS.test(text.trim());

export const isWebAddress = (text: string) => WEB_ADDRESS.test(text.trim());

/**
 * A web address as a browser opens it, "https://" put before one written without (a scheme has no
 * dot, so "example.com:8080" is a host and its port): none where it isn't one, or goes somewhere
 * other than a web page.
 */
export function webAddressOf(text: string): string | undefined {
  const written = text.trim();
  if (!isWebAddress(written)) return undefined;
  const whole = /^[a-z][a-z\d+-]*:/iu.test(written) ? written : `https://${written}`;
  if (!URL.canParse(whole)) return undefined;
  const { protocol, href } = new URL(whole);
  return protocol === 'https:' || protocol === 'http:' ? href : undefined;
}
