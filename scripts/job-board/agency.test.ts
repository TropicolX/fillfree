import { describe, expect, it } from 'vitest';
import { isAgencyName, isForClient, isForOthers } from './agency';

/* Whether a site's jobs are other companies', from made-up front pages, postings and names. */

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
    'Emploi en int&eacute;rim et CDI',
    'Votre agence d’intérim',
    'Kelpline rekrytering och bemanning',
    'Rekryteringsbolag i Ystad',
    'Kelplines rekryterings- och konsultbolag',
    'Kelpline, agenzia per il lavoro',
    'Especialistas no recrutamento e seleção de profissionais',
    'Líder no trabalho temporário em Portugal',
    'Trabalho temporário | Kelpline',
    'Agencja pracy Kelpline',
    'Kelpline fejvadász',
    'Technology Recruitment | Kelpline',
    'Global Engineering Recruiting',
    'Harbour Ventures Job Board',
    'Kelpline: unser Jobboard',
    'Kelpline, die Recruiting-Boutique',
    'Kelpline Recruitment/Consulting',
    'Recruiting the people that build ports',
    'Retained search in Haarlem',
    'Head hunting for shipping',
    'Kelpline Talent Solutions',
    'A talent agency for sailors',
    'Workforce solutions for ports',
    'Kelpline HR Consulting',
    'HR-Consultants in Ystad',
    'Connect with top employers',
    'We connect ferries with skilled candidates',
    'Connecting talent',
    'Vetted full-stack developers',
    'Pre-vetted consultants, on demand',
    'Banen bij toonaangevende werkgevers',
    'Werk bij toonaangevende opdrachtgevers in Haarlem',
    'Wij matchen technici',
    'Kelpline verbindt talent en bedrijven',
    'Private Arbeitsvermittlung in Föhrhafen',
    'Agences d’intérim Kelpline',
    'Kelpline, ricerca e selezione',
    'Ricerca &amp; selezione | Kelpline',
    'Búsqueda y selección de personal',
    'Reclutamiento y selección de personal',
    'Recrutamento e Seleção | Kelpline',
    'Portal lowongan kerja Kelpline',
    'Lowongan Kerja Terbaru',
    'Loker / Lowongan Kerja Terlengkap',
    'Hire trusted freelancers',
    'Kelpline: Plattform für Freelancer',
    'La plateforme freelance',
    'Freelance jobs in Haarlem',
    'Freelance opdrachten',
    'Trouvez votre mission freelance',
    'Contract jobs outside the usual',
    'Direct contracts for IT contractors',
    'Tech-Rekrutierung | Kelpline',
    'Kelpline SAP-Recruiting',
    'Recruiting in der IT-Branche',
    'Recruitment in tech | Kelpline',
  ])('is an agency’s or a job board’s: %s', (title) => {
    expect(isForOthers(titled(title))).toBe(true);
  });

  it.each([
    ...'talent talents candidates'.split(' ').map((who) => `Kelpline connects young ${who}`),
    ...'top leading'.split(' ').map((who) => `Connect with the ${who} employers`),
    ...'it qualified skilled tech technical top'
      .split(' ')
      .flatMap((who) => [`Connecting ${who} professionals`, `Connecting ${who} specialists`]),
    ...'developers engineers consultants talent freelancers professionals profiles'
      .split(' ')
      .map((who) => `Vetted ${who}`),
    ...'jobs missions opdrachten'.split(' ').map((what) => `Freelance ${what}`),
    ...'jobs missions projekte opdrachten'.split(' ').map((what) => `${what} freelance`),
    ...'ai it tech'.split(' ').map((what) => `Recruiting in ${what}`),
    'Tech freelancers',
  ])('is one’s by any word for who or what: %s', (title) => {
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
    'Work with us (no staffing agencies)',
    'No headhunters or recruitment agencies',
    'Geen detachering, een vaste baan',
    'Direkt bei uns, ohne Personalvermittlung',
    'Sans cabinet de recrutement',
    'Nous ne sommes pas un cabinet de recrutement',
    'No somos una agencia de selección de personal',
    'Contratação direta, sem trabalho temporário',
    'Não somos uma empresa de trabalho temporário',
    'Não somos uma agência de recrutamento e seleção',
    'Assunzione diretta, non un’agenzia per il lavoro',
    'Assunzione diretta, senza agenzia per il lavoro',
    'Non siamo un\x27agenzia per il lavoro',
    'To nie agencja pracy',
    'Nem fejvadász',
    'Bukan portal lowongan',
    'Tanpa portal lowongan',
    'Bez agencja pracy',
    'Nie przez agencja pracy',
    'Non tramite un’agenzia per il lavoro',
    'Join our talent community',
    'Recruitment in Italy | Northwind Freight',
    'Connect with us, and see where it takes you',
    'Connect to us as candidates',
    'Connect to our talent',
    ...'acquisition communities community network team'
      .split(' ')
      .map((what) => `Connect with the Northwind talent ${what}`),
    'Northwind Space Agency Recruitment',
    'Public sector recruitment at Northwind',
    'We are recruiting the people that build ferries',
    'We’re recruiting the people that build ferries',
    'Recruiting the people we need',
    'Every ferry is vetted by our engineers',
    'Een van de toonaangevende werkgevers van Haarlem',
    'Proceso de selección de personal | Northwind',
    'Los procesos de selección de personal',
    'Proceso de reclutamiento y selección de personal',
    'Notre processus de recrutement tech',
    'Il processo di ricerca e selezione',
    'I nostri processi di ricerca e selezione',
    'Ons werving en selectieproces',
    'Vår rekryterings- och urvalsprocess',
    'Processos de recrutamento e seleção | Northwind',
    'Lowongan kerja tersedia di Northwind',
    'Permanent and contract jobs at Northwind',
    'Insurance for IT contractors',
    'We hire staff and IT freelancers',
    'Connect with us as candidates',
    'Connect with our talent team',
    'Connecting talented people',
    'Software that connects healthcare professionals',
    'We connect patients with specialists',
    'We connect employers and unions',
    'Wij koppelen systemen',
    'Vetted talented sailors',
    'Kelpline IT-Recruiting software',
    'Kelpline IT-Recruiting-Software',
    'Die IT-Recruiting-Plattform',
    'Unser Tech-Recruiting-Prozess',
    'We build tools for freelancers',
    'Meet our recruiters',
    'Our job portal',
    ...'process software platform team event campaign tool system website marketing'
      .split(' ')
      .map((what) => `Our tech recruitment ${what}`),
  ])('is an employer’s: %s', (title) => {
    expect(isForOthers(titled(title))).toBe(false);
  });

  it.each([
    '<meta name="description" content="A recruitment agency in Haarlem">',
    "<META content='Kelpline: a \"small\" recruitment agency' property='og:description' />",
    '<meta property=og:site_name content="Kelpline Recruitment Agency">',
    '<meta name="twitter:title" content="Kelpline Recruitment&#32;Agency">',
    '<meta name="description" content="Jobs > Kelpline, a recruitment agency">',
    "<meta content='Jobs > Kelpline, a recruitment agency' name='description'>",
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
    '<script src="https://cdn.sourceflow.co.uk/1.js"></script>',
    '<img src="https://cdn.smartjobboard.com/1.png">',
    '<link href="/wp-content/themes/workscout/style.css">',
  ])('is an agency’s where it’s built with what only they use: %s', (mark) => {
    expect(isForOthers(titled('Home', mark))).toBe(true);
  });

  it('isn’t one for an icon with the name of what they use', () => {
    expect(isForOthers(titled('Home', '<i class="fa fa-bullhorn"></i>'))).toBe(false);
  });
});

describe('a company’s name', () => {
  it.each([
    'Kelpline Recruitment',
    'kelpline it recruiting (haarlem) b.v.',
    'Kelpline Recruiters',
    'Ann Kelp, recruiter',
    'Kelpline Staffing Group',
    'Kelpline Resourcing Ltd',
    'KELPLINE PERSONALBERATUNG GMBH',
    'Kelpline Recrutement',
    'Kelpline HR Consulting',
    'Freelance-Kelpline.fr',
    'The Kelpline Job Board',
    'Client of Kelpline',
    'For a client of Kelpline',
    'Randstad Kelpwick',
    'Robert Walters',
    'Manpower Kelpwick',
    'ManpowerGroup',
    'System One',
    'Planet Pharma Group',
    'The Planet Group',
    ' Planet Group',
    'Adecco Kelpwick',
    'Fundación Adecco',
    'fundacion adecco',
    'Müntener & Thomas AG',
    'Tracker-RMS',
    'WR Vacatures',
    'Kelpwick Empregos',
    'Startup Jobs Kelpwick',
    'Groupe Randstad France',
    'Grupo Adecco',
    'Gruppo Randstad',
    'Fundació Randstad',
    'Aerotek Kelpwick',
    'Express Employment Professionals',
    'Pacura med GmbH',
    'Empleosdisponibles',
    'Good Company',
    'Hays',
    'Hays AG',
    'Hays plc',
    'hays professional solutions',
    ' Confidential ',
  ])('is an agency’s, or says nothing of whose: %s', (name) => {
    expect(isAgencyName(name)).toBe(true);
  });

  it.each([
    'Northwind Freight',
    'Northwind Freight Recruiting Team',
    'Northwind Recruitment Department',
    'Northwind Recruiting-Team',
    'Northwind Client Office',
    'Ministry of Manpower',
    'Kelp Skills and Manpower',
    'Kelp & Manpower',
    'Northwind Early Careers Resourcing',
    'Recruitly Software',
    'Hays Ferries',
    'Good Company Ferries',
    'Planet Ferries',
    'Blue Planet Group',
    'Solar System One',
    'Copellos Ferries',
    'Personalhausen Ferries',
    'Persolo',
    'Alpha-Engineering Ferries',
    'Focus Ferries',
    'Kelpline Job Refresh',
    'Startup Ferries',
    'Northwind Ferries vacatures',
    'Vacatures - Werken bij Northwind',
    'Kelp & Hays',
    'Kelpline Client Services',
    'Northwind Careers',
    'Northwind Human Resources',
    'Manpowered Ferries',
    '',
  ])('is an employer’s: “%s”', (name) => {
    expect(isAgencyName(name)).toBe(false);
  });
});

describe('a posting', () => {
  const said = (...pieces: string[]) => isForClient(pieces.map((markup) => ({ markup })));

  it.each([
    'Our client is looking for a cook.',
    'Our multinational shipping client needs you.',
    'My client, a ferry line, is hiring.',
    'You’ll build our client’s booking desk.',
    'A role with our client – a ferry line.',
    'You’ll be placed with our client',
    'For our client we are looking for a cook.',
    'Our client will train you.',
    'Our client currently seeks a cook.',
    'Our client a ferry line',
    'Our client an old ferry line',
    'Our client builds ferries.',
    'Our client develops ports.',
    'Our client specialises in ferries.',
    'Our client specializes in ferries.',
    'For one of our clients in Haarlem we need a cook.',
    'With some of our biggest clients',
    'Notre client final recherche un cuisinier.',
    'Notre grand client à Ystad',
    'Pour un de nos clients, à Ystad',
    'Un de nos grands clients',
    'Unser Kunde sucht einen Koch.',
    'Unser langjähriger Kunde',
    'Bei unserem Kunden in Pellworth',
    'F&uuml;r unseren langj&auml;hrigen Kunden suchen wir',
    'Onze opdrachtgever zoekt een kok.',
    'Voor onze grote klant in Haarlem',
    'Nuestro cliente busca',
    'Il nostro cliente cerca',
    'Nasz klient szuka',
    'Dla naszego klienta',
    'Z naszym klientem',
    'Vår kund söker en kock',
    'V&aring;r kunds kök',
  ])('is for a client: %s', (words) => {
    expect(said('<p>Cook</p>', `<p>${words}</p>`)).toBe(true);
  });

  it.each([
    'We build ferries for our clients.',
    'You’ll join our client services team.',
    'You’ll look after our client-facing tools.',
    'You’ll help our people. The client is written in Kotlin.',
    'Your client comes first.',
    'You’ll build our web client in React.',
    'Our Android client is written in Kotlin.',
    'You’ll look after our client onboarding.',
    'You’ll test our client web app.',
    'You’ll lead our client analytics.',
    'You’ll work with our clients and their crews.',
    'Vous accompagnez notre clientèle.',
    'Vous rejoindrez notre service client.',
    'Vous développez notre client web.',
    'Un de nos clientèles',
    'Mit unserem Team betreust du Kunden.',
    'Unser Kundendienst sucht dich.',
    'In unserem Kunden-Support hilfst du.',
    'Unser Ziel ist, dass jeder Kunde lacht.',
    'In onze teams staat de klant centraal.',
    'Onze klantenservice zoekt je.',
    'Nuestro servicio al cliente crece.',
    'Il nostro servizio al cliente cresce.',
    'Dla naszych klientów',
    'Vår kundtjänst söker dig.',
  ])('is the employer’s own: %s', (words) => {
    expect(said(`<p>${words}</p>`)).toBe(false);
  });

  it.each([
    '<h3>Our client</h3><p>A ferry line in Haarlem.</p>',
    '<h3>About our client</h3>\n<p>A ferry line.</p>',
    '<ul><li>Work on site with our client</li><li>Cook</li></ul>',
    '<table><tr><td>For our client</td><td>Pellworth</td></tr></table>',
    'About our client&lt;br/&gt;Pellworth',
  ])('is for a client where a line ends with it: %s', (markup) => {
    expect(said(markup)).toBe(true);
  });

  it.each(['br', 'div', 'h1', 'h6', 'li', 'ol', 'p', 'section', 'td', 'th', 'tr', 'ul'])(
    'has a line end where a <%s> starts or ends, and not at a word’s own tag',
    (tag) => {
      expect(said(`About our client</${tag}>Pellworth`)).toBe(true);
      expect(said(`About our client<${tag.toUpperCase()} class="a">Pellworth`)).toBe(true);
      expect(said('About our client</b>Pellworth')).toBe(false);
    },
  );

  it('goes on past the ends of lines in its markup', () => {
    expect(said('<p>You’ll look after our client\nonboarding.</p>')).toBe(false);
    expect(said('<p>For\none of our\nbiggest clients</p>')).toBe(true);
  });

  it('is read through its tags, escaped or not', () => {
    expect(said('<p>Our\n<b>client</b> is hiring</p>')).toBe(true);
    expect(said('&lt;p&gt;Our&amp;nbsp;&lt;b&gt;client&lt;/b&gt; is hiring&lt;/p&gt;')).toBe(true);
    expect(said('<p>Our&#160;client is hiring</p>')).toBe(true);
  });
});
