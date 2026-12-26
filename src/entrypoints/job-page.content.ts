import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { createClient } from '../messaging/protocol';
import { listen, runtimeTransport } from '../messaging/transports';
import { pageHandlers } from '../page/answer';
import { HandSends, MARKS_LINE, MarksAsked, PageContract, PageNews } from '../page/contract';
import { elementOf } from '../agent/view';
import { watchHandSends } from '../page/hand-sends';
import { marksOn } from '../page/layer/marks';
import { snapshotOf } from '../page/snapshot/fields';
import { ElementIds } from '../page/snapshot/ids';
import { startsOnce } from '../page/starts-once';
import { watchTurns } from '../page/turns';
import {
  APPLICATION_PAGES,
  ASK_FIRST_PAGES,
  isApplicationPage,
  NOT_APPLICATIONS,
} from '../permissions/hosts';
import { heldOn } from '../tracker/held';

/**
 * fillfree's script on an application page (SPEC 2.6): it answers fillfree's own pages, reads the
 * form when asked, fills the fields it's asked to, and writes nothing else to the page. A job
 * site's own scripts can't see it, reach it or tell it's there: it adds no element, attribute,
 * class or style, sends the page no message or event of its own (the build takes out the one WXT
 * sends as a script starts: `scripts/build/content-scripts-without-page-signals.ts`), and takes
 * messages only from fillfree itself. Each element's ID is kept off the page, for as long as the
 * page is open.
 *
 * It runs in every frame on those hosts, not only a tab's own page: an employer's careers page
 * often holds the board's form in a frame. On a site the person allowed, the side panel or a run
 * puts it into the page as they find nothing answering there (`src/app/panel/page-script.ts`),
 * which can happen twice over, so it starts once a frame. A message to a tab reaches every frame's
 * script, so each answers under a name of its own, made up as it starts and kept off the page,
 * and says that name with what it reads; a fill is then sent to the frame that read the field.
 *
 * Once it has read its page, it watches for another page of the form in place of that one, at
 * the same address, and tells fillfree's own pages when there is: the browser says nothing of
 * it, as it does when a page loads or its address changes.
 *
 * On a board's page it listens for the person's own press of a send, and tells the background
 * when the page says the application went (SPEC 4.11). Not on LinkedIn, where it fills only what
 * the person asks (SPEC 2.6).
 */
/** Whether this copy of the script is still fillfree's: one an update of fillfree left isn't. */
const stillOurs = (): boolean => {
  try {
    return Boolean(browser.runtime.id);
  } catch {
    return false;
  }
};

export default defineContentScript({
  matches: [...APPLICATION_PAGES, ...ASK_FIRST_PAGES],
  excludeMatches: NOT_APPLICATIONS,
  allFrames: true,
  runAt: 'document_idle',
  main() {
    if (!startsOnce(stillOurs)) return;
    const frame = crypto.randomUUID();
    const ids = new ElementIds();
    const tell = createClient(PageNews, runtimeTransport);
    // With no side panel open, nothing answers: there's nobody to tell, and that's no fault.
    const turns = watchTurns(
      document,
      ids,
      () => void tell('turned', { frame }).catch(() => undefined),
    );
    // A frame in another page may have come after the panel looked, as a careers page draws its
    // form in a new frame when its "Application" tab is pressed: it says so as its form shows.
    if (window.self !== window.top) turns.fromNothing();
    // The fields to mark, asked over the panel's line to the tab and only over it, so no mark
    // outlives the line. Only fillfree's own lines count, and the marks go when the last one
    // closes: a panel opened again holds a new line before the old one's end is heard. "Show me"
    // flashes one of them.
    const marks = marksOn(document, ids);
    listen(PageContract, pageHandlers(document, ids, frame, turns.read, marks), frame);
    let lines = 0;
    browser.runtime.onConnect.addListener((port) => {
      if (port.name !== MARKS_LINE || port.sender?.id !== browser.runtime.id) return;
      lines += 1;
      port.onMessage.addListener((message) => {
        const asked = MarksAsked.safeParse(message);
        if (asked.success && asked.data.frame === frame) {
          marks.show(asked.data.ids, asked.data.acting, asked.data.onward === true);
        }
      });
      port.onDisconnect.addListener(() => {
        lines -= 1;
        if (lines === 0) marks.clear();
      });
    });
    if (isApplicationPage(location.href)) {
      const ask = createClient(HandSends, runtimeTransport);
      watchHandSends(
        document,
        {
          pressed: (at) => ask('pressedSend', at),
          watchFor: async () => (await ask('watchFor', {})).for,
          went: () => ask('sawSent', {}),
        },
        () => heldOn(snapshotOf(document, ids).map(elementOf)),
      );
    }
  },
});
