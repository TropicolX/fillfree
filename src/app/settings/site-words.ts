/**
 * A site's name as the person knows it, from its match pattern: "openrouter.ai". A pattern for
 * every address under a domain is named by the domain: "myworkdayjobs.com".
 */
export function siteName(pattern: string): string {
  const host = pattern.replace(/^[a-z*]+:\/\//, '').replace(/\/.*$/, '');
  return host.startsWith('*.') ? host.slice('*.'.length) : host;
}
