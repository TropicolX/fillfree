import type { AgentElement } from '../../agent/action';
import type { Ending } from '../../agent/loop';
import { mayStart } from '../../agent/policy';
import { heldOn, PRESSED } from '../../tracker/held';
import type { RecordAtPage } from '../../tracker/record';
import { namedFrom } from '../../tracker/records-repository';

/*
 * The tracker's record of an application the agent worked on (SPEC 4.9, 2.4): from
 * the run's last reading of the form, never one taken after it, as a submit takes the page on to
 * its confirmation and the answers with it.
 */

/** What the page showed when the run last read it. */
export interface LastSeen {
  address: string;
  elements: readonly AgentElement[];
}

/** A reading of the page as the run takes it, with what's in the way, if anything. */
type Reading = LastSeen & { blocker?: unknown };

/**
 * Whether a reading stands for the form in the record: one the run works on, with something to
 * answer. A job's posting before its form, or a page after it, only links and buttons, never
 * does; nor does a page the run stops at before working on it, a bot check, a sign-in or
 * LinkedIn.
 */
export const standsForForm = ({ address, elements, blocker }: Reading) =>
  blocker === undefined && mayStart(address).ok && elements.some(({ role }) => !PRESSED.has(role));

/**
 * The record of the application, as the form held it when last read: each question that held
 * an answer, whoever put it in, and the resume and cover letter attached as its documents, named
 * from the page's title (`namedFrom`). A box left unticked isn't an answer, and a password is never kept. Sent, it stands as applied, from
 * when it went.
 */
export function recordOf(
  seen: LastSeen,
  title: string,
  ending: Ending | undefined,
  now: () => number = Date.now,
): RecordAtPage {
  const sent = ending?.why === 'sent';
  return {
    address: seen.address,
    ...namedFrom(title, seen.address),
    by: 'agent',
    ...heldOn(seen.elements),
    ...(sent ? { stage: 'applied' as const, sentAt: now(), sentBy: 'agent' as const } : {}),
  };
}
