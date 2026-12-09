import { partsHere } from '../../boards/description';
import { listen } from '../../messaging/transports';
import { OFFSCREEN, OffscreenContract } from '../../offscreen/contract';

/*
 * fillfree's offscreen document, in Chrome and Edge: it reads postings' markup for the background,
 * whose service worker has no HTML parser. It fetches nothing, nobody sees it, and it answers only
 * what's addressed to it.
 */

listen(OffscreenContract, { partsOf: ({ pieces }) => partsHere(pieces) }, OFFSCREEN);
