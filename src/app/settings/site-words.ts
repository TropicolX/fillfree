import { OPTIONAL_HOSTS } from '../../permissions/hosts';

/** Whether a match pattern is for every site there is, as an employer's posting takes one for. */
export const isEverySite = (pattern: string): boolean =>
  OPTIONAL_HOSTS.some((each) => each === pattern);

/**
 * A site's name as the person knows it, from its match pattern: "openrouter.ai". A pattern for
 * every address under a domain is named by the domain: "myworkdayjobs.com".
 */
export function siteName(pattern: string): string {
  if (isEverySite(pattern)) {
    return pattern.startsWith('https:') ? 'every website' : 'every website without https';
  }
  const host = pattern.replace(/^[a-z*]+:\/\//, '').replace(/\/.*$/, '');
  return host.startsWith('*.') ? host.slice('*.'.length) : host;
}
