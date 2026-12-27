import { describe, expect, it } from 'vitest';
import { isForClient, isForOthers } from './agency';

/* Whether a site's jobs are other companies', from made-up front pages and postings. */

const titled = (title: string, more = '') =>
  `<html><head><title>${title}</title>${more}</head><body><h1>Jobs</h1></body></html>`;

describe('a front page', () => {
  it.each([
    'Harbour Pilot | Recruitment Agency',
    'Tidewater, recruiting specialists',
    'Your recruitment partner since 1998',
    'Kelpline Recruitment Consultancy',
    'Trusted recruitment experts',
    'A boutique recruitment firm',
    'The recruitment company for ports',
    'Kelpline Recruitment Business',
    'Recruitment solutions for employers',
    'Recruiting services | Kelpline',
    'Tidewater Recruitment and Consultancy',
    'Tidewater Recruitment &amp; Selection',
    'Kelpline Recruitment Ltd',
    'Specialist recruiters | Tidewater',
    'IT Staffing | Kelpline',
    'Executive search in Haarlem',
    'Headhunters for shipping',
    'Your talent partner',
    'An established placement firm',
    'Kelpline Employment Agency',
    'Uitzendbureau Kelpline',
    'Technische detachering',
    'Werving &amp; selectie | Kelpline',
    'Het recruitmentbureau van Haarlem',
    'Rekruteringskantoor Kelpline',
    'Kelpline, IT-Personalberatung',
    'Personalvermittlung Kelpline',
    'Ihr Personaldienstleister',
    'Cabinet de recrutement Kelpline',
    'Cabinet de conseil en recrutement',
    'Kelpline, recrutement IT',
    'Emploi en intérim et CDI',
    'Votre agence d’intérim',
    'Kelpline rekrytering och bemanning',
    'Rekryteringsbolag i Ystad',
    'Kelpline, agenzia per il lavoro',
    'Trabalho temporário | Kelpline',
    'Agencja pracy Kelpline',
    'Kelpline fejvadász',
    'Technology Recruitment | Kelpline',
    'Global Engineering Recruiting',
    'Harbour Ventures Job Board',
    'Kelpline: unser Jobboard',
  ])('is an agency’s or a job board’s: %s', (title) => {
    expect(isForOthers(titled(title))).toBe(true);
  });

  it.each([
    'Careers at Northwind Freight',
    'Recruitment, Jobs &amp; Open Positions | Northwind Freight',
    'Northwind Freight | Our tech recruitment process',
    'Kelpline builds professional recruitment software',
    'Outstaffing and software development',
    'Northwind Freight recrute !',
    'We work with employer branding and recruiting online',
    'This page is made with hiring software, not a job board',
    'Join our talent community',
  ])('is an employer’s: %s', (title) => {
    expect(isForOthers(titled(title))).toBe(false);
  });

  it.each([
    '<meta name="description" content="A recruitment agency in Haarlem">',
    "<META content='Kelpline: a \"small\" recruitment agency' property='og:description' />",
    '<meta property=og:site_name content="Kelpline Recruitment Agency">',
    '<meta name="twitter:title" content="Kelpline Recruitment&#32;Agency">',
  ])('says so in what’s shown of it elsewhere too: %s', (tag) => {
    expect(isForOthers(titled('Home', tag))).toBe(true);
  });

  it('isn’t an agency’s for saying it anywhere else, as employers warn of them', () => {
    const page = titled(
      'Careers at Northwind Freight',
      '<meta name="keywords" content="recruitment agency"><meta name="description">',
    );
    expect(
      isForOthers(page.replace('<h1>', '<p>We don’t work with any recruitment agency.</p><h1>')),
    ).toBe(false);
  });

  it.each([
    '<script src="//cdn.haleymarketing.com/templates/1.js"></script>',
    '<img src="https://static.vincere.io/img/1.png">',
    '<img src="https://static.vincere-digital.io/1.png">',
    '<a href="https://www.staffingfuture.com/">Site by them</a>',
    '<script src="https://sdk.shazamme.io/js/1.js"></script>',
    '<a href="https://cls1.bullhornstaffing.com/">Sign in</a>',
    '<style>:root { --set_bullhorn_api_global--: 1 }</style>',
    '<link href="/wp-content/plugins/leap-bullhorn-jobs/public/1.css">',
  ])('is an agency’s where it’s built with what only they use: %s', (mark) => {
    expect(isForOthers(titled('Home', mark))).toBe(true);
  });

  it('isn’t one for an icon with the name of what they use', () => {
    expect(isForOthers(titled('Home', '<i class="fa fa-bullhorn"></i>'))).toBe(false);
  });
});

describe('a posting', () => {
  const said = (...pieces: string[]) => isForClient(pieces.map((markup) => ({ markup })));

  it.each([
    'Our client is looking for a cook.',
    'Our multinational shipping client needs you.',
    'My client, a ferry line, is hiring.',
    'For one of our clients in Haarlem we need a cook.',
    'Notre client final recherche un cuisinier.',
    'Pour un de nos clients, à Ystad',
    'Unser Kunde sucht einen Koch.',
    'Bei unserem Kunden in Pellworth',
    'Für unseren Kunden suchen wir',
    'Onze opdrachtgever zoekt een kok.',
    'Voor onze klant in Haarlem',
    'Nuestro cliente busca',
    'Il nostro cliente cerca',
    'Nasz klient szuka',
    'Dla naszego klienta',
    'Vår kund söker en kock',
  ])('is for a client: %s', (words) => {
    expect(said('<p>Cook</p>', `<p>${words}</p>`)).toBe(true);
  });

  it.each([
    'We build ferries for our clients.',
    'You’ll join our client services team.',
    'You’ll look after our client-facing tools.',
    'You’ll help our people. The client is written in Kotlin.',
    'Your client comes first.',
  ])('is the employer’s own: %s', (words) => {
    expect(said(`<p>${words}</p>`)).toBe(false);
  });

  it('is read through its tags, escaped or not', () => {
    expect(said('<p>Our\n<b>client</b> is hiring</p>')).toBe(true);
    expect(said('&lt;p&gt;Our&nbsp;&lt;b&gt;client&lt;/b&gt; is hiring&lt;/p&gt;')).toBe(true);
  });
});
