/** A host without the "www." that many answer with and without. */
export const bare = (host: string): string => host.replace(/^www\./, '');
