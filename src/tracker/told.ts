import type { CompanyHere } from '../companies/here';
import { sameCompany } from '../companies/names';
import { applicationName, type ApplicationRecord } from './record';
import { pageOf } from './records-repository';

/*
 * What the person told a company before (SPEC 2.4: "The exact answers sent with each application
 * are saved in the tracker (4.11), so the person can review "what you told them" before an
 * interview and stay consistent across roles at the same company"; DESIGN 6, "What you told
 * them").
 */

/** An application sent to the company: what it was, when it went, and each answer it held. */
export interface Sent {
  title: string;
  /** The company's name as its record kept it. */
  company: string;
  sentAt: number;
  answers: readonly { question: string; answer: string }[];
  /** The profile it went with, by its id and its name then, where its record kept one. */
  profile?: { id: string; name: string };
}

/**
 * The applications sent to this company, the latest first: those whose record says they were
 * sent and names one of the company's names. Never the one at this page, looked at again.
 */
export function toldTo(
  records: readonly ApplicationRecord[],
  company: CompanyHere,
  address: string,
): Sent[] {
  const page = pageOf(address);
  return records
    .flatMap(({ title, address: at, company: theirs, sentAt, answers, profile }) =>
      sentAt === undefined ||
      theirs === undefined ||
      at === page ||
      !company.names.some((name) => sameCompany(name, theirs))
        ? []
        : [
            {
              title: applicationName({ title, address: at }),
              company: theirs,
              sentAt,
              answers: answers.map(({ question, answer }) => ({ question, answer })),
              ...(profile !== undefined && { profile: { id: profile.id, name: profile.name } }),
            },
          ],
    )
    .sort((one, other) => other.sentAt - one.sentAt);
}
