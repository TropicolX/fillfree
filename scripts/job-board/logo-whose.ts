import { companyAsked } from '../../src/jobs/company-asked';
import { named, spelled } from '../../src/research/site';

/** Whether a domain is by a company's whole name, less its legal form. */
export function isCalled(domainName: string, company: string): boolean {
  const name = spelled(companyAsked(company));
  return name !== '' && named(domainName, name);
}

/** The shortest name that tells a company by its start: "northwind" for Northwind Freight. */
const TELLING = 4;

/**
 * Whether a domain is by a company's name, or by the start of it, or the other way round. One that
 * isn't can be a job system's, or a site where many companies' jobs are.
 */
export function isNamedFor(domainName: string, company: string): boolean {
  const [domain, name] = [spelled(domainName), spelled(companyAsked(company))];
  const [short, long] = domain.length < name.length ? [domain, name] : [name, domain];
  return isCalled(domainName, company) || (short.length >= TELLING && long.startsWith(short));
}
