import { describe, expect, it } from 'vitest';
import { namesAnEntry } from './entry-groups';

/** Every word a group about a job or a school is known by, in each language. */
const NAMES = words([
  // German, whose compounds end in what they are: "Auslandserfahrung", "Hochschulabschluss".
  'anstellung anstellungen beschäftigung beschäftigungen bildung bildungen erfahrung',
  'erfahrungen schule schulen stelle stellen tätigkeit tätigkeiten abschluss abschlusses',
  'abschlüsse arbeitgeber arbeitgebers studium studiums unternehmen unternehmens',
  'bildungsweg karriere laufbahn praktika praktikum praktikums praxis werdegang arbeit',
  'arbeiten arbeits beruf berufs berufsleben berufsstation berufsstationen hochschul schul',
  'akademie akademien arbeitsverhältnis arbeitsverhältnisse arbeitsverhältnisses betrieb',
  'betriebe betriebes betriebs firma firmen ehrenamt gymnasien gymnasium qualifikation',
  'qualifikationen studiengang studiengänge universität universitäten ausbildungsbetrieb',
  'ausbildungsbetriebe ausbildungseinrichtung ausbildungseinrichtungen ausbildungsstätte',
  'ausbildungsstätten bildungsbetrieb bildungsbetriebe bildungseinrichtung',
  'bildungseinrichtungen bildungsstätte bildungsstätten hintergrund',
  // French
  'carrière carrières emploi emplois employeur employeurs entreprise entreprises expérience',
  'expériences parcours poste postes société sociétés travail alternance alternances',
  'apprentissage apprentissages bénévolat compagnie compagnies stage stages collège',
  'collèges diplôme diplômes formation formations lycée lycées scolarité université',
  'universités école écoles établissement établissements études académique académiques',
  'cursus fonction fonctions',
  // Spanish
  'carrera carreras empleo empleos experiencia experiencias laboral laborales prácticas',
  'puesto puestos trabajo trabajos trayectoria trayectorias compañía compañías educación',
  'empleador empleadores empresa empresas estudios formaciones formación voluntariado',
  'colegio colegios escuela escuelas instituto institutos titulaciones titulación título',
  'títulos universidad universidades académica académicas académico académicos funciones',
  'función instituciones institución organizaciones organización posiciones posición',
  // Dutch
  'baan banen dienstbetrekking dienstbetrekkingen dienstverband dienstverbanden ervaring',
  'ervaringen werk werkervaring werkervaringen arbeidsgeschiedenis arbeidsverleden bedrijf',
  'bedrijven functie functies loopbaan werkgeschiedenis werkgever werkgevers werkverleden',
  'onderwijs opleiding opleidingen organisatie organisaties scholen studie studies',
  'vooropleiding vooropleidingen vrijwilligerswerk achtergrond hogescholen hogeschool',
  'onderwijsinstelling onderwijsinstellingen universiteit universiteiten',
  // Portuguese
  'cargo cargos companhia companhias empregador empregadores emprego empregos estágio',
  'estágios experiência experiências trabalho trabalhos colégio colégios curso cursos',
  'educação escola escolaridade escolas faculdade faculdades formação formações',
  'universidade acadêmica acadêmicas acadêmico acadêmicos graduação graduações instituição',
  'instituições trajetória função funções organização organizações posição posições',
  // Italian
  'azienda aziende carriera datore datori esperienza esperienze impieghi impiego lavorativa',
  'lavorative lavorativi lavori lavoro tirocini tirocinio formazione formazioni impresa',
  'imprese istituti istituto istruzione licei liceo scuola scuole societa società studi',
  'università accademica accademici accademico laurea lauree organizzazione organizzazioni',
  'posizione posizioni ruoli ruolo volontariato',
  // Swedish
  'anställning anställningar anställningen arbete arbeten arbetserfarenhet',
  'arbetserfarenheter arbetslivserfarenhet arbetslivserfarenheter erfarenhet erfarenheter',
  'jobb yrkeserfarenhet yrkeserfarenheter arbetsgivare bakgrund befattning befattningar',
  'företag företaget karriär praktik tjänst tjänster högskola högskolan högskolor skola',
  'skolan skole skoler skolor studier universitet universiteter universitetet utbildning',
  'utbildningar utbildningen gymnasie lärosäte lärosäten',
  // Norwegian and Danish
  'ansettelse ansettelser ansættelse ansættelser arbeid arbeidserfaring arbeidserfaringen',
  'arbeidserfaringer arbejde arbejdserfaring arbejdserfaringen arbejdserfaringer erfaring',
  'erfaringen erfaringer erhvervserfaring erhvervserfaringen erhvervserfaringer',
  'yrkeserfaring yrkeserfaringen yrkeserfaringer ansættelsesforhold arbeidsforhold',
  'arbeidsgiver arbeidsgivere arbejdsgiver arbejdsgivere praksis stilling stillingen',
  'stillinger bedrift bedriften bedrifter firmaer firmaet selskap selskaper selskapet',
  'virksomhed virksomheden virksomheder virksomhet virksomheten virksomheter selskab',
  'selskaber selskabet skolen uddannelse uddannelsen uddannelser utdannelse utdannelsen',
  'utdannelser utdanning utdanningen utdanninger baggrund bakgrunn høgskole høgskolen',
  'høgskoler højskole højskolen højskoler lærestede læresteder',
  // Finnish
  'kokemus työ työkokemuksesi työkokemukset työkokemus työpaikat työpaikka työsuhde',
  'työsuhteet työt työura ura harjoittelu työhistoria työnantaja työnantajan työnantajat',
  'vapaaehtoistyö yrityksen yritykset yritys korkeakoulu koulu koulut koulutuksesi',
  'koulutukset koulutus koulutustausta lukio opinnot opintosi oppilaitos yliopisto tausta',
  'tutkinnot tutkinto',
  // Polish
  'doświadczenia doświadczenie doświadczeniu praca prace pracodawca pracodawcy pracodawców',
  'pracy stanowiska stanowisko stanowisku staż staże zatrudnienia zatrudnienie zatrudnieniu',
  'edukacja edukacji firmy kariera kariery nauka nauki przedsiębiorstwo wolontariat',
  'wykształcenia wykształcenie wykształceniu liceum studia studiach studiów szkole szkoła',
  'szkoły technikum uczelni uczelnia uczelnie uniwersytet',
  // Czech
  'pozice praxe praxi práce stáž stáže zaměstnavatel zaměstnavatele zaměstnavateli',
  'zaměstnavatelé zaměstnání zkušenost zkušenosti dobrovolnictví fakulta fakulty kariéra',
  'společnost společnosti univerzita univerzity vzdělání škola škole školu školy gymnázia',
  'gymnázium',
]);

/** Every word that may be beside one, and says nothing by itself. */
const BESIDE = words([
  // Whose they are: theirs, as the form says "your" or, in their own voice, "my".
  'dein deine deinem deinen deiner deines eur eure eurem euren eurer eures ihr ihre ihrem',
  'ihren ihrer ihres ma mein meine meinem meinen meiner meines mes mi mis mon su sus ta tes',
  'ton tu tus vos votre vuestra vuestras vuestro vuestros je jouw meu meus mijn minha',
  'minhas seu seus sua suas teu teus tua tuas uw mia mie miei mio sue suo suoi tue tuo tuoi',
  'vostra vostre vostri vostro deres din dina dine dit ditt er era ert jeres min mina mine',
  'mit mitt oma omat moja moje mój můj swoja swoje tvoje tvůj twoja twoje twój vaše váš',
  // Which of them: the last, the one they're in, the one before, the highest, or what kind.
  'aktuelle aktuellem aktuellen aktueller aktuelles derzeitige derzeitigem derzeitigen',
  'derzeitiger derzeitiges frühere früherem früheren früherer früheres gegenwärtige',
  'gegenwärtigem gegenwärtigen gegenwärtiger gegenwärtiges jetzige jetzigem jetzigen',
  'jetziger jetziges letzte letztem letzten letzter letztes vorherige vorherigem vorherigen',
  'vorheriger vorheriges vorige vorigem vorigen voriger voriges vorletzte vorletztem',
  'vorletzten vorletzter vorletztes weitere weiterem weiteren weiterer weiteres andere',
  'anderem anderen anderer anderes bisherige bisherigem bisherigen bisheriger bisheriges',
  'ehemalige ehemaligem ehemaligen ehemaliger ehemaliges höchste höchstem höchsten höchster',
  'höchstes jüngste jüngstem jüngsten jüngster jüngstes neueste neuestem neuesten neuester',
  'neuestes sonstige sonstigem sonstigen sonstiger sonstiges vergangene vergangenem',
  'vergangenen vergangener vergangenes wichtigste wichtigstem wichtigsten wichtigster',
  'wichtigstes akademische akademischem akademischen akademischer akademisches berufliche',
  'beruflichem beruflichen beruflicher berufliches dritte drittem dritten dritter drittes',
  'ehrenamtliche ehrenamtlichem ehrenamtlichen ehrenamtlicher ehrenamtliches erste erstem',
  'ersten erster erstes praktische praktischem praktischen praktischer praktisches',
  'relevante relevantem relevanten relevanter relevantes schulische schulischem schulischen',
  'schulischer schulisches zweite zweitem zweiten zweiter zweites aktuell bisher derzeit',
  'zuletzt actuel actuelle actuelles actuels antérieur antérieure antérieures antérieurs',
  'autre autres dernier derniers dernière dernières passé passée passées passés précédent',
  'précédente précédentes précédents récent récente récentes récents deuxième plus premier',
  'premiers première premières principal principale principales principaux second seconde',
  'troisième initiale professionnel professionnelle professionnelles professionnels',
  'scolaire scolaires supérieur supérieure supérieures supérieurs universitaire',
  'universitaires actual actuales anterior anteriores atuais atual otra otras otro otros',
  'outra outras outro outros recente recentes reciente recientes última últimas último',
  'últimos pasada pasadas pasado pasados passada passadas passado passados previa previas',
  'previo previos primeira primeiras primeiro primeiros primer primera primeras primero',
  'primeros primers prévia prévias prévio prévios segunda segundas segundo segundos',
  'historial histórico mais más principais superior superiores terceira terceiro tercer',
  'tercera tercero vida educativa educativas educativo educativos profesional profesionales',
  'profissionais profissional universitaria universitarias universitario universitarios',
  'universitária universitárias universitário universitários altra altre altri altro',
  'attuale attuali passata passate passati passato precedente precedenti prima prime primi',
  'primo recenti ultima ultime ultimi ultimo più principali professionale professionali',
  'scolastica scolastice scolastici scolastico seconda secondi secondo superiore',
  'universitari universitarie derde eerdere eerste hoogste huidige laatste meest overige',
  'tweede vroegere andra annan annat föregående första högsta nuvarande relevant relevanta',
  'senaste tidigare tredje övrig övriga anden annen annet forrige højeste høyeste nuværende',
  'nåværende seneste sist siste tidligere andet andre første nyeste aiemmat aiempi',
  'aikaisempi edellinen ensimmäinen korkein muu muut nykyinen toinen viimeisin ylin',
  'aktualna aktualne aktualny inna inne inny kolejna kolejne kolejny obecna obecne obecny',
  'ostatni ostatnia ostatnie poprzedni poprzednia poprzednie wcześniejsza wcześniejsze',
  'wcześniejszy druga druge drugi historia najnowsza najnowsze najnowszy najwyższe pierwsza',
  'pierwsze pierwszy przebieg zawodowa zawodowe zawodowy střední vysoká vyšší wyższa wyższe',
  'další druhá druhé druhý dřívější jiná jiné jiný nejvyšší poslední pracovní první',
  'předchozí současná současné současný',
  // "And", "or", what it's about, or an article.
  'a albo e ed eller en et i ja lub nebo o och oder of og oppure ou sowie tai u und y či',
  'angaben das daten dem der des detail details die info informationen infos zu zum zur',
  'über d de données du détail détails information informations l la las le les sur datos',
  'del detalles el información los sobre gegevens het informatie over van as da dados',
  'detalhes do dos informações os dati dei dell della delle dettagli di gli il informazioni',
  'lo sui sul sull sulla sulle informasjon om oplysninger opplysninger tiedot uppgifter',
  'dane informace informacje szczegóły údaje',
  // Which one, by its number: "1", "Nr. 1", "n° 1", "1er", "2ème", "1:a".
  '12 eme n nd nde no nr re ste ème ère',
]);

function words(lines: readonly string[]): string[] {
  return lines.flatMap((line) => line.split(' '));
}

describe('a group’s name in another language', () => {
  it('is a job’s, a school’s or an employer’s by any word for one', () => {
    expect(NAMES.filter((name) => !namesAnEntry(name))).toEqual([]);
  });

  it('is one still with what’s beside it, which names nothing by itself', () => {
    expect(BESIDE.filter((each) => !namesAnEntry(`${each} studium`))).toEqual([]);
    expect(BESIDE.filter((each) => !namesAnEntry(`studium ${each} studium`))).toEqual([]);
    expect(BESIDE.filter((each) => namesAnEntry(each))).toEqual([]);
    expect(namesAnEntry('')).toBe(false);
  });

  it.each([
    'letztes unternehmen, entreprise 1, université 1, ausbildung oder studium, erste stelle',
    'expérience la plus récente, premier emploi, formation ou diplôme, aktuelle oder letzte stelle',
    'berufserfahrung1, stage1, ausbildung2, 1berufserfahrung, 1. berufserfahrung, stelle #1',
    '1er emploi, 1ère expérience, 2ème formation, 2e emploi, expérience n°1, 1º empleo, 1ª escuela',
    'berufserfahrung:, *ausbildung*, formation (facultatif), schul- und berufsausbildung',
    'auslandserfahrung, führungserfahrung, hochschulabschluss, realschule, nebentätigkeit',
    'schulischer hintergrund, historial académico, vida laboral, datos laborales, meest recente baan',
    'información académica, dati lavorativi, dane pracodawcy, informacje o wykształceniu',
    'nebenjob, minijobs, bildungseinrichtung, ausbildungsbetrieb, dernière fonction, función',
    'posición 1, posição 1, posizione 1, ruolo, organización, vysoká škola, studia wyższe',
    'údaje o zaměstnavateli, työnantajan tiedot, przebieg zatrudnienia, senaste arbetsgivare',
  ])('is one however it’s put: %s', (names) => {
    expect(names.split(', ').filter((name) => !namesAnEntry(name))).toEqual([]);
  });

  it.each([
    'ausbildung bei uns',
    'bewerbung ausbildung',
    'kontakt für die ausbildung',
    'candidature stage',
    'stage souhaité',
    'why this stage',
    'personal details',
    'work',
    'your job',
    'job',
    'position 1',
  ])('isn’t one with a word that’s neither: %s', (name) => {
    expect(namesAnEntry(name)).toBe(false);
  });

  it('is read fast however long it is', () => {
    const long = `${'berufsausbildung '.repeat(400)}zzz`;
    const from = performance.now();
    expect(namesAnEntry(long)).toBe(false);
    expect(performance.now() - from).toBeLessThan(100);
  });
});
