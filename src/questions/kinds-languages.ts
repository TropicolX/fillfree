import type { QuestionKind } from './kind-names';
import { LETTER, part, word } from './wording';

/*
 * How each kind is asked in the other languages fillfree writes in, German, French, Spanish, Dutch,
 * Portuguese, Italian, Swedish, Norwegian and Danish (SPEC 4.14: "Code sorts most questions from
 * their wording"), as `KINDS_ASKED` holds English's. Each wording is the same ask as an English
 * one, so a question is sorted as its English twin is: "Hast du schon mit Figma gearbeitet?" is a
 * fact as "Have you worked with Figma?" is. Reading too little here costs a request to their AI;
 * reading too much drafts an answer to a question that asked something else, so these lean narrow.
 * Every wording has a question it sorts in `kinds-languages.test.ts`. In my own words.
 */

type Asked = readonly [kind: QuestionKind, wordings: readonly RegExp[]];

/** Words that open the question, with nothing joined to the last one. */
const opens = (source: string) => new RegExp(`^(?:${source})(?!${LETTER})`, 'u');

/**
 * What a level names when it isn't a skill: their studies, their pay, their rank,
 * read past the small words before it ("je niveau in je huidige functie").
 */
const DE_NOT_A_SKILL = String.raw`(?!(?:ausbildung|studium|schulbildung|bildung|abschluss|position|stelle|rolle|funktion|beruf|job|arbeit|tätigkeit|erfahrung|berufserfahrung|einkommen|verdienst|verantwortung|seniorität)(?!${LETTER}))`;
const FR_NOT_A_SKILL = String.raw`(?!(?:études?|formations?|diplômes?|scolarité|éducation|enseignement|instruction|qualifications?|classifications?|expérience|postes?|rémunération|salaire|revenus?|rétribution|séniorité|seniority|ancienneté|responsabilités?|tant)(?!${LETTER}))`;
const ES_NOT_A_SKILL = String.raw`(?!(?:estudios?|formaci[oó]n|educaci[oó]n|escolaridad|enseñanza|titulaci[oó]n|instrucci[oó]n|cualificaci[oó]n|experiencia|puesto|cargo|rol|posici[oó]n|funci[oó]n|trabajo|empleo|salario|sueldo|remuneraci[oó]n|ingresos|compensaci[oó]n|responsabilidad(es)?|antig[uü]edad|senioridad|seniority)(?!${LETTER}))`;
const NL_NOT_A_SKILL = String.raw`(?!(?:opleiding|onderwijs|scholing|studie|diploma|ervaring|werkervaring|functie|rol|positie|baan|werk|job|senioriteit|anci[eë]nniteit|seniority|salaris|loon|inkomen|beloning|vergoeding|verantwoordelijkheden|verantwoordelijkheid)(?!${LETTER}))`;
const PT_NOT_A_SKILL = String.raw`(?!(?:estudos?|forma[çc][ãa]o|educa[çc][ãa]o|escolaridade|habilita[çc](?:[ãa]o|[õo]es)|ensino|instru[çc][ãa]o|qualifica[çc](?:[ãa]o|[õo]es)|experi[eê]ncia|cargo|posi[çc][ãa]o|fun[çc][ãa]o|papel|emprego|trabalho|senioridade|seniority|antiguidade|responsabilidades?|ordenado|vencimento|rendimentos?|renda|compensa[çc][ãa]o)(?!${LETTER}))`;
const IT_NOT_A_SKILL = String.raw`(?!(?:studi|studio|istruzione|formazione|scolarità|scolarizzazione|titolo|qualifica|qualifiche|esperienza|ruolo|posizione|funzione|lavoro|impiego|mansione|carica|inquadramento|anzianità|seniority|reddito|guadagno|responsabilità)(?!${LETTER}))`;
const SV_NOT_A_SKILL = String.raw`(?!(?:utbildning(en|ar|arna)?|skolgång(en)?|studier(na)?|examen|examensbevis(et)?|betyg(et|en)?|erfarenhet(en)?|befattning(en)?|tjänst(en)?|roll(en)?|yrkesroll(en)?|yrke(t)?|titel(n)?|position(en)?|senioritet(en)?|arbete(t)?|jobb(et)?|anställning(en)?|karriär(en)?|ansvar(et)?|inkomst(en|er|erna)?|lön(en)?|kompensation(en)?)(?!${LETTER}))`;
const NO_NOT_A_SKILL = String.raw`(?!(?:utdanning(en|a)?|utdannelse(n)?|studier|studiene|studiet|studium|skolegang(en)?|vitnemål(et)?|eksamen|karakter(en|er|ene)?|erfaring(en|a)?|stilling(en|a)?|rolle(n)?|yrkesrolle(n)?|yrke(t)?|tittel(en)?|posisjon(en)?|ansiennitet(en)?|senioritet(en)?|arbeid(et)?|arbeidsforhold(et)?|jobb(en)?|ansettelse(n)?|karriere(n)?|ansvar(et)?|inntekt(en|a|er|ene)?|lønn(en|a)?|kompensasjon(en)?)(?!${LETTER}))`;
const DA_NOT_A_SKILL = String.raw`(?!(?:uddannelse(n|r|rne)?|studier|studierne|studiet|studium|skolegang(en)?|eksamen|eksamensbevis(et)?|karakter(en|er|erne)?|erfaring(en)?|stilling(en)?|rolle(n)?|erhverv(et)?|titel|titlen|position(en)?|anciennitet(en)?|senioritet(en)?|arbejde(t)?|job(bet)?|ansættelse(n)?|karriere(n)?|ansvar(et)?|indkomst(en|er|erne)?|løn(nen)?|aflønning(en)?|kompensation(en)?)(?!${LETTER}))`;
/** The small words between a level and what it names, read past and never taken for a skill. */
const DE_SMALL =
  '(?:deiner|deinem|deinen|ihrer|ihrem|ihren|der|dem|den|die|das|einer|einem|einen|aktuellen|jetzigen|derzeitigen|letzten|vorherigen|früheren|bisherigen|ehemaligen)';
const ES_SMALL = '(?:tu|su|el|la|los|las|un|una|actual|[uú]ltim[oa]|anterior|antigu[oa])';
const NL_SMALL =
  '(?:je|jouw|uw|de|het|een|huidige|vorige|laatste|eerdere|vroegere|voormalige|eigen)';
const PT_SMALL = '(?:o|a|os|as|seu|sua|teu|tua|um|uma|a(c)?tual|[uú]ltim[oa]|anterior|antig[oa])';
const SV_SMALL =
  '(?:din|ditt|dina|er|ert|era|den|det|de|en|ett|nuvarande|senaste|tidigare|förra|föregående|egen|eget|egna)';
const NO_SMALL =
  '(?:din|ditt|dine|deres|den|det|de|en|et|ei|nåværende|siste|tidligere|forrige|egen|eget|egne)';
const DA_SMALL =
  '(?:din|dit|dine|jeres|den|det|de|en|et|nuværende|seneste|sidste|tidligere|forrige|egen|eget|egne)';

/**
 * The employer and its own things, which a level never names as a skill: "Wie gut kennen Sie unser
 * Unternehmen?" and "Quel est votre niveau de connaissance de notre entreprise ?" ask about them,
 * as English's `NOT_A_SKILL` keeps out.
 */
const THEIRS = (words: string) => String.raw`(?![^?]*(?<!${LETTER})(${words})(?!${LETTER}))`;
const DE_THEIRS = THEIRS(
  'unser|unsere[mnrs]?|uns|euch|eure[mnrs]?|diese stelle|diese position|diese rolle|das unternehmen|die firma',
);
const FR_THEIRS = THEIRS(
  "notre|nos|nous|cette entreprise|cette société|ce poste|cette offre|ce rôle|l'entreprise|la société",
);
const ES_THEIRS = THEIRS(
  'nuestra|nuestro|nuestras|nuestros|nosotros|nos|esta empresa|este puesto|esta posición|esta oferta|este rol|la empresa|la compañía',
);
const NL_THEIRS = THEIRS(
  'ons|onze|jullie|deze functie|deze rol|deze vacature|dit bedrijf|het bedrijf|deze organisatie|de organisatie',
);
const PT_THEIRS = THEIRS(
  'nossa|nosso|nossas|nossos|nós|esta empresa|este cargo|esta vaga|esta posição|esta função|a empresa',
);
const IT_THEIRS = THEIRS(
  "nostra|nostro|nostre|nostri|noi|questa azienda|questa posizione|questo ruolo|questa offerta|l'azienda|la società",
);
const SV_THEIRS = THEIRS(
  'vår|vårt|våra|oss|vi|det här företaget|detta företag|den här rollen|denna roll|den här tjänsten|denna tjänst|företaget|bolaget|organisationen',
);
const NO_THEIRS = THEIRS(
  'vår|vårt|våre|oss|vi|dette firmaet|dette selskapet|denne bedriften|denne stillingen|denne rollen|firmaet|selskapet|bedriften|organisasjonen',
);
const DA_THEIRS = THEIRS(
  'vores|os|vi|dette firma|denne virksomhed|denne stilling|denne rolle|firmaet|virksomheden|organisationen',
);
/** A level's wordings, none of them where the employer follows. */
const keepOut = (theirs: string, wordings: readonly RegExp[]) =>
  wordings.map(({ source, flags }) => new RegExp(`${theirs}${source}`, flags));

/**
 * Their level with a skill: "Wie gut sind deine Englischkenntnisse?", "Quel est votre niveau
 * d'anglais ?". Tried only after the never-guessed table, as the English ones are (`kinds.ts`),
 * since a level can name a sensitive fact.
 */
const DE_LEVEL = keepOut(DE_THEIRS, [
  // A name joined with a hyphen too ("Excel-Kenntnisse"), as Swedish's and Norwegian's read it.
  word(String.raw`wie gut (sind|ist) (deine|ihre|dein|ihr) [\p{L}-]*kenntnisse`),
  word('wie gut (sprichst du|sprechen sie|kennst du|kennen sie|beherrschst du|beherrschen sie)'),
  word(
    String.raw`wie (schätzt du|schätzen sie|bewertest du|bewerten sie) (deine|ihre) [^?]*(kenntnisse|fähigkeiten|erfahrung|niveau)`,
  ),
  word(
    String.raw`(dein|ihr) (sprachniveau|kenntnisstand|erfahrungsniveau|niveau) (in|im|mit|bei) (?:${DE_SMALL} )*(?!${DE_SMALL}(?!${LETTER}))${DE_NOT_A_SKILL}\p{L}+`,
  ),
]);
const FR_LEVEL = keepOut(FR_THEIRS, [
  word(String.raw`(votre|ton) niveau (de |d'|en )${FR_NOT_A_SKILL}\p{L}+`),
  word(
    '(comment|à quel point|dans quelle mesure) (évaluez-vous|évalues-tu) (vos|tes) (compétences|connaissances)',
  ),
  word('(à quel point|dans quelle mesure) (maîtrisez-vous|maîtrises-tu)'),
]);
const ES_LEVEL = keepOut(ES_THEIRS, [
  word(
    String.raw`(tu|su) nivel (de|en) (?:${ES_SMALL} )*(?!${ES_SMALL}(?!${LETTER}))${ES_NOT_A_SKILL}\p{L}+`,
  ),
  word(
    'c[oó]mo (valoras|valora|eval[uú]as|eval[uú]a|calificar[ií]as|calificar[ií]a) (tus|sus) (conocimientos|habilidades|competencias)',
  ),
  word(
    '(qu[eé] tan bien|hasta qu[eé] punto|en qu[eé] medida) (dominas|domina|manejas|maneja|conoces|conoce|hablas|habla)',
  ),
]);
const NL_LEVEL = keepOut(NL_THEIRS, [
  word(
    String.raw`(je|jouw|uw) niveau (in|van|met) (?:${NL_SMALL} )*(?!${NL_SMALL}(?!${LETTER}))${NL_NOT_A_SKILL}\p{L}+`,
  ),
  word(
    'hoe (beoordeel|schat|beoordeelt) (je|jij|u) (je|jouw|uw|eigen) (kennis|vaardigheden|niveau)',
  ),
  word('hoe goed (spreek|beheers|ken|spreekt|beheerst|kent) (je|jij|u)'),
]);
const PT_LEVEL = keepOut(PT_THEIRS, [
  word(
    String.raw`(seu|teu) n[ií]vel (de|em) (?:${PT_SMALL} )*(?!${PT_SMALL}(?!${LETTER}))${PT_NOT_A_SKILL}\p{L}+`,
  ),
  word(
    'como (voc[eê] )?(avalia|avalias|classifica|classificas) (os |as )?(seus|suas|teus|tuas) (conhecimentos|compet[eê]ncias|habilidades)',
  ),
  word('(qu[aã]o bem|at[eé] que ponto) (voc[eê] )?(domina|dominas|fala|falas|conhece|conheces)'),
]);
const IT_LEVEL = keepOut(IT_THEIRS, [
  word(String.raw`(tuo|suo|vostro) livello (di |d'|in )${IT_NOT_A_SKILL}\p{L}+`),
  word('come (valuti|valuta|valutate) (le tue|le sue|le vostre) (conoscenze|competenze|capacità)'),
  word('quanto bene (parli|parla|conosci|conosce|padroneggi|padroneggia)'),
]);
const SV_LEVEL = keepOut(SV_THEIRS, [
  word(
    String.raw`((din|er) (kunskapsnivå|nivå|språknivå)|vilken (kunskapsnivå|nivå|språknivå) har (du|ni)) (i|på|inom) (?:${SV_SMALL} )*(?!${SV_SMALL}(?!${LETTER}))${SV_NOT_A_SKILL}\p{L}+`,
  ),
  word(String.raw`hur (goda|bra) är (dina|era) [\p{L}-]*kunskaper`),
  word(
    '(hur (bedömer|skattar|värderar) (du|ni)|hur skulle (du|ni) (bedöma|skatta|värdera)) (dina|era) (egna )?(kunskaper|färdigheter|kompetenser)',
  ),
  word(
    'hur (bra|väl|flytande) (talar|pratar|behärskar) (du|ni)|hur väl känner (du|ni) till|hur bekant är (du|ni) med',
  ),
]);
const NO_LEVEL = keepOut(NO_THEIRS, [
  word(
    String.raw`((ditt|deres) (kunnskapsnivå|nivå|språknivå)|(kunnskapsnivået|nivået|språknivået) (ditt|deres)|hvilket (kunnskapsnivå|nivå|språknivå) har (du|dere)) (i|på|innen) (?:${NO_SMALL} )*(?!${NO_SMALL}(?!${LETTER}))${NO_NOT_A_SKILL}\p{L}+`,
  ),
  word(
    String.raw`hvor (gode|bra) er ((dine|deres) [\p{L}-]*kunnskaper|[\p{L}-]*kunnskapene (dine|deres))`,
  ),
  word(
    '(hvordan (vurderer|rangerer) (du|dere)|hvordan (vil|ville) (du|dere) (vurdere|vurdert|rangere)) ((dine|deres) (egne )?(kunnskaper|ferdigheter)|(kunnskapene|ferdighetene) (dine|deres))',
  ),
  word(
    'hvor (godt|flytende) (snakker|behersker) (du|dere)|hvor godt kjenner (du|dere) til|hvor kjent er (du|dere) med',
  ),
]);
const DA_LEVEL = keepOut(DA_THEIRS, [
  word(
    String.raw`((dit|jeres) (kompetenceniveau|niveau|sprogniveau)|hvilket (kompetenceniveau|niveau|sprogniveau) har (du|i)) (i|på|inden for) (?:${DA_SMALL} )*(?!${DA_SMALL}(?!${LETTER}))${DA_NOT_A_SKILL}\p{L}+`,
  ),
  word(String.raw`hvor gode er (dine|jeres) [\p{L}-]*kundskaber`),
  word(
    '(hvordan (vurderer|bedømmer) (du|i)|hvordan (vil|ville) (du|i) (vurdere|bedømme)) (dine|jeres) (egne )?(kundskaber|færdigheder|kompetencer)',
  ),
  word(
    'hvor (godt|flydende) (taler|behersker) (du|i)|hvor godt kender (du|i) til|hvor (fortrolig|bekendt) er (du|i) med',
  ),
]);
/**
 * A story asked "have you ever had to …", with English's `HAVE_YOU_EVER`'s verbs, never a fact
 * they have ("Avez-vous déjà géré une équipe ?", "Vous est-il déjà arrivé d'être
 * licencié ?"). In Spanish "alguna vez" is "ever", as English needs it ("¿Has
 * gestionado alguna vez un equipo?" is a fact), in Portuguese "já" or "alguma vez" is, in Italian
 * "mai", in Swedish "någonsin" or "någon gång", in Norwegian "noen gang" or "noensinne", and in
 * Danish "nogensinde" or "nogen gang". German and Dutch put the verb at the end, so theirs is told
 * by how the question ends: "Hast du jemals einen Konflikt lösen müssen?" is a story, "Hast du
 * schon einmal ein Team geleitet?" a fact. Tried after the never-guessed table, as
 * English's is, since "Avez-vous déjà échoué à un test de dépistage de drogues ?" asks a
 * sensitive fact.
 */
const FR_HAVE_YOU_EVER = word(
  "(avez-vous|as-tu) déjà (dû|eu à|été confronté(e)?s?|fait face|échoué|commis une erreur|été en désaccord)|(vous|t') est-il déjà arrivé (de devoir|d'avoir à|d'être confronté(e)?s?|de faire face|d'échouer|de commettre une erreur|d'être en désaccord)",
);
const ES_HAVE_YOU_EVER = word(
  '(alguna vez (has|ha)|(has|ha) alguna vez) (tenido que|enfrentado|afrontado|lidiado con|fallado|cometido un error|estado en desacuerdo)|(has|ha) tenido alguna vez que|alguna vez (te|se) (has|ha) (enfrentado|encontrado)|(te|se) (has|ha) (enfrentado|encontrado) alguna vez',
);
const DE_HAVE_YOU_EVER = word(
  String.raw`(hast du|haben sie|bist du|sind sie) (jemals|je|schon (ein)?mal)[^?.]* (\p{L}+ müssen|gescheitert|(einen )?fehler (gemacht|begangen)|anderer meinung|konfrontiert|zu tun gehabt|in (einen|einem) konflikt)|(musstest du|mussten sie) (jemals|je|schon (ein)?mal)`,
);
const NL_HAVE_YOU_EVER = word(
  String.raw`(heb je|heb jij|heeft u|ben je|ben jij|bent u)( het)? ooit[^?.]* (moeten \p{L}+|\p{L}+ moeten|geconfronteerd|te maken gehad|gefaald|(een )?fout(en)? gemaakt|oneens|in (een )?conflict)`,
);
const PT_HAVE_YOU_EVER = word(
  '(j[aá]( alguma vez)?|alguma vez) (voc[eê] )?(teve (de|que)|tiveste (de|que)|enfrentou|enfrentaste|lidou com|lidaste com|falhou|falhaste|cometeu um erro|cometeste um erro|discordou|discordaste|esteve em (um )?conflito|estiveste em (um )?conflito)',
);
const IT_HAVE_YOU_EVER = word(
  '(hai|ha) mai (dovuto|affrontato|avuto a che fare con|fallito|commesso un errore|sbagliato)|(sei|è) mai stat[oa] in (disaccordo|conflitto)|(ti|le) è mai capitato di (dover|affrontare|avere a che fare con|fallire|commettere un errore|sbagliare|essere in (disaccordo|conflitto))',
);
const SV_HAVE_YOU_EVER = word(
  '(har (du|ni) (någonsin|någon gång)|har det (någonsin|någon gång) hänt att (du|ni)( har)?) (behövt|tvingats|varit tvungen|varit tvungna|ställts inför|stått inför|konfronterats med|haft att göra med|misslyckats|gjort (ett )?(misstag|fel)|varit (oenig|oense|av (en )?annan åsikt)|(varit|hamnat) i (en )?(konflikt|svår situation))',
);
const NO_HAVE_YOU_EVER = word(
  '(har (du|dere) (noen gang|noensinne)|har det (noen gang|noensinne) (hendt|skjedd) at (du|dere)( har)?) (måttet|vært nødt til|stått overfor|blitt konfrontert med|mislyktes|feilet|gjort (en )?feil|vært uenig|(vært|havnet) i (en )?(konflikt|vanskelig situasjon))',
);
const DA_HAVE_YOU_EVER = word(
  '(har (du|i) (nogensinde|nogen sinde|nogen gang)|er det (nogensinde|nogen gang) sket,? at (du|i)( har)?) (måttet|skullet|været nødt til|stået over for|været konfronteret med|fejlet|begået en fejl|lavet en fejl|været uenig|(været|havnet) i (en )?(konflikt|svær situation))',
);
/** The wordings tried after the never-guessed table, as `kinds.ts`'s `AFTER_THE_TABLE`. */
export const AFTER_THE_TABLE_ELSEWHERE: readonly RegExp[] = [
  ...DE_LEVEL,
  ...FR_LEVEL,
  ...ES_LEVEL,
  ...NL_LEVEL,
  ...PT_LEVEL,
  ...IT_LEVEL,
  ...SV_LEVEL,
  ...NO_LEVEL,
  ...DA_LEVEL,
  DE_HAVE_YOU_EVER,
  FR_HAVE_YOU_EVER,
  ES_HAVE_YOU_EVER,
  NL_HAVE_YOU_EVER,
  PT_HAVE_YOU_EVER,
  IT_HAVE_YOU_EVER,
  SV_HAVE_YOU_EVER,
  NO_HAVE_YOU_EVER,
  DA_HAVE_YOU_EVER,
];

const GERMAN: readonly Asked[] = [
  [
    'a-time-when',
    [
      word(
        '(erzähl|erzähle|erzählen sie|beschreib|beschreibe|beschreiben sie|schildere|schildern sie)( uns| mir)?( von| über)? (ein|eine|einer|einem|einen) (situation|moment|gelegenheit|projekt|fall)',
      ),
      word('(eine|einer) (situation|gelegenheit), (in der|bei der|als)'),
      word('(nenne|nenn|nennen sie|gib|geben sie)( uns| mir)? (ein|einen) (konkretes )?beispiel'),
      word('worauf (bist du|sind sie)[^?.]* stolz'),
      word('größte[nr]? (berufliche[nr]? )?(erfolg|erfolge)'),
      word('was war (die|deine|ihre) (größte|schwierigste) herausforderung'),
      DE_HAVE_YOU_EVER,
    ],
  ],
  [
    'skill-check',
    [
      word(
        'wie würde(st|n) (du|sie) [^?]* (entwerfen|bauen|implementieren|umsetzen|lösen|testen|skalieren|modellieren)',
      ),
      word('(was ist|worin liegt|worin besteht) der unterschied zwischen'),
      part('programmieraufgabe|technische (aufgabe|übung|challenge)'),
      ...DE_LEVEL,
    ],
  ],
  [
    'why',
    [
      word(
        'warum (möchtest du|willst du|möchten sie|wollen sie|bewirbst du dich|bewerben sie sich|interessierst du dich|interessieren sie sich)',
      ),
      word('was (reizt|motiviert|begeistert|interessiert|fasziniert) (dich|sie) (an|bei|daran)'),
      word(
        'warum (gerade )?(wir|uns|diese stelle|diese position|diese rolle|unser unternehmen|unsere firma)',
      ),
      word('(deine|ihre) motivation'),
    ],
  ],
  [
    'how-you-work',
    [
      word('wie (gehst du|gehen sie) (mit|an|bei|vor)'),
      word(
        'wie (priorisierst|organisierst|strukturierst|arbeitest|kommunizierst|planst) du|wie (priorisieren|organisieren|strukturieren|arbeiten|kommunizieren|planen) sie',
      ),
      word('arbeitsstil|arbeitsweise|führungsstil|kommunikationsstil|herangehensweise'),
      word('in den ersten (30|60|90|100) tagen'),
      word(
        '(ideale[nrs]?|perfekte[nrs]?) (team|arbeitsumfeld|arbeitsumgebung|vorgesetzte[nr]?|führungskraft|arbeitstag)',
      ),
    ],
  ],
  [
    'opinion',
    [
      word('was (hältst du|halten sie) von'),
      word('was (denkst du|denken sie|meinst du|meinen sie) (über|zu|dazu)'),
      word('(deine|ihre) (meinung|sicht) (zu|über|auf)'),
      word('was würde(st|n) (du|sie) (an|bei) [^?]* (ändern|verbessern)'),
      word('wenn (du|sie) [^?]* (ändern|verbessern) (könntest|könnten)'),
      part('lieblings(produkt|app|tool|buch|unternehmen|website|webseite)'),
    ],
  ],
  [
    'about-you',
    [
      word(
        '(erzähl|erzähle|erzählen sie)( uns| mir)? (etwas |ein bisschen |ein wenig |mehr )?(über|von) (dich|dir|sich|ihnen)',
      ),
      word('(stell|stelle) dich( kurz)? vor|stellen sie sich( kurz)? vor'),
      word('(deine|ihre) (größten )?(stärken|hobbys)'),
      word('(gibt es|möchtest du|möchten sie)( uns)? (sonst )?noch etwas'),
      word('(zusätzliche|weitere) (informationen|angaben|anmerkungen)'),
      word(
        'was (zeichnet dich|zeichnet sie) aus|was macht (dich|sie) zu[mr]? (idealen|richtigen|perfekten|passenden|geeigneten)',
      ),
    ],
  ],
  [
    'factual',
    [
      word('wie viele jahre'),
      word('jahre(n)? (an )?(berufs)?erfahrung'),
      // "Sprechen Sie über …" is "talk about …", so it asks no fact.
      opens(
        '(hast|haben|bist|sind|wirst|werden|sprichst|verfügst|verfügen|besitzt|besitzen|darfst|dürfen|wohnst|wohnen|arbeitest|arbeiten) (du|sie)|sprechen sie(?! über)',
      ),
      word('welche sprachen (sprichst du|sprechen sie)'),
      word(
        'wo (wohnst du|wohnen sie|lebst du|leben sie|bist du ansässig|sind sie ansässig)|(dein|ihr) wohnort',
      ),
      word('welche[nrs]? der folgenden|welche[nrs]? (standort|büro)'),
      opens(
        '(aktuelle[rs]?|derzeitige[rs]?|jetzige[rs]?) (arbeitgeber|unternehmen|position|jobtitel|titel|rolle|firma)',
      ),
      word('notendurchschnitt|abschlussnote|abschlussdatum|abschlussjahr'),
    ],
  ],
];

const FRENCH: readonly Asked[] = [
  [
    'a-time-when',
    [
      word(
        "(parlez|parle|racontez|raconte|décrivez|décris|partagez|partage)(-nous| nous)? (d'une|d'un|une|un) (situation|fois|moment|occasion|projet)",
      ),
      word('une (situation|fois|occasion) (où|dans laquelle|lors de laquelle)'),
      word('(donnez|donne)(-nous|-moi)? un exemple'),
      word('le plus fier|la plus fière|plus grande (réussite|fierté)'),
      word('plus (grand|difficile) (défi|problème) (que vous|que tu)'),
      FR_HAVE_YOU_EVER,
    ],
  ],
  [
    'skill-check',
    [
      word(
        'comment (concevriez|construiriez|implémenteriez|résoudriez|testeriez|modéliseriez)-vous|comment (concevrais|construirais|implémenterais|résoudrais|testerais)-tu',
      ),
      word('quelle est la différence entre'),
      word('(exercice|test|défi) technique'),
      ...FR_LEVEL,
    ],
  ],
  [
    'why',
    [
      word(
        'pourquoi (souhaitez|voulez|désirez|aimeriez|postulez|candidatez)-vous|pourquoi (souhaites|veux|désires|aimerais|postules|candidates)-tu',
      ),
      word('pourquoi (avez-vous|as-tu) (postulé|choisi|candidaté)'),
      word("qu'est-ce qui (vous |te |t')(attire|motive|intéresse|donne envie)"),
      // What they like is a why only with the job after it, as English has no "like".
      word(
        "qu'est-ce qui (vous |te )plaît (dans (ce|cette|notre|le|la|l') ?(poste|entreprise|offre|rôle|équipe|mission)|chez nous)",
      ),
      word('pourquoi (notre|cette|ce) (entreprise|société|poste|offre|équipe|rôle|mission)'),
      word('(vos|tes) motivations?|(votre|ta) motivation'),
    ],
  ],
  [
    'how-you-work',
    [
      word(
        'comment (gérez|abordez|organisez|priorisez|travaillez|communiquez|planifiez)-vous|comment (gères|abordes|organises|priorises|travailles|communiques|planifies)-tu',
      ),
      word(
        '(votre|ton) (style|méthode|façon|manière) de (travail|travailler|management|manager|gestion|communiquer|communication|diriger|leadership)|(votre|ton) approche',
      ),
      word('(30|60|90|trente|soixante|quatre-vingt-dix) premiers jours'),
      word('(équipe|environnement de travail|manager|journée) idéal(e)?'),
    ],
  ],
  [
    'opinion',
    [
      // "d'" takes the word joined to it ("d'une"), as a match can't end with a letter after it.
      word(
        String.raw`(que|qu'est-ce que) (pensez-vous|vous pensez|penses-tu|tu penses) (de|du|des|d'\p{L}+)|qu'en (pensez-vous|penses-tu)`,
      ),
      word('(votre|ton) (avis|opinion|point de vue) sur'),
      word(
        "que (changeriez|amélioreriez|ajouteriez)-vous|que (changerais|améliorerais)-tu|qu'est-ce que (vous changeriez|vous amélioreriez|tu changerais|tu améliorerais)",
      ),
      word('si (vous pouviez|tu pouvais) (changer|améliorer|ajouter|créer)'),
      word('(produit|application|outil|entreprise|livre|site) préféré(e)?'),
    ],
  ],
  [
    'about-you',
    [
      word('(parlez|parle)(-nous| nous) (un peu )?de (vous|toi)'),
      word('présentez-vous|présente-toi'),
      word(
        "(vos|tes) (principales )?(qualités|points forts|forces|loisirs|passions|centres d'intérêt)",
      ),
      word("(autre chose|quelque chose d'autre) (à|que)"),
      word('informations? (complémentaires?|supplémentaires?|additionnelles?)'),
      word(
        "qu'est-ce qui (fait de vous|fait de toi|vous rend|te rend|vous distingue|te distingue)",
      ),
    ],
  ],
  [
    'factual',
    [
      word("combien d'années"),
      word("(années|ans) d'expérience"),
      opens(
        '(avez|êtes|parlez|possédez|disposez|serez|seriez|travaillez|maîtrisez|résidez|habitez)-vous|(as|es|parles|possèdes|disposes|seras|serais|travailles|maîtrises|habites)-tu',
      ),
      word('quelles? langues? (parlez-vous|parles-tu)'),
      word(
        'où (habitez|résidez|êtes|travaillez)-vous|où (habites|résides|es)-tu|(votre|ta) (ville|lieu) de résidence',
      ),
      word('(lequel|laquelle|lesquels|lesquelles) (des|de ces)|parmi les (suivants|suivantes)'),
      opens('(employeur|entreprise|poste|intitulé de poste|fonction) actuel(le)?'),
      word("moyenne générale|date d'obtention|année d'obtention"),
    ],
  ],
];

const SPANISH: readonly Asked[] = [
  [
    'a-time-when',
    [
      word(
        '(cu[eé]ntanos|cu[eé]ntame|cu[eé]ntenos|cuenta|habla|describe|describa|descr[ií]benos|h[aá]blanos|h[aá]blenos|comparte|comparta) (sobre |acerca de )?(una|un) (situaci[oó]n|vez|momento|ocasi[oó]n|proyecto)',
      ),
      word('una (situaci[oó]n|vez|ocasi[oó]n) (en (la )?que|cuando|donde)'),
      word('(danos|dame|denos|ponnos|pon) un ejemplo'),
      word(
        '(de )?qu[eé] (est[aá]s|est[aá]) (m[aá]s )?orgullos[oa]|(mayor|m[aá]s grande) (logro|[eé]xito)',
      ),
      word('(mayor|m[aá]s dif[ií]cil) (reto|desaf[ií]o|problema) (que )?(has|hayas|ha|haya)'),
      ES_HAVE_YOU_EVER,
    ],
  ],
  [
    'skill-check',
    [
      word(
        'c[oó]mo (diseñar[ií]as|construir[ií]as|implementar[ií]as|resolver[ií]as|probar[ií]as|modelar[ií]as|diseñar[ií]a|construir[ií]a|implementar[ií]a|resolver[ií]a)',
      ),
      word('(cu[aá]l|qu[eé]) es la diferencia entre'),
      word('(ejercicio|prueba|reto|desaf[ií]o) t[eé]cnic[oa]'),
      ...ES_LEVEL,
    ],
  ],
  [
    'why',
    [
      word(
        'por qu[eé] (quieres|deseas|te gustar[ií]a|te interesa|postulas|aplicas|quiere|desea|le gustar[ií]a|le interesa|postula|aplica)',
      ),
      word('por qu[eé] (has|ha) (postulado|aplicado|elegido)'),
      word('qu[eé] (te|le) (atrae|motiva|interesa|llama la atenci[oó]n)'),
      // What they like is a why only with the job after it, as English has no "like".
      word(
        'qu[eé] (te|le) gusta (de (este|esta|nuestr[oa])|del|de la) (puesto|empresa|compañ[ií]a|oferta|rol|equipo)',
      ),
      word(
        'por qu[eé] (nuestra|esta|este) (empresa|compañ[ií]a|puesto|posici[oó]n|oferta|equipo|rol)|por qu[eé] nosotros',
      ),
      word('(tu|su|tus|sus) motivaci([oó]n|ones)'),
      // As "Why do you think you are a good fit?" is.
      word(
        'por qu[eé] (crees|cree) que (eres|ser[ií]as|es|ser[ií]a) (un|una) (buen|buena|gran) (fit|candidat[oa]|opci[oó]n|encaje)',
      ),
    ],
  ],
  [
    'how-you-work',
    [
      word(
        'c[oó]mo (gestionas|manejas|abordas|organizas|priorizas|trabajas|comunicas|planificas|gestiona|maneja|aborda|organiza|prioriza|trabaja)',
      ),
      word(
        '(tu|su) (estilo|m[eé]todo|forma|manera) de (trabajo|trabajar|liderazgo|liderar|gesti[oó]n|gestionar|comunicaci[oó]n|comunicar)|(tu|su) enfoque',
      ),
      word(
        'primeros (30|60|90|treinta|sesenta|noventa) d[ií]as|(30|60|90|treinta|sesenta|noventa) primeros d[ií]as',
      ),
      word('(equipo|entorno de trabajo|jefe|manager|d[ií]a) ideal'),
    ],
  ],
  [
    'opinion',
    [
      word('qu[eé] (opinas|piensas|opina|piensa) (de|del|sobre|acerca)'),
      word('(tu|su) (opini[oó]n|punto de vista|visi[oó]n) (sobre|de|del|acerca)'),
      word('qu[eé] (cambiar[ií]as|mejorar[ií]as|añadir[ií]as|cambiar[ií]a|mejorar[ií]a)'),
      word('si (pudieras|pudiera) (cambiar|mejorar|añadir|crear)'),
      word('(producto|aplicaci[oó]n|app|herramienta|empresa|libro|sitio web) favorit[oa]'),
    ],
  ],
  [
    'about-you',
    [
      word(
        '(h[aá]blanos|cu[eé]ntanos|h[aá]blenos|cu[eé]ntenos|h[aá]blame|cu[eé]ntame|habla|cuenta) (un poco )?(sobre|de|acerca de) (ti|usted)',
      ),
      word('pres[eé]ntate|pres[eé]ntese|descr[ií]bete|descr[ií]base'),
      word(
        '(tus|sus) (principales )?(fortalezas|cualidades|puntos fuertes|aficiones|pasatiempos|pasiones|hobbies)',
      ),
      word('(algo|alguna cosa) m[aá]s (que|qu[eé])'),
      word('informaci[oó]n (adicional|complementaria)'),
      word('qu[eé] (te|le) (distingue|diferencia|hace [uú]nic[oa])'),
    ],
  ],
  [
    'factual',
    [
      word('cu[aá]ntos años'),
      word('años de experiencia'),
      // "Cuenta" and "habla" are also "tell" and "talk", so they ask a fact only after a "¿".
      opens(
        '¿(cuenta|habla)|¿?(tienes|eres|est[aá]s|hablas|cuentas|posees|dispones|has|tiene|es|est[aá]|posee|dispone|ha)',
      ),
      word('qu[eé] idiomas (hablas|habla)'),
      word('d[oó]nde (vives|resides|vive|reside)|(tu|su) (ciudad|lugar) de residencia'),
      word('cu[aá]l(es)? de (estas|estos|las siguientes|los siguientes)'),
      opens('¿?(empleador|empresa|puesto|cargo) actual'),
      word('fecha de (graduaci[oó]n|titulaci[oó]n|obtenci[oó]n)|nota media'),
    ],
  ],
];

const DUTCH: readonly Asked[] = [
  [
    'a-time-when',
    [
      word(
        '(vertel|beschrijf|deel)( ons| me| mij)?( eens)?( over)? (een|één) (situatie|moment|keer|project)',
      ),
      word('een (situatie|moment|keer) (waarin|waarop|dat|toen)'),
      word('(geef|noem)( ons| me| mij)? (een|één) voorbeeld'),
      word('waar (ben je|bent u) (het )?(meest )?trots|(grootste|mooiste) (prestatie|succes)'),
      word('(grootste|moeilijkste) (uitdaging|probleem) (die|dat|waar) (je|u)'),
      NL_HAVE_YOU_EVER,
    ],
  ],
  [
    'skill-check',
    [
      word(
        String.raw`hoe zou (je|jij|u)( \p{L}+){0,6} (ontwerpen|bouwen|implementeren|oplossen|testen|debuggen|schalen|opschalen|schatten|inschatten|modelleren)`,
      ),
      word('wat is het verschil tussen'),
      word('(technische|praktische) (opdracht|test|case|uitdaging)|programmeeropdracht'),
      ...NL_LEVEL,
    ],
  ],
  [
    'why',
    [
      word('waarom (wil|wilt|zou|solliciteer|solliciteert) (je|jij|u)'),
      word('waarom (heb je|heeft u) (gesolliciteerd|gekozen)'),
      word('wat (spreekt|trekt|motiveert|interesseert) (je|jou|u)'),
      word('waarom (dit bedrijf|deze functie|deze rol|deze vacature|wij|ons)'),
      word('(je|jouw|uw) motivatie'),
    ],
  ],
  [
    'how-you-work',
    [
      word(
        'hoe (ga|pak|organiseer|plan|prioriteer|communiceer|werk|houd) (je|jij)|hoe (gaat|pakt|organiseert|plant|prioriteert|communiceert|werkt|houdt) u',
      ),
      word(String.raw`hoe zou (je|jij|u)( \p{L}+){0,6} aanpakken`),
      word(
        '(je|jouw|uw) (werkstijl|manier van werken|aanpak|leiderschapsstijl|communicatiestijl|managementstijl)',
      ),
      word('eerste (30|60|90|dertig|zestig|negentig) dagen'),
      word('(ideale|ideaal) (team|werkomgeving|manager|leidinggevende|werkdag)'),
    ],
  ],
  [
    'opinion',
    [
      word('wat (vind|denk) (je|jij) (van|over)|wat (vindt|denkt) u (van|over)'),
      word('(je|jouw|uw) (mening|visie|kijk|standpunt) (op|over)'),
      word('wat zou (je|jij|u) (veranderen|verbeteren|toevoegen)'),
      word('als (je|jij|u) (iets|één ding|een ding) (kon|kunt|mocht|mag) (veranderen|verbeteren)'),
      word('favoriete (product|app|applicatie|tool|bedrijf|boek|website)'),
    ],
  ],
  [
    'about-you',
    [
      word('vertel( ons| me| mij)?( iets| wat| een beetje)? over (jezelf|uzelf)'),
      // Never "stel je voor dat …", which is "imagine that …".
      word('stel (jezelf|uzelf) (kort )?voor|(introduceer|beschrijf) (jezelf|uzelf)'),
      word("(je|jouw|uw) (sterke punten|kwaliteiten|hobby['’]?s|passies|interesses)"),
      word('nog iets (anders )?(dat|wat|om)'),
      word('(aanvullende|extra|overige) informatie'),
      word(
        'wat onderscheidt (je|jou|u)|wat maakt (je|jou|u) (uniek|anders|geschikt|(een|de) (goede|geschikte|juiste|sterke) kandidaat)',
      ),
    ],
  ],
  [
    'factual',
    [
      word('hoeveel jaar'),
      word('(jaar|jaren) (aan )?(werk)?ervaring'),
      // Never "kun je", "wil je" or "zou je …", which is how anything is asked politely, nor
      // "Spreekt u over …", which is "talk about …".
      opens(
        '(heb|ben|spreek|woon|beschik|bezit|werk) (je|jij)|(heeft|bent|woont|beschikt|bezit|werkt) u|spreekt u(?! over)',
      ),
      word('welke talen (spreek je|spreekt u)'),
      word('waar (woon je|woont u)|(je|jouw|uw) woonplaats'),
      word('welke van (deze|de volgende)|(een|één) van de volgende'),
      opens('(huidige|laatste) (werkgever|functie|functietitel|bedrijf)'),
      word('gemiddeld cijfer|afstudeerdatum|afstudeerjaar'),
    ],
  ],
];

const PORTUGUESE: readonly Asked[] = [
  [
    'a-time-when',
    [
      word(
        '(conte|conta|descreva|descreve|fale|fala|partilhe|partilha|compartilhe)(-nos|-me)?( sobre| de| acerca de)? (uma|um) (situa[çc][ãa]o|vez|momento|ocasi[ãa]o|proje(c)?to)',
      ),
      word('(uma|um) (situa[çc][ãa]o|vez|momento|ocasi[ãa]o) (em que|quando|onde|na qual|no qual)'),
      word('(d[eê]|d[aá])(-nos|-me)? um exemplo'),
      word(
        '(do que|de que) (voc[eê] )?(mais )?se orgulha|(do que|de que) (voc[eê] )?(est[aá]|est[aá]s) (mais )?orgulhos[oa]|maior (conquista|realiza[çc][ãa]o|sucesso)',
      ),
      word(
        '(maior|mais dif[ií]cil) (desafio|problema) (que )?(voc[eê] )?(j[aá] )?(enfrentou|enfrentaste|superou|superaste|resolveu|resolveste)',
      ),
      PT_HAVE_YOU_EVER,
    ],
  ],
  [
    'skill-check',
    [
      word(
        'como (voc[eê] )?(projetaria|projectaria|desenharia|construiria|implementaria|resolveria|testaria|depuraria|escalaria|estimaria|modelaria|projetarias|desenharias|construirias|implementarias|resolverias|testarias)',
      ),
      word('qual (é |e )?a diferen[çc]a entre'),
      word('(exerc[ií]cio|teste|desafio|prova) t[eé]cnic[oa]'),
      ...PT_LEVEL,
    ],
  ],
  [
    'why',
    [
      word(
        '(por qu[eê]|porqu[eê])( [eé] que)? (voc[eê] )?(quer|queres|deseja|desejas|gostaria|gostarias|se candidata|te candidatas|se candidatou|te candidataste|escolheu|escolheste)',
      ),
      word('o que (mais )?(te|o|a|lhe) (atrai|motiva|interessa|chama a aten[çc][ãa]o)'),
      // What they like is a why only with the job after it, as English has no "like".
      word(
        'o que (voc[eê] )?(mais )?gostas? (n|d)(esta|este|a nossa|o nosso) (vaga|empresa|cargo|fun[çc][ãa]o|equipa|equipe)',
      ),
      word(
        '(por qu[eê]|porqu[eê]) ((esta|este|a nossa|o nosso) (empresa|vaga|cargo|fun[çc][ãa]o|posi[çc][ãa]o|equipa|equipe)|n[oó]s)',
      ),
      word('(sua|tua) motiva[çc][ãa]o|(suas|tuas) motiva[çc][õo]es'),
      // As "Why do you think you are a good fit?" is.
      word(
        '(por qu[eê]|porqu[eê]) (voc[eê] )?(acha|achas|acredita|acreditas) que (seria|serias|[eé]|[eé]s) (um|uma) (bom|boa|[oó]tim[oa]|excelente) (candidat[oa]|op[çc][ãa]o|escolha)',
      ),
    ],
  ],
  [
    'how-you-work',
    [
      word(
        'como (voc[eê] )?(lida|lidas|gere|geres|gerencia|gerencias|aborda|abordas|abordaria|abordarias|organiza|organizas|prioriza|priorizas|trabalha|trabalhas|comunica|comunicas|planeja|planeia|planeias)',
      ),
      word(
        '(seu|teu|sua|tua) (estilo|m[eé]todo|forma|maneira) de (trabalho|trabalhar|lideran[çc]a|liderar|gest[ãa]o|gerir|comunica[çc][ãa]o|comunicar)|(sua|tua) abordagem',
      ),
      word(
        'primeiros (30|60|90|trinta|sessenta|noventa) dias|(30|60|90|trinta|sessenta|noventa) primeiros dias',
      ),
      word(
        '(equipa|equipe|ambiente de trabalho|chefe|gestor|gerente|l[ií]der|dia de trabalho) ideal',
      ),
    ],
  ],
  [
    'opinion',
    [
      word('o que (voc[eê] )?(acha|achas|pensa|pensas) (de|do|da|dos|das|sobre|acerca)'),
      word(
        '(sua|tua) (opini[ãa]o|vis[ãa]o|perspe(c)?tiva) (sobre|de|do|da|acerca)|(seu|teu) ponto de vista (sobre|de|do|da|acerca)',
      ),
      word(
        'o que (voc[eê] )?(mudaria|mudarias|melhoraria|melhorarias|acrescentaria|acrescentarias)',
      ),
      word('se (voc[eê] )?(pudesse|pudesses) (mudar|melhorar|acrescentar|criar)'),
      word(
        '(produto|aplica[çc][ãa]o|app|ferramenta|empresa|livro|site) (favorit[oa]|preferid[oa])',
      ),
    ],
  ],
  [
    'about-you',
    [
      word('(fale|fala|conte|conta)(-nos|-me)?( um pouco)? (sobre|de) (voc[eê]|si|ti)'),
      word('apresente-se|apresenta-te|descreva-se|descreve-te'),
      word(
        '(seus|teus|suas|tuas) (principais )?(pontos fortes|qualidades|hobbies|passatempos|paix[õo]es|interesses)',
      ),
      word('(mais alguma coisa|algo mais) (que|a acrescentar|a dizer)'),
      word(
        'informa[çc][ãa]o (adicional|complementar)|informa[çc][õo]es (adicionais|complementares)',
      ),
      word(
        'o que (te|o|a|lhe) (distingue|diferencia|torna [uú]nic[oa])|o que (distingue|diferencia|torna [uú]nic[oa]) voc[eê]',
      ),
    ],
  ],
  [
    'factual',
    [
      word('quantos anos'),
      word('anos de experi[eê]ncia'),
      // Never "pode", "poderia", "consegue" or "gostaria", which is how anything is asked politely,
      // nor "fala" with no "você", which is also "talk". A bare "é"
      // asks about anything ("É importante para si …?"), so it's read only after "você".
      opens(
        '(voc[eê] )?(tem|tens|possui|possuis|[eé]s|est[aá]|est[aá]s|mora|moras|reside|resides|disp[oõ]e|disp[õo]es|trabalha|trabalhas|j[aá] (trabalhou|trabalhaste|usou|usaste|utilizou|utilizaste))|voc[eê] ([eé]|fala)',
      ),
      word('(que|quais) (idiomas|l[ií]nguas) (voc[eê] )?(fala|falas)'),
      word(
        'onde (voc[eê] )?(mora|moras|vive|vives|reside|resides)|(sua|tua) (cidade|local) de resid[eê]ncia',
      ),
      word('(qual|quais) (destas|destes|das seguintes|dos seguintes)'),
      opens('(empregador|empresa|cargo|fun[çc][ãa]o) a(c)?tual'),
      word('data de (conclus[ãa]o|forma[çc][ãa]o|gradua[çc][ãa]o)|m[eé]dia (final|de curso)'),
    ],
  ],
];

const ITALIAN: readonly Asked[] = [
  [
    'a-time-when',
    [
      word(
        "(raccontaci|raccontami|racconta|ci racconti|mi racconti|descrivi|descriva|descrivici|parlaci|parlami|ci parli|mi parli)( di| su)? (una |un |un')(situazione|volta|momento|occasione|progetto|esperienza)",
      ),
      word("(una |un')(situazione|volta|occasione) in cui|un momento in cui"),
      word('(fai|fammi|facci|faccia|mi faccia|ci faccia|dacci|dammi|ci dia|mi dia) un esempio'),
      word(
        'di (che )?cosa (sei|è) (più )?orgoglios[oa]|(il tuo|il suo) (più grande|maggiore) (successo|risultato)',
      ),
      word('(la|il) (sfida|problema|difficoltà) (più grande|più difficile|maggiore) che (hai|ha)'),
      IT_HAVE_YOU_EVER,
    ],
  ],
  [
    'skill-check',
    [
      word(
        'come (progetteresti|progetterebbe|costruiresti|costruirebbe|implementeresti|implementerebbe|risolveresti|risolverebbe|testeresti|testerebbe|modelleresti|modellerebbe|scaleresti|stimeresti)',
      ),
      word("(qual è|qual'è|quale è) la differenza tra|che differenza c'è tra"),
      word('(esercizio|test|prova|compito) tecnic[oa]'),
      ...IT_LEVEL,
    ],
  ],
  [
    'why',
    [
      word(
        'perch[eé] (vuoi|vorresti|desideri|ti interessa|ti candidi|hai scelto|vuole|vorrebbe|desidera|le interessa|si candida|ha scelto)',
      ),
      word('(che )?cosa (ti|la|le) (attira|motiva|interessa)'),
      // What they like is a why only with the job after it, as English has no "like".
      word(
        "(che )?cosa (ti|le) piace (di |del |della |dell')(questa |questo |nostra |nostro )?(azienda|posizione|ruolo|offerta|team|squadra)",
      ),
      word(
        '(perch[eé]) (questa|questo|la nostra|il nostro) (azienda|società|posizione|ruolo|offerta|team|squadra)|perch[eé] noi',
      ),
      word('(la tua|la sua) motivazione|(le tue|le sue) motivazioni'),
      // As "Why do you think you are a good fit?" is.
      word(
        'perch[eé] (pensi|credi|ritieni|pensa|crede|ritiene) di essere (il|la|un|una) (candidat[oa]|persona) (giust[oa]|ideale|adatt[oa])',
      ),
    ],
  ],
  [
    'how-you-work',
    [
      word(
        'come (gestisci|affronti|affronteresti|organizzi|lavori|comunichi|pianifichi|gestisce|affronta|affronterebbe|organizza|lavora|comunica|pianifica)',
      ),
      word(
        '(il tuo|il suo) (stile|metodo|modo) di (lavoro|lavorare|leadership|gestione|comunicazione|comunicare)|(il tuo|il suo) approccio',
      ),
      word('primi (30|60|90|trenta|sessanta|novanta) giorni'),
      word(
        '(team|squadra|ambiente di lavoro|responsabile|capo|manager|giornata lavorativa) ideale',
      ),
    ],
  ],
  [
    'opinion',
    [
      // A bare "di" only after "ne": "Cosa pensi di fare …?" asks what they plan to do. "dell'"
      // takes the word joined to it, as French's "d'" does.
      word(
        String.raw`((che )?cosa|che) (ne (pensi|pensa) di|(ne )?(pensi|pensa) (del|della|dello|dei|delle|degli|dell'\p{L}+|su|sul|sulla|riguardo))`,
      ),
      word(
        '(la tua|la sua) (opinione|visione|prospettiva) (su|sul|sulla|di|del|della)|(il tuo|il suo) (punto di vista|parere) (su|sul|sulla|di|del|della)',
      ),
      word('(che )?cosa (cambieresti|miglioreresti|aggiungeresti|cambierebbe|migliorerebbe)'),
      word('se (potessi|potesse) (cambiare|migliorare|aggiungere|creare)'),
      word('(prodotto|app|applicazione|strumento|azienda|libro|sito) preferit[oa]'),
    ],
  ],
  [
    'about-you',
    [
      word(
        "(parlaci|parlami|raccontaci|raccontami|ci parli|mi parli|ci racconti|mi racconti|parla|racconta)( un po')? di (te|sé|lei|te stess[oa])",
      ),
      word('presentati|si presenti|descriviti|si descriva'),
      word(
        '(i tuoi|i suoi) (principali )?(punti di forza|hobby|interessi)|(le tue|le sue) (qualità|passioni)',
      ),
      word("(qualcos'altro|qualcosa d'altro|c'è altro) (che|da aggiungere)"),
      word('informazioni (aggiuntive|supplementari)'),
      word('(che )?cosa (ti|la) (distingue|rende unic[oa])'),
    ],
  ],
  [
    'factual',
    [
      word('quanti anni'),
      word('anni di esperienza'),
      // Never "puoi", "può", "potresti" or "vorresti", which is how anything is asked politely, nor
      // "parla" or "racconta", which are also "talk" and "tell",
      // nor a bare "è", as "È importante per te …?" asks about anything.
      opens('(hai|ha|sei|possiedi|possiede|parli|vivi|abiti|abita|disponi|dispone|lavori)'),
      word('(quali|che) lingue (parli|parla|conosci|conosce)'),
      word(
        'dove (vivi|abiti|vive|abita|risiedi|risiede)|(la tua|la sua) (città|luogo) di residenza',
      ),
      word('(quale|quali) (di questi|di queste|dei seguenti|delle seguenti|tra questi|tra queste)'),
      opens('(datore di lavoro|azienda|ruolo|posizione|qualifica) attuale'),
      word('data di (laurea|diploma|conseguimento)|voto di laurea|media dei voti'),
    ],
  ],
];

const SWEDISH: readonly Asked[] = [
  [
    'a-time-when',
    [
      word(
        '(berätta|beskriva?)( för (oss|mig))?( om)? (en|ett) (situation|tillfälle|gång|händelse|projekt)',
      ),
      word('(en|ett) (situation|tillfälle|gång) (där|när|då)'),
      // "An example", as every other language asks it: with no "ett", "Ge exempel på …" can ask
      // for anything.
      word('ge( oss| mig)? ett (konkret )?exempel'),
      word('vad är (du|ni) (mest )?stolta? över|(din|er) (största|främsta) (prestation|framgång)'),
      word(
        String.raw`(vad|vilken|vilket) (är|var) (den|det) (största|svåraste|tuffaste) \p{L}+ (som )?(du|ni) (har|hade|mött|mötte|ställts|ställdes|stått|stod|övervunnit|löst|löste)`,
      ),
      SV_HAVE_YOU_EVER,
    ],
  ],
  [
    'skill-check',
    [
      word(
        'hur skulle (du|ni) (designa|utforma|bygga|implementera|lösa|testa|felsöka|skala|uppskatta|modellera)',
      ),
      word('(vad|vilken) är skillnaden mellan'),
      word(
        '(tekniskt|praktiskt|tekniska|praktiska) (test(et)?|prov(et)?)|(teknisk|praktisk|tekniska|praktiska) (uppgift(en)?|övning(en)?)|kodtest(et)?',
      ),
      ...SV_LEVEL,
    ],
  ],
  [
    'why',
    [
      word(
        'varför (vill|söker|sökte|valde) (du|ni)|varför (har (du|ni) (sökt|valt)|skulle (du|ni) vilja|är (du|ni) intresserade?)',
      ),
      word('vad (lockar|motiverar|intresserar|attraherar|tilltalar) (dig|er)'),
      // What they like is a why only with the job after it, as English has no "like".
      word(
        'vad (gillar (du|ni)|uppskattar (du|ni)|tycker (du|ni) om) (med|hos) ((det här|detta|den här|denna|vårt|vår) )?(företag(et)?|roll(en)?|tjänst(en)?|team(et)?|organisation(en)?|oss)',
      ),
      word(
        'varför (just )?(det här företaget|detta företag|den här rollen|denna roll|den här tjänsten|denna tjänst|oss)',
      ),
      word('(din|er) motivation'),
      // As "Why do you think you are a good fit?" is.
      word('varför (tror|anser|tycker) (du|ni) att (du|ni) (passar|skulle passa|är rätt)'),
    ],
  ],
  [
    'how-you-work',
    [
      word(
        'hur (hanterar|prioriterar|organiserar|planerar|strukturerar|kommunicerar|arbetar|jobbar|balanserar) (du|ni)|hur (går (du|ni) tillväga|tar (du|ni) (dig|er) an)',
      ),
      word('hur skulle (du|ni) (hantera|angripa|gå tillväga|ta (dig|er) an)'),
      word(
        '(din|er) (arbetsstil|ledarstil|ledarskapsstil|kommunikationsstil)|(ditt|ert) (arbetssätt|sätt att (arbeta|jobba))',
      ),
      word('första (30|60|90|trettio|sextio|nittio) dagar(na)?'),
      word(
        '(ideala|idealiska) (team(et)?|arbetsmiljö(n)?|arbetsplats(en)?|chef(en)?|arbetsdag(en)?)',
      ),
    ],
  ],
  [
    'opinion',
    [
      // Never "tycker om att …", "tycker om med …" or a bare "Vad tycker du om?", which is what
      // they like doing, like about something, or like.
      word(
        String.raw`vad (tycker|tänker|anser) (du|ni) om (?!(att|med)(?!${LETTER}))\p{L}+|vad (tycker|tror|anser) (du|ni) är`,
      ),
      word('(din|er) (åsikt|uppfattning|inställning) (om|kring|till)|(din|er) syn på'),
      word('vad skulle (du|ni) (ändra|förändra|förbättra|lägga till)'),
      word('om (du|ni) (kunde|fick) (ändra|förändra|förbättra|bygga|lägga till)'),
      word('favorit(produkt|app|applikation|verktyg|företag|bok|webbplats|sajt)(en|et)?'),
    ],
  ],
  [
    'about-you',
    [
      word('berätta( för (oss|mig))?( lite| kort| något| mer)? om (dig|er) själva?'),
      word('presentera (dig|er)( själva?)?|beskriva? (dig|er) själva?'),
      word(
        '(dina|era) (främsta )?(styrkor|starka sidor|intressen|fritidsintressen|hobbyer|passioner)',
      ),
      word(
        '(något|någonting) (annat|mer|ytterligare) (som )?(du|ni) vill (tillägga|berätta|dela)|(något|någonting) att tillägga',
      ),
      word('(ytterligare|övrig|kompletterande) information|övriga upplysningar'),
      word(
        'vad gör (dig|er) (unika?|annorlunda|till (en |den )?(bra|lämplig|rätt|stark) (kandidat|person))|vad skiljer (dig|er) (från|ut)',
      ),
    ],
  ],
  [
    'factual',
    [
      word('hur många (år|års)'),
      word('(år|års) (av )?(arbets|arbetslivs|yrkes)?erfarenhet'),
      // Never "kan du", "vill du" or "skulle du …", which is how anything is asked politely.
      opens('(har|är|talar|pratar|bor|arbetar|jobbar|innehar|äger) (du|ni)'),
      word('vilka språk (talar|pratar|kan) (du|ni)'),
      word('var bor (du|ni)|(din|er) (bostadsort|hemort)'),
      word('(vilken|vilket|vilka) av (dessa|följande)|(en|ett) av följande'),
      opens('(nuvarande|senaste) (arbetsgivare|befattning|titel|tjänst|roll|företag)'),
      word('betygssnitt|medelbetyg|examensdatum|examensår'),
    ],
  ],
];

const NORWEGIAN: readonly Asked[] = [
  [
    'a-time-when',
    [
      word(
        '(fortelle?|beskrive?)( oss| meg)?( om)? (en|et|ei) (situasjon|gang|anledning|tilfelle|hendelse|prosjekt)',
      ),
      word('(en|et) (situasjon|gang|anledning|tilfelle) (der|hvor|da)'),
      // "An example", with its "et", as Swedish's has its "ett".
      word('gi( oss| meg)? et (konkret )?eksempel'),
      word(
        'hva er (du|dere) (mest )?stolte? av|(din|deres) (største|fremste) (prestasjon|suksess)',
      ),
      word(
        String.raw`(hva|hvilken|hvilket) (er|var) (den|det) (største|vanskeligste|tøffeste) \p{L}+ (som )?(du|dere) (har|hadde|møtte|møtt|sto|stod|stått|overvant|overvunnet|løste|løst)`,
      ),
      NO_HAVE_YOU_EVER,
    ],
  ],
  [
    'skill-check',
    [
      word(
        'hvordan (vil|ville) (du|dere) (designe|designet|utforme|utformet|bygge|bygget|implementere|implementert|løse|løst|teste|testet|feilsøke|feilsøkt|skalere|skalert|estimere|estimert|modellere|modellert)',
      ),
      word('(hva|hvilken) er forskjellen (på|mellom)'),
      word(
        '(teknisk|praktisk)e? (test(en)?|oppgave(n)?|øvelse(n)?)|kodetest(en)?|programmeringsoppgave(n)?',
      ),
      ...NO_LEVEL,
    ],
  ],
  [
    'why',
    [
      word(
        'hvorfor (vil|søker|søkte|valgte) (du|dere)|hvorfor (har (du|dere) (søkt|valgt)|er (du|dere) interesserte?)',
      ),
      word('hva (er det som )?(tiltrekker|motiverer|interesserer|appellerer til) (deg|dere)'),
      // What they like is a why only with the job after it, as English has no "like".
      word(
        'hva liker (du|dere) (med|ved) ((denne|dette|vår|vårt) )?(firma(et)?|selskap(et)?|bedrift(en)?|stilling(en)?|rolle(n)?|team(et)?|organisasjon(en)?|oss)',
      ),
      word(
        'hvorfor (akkurat )?(dette firmaet|dette selskapet|denne bedriften|denne stillingen|denne rollen|oss)',
      ),
      word('(din|deres) motivasjon|motivasjonen (din|deres)'),
      // As "Why do you think you are a good fit?" is.
      word(
        'hvorfor (tror|mener|synes) (du|dere) at (du|dere) (passer|ville passe|er rett|er den rette)',
      ),
    ],
  ],
  [
    'how-you-work',
    [
      word(
        'hvordan (håndterer|prioriterer|organiserer|planlegger|strukturerer|kommuniserer|arbeider|jobber|balanserer) (du|dere)|hvordan (går (du|dere) (fram|frem)|tar (du|dere) tak i)',
      ),
      word(
        'hvordan (vil|ville) (du|dere) (håndtere|håndtert|angripe|angrepet|gå (fram|frem)|gått (fram|frem))',
      ),
      word(
        '(din|deres) (arbeidsstil|lederstil|ledelsesstil|kommunikasjonsstil)|(arbeidsstilen|lederstilen|ledelsesstilen|kommunikasjonsstilen) (din|deres)',
      ),
      word('første (30|60|90|tretti|seksti|nitti) (dager|dagene)'),
      word(
        '(ideelle|ideell|ideelt) (team(et)?|arbeidsmiljø(et)?|arbeidsplass(en)?|leder(en)?|sjef(en)?|arbeidsdag(en)?)',
      ),
    ],
  ],
  [
    'opinion',
    [
      word('hva (synes|tenker|mener) (du|dere) om|hva (tror|synes|mener) (du|dere) er'),
      word(
        '(ditt|deres) syn på|synet (ditt|deres) på|(din|deres) (mening|oppfatning|holdning) (om|til)|(meningen|oppfatningen|holdningen) (din|deres) (om|til)',
      ),
      word(
        'hva ville (du|dere) (endre|endret|forandre|forandret|forbedre|forbedret|legge til|lagt til)',
      ),
      word('hvis (du|dere) (kunne|fikk) (endre|forandre|forbedre|bygge|legge til)'),
      word('favoritt(produkt|app|applikasjon|verktøy|selskap|firma|bok|nettside)(en|et)?'),
    ],
  ],
  [
    'about-you',
    [
      word('fortelle?( oss| meg)?( litt| kort| noe| mer)? om (deg|dere) selv'),
      word('presentere? (deg|dere)( selv)?|beskrive? (deg|dere) selv'),
      word(
        '(dine|deres) (fremste |største )?(styrker|sterke sider|interesser|fritidsinteresser|hobbyer)|(styrkene|interessene|hobbyene) (dine|deres)',
      ),
      word(
        'noe (annet|mer) (som )?(du|dere) (vil|ønsker å) (legge til|tilføye|fortelle|dele)|noe (mer )?å (legge til|tilføye)',
      ),
      word('(ytterligere|utfyllende|øvrig) informasjon|tilleggsinformasjon'),
      word(
        'hva gjør (deg|dere) (unike?|annerledes|til (en |den )?(god|riktig|rett|sterk|egnet) (kandidat|person))|hva skiller (deg|dere) (fra|ut)',
      ),
    ],
  ],
  [
    'factual',
    [
      word('hvor mange år'),
      word('(år|års) (med )?(relevant )?(arbeids|yrkes)?erfaring'),
      // Never "kan du", "vil du" or "kunne du …", which is how anything is asked politely.
      opens('(har|er|snakker|bor|jobber|arbeider|innehar|eier) (du|dere)'),
      word('hvilke språk (snakker|kan) (du|dere)'),
      word('hvor bor (du|dere)|(ditt|deres) bosted|bostedet (ditt|deres)'),
      word('(hvilken|hvilket|hvilke) av (disse|følgende)|(en|et|ett) av følgende'),
      opens('(nåværende|siste) (arbeidsgiver|stilling|tittel|rolle|firma|selskap)'),
      word(
        'karaktersnitt|snittkarakter|gjennomsnittskarakter|uteksamineringsår|uteksamineringsdato',
      ),
    ],
  ],
];

const DANISH: readonly Asked[] = [
  [
    'a-time-when',
    [
      word(
        '(fortæl(le)?|beskrive?)( os| mig)?( om)? (en|et) (situation|gang|lejlighed|tilfælde|hændelse|projekt)',
      ),
      // Danish puts a comma before what follows ("en situation, hvor du …").
      word('(en|et) (situation|gang|lejlighed|tilfælde),? (hvor|da|der)'),
      // "An example", with its "et", as Swedish's and Norwegian's have theirs.
      word('give?( os| mig)? et (konkret )?eksempel'),
      word('hvad er (du|i) (mest )?stolte? af|(din|jeres) (største|fremmeste) (præstation|succes)'),
      word(
        String.raw`(hvad|hvilken|hvilket) (er|var) (den|det) (største|sværeste|hårdeste) \p{L}+,? (som )?(du|i) (har|havde|mødte|mødt|stod|stået|overvandt|overvundet|løste|løst)`,
      ),
      DA_HAVE_YOU_EVER,
    ],
  ],
  [
    'skill-check',
    [
      word(
        'hvordan (vil|ville) (du|i) (designe|bygge|implementere|løse|teste|fejlfinde|debugge|skalere|estimere|modellere)',
      ),
      word('(hvad|hvilken) er forskellen (på|mellem)'),
      word(
        '(teknisk|praktisk)e? (test(en)?|opgave(n)?|øvelse(n)?)|kodetest(en)?|programmeringsopgave(n)?',
      ),
      ...DA_LEVEL,
    ],
  ],
  [
    'why',
    [
      word(
        'hvorfor (vil|søger|søgte|valgte) (du|i)|hvorfor (har (du|i) (søgt|valgt)|er (du|i) interessere(t|de))',
      ),
      word('hvad (tiltrækker|motiverer|interesserer|appellerer til) (dig|jer)'),
      // What they like is a why only with the job after it, as English has no "like".
      word(
        'hvad kan (du|i) lide (ved|med) ((denne|dette|vores) )?(firma(et)?|virksomhed(en)?|stilling(en)?|rolle(n)?|team(et)?|organisation(en)?|os)',
      ),
      word('hvorfor (netop |lige )?(dette firma|denne virksomhed|denne stilling|denne rolle|os)'),
      // "Din motivation" is read by Swedish's wording, spelt the same.
      // As "Why do you think you are a good fit?" is.
      word(
        'hvorfor (tror|mener|synes) (du|i),? at (du|i) (passer|vil passe|ville passe|er den rette)',
      ),
    ],
  ],
  [
    'how-you-work',
    [
      word(
        'hvordan (håndterer|prioriterer|organiserer|planlægger|strukturerer|kommunikerer|arbejder|balancerer|griber) (du|i)',
      ),
      word('hvordan (vil|ville) (du|i) (håndtere|gribe|tackle|angribe)'),
      word('(din|jeres) (arbejdsstil|ledelsesstil|lederstil|kommunikationsstil|arbejdsform)'),
      word('første (30|60|90|tredive|tres|halvfems) dage'),
      word('(ideelle|ideel|ideelt) (team|arbejdsmiljø|arbejdsplads|leder|chef|arbejdsdag)'),
    ],
  ],
  [
    'opinion',
    [
      word('hvad (synes|tænker|mener) (du|i) om|hvad (tror|synes|mener) (du|i) er'),
      word('(dit|jeres) syn på|(din|jeres) (mening|holdning|opfattelse) (om|til)'),
      word('hvad ville (du|i) (ændre|forandre|forbedre|tilføje)'),
      word('hvis (du|i) kunne (ændre|forandre|forbedre|bygge|tilføje)'),
      word('(yndlings|favorit)(produkt|app|applikation|værktøj|virksomhed|firma|bog|hjemmeside)'),
    ],
  ],
  [
    'about-you',
    [
      word('fortæl(le)?( os| mig)?( lidt| kort| noget| mere)? om (dig|jer) selv'),
      word('(præsenter|præsentér|præsentere) (dig|jer)( selv)?|beskrive? (dig|jer) selv'),
      word(
        '(dine|jeres) (fremmeste |største )?(styrker|stærke sider|interesser|fritidsinteresser|hobbyer)',
      ),
      word(
        'noget (andet|mere),? (som )?(du|i) (gerne )?(vil|ønsker at) (tilføje|fortælle|dele)|noget (mere )?at tilføje',
      ),
      word('(yderligere|supplerende|øvrige) (information|oplysninger)'),
      word(
        'hvad gør (dig|jer) (unik(ke)?|anderledes|til (en |den )?(god|rigtig|rette|stærk|egnet) (kandidat|person))|hvad adskiller (dig|jer)|hvad skiller (dig|jer) ud',
      ),
    ],
  ],
  [
    'factual',
    [
      // "Hvor mange år" is read by Norwegian's wording, spelt the same.
      word('(år|års) (med )?(relevant )?(arbejds|erhvervs)?erfaring'),
      // Never "kan du", "vil du" or "kunne du …", which is how anything is asked politely.
      opens('(har|er|taler|bor|arbejder|ejer) (du|i)'),
      word('hvilke sprog (taler|kan) (du|i)'),
      word('hvor bor (du|i)|(din|jeres) bopæl'),
      word('(hvilken|hvilket|hvilke) af (disse|følgende)|(en|et) af følgende'),
      opens('(nuværende|seneste) (arbejdsgiver|stilling|titel|rolle|firma|virksomhed)'),
      word('karaktergennemsnit|gennemsnitskarakter|dimissionsdato|dimissionsår'),
    ],
  ],
];

/** Each kind's wordings in the other languages fillfree writes in. */
export const KINDS_ELSEWHERE: readonly Asked[] = [
  ...GERMAN,
  ...FRENCH,
  ...SPANISH,
  ...DUTCH,
  ...PORTUGUESE,
  ...ITALIAN,
  ...SWEDISH,
  ...NORWEGIAN,
  ...DANISH,
];
