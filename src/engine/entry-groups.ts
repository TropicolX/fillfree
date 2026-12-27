/*
 * How forms in other languages name the group that asks about one of a person's jobs or schools,
 * or about an employer, as "Work Experience 1" does in English (`entries.ts`): a town in it is that
 * job's, not the person's. A name is known by its words alone, whatever order they come in and
 * whatever marks are between them. English words aren't here: `entries.ts` has those, and a form
 * in English is read as it was.
 */

/** That it needn't or must be answered. */
export const WHETHER = `(?:${[
  'optional|facultatif|facultative|opcional|optioneel|opzionale|facoltativo|valfritt?|frivilligt?',
  'valgfritt?|valinnainen|opcjonaln[ey]|volitelné|nepovinné|erforderlich|pflichtfeld|obligatoire',
  'obligatorio|obligatório|vereist|verplicht|obbligatorio|obligatoriskt?|påkrævet|pakollinen',
  'wymagane|povinné',
].join('|')})`;

/** Whose something is: theirs, as a form says "your" or, in their own voice, "my". */
export const WHOSE = [
  '(?:dein|ihr|mein|eur)(?:e[mnrs]?)?|vos|votre|tes|ton|ta|mes|mon|ma|tus?|sus?|mis?|vuestr[oa]s?',
  'jouw|uw|je|mijn|(?:teu|tua|seu|sua|meu|minha)s?',
  'tuo|tuoi|tue|suo|suoi|sue|mio|mia|miei|mie|vostr[oaie]',
  'din|ditt|dit|dina|dine|min|mitt|mit|mina|mine|er|ert|era|deres|jeres|omat?',
  '(?:twoj|moj|swoj)[ea]|twój|mój|vaše|váš|tvoje|tvůj|můj',
];

/** Any one of these words, whole. */
export const word = (words: readonly string[]) => new RegExp(`^(?:${words.join('|')})$`, 'u');

/** A job, a school, an employer, or all of one kind of them. */
const JOB_OR_SCHOOL = word([
  // German, whose compounds end in what they are: "Auslandserfahrung", "Hochschulabschluss".
  '\\p{L}*(?:(?:erfahrung|bildung|tätigkeit|anstellung|beschäftigung)(?:en)?|(?:stelle|schule)n?)',
  '\\p{L}*(?:arbeitgebers?|unternehmens?|studium|studiums|abschluss|abschlüsse|abschlusses)',
  '\\p{L}*(?:werdegang|bildungsweg|laufbahn|karriere|praxis|praktikum|praktikums|praktika)',
  'berufs|arbeits|hochschul|schul|berufs(?:leben|station(?:en)?)|arbeit(?:en)?|beruf',
  'arbeitsverhältnis(?:se|ses)?|firm(?:a|en)|betriebe?s?|akademien?',
  'universität(?:en)?|gymnasi(?:um|en)|studieng(?:ang|änge)|qualifikation(?:en)?|ehrenamt',
  '\\p{L}+jobs?|(?:bildungs|ausbildungs)(?:einrichtung(?:en)?|stätten?|betriebe?)|hintergrund',
  // French
  'expériences?|parcours|carrières?|travail|emplois?|postes?|employeurs?|entreprises?|sociétés?',
  'compagnies?|stages?|alternances?|apprentissages?|bénévolat',
  'formations?|études|diplômes?|scolarité|écoles?|universités?|lycées?|collèges?|établissements?',
  'académiques?|cursus|fonctions?',
  // Spanish
  'experiencias?|laboral(?:es)?|trayectorias?|empleos?|puestos?|trabajos?|prácticas|carreras?',
  'empleador(?:es)?|empresas?|compañías?|voluntariado|educación|estudios|formaci(?:ón|ones)',
  'escuelas?|universidad(?:es)?|institutos?|colegios?|títulos?|titulaci(?:ón|ones)',
  'instituci(?:ón|ones)|académic[oa]s?|posici(?:ón|ones)|funci(?:ón|ones)|organizaci(?:ón|ones)',
  // Dutch
  '(?:\\p{L}*werk)?ervaring(?:en)?|werk|dienstverband(?:en)?|dienstbetrekking(?:en)?|baan|banen',
  '(?:werk|arbeids)(?:verleden|geschiedenis)|loopbaan|functies?|werkgevers?|bedrij(?:f|ven)',
  'organisaties?|vrijwilligerswerk|(?:voor)?opleiding(?:en)?|onderwijs|studies?|scholen',
  'universiteit(?:en)?|hogescho(?:ol|len)|onderwijsinstelling(?:en)?|achtergrond',
  // Portuguese
  'experiências?|empregos?|trabalhos?|cargos?|estágios?|empregador(?:es)?|companhias?',
  'educação|escolaridade|formaç(?:ão|ões)|escolas?|universidades?|faculdades?|colégios?|cursos?',
  'gradua(?:ção|ções)|institui(?:ção|ções)|acad[êé]mic[oa]s?|trajetória',
  'posiç(?:ão|ões)|funç(?:ão|ões)|organizaç(?:ão|ões)',
  // Italian
  'esperienz[ae]|impieg(?:o|hi)|lavor[oi]|lavorativ[aei]|tirocinio?|carriera|dator[ei]|aziend[ae]',
  'societ[àa]|impres[ae]|istruzione|formazion[ei]|studi|scuol[ae]|università|istitut[oi]|lice[oi]',
  'laure[ae]|volontariato|accademic[aoi]|posizion[ei]|ruol[oi]|organizzazion[ei]',
  // Swedish
  '(?:arbetslivs|arbets|yrkes)?erfarenhet(?:er)?|anställning(?:ar|en)?|jobb|arbeten?',
  'praktik|tjänst(?:er)?|befattning(?:ar)?|arbetsgivare|företag(?:et)?|karriär|bakgrund',
  'utbildning(?:ar|en)?|studier|skol(?:a|or|er?|an)|universitet(?:et|er)?|högskol(?:a|an|or)',
  'gymnasi(?:um|e)|lärosäten?',
  // Norwegian and Danish
  '(?:arbeids|arbejds|erhvervs|yrkes)?erfaring(?:er|en)?|ansettelser?|ansættelser?|arbeid|arbejde',
  'arbeidsforhold|ansættelsesforhold|stilling(?:er|en)?|praksis|arbeidsgivere?|arbejdsgivere?',
  'bedrift(?:er|en)?|virksomhed(?:er|en)?|virksomhet(?:er|en)?|firma(?:er|et)|selskap(?:er|et)?',
  'selskab(?:er|et)?|utdann(?:elser?|elsen|ing(?:er|en)?)|uddannelser?|uddannelsen|skolen',
  'høgskol(?:e|er|en)|højskol(?:e|er|en)|læresteder?|bakgrunn|baggrund',
  // Finnish
  'työkokemu(?:s|ksesi|kset)|kokemus|työpaik(?:ka|at)|työsuh(?:de|teet)|työ|työt|työura|ura',
  'työhistoria|työnantaja[tn]?|yrity(?:s|kset|ksen)|harjoittelu|vapaaehtoistyö',
  'koulutu(?:s|kset|ksesi|stausta)|opin(?:not|tosi)|koulut?|yliopisto|korkeakoulu|oppilaitos|lukio',
  'tutkin(?:to|not)|tausta',
  // Polish
  'doświadczeni[eau]|zatrudnieni[eau]|prac[aey]|stanowisk[oau]|staże?|pracodaw(?:ca|cy|ców)',
  'firm[ay]|przedsiębiorstwo|karier[ay]|wolontariat|wykształceni[eau]|edukacj[ai]|nauk[ai]',
  'szko(?:ła|ły|le)|studi(?:a|ów|ach)|uczelni[ae]?|uniwersytet|liceum|technikum',
  // Czech
  'zkušenosti?|prax[ei]|zaměstnání|práce|pozice|stáže?|zaměstnavatel[ée]?|zaměstnavateli',
  'společnosti?|kariéra|dobrovolnictví|vzdělání|studium|škol[aeyu]|univerzit[ay]|fakult[ay]',
  'gymnázi(?:um|a)',
]);

/** What such a group's name has besides. */
const BESIDES = word([
  ...WHOSE,
  // Which of them: the last, the one they're in, the one before, the highest, or what kind.
  '(?:weiter|letzt|vorletzt|aktuell|jetzig|derzeitig|gegenwärtig|vorherig|vorig|früher)e[mnrs]?',
  '(?:bisherig|ehemalig|vergangen|neuest|jüngst|höchst|wichtigst|ander|sonstig)e[mnrs]?',
  '(?:erst|zweit|dritt|beruflich|praktisch|relevant|schulisch|akademisch|ehrenamtlich)e[mnrs]?',
  'zuletzt|aktuell|derzeit|bisher',
  'derniers?|dernières?|actuel(?:le)?s?|précédente?s?|antérieure?s?|autres?|récente?s?|passée?s?',
  'premi(?:er|ère)s?|seconde?|deuxième|troisième|principa(?:l|le|les|ux)|plus',
  'professionnel(?:le)?s?|scolaires?|universitaires?|initiale|supérieure?s?',
  'últim[oa]s?|actual(?:es)?|atua(?:l|is)|anterior(?:es)?|ou?tr[oa]s?|recientes?|recentes?',
  'previ[oa]s?|prévi[oa]s?|pasad[oa]s?|passad[oa]s?|primer[oa]?s?|primeir[oa]s?|segund[oa]s?',
  'tercer[oa]?|terceir[oa]|principa(?:les|is)|superior(?:es)?|más|mais|historial|histórico|vida',
  'profesional(?:es)?|profissiona(?:l|is)|educativ[oa]s?|universitári[oa]s?|universitari[oa]s?',
  'ultim[oaie]|attual[ei]|precedent[ei]|altr[oaie]|recent[ei]|passat[oaie]|prim[oaie]',
  'second[oaie]|principal[ei]|superiore|più|professional[ei]|universitarie?|scolastic[oaie]',
  'laatste|huidige|vorige|eerdere|overige|hoogste|andere|recente|meest|eerste|tweede|derde',
  'relevante|vroegere',
  'senaste|nuvarande|tidigare|föregående|högsta|annan|annat|andra|övriga?|första|tredje|relevanta?',
  'siste|sist|nåværende|tidligere|forrige|høyeste|seneste|nuværende|højeste|annen|annet|anden',
  'andet|andre|første|nyeste|relevant',
  'viimeisin|nykyinen|edellinen|aiempi|aiemmat|aikaisempi|muut?|korkein|ylin|ensimmäinen|toinen',
  'ostatni[ea]?|obecn[aey]|aktualn[aey]|poprzedni[ea]?|wcześniejsz[aey]|inn[aey]|kolejn[aey]',
  'najwyższe|najnowsz[aey]|pierwsz[aey]|drug[aie]|zawodow[aey]|przebieg|historia',
  'vysoká|střední|vyšší|wyższ[ea]',
  'poslední|současn[áéý]|předchozí|dřívější|další|jin[áéý]|nejvyšší|první|druh[áéý]|pracovní',
  // "And", "or", what it's about, or an article.
  'und|sowie|et|y|e|ed|en|och|og|ja|i|a|oder|ou|o|u|oppure|of|eller|tai|lub|albo|nebo|či',
  'details?|angaben|daten|infos?|informationen|zu[rm]?|über|der|die|das|des|dem',
  'détails?|données|informations?|sur|d[eu]|[dl]|l[ea]s?|la',
  'datos|detalles|información|sobre|del|el|los',
  'gegevens|informatie|over|van|het',
  'dados|detalhes|informações|d[oa]s?|os?|as',
  'dettagli|dati|informazioni|su(?:l(?:l[ae]?)?|i)|di|de(?:ll[ae]?|i)|il|gli|lo',
  'uppgifter|opplysninger|oplysninger|informasjon|om|tiedot',
  'dane|informacje|szczegóły|údaje|informace',
  // Which one, by its number: "1", "Nr. 1", "n° 1", "1er", "2ème", "1:a".
  'nr|n[ro]?|\\d+|er|ère|re|[eè]me|eme|nde?|ste',
  WHETHER,
]);

/** A name or a label as its words and its numbers, apart: "Berufserfahrung1:" is two. */
export const wordsOf = (name: string): string[] =>
  name.normalize('NFKC').match(/\p{N}+|(?:\p{L}\p{M}*)+/gu) ?? [];

/** Whether some of these words are one kind, and every other one is of the kind that's beside it. */
export const madeOf = (words: readonly string[], kind: RegExp, beside: RegExp): boolean =>
  words.some((each) => kind.test(each)) &&
  words.every((each) => kind.test(each) || beside.test(each));

/**
 * Whether a group's name says it's about a job, a school or an employer of theirs, and nothing
 * else: "Ausbildung bei uns" has words that are neither, and may be anyone's.
 */
export const namesAnEntry = (group: string): boolean =>
  madeOf(wordsOf(group), JOB_OR_SCHOOL, BESIDES);
