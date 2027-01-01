import { createContext } from 'react';

/**
 * The line over a press that says what it's waiting for, by its ID (`NeedsInternet`): the button
 * under it is described by it, beside whatever describes it already.
 */
export const NeedsHere = createContext<string | undefined>(undefined);
