import { describe, expect, it } from 'vitest';
import { isForOthers } from './agency';
import { takesJobs } from './takes-jobs';

/** A front page with some links on it. */
const page = (...links: readonly string[]) =>
  `<h1>Kelpline</h1>${links.map((says) => `<li><a href="/${says}">${says}</a></li>`).join('')}`;

describe('a site that takes other companies’ jobs', () => {
  it.each([
    'Post a job',
    'Post a Job for free',
    'Post your free vacancy',
    'List Your Job',
    'Advertise a position',
    'Post jobs',
    'Hire Talent',
    'I want to hire talent',
    'Stelle inserieren',
    'Jetzt Stellenanzeige schalten',
    'Stellenangebot aufgeben',
    'Plaats een vacature',
    'Vacature plaatsen',
    'Publier une offre d’emploi',
    'Déposer une offre',
    'Publicar oferta de empleo',
    'Publicar una vacante',
    'Dodaj ofertę pracy',
  ])('asks for one: “%s”', (says) => {
    expect(takesJobs(page('About us', says))).toBe(true);
    expect(isForOthers(page(says))).toBe(true);
    expect(takesJobs(`<button type="button"><span> ${says} </span></button>`)).toBe(true);
    // In a sentence, or where nobody sees it, it's something else.
    expect(takesJobs(`<p>${says}</p>`)).toBe(false);
    expect(takesJobs(page(`How to ${says}`, `${says} well`))).toBe(false);
    expect(takesJobs(`<!-- ${page(says)} -->`)).toBe(false);
  });

  it.each([
    ['Employers', 'Job Seekers'],
    ['For employers', 'Candidates'],
    ['I’m an employer', 'I’m a jobseeker'],
    ['Für Arbeitgeber', 'Für Bewerber'],
    ['Arbeitgeber', 'Für Kandidaten'],
    ['Werkgevers', 'Werkzoekenden'],
    ['Voor werkgevers', 'Voor kandidaten'],
    ['Recruteurs', 'Candidats'],
    ['Dla pracodawców', 'Dla kandydatów'],
  ])('has a way in for both: “%s” and “%s”', (employers, seekers) => {
    expect(takesJobs(page(employers, seekers))).toBe(true);
    // An insurer has one for employers, and any company one for who applies.
    expect(takesJobs(page(employers, 'Search jobs', 'Careers'))).toBe(false);
    expect(takesJobs(page(seekers))).toBe(false);
  });

  it('is told in no more time on a broken page', () => {
    const began = performance.now();
    for (const broken of ['<a>', '<a ', '<button>', '<a></button>']) {
      takesJobs(broken.repeat(600_000 / broken.length));
    }
    expect(performance.now() - began).toBeLessThan(3000);
  });
});
