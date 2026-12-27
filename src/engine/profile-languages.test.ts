import { describe, expect, it } from 'vitest';
import type { Field } from '../page/snapshot/fields';
import { classify } from './classify';
import { asksEmail, DETAILS_ELSEWHERE, isAboutThem, SOMEONE_ELSEWHERE } from './profile-languages';
import { ASKED_IN_OTHER_LANGUAGES } from './question-set-languages';

/* A person's own details, as forms in other languages ask for them. */

const words = (lines: readonly string[]) => lines.flatMap((line) => line.split(' '));

const field = (label: string, more: Partial<Field> = {}): Field => ({
  id: label,
  kind: 'text',
  label,
  group: '',
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
  ...more,
});

/** What each box of a form is read as, by its label, among the others. */
const read = (...labels: readonly string[]) => {
  const form = labels.map((label) => field(label));
  return form.map((each) => classify(each, form).topic);
};

describe('a person’s details asked for in another language', () => {
  it('have a question in the set for every wording', () => {
    const unasked = DETAILS_ELSEWHERE.flatMap(([topic, wordings]) =>
      wordings
        .filter(
          (wording) =>
            !ASKED_IN_OTHER_LANGUAGES.some(
              ([asked, , of]) => of === topic && wording.test(asked.toLowerCase()),
            ),
        )
        .map((wording) => `${topic}: ${wording.source}`),
    );
    expect(unasked).toEqual([]);
  });

  it('have an email read by any word for one, whatever is beside it and in whatever order', () => {
    const emails = words([
      'email e-mail mail emailadresse e-mail-adresse e-mailadres e-mailadress mailadressen mailadress',
      'emailadresa e-mailová emailové mejl mejladress e-post epost e-postadress e-postadresse',
      'courriel correo sähköposti sähköpostiosoite',
    ]);
    const electronic = words([
      'électronique electrónico electrónica eletrónico eletrônico elettronica elettronico',
    ]);
    const posts = words([
      'adresse adress adressa adres adresa adresy address indirizzo dirección endereço posta',
      'courrier correio',
    ]);
    const beside = words([
      'adresse adress adressa adres adresa adresy address indirizzo dirección endereço posta courrier',
      'correio d de di contact kontakt contacto contato contatto privat private privé privée',
      'privado privada persönliche personnel personnelle personal personale pessoal persoonlijk',
      'persoonlijke personlig votre deine il el la l o a tuo twój optional facultatif',
    ]);
    expect(emails.filter((each) => !asksEmail(each))).toEqual([]);
    expect(beside.filter((each) => !asksEmail(`${each} email`))).toEqual([]);
    expect(beside.filter((each) => !asksEmail(`email ${each}`))).toEqual([]);
    expect(beside.filter((each) => asksEmail(each))).toEqual([]);
    // A post or an address is one where it's electronic, and electronics alone are a trade.
    expect(posts.filter((each) => !asksEmail(`${each} électronique`))).toEqual([]);
    expect(electronic.filter((each) => !asksEmail(`votre ${each} posta`))).toEqual([]);
    expect(electronic.filter((each) => asksEmail(each))).toEqual([]);
    expect(electronic.filter((each) => asksEmail(`contact ${each}`))).toEqual([]);
  });

  it.each([
    'Adresse e-mail',
    'Adresse email',
    'Adresse mail',
    'E-Mail Adresse',
    'E-Mail-Adresse (Pflichtfeld)',
    'Votre adresse électronique',
    'Indirizzo e-mail',
    'Il tuo indirizzo email',
    'Dirección de email',
    'Dirección de correo electrónico',
    'Endereço de e-mail',
    'Correio eletrônico',
    'Adres e-mail',
    'E-mailová adresa',
    'Courriel personnel',
    'E – mail',
  ])('have an email read in “%s”, and what’s beside it taken for theirs', (label) => {
    const form = ['Nom', label, 'Ville'].map((each) => field(each, { group: 'Coordonnées' }));
    expect(form.map((each) => classify(each, form).topic)).toEqual(['full-name', 'email', 'city']);
  });

  it.each([
    'E-Mail des Vorgesetzten',
    'E-mail de l’entreprise',
    'E-mail du tuteur',
    'Électronique',
    'Elettronica',
    'Signature électronique',
    'Correo postal',
    'Posta',
    'Adresse',
    'Poste',
  ])('aren’t told by “%s”, which says no more than its own words', (label) => {
    expect(isAboutThem('coordonnées', [label.toLowerCase()])).toBe(false);
  });

  it('are told by a first or a last name in whatever order, and with whatever is beside it', () => {
    const names = words([
      'vorname vornamen nachname nachnamen familienname zuname rufname geburtsname prénom prénoms',
      'apellido apellidos voornaam voornamen achternaam familienaam roepnaam sobrenome sobrenomes',
      'cognome cognomi förnamn efternamn fornavn etternavn efternavn etunimi etunimet sukunimi imię',
      'imiona nazwisko příjmení surname forename',
    ]);
    const beside = words([
      'name names nom noms nombre nombres nome naam namn navn nimi jméno und et y e ed en och og ja',
      'i a n s il el l le la o vor voor för for etu first last legal preferred given family votre optional',
    ]);
    const told = (label: string) => isAboutThem('coordonnées', [label]);
    expect(names.filter((each) => !told(each))).toEqual([]);
    expect(beside.filter((each) => !told(`${each} prénom`))).toEqual([]);
    expect(beside.filter((each) => !told(`prénom ${each}`))).toEqual([]);
    // "Nombres" by itself is the first name, with "Apellidos" beside it.
    expect(beside.filter((each) => told(each))).toEqual(['nombres']);
    expect(told('nom / prénom')).toBe(true);
    expect(told('vorname des vorgesetzten')).toBe(false);
  });

  it.each([
    ['First', 'Last'],
    ['Name', 'Surname'],
    ['Vorname', 'Name'],
    ['Prénom', 'Nom'],
    ['Nombre', 'Apellidos'],
    ['Nombre', 'Primer apellido'],
    ['Voor', 'Achter'],
    ['Voornaam', 'Naam'],
    ['Primeiro', 'Último'],
    ['Nome', 'Cognome'],
    ['Nome', 'Sobrenome'],
    ['Nome próprio', 'Apelido'],
    ['Första', 'Sista'],
    ['Første', 'Sidst'],
    ['Jméno', 'Příjmení'],
    ['První', 'Poslední'],
    // One word for the name, beside the surname's own.
    ['Name', 'Nachname'],
    ['Name', 'Last name'],
    ['Nom', 'Nom de famille'],
    ['Naam', 'Achternaam'],
    ['Namn', 'Efternamn'],
    ['Navn', 'Etternavn'],
    ['Navn', 'Efternavn'],
    ['Nimi', 'Sukunimi'],
    // And beside the first name's.
    ['First name', 'Name'],
    ['Förnamn', 'Namn'],
    ['Primeiro nome', 'Apelido'],
    ['Nome', 'Apelido'],
    ['Nome', 'Apelidos'],
    ['Primer nombre', 'Primer apellido'],
  ])('reads “%s” and “%s” beside each other as the two halves of a name', (first, last) => {
    expect(read(first, last)).toEqual(['first-name', 'last-name']);
    expect(read(`${last}*`, 'E-Mail', first)).toEqual(['last-name', 'email', 'first-name']);
  });

  it('reads one of them alone as the whole name where that’s what it can mean, else as nothing', () => {
    for (const whole of ['Name', 'Nom', 'Nombre', 'Nome', 'Naam', 'Namn', 'Navn', 'Jméno']) {
      expect([whole, ...read(whole, 'E-Mail')]).toEqual([whole, 'full-name', 'email']);
    }
    for (const half of ['First', 'Last', 'Voor', 'Primeiro', 'Sista', 'Apelido', 'Poslední']) {
      expect([half, ...read(half, 'E-Mail')]).toEqual([half, 'unknown', 'email']);
    }
  });

  it('reads one word for the name as all of it where both halves are asked for too', () => {
    expect(read('Namn', 'Förnamn', 'Efternamn')).toEqual(['full-name', 'first-name', 'last-name']);
  });

  it('reads “Apelido” as a nickname, not theirs to fill, where the surname is asked for too', () => {
    expect(read('Nome', 'Sobrenome', 'Apelido')).toEqual(['first-name', 'last-name', 'unknown']);
    expect(read('Primeiro nome', 'Último nome', 'Apelido').at(-1)).toBe('unknown');
  });

  it('reads the first of two surnames as the surname only with no box for the second', () => {
    expect(read('Primer apellido')).toEqual(['last-name']);
    for (const [first, second] of [
      ['Primer apellido', 'Segundo apellido'],
      ['Apellido paterno', 'Apellido materno'],
      ['Apellido 1', 'Apellido 2'],
    ] as const) {
      expect(read('Nombre', first, second)).toEqual(['first-name', 'unknown', 'unknown']);
    }
  });

  it('tells half a name only by a box in its own group, as someone else’s name has one of its own', () => {
    const form = [
      field('Name'),
      field('Vorname', { group: 'Bürge' }),
      field('Name', { group: 'Bürge' }),
    ];
    expect(form.map((each) => classify(each, form).topic)).toEqual([
      'full-name',
      'first-name',
      'last-name',
    ]);
  });

  it('are never put in for a job or a school of theirs, or an employer', () => {
    const groups = [
      'Berufserfahrung 1, 2. Arbeitserfahrung, Berufsstationen, Berufspraxis 1, Beruflicher Werdegang',
      'Berufliche Erfahrung, Beschäftigung, Anstellung, Arbeitsverhältnis 1, Tätigkeit 1, Praktikum 1',
      'Praktika, Stelle 1, Ausbildung, Bildung, Schulbildung, Bildungsweg, Studium, Hochschule',
      'Abschluss, Letzter Arbeitgeber, Employeur, Último empleador, Werkgever 1, Empregador',
      'Datore di lavoro, Arbetsgivare, Nåværende arbeidsgiver, Arbejdsgiver, Työnantaja, Pracodawca',
      'Zaměstnavatel, Expérience professionnelle 1, Expériences, Parcours professionnel, Emploi 1',
      'Poste 1, Stage 1, Formation 2, Études, Diplôme, Scolarité, École, Experiencia laboral 1',
      'Experiencias profesionales, Historial laboral, Empleo, Puesto 1, Trabajo 1, Prácticas 1',
      'Educación, Estudios, Formación académica, Escuela, Werkervaring 1, Ervaring, Dienstverband 1',
      'Baan 1, Functie 1, Opleiding #2, Onderwijs, Studie, Experiência profissional 1, Emprego 1',
      'Trabalho 1, Cargo 1, Estágio 1, Educação, Escolaridade, Formação acadêmica, Escola',
      'Esperienza lavorativa 1, Esperienze professionali, Impiego, Lavoro 1, Tirocinio 1, Istruzione',
      'Formazione, Studi, Scuola, Arbetslivserfarenhet 1, Yrkeserfarenhet, Anställning 1, Jobb 1',
      'Praktik 1, Utbildning (1), Studier, Skola, Skole, Arbeidserfaring, Erhvervserfaring, Stilling 1',
      'Ansettelse, Ansættelse 1, Praksis, Utdanning, Utdannelse, Uddannelse 1, Työkokemus 1',
      'Työpaikka 1, Työsuhde 1, Harjoittelu, Koulutus, Opinnot, Koulu, Doświadczenie zawodowe 1',
      'Zatrudnienie, Praca 1, Stanowisko 1, Staż 1, Wykształcenie, Edukacja, Szkoła, Studia',
      'Pracovní zkušenosti 1, Praxe, Zaměstnání 1, Práce 1, Pozice 1, Stáž 1, Vzdělání, Škola',
      'Ausbildung & Berufserfahrung, Formation et emploi, Estudios y trabajo, Utbildning/ jobb',
      'Vos expériences professionnelles, Tes formations, Ton parcours, Ta formation, Mes formations',
      'Mon parcours, Ma formation, Meine Ausbildung, Ihre Ausbildung, Tus estudios, Tu experiencia',
      'Sus estudios, Su experiencia, Mi experiencia, Mis estudios, Jouw werkervaring, Uw opleiding',
      'Je opleiding, Mijn werkervaring, As suas experiências, Sua formação, Minha experiência',
      'Teu emprego, Tua formação, Seu trabalho, Meu emprego, I tuoi studi, Il tuo lavoro',
      'La tua formazione, Le tue esperienze, Il suo impiego, La sua istruzione, I suoi studi',
      'Le sue esperienze, Il mio lavoro, La mia formazione, I miei studi, Le mie esperienze',
      'Din utbildning, Ditt jobb, Dit arbejdsgiver, Dina utbildningar, Dine uddannelser, Min utbildning',
      'Mitt jobb, Mit studie, Mina studier, Mine uddannelser, Twoje doświadczenie, Twoja szkoła',
      'Twój pracodawca, Moje doświadczenie, Moja szkoła, Mój pracodawca, Vaše vzdělání',
      'Váš zaměstnavatel, Můj zaměstnavatel, Berufliche Erfahrungen, Expériences précédentes',
      'Emplois précédents, Weitere Berufserfahrung, Autre expérience, Autres formations',
      'Deine Ausbildung, Votre dernier emploi, Dernière formation, Aktuelle Stelle, Jetzige Stelle',
      'Derzeitiger Arbeitgeber, Vorherige Stelle, Frühere Anstellung, Bisherige Tätigkeit',
      'Höchste Ausbildung, Poste actuel, Employeur précédent, Último empleo, Empleo actual',
      'Puesto anterior, Emprego atual, Ultimo impiego, Lavoro attuale, Lavoro precedente',
      'Laatste baan, Huidige baan, Vorige functie, Hoogste opleiding, Senaste anställning',
      'Nuvarande jobb, Tidigare jobb, Högsta utbildning, Siste jobb, Tidligere arbeidsgiver',
      'Høyeste utdanning, Seneste ansættelse, Nuværende stilling, Højeste uddannelse',
      'Viimeisin työpaikka, Nykyinen työpaikka, Edellinen työpaikka, Korkein koulutus',
      'Ostatnie zatrudnienie, Obecna praca, Obecny pracodawca, Obecne stanowisko, Poprzednia praca',
      'Najwyższe wykształcenie, Poslední zaměstnání, Současná práce, Předchozí zaměstnání',
      'Nejvyšší vzdělání, Berufliche Erfahrung, Praktische Erfahrung, Relevante Berufserfahrung',
      'Schulische Ausbildung, Akademische Ausbildung, Parcours académique, Formation universitaire',
      'Formation initiale, Formação académica, Formazione universitaria',
      'Beschäftigungen, Anstellungen, Weitere Stellen, Abschlüsse, Schulen, Employeurs précédents',
      'Empleadores anteriores, Werkgevers, Empregadores anteriores, Datori di lavoro precedenti',
      'Tidligere arbeidsgivere, Arbejdsgivere, Työnantajat, Pracodawcy, Zaměstnavatelé, Écoles',
      'Empleos anteriores, Últimos empleos, Otros trabajos, Otra experiencia, Formaciones, Escuelas',
      'Werkervaringen, Dienstverbanden, Banen, Vorige functies, Andere opleidingen, Studies',
      'Eerdere werkervaring, Overige ervaring, Empregos anteriores, Trabalhos, Cargos, Estágios',
      'Outras experiências, Formações acadêmicas, Formação universitária, Escolas, Cargos atuais',
      'Impieghi, Lavori precedenti, Tirocini, Formazioni, Scuole, Altre esperienze, Studi universitari',
      'Tidigare anställningar, Andra jobb, Annan utbildning, Annat jobb, Övrig utbildning, Skolor',
      'Ansettelser, Ansættelser, Stillinger, Utdannelser, Utdanninger, Skoler, Annen utdanning',
      'Annet jobb, Anden uddannelse, Andet jobb, Andre stillinger, Työpaikat, Työsuhteet, Koulutukset',
      'Koulut, Työkokemuksesi, Koulutuksesi, Opintosi, Aiempi työpaikka, Aiemmat työpaikat',
      'Muu koulutus, Muut työpaikat, Oma koulutus, Omat opinnot, Doświadczenia, Zatrudnienia, Prace',
      'Stanowiska, Staże, Szkoły, Inne doświadczenie, Kolejne zatrudnienie, Swoje doświadczenie',
      'Stáže, Školy, Další zaměstnání, Jiné vzdělání, Tvoje vzdělání, Tvůj zaměstnavatel',
      'Eure Ausbildung, Vuestra experiencia, La vostra formazione, Er utbildning, Ert jobb',
      'Era utbildningar, Deres uddannelse, Jeres erfaring, Expériences antérieures',
      'Andere Ausbildung, Sonstige Erfahrung, Weitere relevante Erfahrung',
      'Berufserfahrung:, Berufserfahrung *, Formation (facultatif), Ausbildung – optional',
      'Ausbildung/Studium, Schule/Ausbildung, Berufserfahrung/Praktika, Ausbildung (Schule)',
      'Expérience n°1, Berufserfahrung Nr. 1, Berufserfahrung - 1, Experiencia nº 2, Lavoro no. 1',
      'Schul- und Berufsausbildung, Berufs- und Praxiserfahrung, Ausbildung und Studium und Praktika',
      'Details zu Ihrer letzten Stelle, Angaben zum Arbeitgeber, Informationen über deinen Abschluss',
      'Détails de l’emploi, Informations sur l’employeur, Expérience de travail, Datos del empleo',
      'Información sobre los estudios, Detalles de la formación, Gegevens van het dienstverband',
      'Informatie over je opleiding, Dados do emprego, Informações sobre a formação, Dati del lavoro',
      'Dettagli dell’impiego, Informazioni sul lavoro, Informazioni sulla formazione',
      'Uppgifter om anställning, Opplysninger om utdanning, Oplysninger om uddannelse',
      'Informace o zaměstnání, Údaje o škole',
      'Unternehmen, Letztes Unternehmen, Entreprise 1, Empresa, Azienda, Bedrijf, Universität',
      'Université 1, Universidad, Ausbildung oder Studium, Formation ou diplôme, Erste Stelle',
      'Expérience la plus récente, Premier emploi, Berufserfahrung1, Stage1',
      // Whatever joins two of them, says what it's about, or that it needn't be answered.
      ...[
        'und et y e en och og ja i a daten infos details détails informations sur des datos detalles',
        'información sobre del el los gegevens informatie over van het dados detalhes informações',
        'dettagli dati informazioni di dei il gli lo uppgifter opplysninger oplysninger informasjon',
        'om tiedot dane informacje szczegóły údaje informace optional facultatif facultative',
        'opcional optioneel opzionale facoltativo valfritt frivilligt valgfritt valinnainen',
        'opcjonalne volitelné nepovinné erforderlich pflichtfeld obligatoire obligatorio',
        'obligatório vereist verplicht obbligatorio obligatoriskt påkrævet pakollinen wymagane',
        'povinné',
      ].flatMap((words) => words.split(' ').map((word) => `Ausbildung ${word} Studium`)),
    ].flatMap((each) => each.split(', '));
    const labels = ['Ort', 'Lieu', 'City', 'Name'];
    const taken = groups.filter((group) => {
      const its = [
        ...labels.map((label) => field(label, { group })),
        field('Telefon', { group, kind: 'tel' }),
      ];
      return its.some((each) => classify(each, its).topic !== 'unknown');
    });
    expect(taken).toEqual([]);
  });

  it('are all a job’s group keeps from them: their links and their school are read there', () => {
    const form = ['LinkedIn', 'GitHub', 'Portfolio', 'Degree'].map((label) =>
      field(label, { group: 'Parcours professionnel' }),
    );
    expect(form.map((each) => classify(each, form).topic)).toEqual([
      'linkedin',
      'github',
      'portfolio',
      'degree',
    ]);
  });

  it('are still theirs in a group that only has a word of a job’s or a school’s in its name', () => {
    for (const group of [
      'Kontakt für die Ausbildung',
      'Ausbildung bei uns',
      'Candidature stage',
      'Bewerbung Ausbildung',
    ]) {
      const form = ['E-Mail', 'Ort'].map((label) => field(label, { group }));
      expect(form.map((each) => classify(each, form).topic)).toEqual(['email', 'city']);
    }
  });

  it('count in a group only where it shows it’s about them, by a name or an email it asks for', () => {
    // Which of these is an employer, a school or something else isn't told by its name.
    for (const group of ['Aktuelle Position', 'Letzter Job', 'Dernier job', 'Sonstiges']) {
      const form = ['Name', 'Nom', 'Ort', 'PLZ', 'Telefon'].map((label) => field(label, { group }));
      // "Name" is English too, and read there as it was.
      expect(form.map((each) => classify(each, form).topic)).toEqual([
        'full-name',
        ...['unknown', 'unknown', 'unknown', 'unknown'],
      ]);
    }
    for (const labels of [
      ['Vorname'],
      ['Family name'],
      ['Nom complet'],
      ['Apelido'],
      ['First', 'Last'],
      ['E-Mail'],
      ['Courriel'],
      ['Email address'],
    ]) {
      const form = [...labels, 'Ort'].map((label) => field(label, { group: 'Über dich' }));
      expect([labels, form.map((each) => classify(each, form).topic).at(-1)]).toEqual([
        labels,
        'city',
      ]);
    }
    // With no group, there's nothing else for them to be about.
    expect(['Ort', 'Nom', 'Telefon'].map((label) => classify(field(label)).topic)).toEqual([
      'city',
      'full-name',
      'phone',
    ]);
    // One half of a name in words that say so only beside the other shows nothing.
    const half = ['First', 'Ort'].map((label) => field(label, { group: 'Über dich' }));
    expect(half.map((each) => classify(each, half).topic)).toEqual(['unknown', 'unknown']);
  });

  it('are theirs in a form’s step in English, though a step is an internship in French', () => {
    const readIn = (group: string, ...labels: readonly string[]) => {
      const form = labels.map((label) => field(label, { group }));
      return form.map((each) => classify(each, form).topic);
    };
    const maybe = [
      ...['Stage 2', 'Stage2', 'Stage 2:', 'Stage 2/3', 'Stage 2 / 3', 'Stage 2 - Details'],
      ...['Stage 2 (detail)', 'Stage 2: Info', 'Stage 2 information', 'Stage 2 (optional)'],
    ];
    const surely = [
      ...['Stage 2 of 3', 'STAGE 1 OF 2 ', 'Stage 2 (of 3)', 'Stage 2 of 3:'],
      ...['Stage 2 of 3 - Details', 'Stage 2 of 3: Education'],
    ];
    for (const group of [...maybe, ...surely]) {
      expect([group, ...readIn(group, 'Email', 'Phone', 'City')]).toEqual([
        ...[group, 'email', 'phone', 'city'],
      ]);
    }
    for (const group of surely) {
      expect([group, ...readIn(group, 'Phone', 'City')]).toEqual([group, 'phone', 'city']);
    }
    for (const group of [...maybe, 'Stage of 3', 'Stage 2 of werk', 'Stage 2 ou 3']) {
      expect([group, ...readIn(group, 'Phone', 'City')]).toEqual([group, 'unknown', 'unknown']);
    }
    // An internship, whatever it asks for: its name says more than a step's does.
    for (const group of [
      ...['Stage', 'Stage en entreprise', 'Stage 2 (entreprise)', 'Stage of 3', 'Stage 2 ou 3'],
      ...['Emploi 2', 'Ausbildung 1/2'],
    ]) {
      expect([group, ...readIn(group, 'Email', 'City')]).toEqual([group, 'unknown', 'unknown']);
    }
  });

  it('are theirs in a group that asks for a first or a last name, whatever it’s called', () => {
    // A form's first step in English, and an internship in French.
    const group = 'Stage 1';
    for (const name of ['First name', 'Family name', 'Full name', 'Prénom', 'Vor- und Nachname']) {
      const city = field('City', { group });
      expect([name, classify(city, [field(name, { group }), city]).topic]).toEqual([name, 'city']);
    }
    const apprentice = ['Vorname', 'Ort'].map((label) => field(label, { group: 'Ausbildung' }));
    expect(apprentice.map((each) => classify(each, apprentice).topic)).toEqual([
      'first-name',
      'city',
    ]);
    const internship = ['Entreprise', 'Ville'].map((label) => field(label, { group }));
    expect(internship.map((each) => classify(each, internship).topic)).toEqual([
      'unknown',
      'unknown',
    ]);
  });

  it('are never put in for someone else', () => {
    const groups = [
      'Notfallkontakt, Ansprechpartner, Kontaktperson, Referenz 1, Angehörige, Empfohlen durch',
      'Empfohlen von, Ehepartner, Ehegatte, Vorgesetzte Person, Erziehungsberechtigte',
      'Gesetzlicher Vertreter, Contact d’urgence, Personne de contact',
      'Personne à contacter, Personne à prévenir, Référent, Conjoint, Coopté par, Recommandé par',
      'Qui vous a recommandé, Supérieur hiérarchique, Références, Référence 1',
      'Personne de référence, Représentant légal, Tuteur légal, Contacto de emergencia',
      'Persona de contacto, Referencia 1, Referencias, Nombre de un familiar, Familiares',
      'Representante legal, Tutor legal, Recomendada por, Quién te recomendó, Cónyuge, In noodgeval',
      'Noodcontact, Contactpersoon, Referentie 1, Aanbevolen door, Leidinggevende',
      'Wettelijke vertegenwoordiger, Voogd, Contato de emergência, Pessoa de contato',
      'Pessoa de contacto, Referência 1, Referências, Um familiar, Indicado por, Quem te indicou',
      'Cônjuge, Responsável legal, Contatto di emergenza, Persona di riferimento, Referenze',
      'Segnalato da, Coniuge, Rappresentante legale, Tutore, I nödfall, Nödkontakt, Anhöriga',
      'Referens 1, Rekommenderad av, Närmaste chef, Vårdnadshavare, Målsman, I nødstilfelle',
      'Nødkontakt, Referanse 1, Anbefalet af, Anbefalt av, Nærmeste leder, Foresatte',
      'Værge, Hätätapauksessa, Lähiomainen, Suosittelija, Yhteyshenkilö, Puoliso, Esihenkilö',
      'Huoltaja, W nagłym wypadku, Osoba kontaktowa, Referencje, Polecający, Małżonek, Przełożony',
      'Opiekun prawny, Przedstawiciel ustawowy, V nouzovém případě, Kontaktní osoba, Doporučení',
      'Kdo vás doporučil, Manželka, Nadřízený, Zákonný zástupce',
    ].flatMap((each) => each.split(', '));
    const theirs = groups.filter((group) => {
      const its = [
        ...['Vorname', 'Nom', 'Teléfono', 'Ville'].map((label) => field(label, { group })),
        field('E-Mail', { group, kind: 'email' }),
      ];
      return its.some((each) => classify(each, its).topic !== 'unknown');
    });
    expect(theirs).toEqual([]);
  });

  it.each([
    'CV (recommandé)',
    'Teléfono (recomendado)',
    'Motivační dopis (doporučeno)',
    'What are you most familiar with?',
    'Travailler conjointement',
    'Years of conjoint analysis',
    'How many years have you tutored?',
    'Referenznummer',
    'Référentiel',
  ])('aren’t anyone else’s in “%s”', (words) => {
    expect(SOMEONE_ELSEWHERE.test(words.toLowerCase())).toBe(false);
  });
});
