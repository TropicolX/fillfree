import type { Language } from './language';

/*
 * How the other languages fillfree writes in ask a thing, as `parts.ts` reads English's (SPEC
 * 4.14: "Questions with several parts are split"): the words that tell them to answer at the
 * start of a sentence ("Beschreiben Sie …", "Cuéntanos …"), the words that only soften them
 * before it ("Bitte …"), and a second ask joined by "and" with its own question word ("… und wann
 * könntest Du anfangen?"). Each language's are read only on a question in that language, as a
 * word that asks in one ("como", "que") joins in another. A wrong split asks for a passage no
 * draft can write alone, so these lean narrow: a verb spelled as a noun or a word that opens a
 * sentence about the employer is read only in the forms that can't be one, a
 * question word that also means "as", "because" or "was" ("como", "come", "porque", Swedish
 * "var") joins nothing, and nor does one that asks nothing where it stands: a condition ("wo
 * möglich") or a word's other meaning ("Engels en wat Duits", some German).
 * Every wording has a question it splits in `parts-languages.test.ts`. In my own words.
 */

export interface AskingIn {
  /** Words that only soften what follows: "bitte", "por favor". */
  readonly softens: readonly string[];
  /** Words that start a sentence telling them to answer: "beschreiben", "cuéntanos". */
  readonly tells: readonly string[];
  /** The word for "and" that joins two asks. */
  readonly and: string;
  /** Question words a joined ask starts with. */
  readonly asks: readonly string[];
  /** Where one of them asks nothing after "and", as it reads from the question word on. */
  readonly asksNothing: readonly string[];
}

export const ASKING_IN: Readonly<Partial<Record<Language, AskingIn>>> = {
  de: {
    softens: ['bitte', 'kurz'],
    tells: [
      'beschreib(?:e|en|t)?',
      'erzähl(?:e|en|t)?',
      'erklär(?:e|en|t)?',
      'erläuter(?:e|n|t)?',
      'schilder(?:e|n|t)?',
      'nenn(?:e|en|t)?',
      // Only with whom it tells ("Teilen Sie uns …"), as "Teil" and "Teile" are nouns too.
      'teil(?:e|en|t)?(?= (?:uns|mir|sie|ihr)(?![\\p{L}\\p{N}]))',
      'gib|geben|gebt',
      'fass(?:e|en|t)?',
    ],
    and: 'und',
    asks: ['was', 'warum', 'wieso', 'weshalb', 'wie', 'wo', 'wann', 'welche[mnrs]?', 'wer'],
    asksNothing: ['wo (?:möglich|nötig|notwendig|sinnvoll|zutreffend)(?![\\p{L}\\p{N}])'],
  },
  fr: {
    softens: ['merci de', 'veuillez', 'brièvement,?'],
    tells: [
      'décri(?:vez|s|re)',
      'expliqu(?:ez|e|er)',
      'racont(?:ez|e|er)',
      'parl(?:ez|e)-(?:nous|moi)',
      // Not "présente", which opens a sentence about the employer too ("Présente dans …").
      'présent(?:ez|er)',
      'partag(?:ez|e|er)',
      'donn(?:ez|e|er)',
      'cit(?:ez|e|er)',
      'indiqu(?:ez|e|er)',
      'détaill(?:ez|e|er)',
    ],
    and: 'et',
    asks: ['pourquoi', 'comment', 'où', 'quand', 'quel(?:le)?s?', 'combien'],
    asksNothing: ["quand (?:c[’']est )?(?:possible|nécessaire|pertinent)(?![\\p{L}\\p{N}])"],
  },
  es: {
    softens: ['por favor,?', 'brevemente,?'],
    tells: [
      'describ(?:e|a|id)',
      // Only told to them ("cuéntanos"), as "Cuenta con …" says what someone has.
      'cuént(?:anos|enos|ame|eme)',
      'expl[ií]c(?:a|alo|anos|enos)|explique',
      'h[aá]bl(?:a|e)nos',
      'compart(?:e|a|id)',
      'ind[ií]c(?:a|anos|enos)|indique',
      'mencion(?:a|e)',
      'enumer(?:a|e)',
      'd(?:a|é)(?:nos)?',
      'resum(?:e|a)',
      // Not "detalle", which is a noun too.
      'detalla',
    ],
    and: 'y',
    asks: [
      'qué',
      'por qué',
      'cómo',
      'dónde',
      'cuándo',
      'cuál(?:es)?',
      'quién(?:es)?',
      'cuánt[oa]s?',
    ],
    // Its question words carry their accent, which "cuando sea posible" doesn't.
    asksNothing: [],
  },
  nl: {
    // Dutch softens after the verb ("Beschrijf kort …"), where nothing needs reading past.
    softens: [],
    tells: [
      'beschrijf(?:t)?',
      'omschrijf(?:t)?',
      'vertel(?:t)?',
      'leg(?:t)?',
      // Each of these only with what it tells them to do, as each is a noun too ("Deel van je
      // werk", "Licht en ruimte").
      'licht(?:t)?(?= (?:je|jouw|uw|ons|kort|toe)(?![\\p{L}\\p{N}]))',
      'geef(?:t)?',
      'noem(?:t)?',
      'deel(?:t)?(?= (?:een|je|jouw|uw|ons|met)(?![\\p{L}\\p{N}]))',
      // A barrel opens no form's sentence, as German's "Fass" doesn't.
      'vat(?:t)?',
    ],
    and: 'en',
    asks: ['wat', 'waarom', 'hoe', 'waar', 'wanneer', 'welke?', 'wie', 'hoeveel'],
    asksNothing: [
      // "wat" is "some" too ("Engels en wat Duits"), so it asks only before a verb.
      'wat (?!(?:is|was|zijn|waren|heb|hebt|heeft|had|zou|wil|wilt|kun|kunt|kan|doe|doet|deed|vind|vindt|maakt|trekt|drijft)(?![\\p{L}\\p{N}]))',
      '(?:waar|wanneer) (?:mogelijk|nodig|relevant)(?![\\p{L}\\p{N}])',
    ],
  },
  pt: {
    softens: ['por favor,?', 'brevemente,?'],
    tells: [
      'descrev(?:a|e|am)',
      // Not "conta" or "fala" alone, which are nouns too, and say what someone has or says.
      'conte(?:-nos|-me)?|conta-(?:nos|me)',
      'explique',
      'fale(?:-nos|-me)?|fala-(?:nos|me)',
      '(?:com)?partilhe',
      'indique',
      'mencione',
      'enumere',
      'resuma',
      'cite',
      // With its accent only: "de" is "of".
      'dê(?:-nos|-me)?',
    ],
    and: 'e',
    asks: ['o que', 'por que', 'porquê', 'onde', 'quando', 'qual', 'quais', 'quem', 'quant[oa]s'],
    asksNothing: ['(?:quando|onde) (?:possível|necessário|aplicável|relevante)(?![\\p{L}\\p{N}])'],
  },
  it: {
    softens: ['per favore,?', 'brevemente,?', 'gentilmente,?'],
    tells: [
      'descriv(?:i|a|ete)',
      // Not "racconti" alone, which is "stories" too.
      'racconta(?:ci|mi)?|(?:ci|mi) racconti',
      'spiega(?:ci|mi)?|(?:ci|mi) spieghi',
      'condivid(?:i|a)',
      'indic(?:a|aci|hi)',
      'elenc(?:a|hi)',
      'parla(?:ci|mi)|(?:ci|mi) parli',
      'dacci|(?:ci|mi) dia|fornisc(?:i|a)',
      'riassum(?:i|a)',
      'cit(?:a|i)',
    ],
    and: 'e',
    asks: ['cosa', 'che cosa', 'perché', 'dove', 'quando', 'qual(?:e|i)?', 'chi', 'quant[ie]'],
    asksNothing: [
      '(?:quando|dove) (?:possibile|necessario|opportuno|pertinente)(?![\\p{L}\\p{N}])',
    ],
  },
  sv: {
    // Swedish softens after the verb too ("Beskriv gärna …"), but for these two.
    softens: ['vänligen', 'var vänlig och'],
    tells: [
      'beskriv',
      'berätta',
      'förklara',
      'dela',
      'ge',
      'ange',
      'nämn',
      'sammanfatta',
      'redogör',
      // Only with what it lists, as it's a list too ("Lista över förmåner …").
      'lista(?= (?:din|ditt|dina|de|en|ett|två|tre|fem|några|upp)(?![\\p{L}\\p{N}]))',
    ],
    and: 'och',
    // Not "var" for where, which is "was" and "each" too ("och var du ansvarig", "var och en").
    asks: ['vad', 'varför', 'hur', 'när', 'vilk(?:en|et|a)', 'vem'],
    asksNothing: ['när (?:det är )?(?:möjligt|relevant|nödvändigt|tillämpligt)(?![\\p{L}\\p{N}])'],
  },
  no: {
    softens: ['vennligst'],
    tells: [
      'beskriv',
      'fortell',
      'forklar',
      // Only with what it shares, as it's a part too ("Del av jobben er å reise.").
      'del(?= (?:et|en|ei|gjerne|med|noen|din|ditt|dine)(?![\\p{L}\\p{N}]))',
      'gi',
      'oppgi',
      'nevn',
      'oppsummer',
      'redegjør',
      // "List opp …" is read as English's "list" is.
    ],
    and: 'og',
    asks: ['hva', 'hvorfor', 'hvordan', 'hvor', 'når', 'hvilk(?:en|et|e)', 'hvem'],
    asksNothing: ['(?:hvor|når) (?:det er )?(?:mulig|relevant|nødvendig)(?![\\p{L}\\p{N}])'],
  },
  da: {
    softens: ['venligst'],
    tells: [
      'beskriv',
      'fortæl',
      'forklar',
      // Only with what it shares, as it's a part too ("Del af jobbet er at rejse.").
      'del(?= (?:et|en|gerne|med|nogle|din|dit|dine)(?![\\p{L}\\p{N}]))',
      'giv',
      'angiv',
      'nævn',
      'opsummer',
      'redegør',
      'uddyb',
    ],
    and: 'og',
    // "når" says when without asking it, as "hvornår" asks.
    asks: ['hvad', 'hvorfor', 'hvordan', 'hvor', 'hvornår', 'hvilk(?:en|et|e)', 'hvem'],
    asksNothing: ['hvor (?:det er )?(?:muligt|relevant|nødvendigt)(?![\\p{L}\\p{N}])'],
  },
};
