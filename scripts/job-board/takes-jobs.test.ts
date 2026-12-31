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
    'Post a job ad',
    'List your opening',
    'Post a job now',
    'Post job',
    'Hire candidates',
    'Hire freelancers',
    'Hire staff',
    'Request staff',
    'Looking for staff',
    'Staffing request',
    'Personalanfrage',
    'Kandidatenbörse',
    'Gratis vacature plaatsen',
    'Plaats je vacature',
    'Werkgevers',
    'Voor werkgevers',
    'Voor opdrachtgevers',
    'Personeel aanvragen',
    'Publier une annonce d’emploi',
    'Déposer une annonce d’emploi',
    'Publicar empleo',
    'Publicar oferta de trabajo',
    'Dodaj ogłoszenie',
    'Publicar vaga',
    'Разместить вакансию',
    'Добавить вакансию',
    'Pasang lowongan kerja',
    'Pasang iklan lowongan',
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
    '採用ご担当者様へ',
    '採用のご担当者様',
    '採用担当者の方はこちら',
    '医師採用担当の方はこちら',
    '採用のご相談',
    '採用をお考えの学校',
    '採用をご検討の方',
    'ご採用をお考えの企業様',
    '求人掲載',
    '求人広告の掲載',
    '求人を掲載する',
    '求人掲載について',
    '求人掲載のご案内',
    '求人掲載はこちら',
    '案件掲載希望の方',
    '人材をお探しの企業様',
    'エンジニアをお探しの方',
    '医師をお探しの方',
    '看護師をお求めの方',
    '人材を依頼したい方',
    '求人企業様へご案内',
    '求人募集中の企業様へご案内',
  ])('asks for one in Japanese, whatever is beside it: “%s”', (says) => {
    expect(takesJobs(page('会社概要', says))).toBe(true);
    expect(takesJobs(page(`海運 ${says}`))).toBe(true);
    expect(takesJobs(`<p>${says}</p>`)).toBe(false);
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
    ['Healthcare employers', 'Candidate'],
    ['Resources for employers', 'Job seekers'],
    ['Clients', 'For candidates'],
    ['For clients', 'Candidate'],
    ['Employers', 'Talent'],
    ['Employers', 'For job seekers'],
    ['Arbeitgeber', 'Für Pflegefachkräfte'],
    ['Werkgever', 'Werkzoekenden'],
    ['Pour les employeurs', 'Candidats'],
    ['Recruteurs', 'Accès candidats'],
    ['Recruteurs', 'Espace candidat'],
    ['Für Unternehmen', 'Für Bewerber'],
    ['Für Kunden', 'Für Kandidatinnen'],
    ['Für Kunden', 'Für Jobsuchende'],
    ['Arbeitgeber', 'Jobsuchende'],
    ['Arbeitgeber', 'Für Fachkräfte'],
    ['Für Kunden', 'Für Kandidaten'],
    ['Für Unternehmen', 'Für BewerberInnen'],
    ['Für Firmen', 'Für Fachkräfte'],
    ['Für Einrichtungen', 'Für Pflegefachkräfte'],
    ['Für Einrichtungen', 'Für Bewerber:innen'],
    ['Für Einrichtungen', 'Für Jobsuchende'],
    ['Für Einrichtungen', 'Für Kandidatinnen'],
    ['Für Einrichtungen', 'Für Kandidaten'],
    ['Für Unternehmen', 'Zum Kandidatenpool'],
    ['Für Firmen', 'Kandidatenpool'],
    ['Für Kunden', 'Kandidatenpool'],
    ['Arbeitgeber', 'Kandidatenpool'],
    ['Für Arbeitgeber', 'Kandidatenpool'],
    ['Werkgever', 'Werknemer'],
    ['Opdrachtgevers', 'Kandidaat'],
    ['Voor bedrijven', 'Voor werkzoekenden'],
    ['Voor opdrachtgever', 'Voor professionals'],
    ['Voor bedrijven', 'Voor kandidaten'],
    ['Voor bedrijven', 'Voor werknemers'],
    ['Werkgever', 'Kandidaten'],
    ['Entreprise', 'Candidat'],
    ['Espace entreprise', 'Espace candidat'],
    ['Accès entreprises', 'Pour les candidats'],
    ['Espace recruteur', 'Candidat'],
    ['Accès employeurs', 'Pour les candidats'],
    ['Pour les entreprises', 'Accès candidats'],
    ['Dla firm', 'Dla kandydata'],
    ['Dla firm', 'Dla kandydatów'],
    ['Pracodawcy', 'Kandydata'],
    ['Для работодателей', 'Для соискателей'],
    ['Работодателям', 'Соискателям'],
    ['Работодатели', 'Соискатели'],
    ['Recruteurs', 'Candidats'],
    ['Dla pracodawców', 'Dla kandydatów'],
    ['企業様へ', 'お仕事をお探しの方'],
    ['企業の方はこちら', '仕事を探す'],
    ['企業のご担当者様へ', '求人を探す'],
    ['企業ご担当様', '求職者の方へ'],
    ['企業の方へ', 'スタッフ登録'],
    ['企業の方', '派遣登録はこちら'],
  ])('has a way in for both: “%s” and “%s”', (employers, seekers) => {
    expect(takesJobs(page(employers, seekers))).toBe(true);
    // An insurer has one for employers, and any company one for who applies.
    expect(takesJobs(page(employers, 'Search jobs', 'Careers'))).toBe(false);
    expect(takesJobs(page(seekers))).toBe(false);
  });

  it.each([
    // Each in a language of its own
    ['Clients', 'Candidats'],
    ['Entreprises', 'Bewerber'],
    // Whose ways in these are, nothing tells.
    ['Unternehmen', 'Bewerber'],
    ['Bedrijven', 'Professionals'],
    ['Our clients', 'Candidates'],
    // A health insurer's
    ['Für Arbeitgeber', 'Für Arbeitnehmer'],
    // What a firm does for its customers, beside its own way in for who applies
    ['Clients', 'Talent'],
    ['Clients', 'Careers'],
    ['Entreprises', 'Candidats'],
    ['Entreprises', 'Espace candidat'],
    ['Entreprise', 'Espace candidat'],
    ['Für Kunden', 'Bewerber'],
    ['Für Unternehmen', 'Jobsuchende'],
    // A welfare organisation's, for who works at a home or a school already
    ['Für Einrichtungen', 'Für Fachkräfte'],
    // An employer's list of people to write to
    ['Stellenangebote', 'Zum Kandidatenpool'],
    ['Unternehmen', 'Kandidatenpool'],
    ['Voor bedrijven', 'Professionals'],
    ['Voor bedrijven', 'Voor professionals'],
    ['Dla firm', 'Kandydata'],
    // A university's list of who works there, and its links for each it's for
    ['Find staff', 'Search jobs'],
    ['在学生の方へ', '企業の方へ'],
    ['受験生の方へ', '企業の採用担当者の方へ'],
    ['在学生', '企業・採用ご担当者様へ'],
    ['卒業生の方へ', '求人掲載について'],
    // An ad for anything
    ['Voitures', 'Déposer une annonce'],
    ['Immobilier', 'Publier une annonce'],
    ['Новости', 'Подать объявление'],
    ['Berita', 'Pasang iklan'],
    ['採用情報', '法人・企業の方へ'],
  ])('has none for both where it has “%s” and “%s”', (one, other) => {
    expect(takesJobs(page(one, other))).toBe(false);
  });

  it.each([
    ['Employers', 'Candidates', 'Students', 'Current students', 'For students', 'Alumni'],
    ['Employers', 'Candidates', 'Future students', 'Prospective students'],
    ['Für Unternehmen', 'Für Bewerber', 'Studierende', 'Für Studenten', 'Studium'],
    ['Für Unternehmen', 'Für Bewerber', 'Studieninteressierte'],
    ['Voor bedrijven', 'Voor kandidaten', 'Studenten', 'Voor studenten'],
    ['Espace entreprises', 'Espace candidat', 'Étudiants', 'Étudiant', 'Accès étudiants'],
    ['Espace entreprises', 'Espace candidat', 'Espace étudiant', 'Pour les étudiants'],
    ['Dla firm', 'Dla kandydata', 'Dla studenta', 'Dla studentów'],
    ['Dla firm', 'Dla kandydata', 'Dla absolwenta', 'Dla absolwentów'],
    ['Работодателям', 'Соискателям', 'Абитуриентам', 'Выпускникам', 'Для студентов'],
    ['企業の方へ', '仕事を探す', '受験生の方へ', '在学生の方へ', '卒業生の方へ'],
  ])('is a university’s own with “%s” and “%s” beside its students’', (one, other, ...theirs) => {
    expect(takesJobs(page(one, other, 'Harbour life'))).toBe(true);
    for (const students of theirs) expect(takesJobs(page(one, other, students))).toBe(false);
  });

  it.each([
    '採用情報',
    '採用担当からのメッセージ',
    '企業情報',
    '上場企業',
    '法人のお客様へ',
    '求人情報',
    ...'システム 商品 材料 製品 部品の'
      .split(' ')
      .flatMap((what) => [
        `${what}採用をご検討の方`,
        `${what}採用をお考えの方`,
        `${what}採用のご相談`,
        `${what}ご採用のご相談`,
      ]),
    ...'M&A Ｍ＆Ａ 不動産の 投資'.split(' ').map((what) => `${what}案件を掲載する`),
  ])('asks for none with an employer’s own words in Japanese: %s', (says) => {
    expect(takesJobs(page(says))).toBe(false);
  });

  it.each([
    '協力企業様へ',
    'お取引先企業様へ',
    '仕入先企業様へ',
    '提携企業の方はこちら',
    'パートナー企業の方へ',
    '企業様への納品実績',
  ])('asks for none of the companies it works with, whatever is beside it: %s', (says) => {
    expect(takesJobs(page(says, '仕事を探す'))).toBe(false);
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
