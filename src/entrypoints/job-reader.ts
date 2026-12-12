import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { postingOn } from '../page/posting/read';

/**
 * Reads the job on the page it's put in, and gives it back to the background that put it there,
 * at the person's press of "Save this job to fillfree" in the page's own menu (SPEC 4.11). It's
 * put in that page for that press only, by the browser's scripting, and stays nowhere: it adds
 * nothing to the page, sends it nothing, and listens for nothing. What it gives back is the
 * script's last value, which the browser hands to whoever ran it (`src/background/save-menu.ts`).
 */
export default defineUnlistedScript(() => postingOn(document));
