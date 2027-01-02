import { START } from '../../../helper/start';

/**
 * Opens Claude's own app at the folder the helper made, with the word that starts a session there
 * ready to send. The person sends it: fillfree never starts one (SPEC 2.3).
 */
export const openClaude = (folder: string): string =>
  `claude://code/new?folder=${encodeURIComponent(folder)}&q=${encodeURIComponent(START)}`;
