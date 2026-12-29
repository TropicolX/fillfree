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
    'Post a job (free)',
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
    for (const beside of [`+ ${says}`, `${says} →`, `🚨 ${says}!`, `${says} (1)`]) {
      expect(takesJobs(page(beside)), beside).toBe(true);
    }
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
    ['Arbeitgeber:innen', 'Bewerber:innen'],
    ['ArbeitgeberInnen', 'BewerberInnen'],
    ['Arbeitgeber', 'Kandidat*innen'],
    ['Arbeitgeber', 'KandidatInnen'],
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

  it('is told by a link with a picture in it, and whatever its tag says', () => {
    const picture = (size: number) => `<svg><path d="${'M1 1'.repeat(size / 4)}"/></svg>`;
    const link = (tag: string, inside = '') => `<${tag}>${inside}Post a job</a>`;
    expect(takesJobs(link('a', picture(3600)))).toBe(true);
    expect(takesJobs(link('a class="[&>svg]:h-4"'))).toBe(true);
    expect(takesJobs(link("a data-go='() => post()'"))).toBe(true);
    // One that's never closed is no part of the next, nor is what only starts as one does.
    expect(takesJobs(`<a href="/"><b>Kelpline</b>${link('a')}`)).toBe(true);
    expect(takesJobs(link('a-menu'))).toBe(false);
    expect(takesJobs(`<a><a-menu>${link('i')}`)).toBe(true);
  });

  it('is told in no more time on a broken page', () => {
    const began = performance.now();
    for (const broken of ['<a>', '<a ', '<a "', '<button>', '<a></button>', '<a>a']) {
      takesJobs(broken.repeat(600_000 / broken.length));
    }
    expect(performance.now() - began).toBeLessThan(3000);
  });
});
