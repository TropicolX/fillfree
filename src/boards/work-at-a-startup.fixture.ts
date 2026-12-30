/* The shape of Work at a Startup's pages, for tests: what one is drawn from is in an attribute. */

/** A page as it's written, its data escaped. */
export const pageOf = (data: string): string =>
  `<!DOCTYPE html><html><body><div id="app" data-page="${data
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\x27', '&#39;')}"></div></body></html>`;

/** A page drawn from this. */
export const drawnFrom = (props: unknown): string =>
  pageOf(JSON.stringify({ component: 'Page', props, url: '/' }));
