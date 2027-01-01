import { describe, expect, it } from 'vitest';
import {
  answerLanguage,
  isToldInAnother,
  languageOf,
  LANGUAGES,
  writeIn,
  type Language,
} from './language';

/** Questions in each language a form may ask in, in my own words. */
const SET: readonly (readonly [question: string, language: Language])[] = [
  ['Why do you want to work with us, and what would you bring?', 'en'],
  ['Warum möchten Sie bei uns arbeiten, und was bringen Sie mit?', 'de'],
  ['Pourquoi voulez-vous travailler avec nous et que nous apportez-vous ?', 'fr'],
  ['¿Por qué quiere trabajar con nosotros y qué aportaría a los equipos?', 'es'],
  ['Waarom wil je bij ons werken en wat breng je mee voor het team?', 'nl'],
  ['Por que você quer trabalhar com a gente e o que traria para os times?', 'pt'],
  ['Perché vuoi lavorare con noi e cosa porteresti per il team?', 'it'],
  ['Varför vill du arbeta hos oss och vad kan du bidra med?', 'sv'],
  ['Hvorfor vil du jobbe hos oss, og hva kan du bidra med?', 'no'],
  ['Hvorfor vil du arbejde hos os, og hvad kan du bidrage med?', 'da'],
  // Two of its everyday words are enough, where they're two different ones.
  ['Come gestisci le priorità per rispettare le scadenze?', 'it'],
];

/**
 * Answers as a draft tells them, in the first person, in each language, and three short ones, in
 * my own words but the Spanish, which Claude wrote from a made-up story.
 */
const ANSWERS: readonly (readonly [answer: string, language: Language])[] = [
  [
    'Creo que encajo porque, cuando falta gente en un mal momento, sé reorganizar los turnos para que el trabajo salga igual. Lo viví en Harbour Ferries, en una semana en la que todo se juntó. Un reto que recuerdo fue en Harbour Ferries: dos marineros de cubierta estaban de baja justo la semana en que cambiaba el horario. Fui llamando al equipo de noche, cambié tres turnos y colgué el nuevo cuadrante en el comedor. Esa semana mantuvimos todas las salidas.',
    'es',
  ],
  [
    "Je pense que je peux apporter de la rigueur en mer. La semaine où le planning a changé, deux matelots étaient malades. J'ai appelé l'équipe de nuit, j'ai échangé trois quarts et j'ai affiché le nouveau planning en salle. En une semaine, je n'ai perdu aucune traversée.",
    'fr',
  ],
  [
    'I was the one who kept the timetable going. Two deckhands were off sick the week it changed, so I rang round the night crew. It was hard, but I swapped three shifts and put the new rota up in the mess. We kept every sailing that week.',
    'en',
  ],
  [
    'Ich war in der Woche verantwortlich, als sich der Fahrplan änderte. Zwei Matrosen waren krank, also habe ich die Nachtschicht angerufen. Ich habe drei Schichten getauscht und den neuen Plan in der Messe aufgehängt. Wir haben jede Fahrt gehalten.',
    'de',
  ],
  [
    "Penso di poter portare calma e ordine. Nella settimana in cui cambiava l'orario, due marinai erano in malattia. Ho chiamato la squadra di notte, ho scambiato tre turni e ho appeso il nuovo piano in mensa. Ho lavorato su ogni dettaglio e non abbiamo perso nessuna corsa.",
    'it',
  ],
  [
    'Acho que posso trazer calma à equipa. Na semana em que o horário mudou, dois marinheiros estavam doentes. Liguei para a equipa da noite, troquei três turnos e afixei o novo plano no refeitório. Mantivemos todas as viagens nessa semana.',
    'pt',
  ],
  [
    'Ik denk dat ik rust kan brengen. In de week dat het rooster veranderde, waren twee matrozen ziek. Ik belde de nachtploeg, ruilde drie diensten en hing het nieuwe rooster op in de kantine. We hebben elke afvaart gehaald.',
    'nl',
  ],
  [
    'Jag tror att jag kan bidra med lugn. Veckan då tidtabellen ändrades var två matroser sjuka. Jag ringde nattskiftet, bytte tre pass och satte upp det nya schemat i mässen. Vi höll varje avgång den veckan.',
    'sv',
  ],
  [
    'Jeg tror at jeg kan bidra med ro. Uka da rutetabellen endret seg, var to matroser syke. Jeg ringte nattskiftet, byttet tre vakter og hengte opp den nye planen i messa. Vi holdt hver avgang den uka.',
    'no',
  ],
  [
    'Jeg tror, at jeg kan bidrage med ro. Den uge, hvor sejlplanen ændrede sig, var to matroser syge. Jeg ringede til natholdet, byttede tre vagter og hængte den nye plan op i messen. Vi holdt hver afgang den uge.',
    'da',
  ],
  ['It was late, and it was cold.', 'en'],
  ['Wir haben jede Fahrt gehalten, und keine fiel aus.', 'de'],
  ['Ich habe drei Schichten getauscht und den neuen Plan aufgehängt.', 'de'],
];

/** Postings in each language, as a job's page words them, in my own words. */
const POSTINGS: readonly (readonly [posting: string, language: Language])[] = [
  [
    'Buscamos una persona en Valencia para unirse a nuestro equipo de operaciones en el puerto. Trabajarás en turnos y en contacto con los capitanes.',
    'es',
  ],
  [
    'Nous recherchons une personne en CDI pour rejoindre notre équipe en mer. Vous travaillerez en lien avec les capitaines et le service client.',
    'fr',
  ],
  [
    'Wir suchen eine engagierte Person, die unser Team im Hafen verstärkt. Du arbeitest mit den Kapitänen und planst die Schichten.',
    'de',
  ],
  [
    'Vi søker en person som vil jobbe med oss i havna. Du får ansvar for at turnusen går opp, og for å følge opp mannskapet.',
    'no',
  ],
  [
    'Vi søger en person, der vil arbejde med os på havnen. Du får ansvar for at vagtplanen går op, og for at følge op på besætningen.',
    'da',
  ],
  [
    'Wij zoeken een collega voor ons team in de haven. Je werkt met de kapiteins en je plant de diensten.',
    'nl',
  ],
  [
    'Cerchiamo una persona per il nostro team in porto. Lavorerai con i capitani e su turni di notte.',
    'it',
  ],
  [
    'Procuramos uma pessoa para a nossa equipa no porto. Vais trabalhar com os capitães e em turnos.',
    'pt',
  ],
  [
    'Vi söker en person som vill arbeta med oss i hamnen. Du får ansvar för att schemat går ihop.',
    'sv',
  ],
  [
    'We are looking for a person to join our team at the harbour. You will work with the captains and plan the shifts.',
    'en',
  ],
];

/** What somebody did, told as shortly as a few taps or one line would. */
const TOLD: readonly (readonly [told: string, language: Language])[] = [
  ['a customer got the wrong order, asked a colleague to swap it', 'en'],
  ['ramp stuck, rang the engineer, sailed late', 'en'],
  ['Nobody was down to open up, so I did.', 'en'],
  ['no van or a driver', 'en'],
  ['ein Kunde bekam die falsche Bestellung, einen Kollegen gebeten, sie zu tauschen', 'de'],
  ['Die Rampe klemmte. Den Techniker angerufen.', 'de'],
  ['un client a reçu la mauvaise commande, j’ai demandé à un collègue de l’échanger', 'fr'],
  ['Personne ne pouvait ouvrir, alors je l’ai fait.', 'fr'],
  ['un cliente recibió el pedido equivocado, le pedí a un compañero que lo cambiara', 'es'],
  ['perdí una reserva, se lo dije a mi jefa', 'es'],
  ['een klant kreeg de verkeerde bestelling, een collega gevraagd om het te ruilen', 'nl'],
  ['Niemand kon open doen, dus deed ik het.', 'nl'],
  ['um cliente recebeu o pedido errado, pedi a um colega que o trocasse', 'pt'],
  ['a rampa ficou presa, liguei para o técnico', 'pt'],
  ['un cliente ha ricevuto l’ordine sbagliato, ho chiesto a un collega di cambiarlo', 'it'],
  ['la rampa si è bloccata, ho chiamato il tecnico', 'it'],
  ['en kund fick fel beställning, bad en kollega att byta den, det löste sig till slut', 'sv'],
  ['Ingen kunde öppna, så jag gjorde det.', 'sv'],
  ['en kunde fikk feil bestilling, ba en kollega om å bytte den', 'no'],
  ['en kunde fik den forkerte bestilling, bad en kollega om at bytte den', 'da'],
];

describe('the language an answer is written in', () => {
  it('tells each question’s language from its words', () => {
    expect(SET.map(([question]) => [question, languageOf(question)])).toEqual(SET);
  });

  it('reads a question the same with either apostrophe, and counts an elided word', () => {
    expect(languageOf("What's your notice period?")).toBe('en');
    expect(languageOf('What’s your notice period?')).toBe('en');
    expect(languageOf("Qu'est-ce qui vous motive ?")).toBe('fr');
  });

  it('tells an answer’s language, as it’s told in the first person', () => {
    expect(ANSWERS.map(([answer]) => [answer, languageOf(answer)])).toEqual(ANSWERS);
  });

  it('tells a posting’s language', () => {
    expect(POSTINGS.map(([posting]) => [posting, languageOf(posting)])).toEqual(POSTINGS);
  });

  it('counts a word two languages both use all the time for neither', () => {
    // Italian's "su" is Spanish's too: as many of each, and nothing else, says nothing.
    expect(languageOf('Ho lavorato su un progetto su Kajplan.')).toBeUndefined();
  });

  it('tells no other language than English from one word said twice', () => {
    expect(languageOf('They had come in late, so I asked them to come back.')).not.toBe('it');
    expect(languageOf('Would you relocate if you could?')).toBe('en');
  });

  it('says nothing from too few words to tell', () => {
    expect(languageOf('Portfolio')).toBeUndefined();
    expect(languageOf('LinkedIn URL')).toBeUndefined();
  });

  it('answers in the question’s language, else the posting’s, else English', () => {
    const posting = 'Wir suchen eine Person, die mit uns und unseren Kunden arbeitet.';
    expect(answerLanguage('Warum wir?', posting)).toBe('de');
    expect(answerLanguage('Portfolio', posting)).toBe('de');
    expect(answerLanguage('Why us, and why now?', posting)).toBe('en');
    expect(answerLanguage('Portfolio')).toBe('en');
  });

  it.each(TOLD)('tells “%s” is %s, and none of the others', (told, language) => {
    expect(LANGUAGES.filter((one) => !isToldInAnother(told, one))).toEqual([language]);
  });

  it('tells Norwegian and Danish from the rest, where either could say it', () => {
    for (const told of [
      'Ingen kunne åpne, så jeg gjorde det.',
      'to var syge, jeg byttede vagter',
    ]) {
      expect(LANGUAGES.filter((one) => !isToldInAnother(told, one))).toEqual(['no', 'da']);
    }
  });

  it('takes a story for English where too few words say', () => {
    for (const told of ['men come late', 'Schichten getauscht, war gut', 'rota fixed', '']) {
      expect(isToldInAnother(told, 'en')).toBe(false);
      expect(isToldInAnother(told, 'de')).toBe(true);
    }
  });

  it.each([
    'Van was late. We unloaded by hand in rain.',
    'op cancelled, rang family in',
    'Started 5 am. Oven broke. Was alone',
    'men come in late',
    'in LA, a client left',
    'het up client, we met, was fine',
  ])('takes “%s” for English, as the words another language has are English too', (told) => {
    expect(isToldInAnother(told, 'en')).toBe(false);
  });

  it('counts a word said twice once', () => {
    // "was" is German's too, and "die" and "was" are two of its words against English's three.
    expect(isToldInAnother('the die was cast and was cast', 'en')).toBe(false);
    expect(isToldInAnother('la la la, rang them', 'en')).toBe(false);
  });

  it('says the language in the request, whatever their story was told in', () => {
    expect(writeIn('sv')).toBe(
      'Write the answer in Swedish, whatever language their own words are in.',
    );
  });

  it('asks for no gender their words don’t give, in each language whose words about them show it', () => {
    expect(writeIn('es')).toBe(
      'Write the answer in Spanish, whatever language their own words are in. Say nothing of their gender that their own words don’t: where a word about them would show it, as "encantado" or "encantada" would, word it so it doesn’t.',
    );
    for (const [language, example] of [
      ['fr', '"ravi" or "ravie"'],
      ['it', '"contento" or "contenta"'],
      ['pt', '"animado" or "animada"'],
      ['de', '"Entwickler" or "Entwicklerin"'],
    ] as const) {
      expect(writeIn(language)).toContain(`Say nothing of their gender that their own words don’t`);
      expect(writeIn(language)).toContain(`as ${example} would`);
    }
    for (const language of ['en', 'nl', 'sv', 'no', 'da'] as const) {
      expect(writeIn(language)).not.toContain('gender');
    }
  });
});
