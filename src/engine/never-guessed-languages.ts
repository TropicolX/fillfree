import { all, LETTER, part, word } from '../questions/wording';
import type { NeverGuessed } from './classify';

/*
 * How forms in other languages ask the questions fillfree never guesses (SPEC 2.4), for the
 * languages it writes answers in (`questions/language.ts`), and some in three more. The classifier
 * reads these after its English table, in the same order of topics, and a question found here is
 * always the person's: a saved answer is in English words (`askedInAnotherLanguage`). So no wording
 * here matches an English word, or an English question such as "Veteran status" would lose its
 * saved answer. Every wording has a question it matches in `question-set.ts`, as the English ones
 * do.
 */

type Wordings = Partial<Record<NeverGuessed, readonly RegExp[]>>;

/**
 * Pay asked with "earn", in the languages whose verb is also to gain or to save: what the person
 * asked would earn (`asked`), and nothing after it but the question's end, or one of the words that
 * keep it to pay (`then`: when, how often, or this job). So who else would gain, what from, and
 * time saved are an open question's: "¿Cuánto espera ganar la empresa?", "Hur mycket tjänar ni på
 * det?", "Combien gagnez-vous de temps ?".
 */
const earning = (asked: string, then: string) =>
  word(`(?:${asked})(?=\\s*(?:[?!.,;:)…]|$)|\\s(?:${then})(?!${LETTER}))`);

/** "Not", in the languages whose word for when is also "whenever". */
const NOT = `(?<!${LETTER})(?:(?:ne|niet|não|non|inte|ikke|nie)(?!${LETTER})|n['’])`;

/**
 * When someone is available, however it's asked: a word for when or for a date (`when`), and
 * "available" (`free`) later in the same sentence. "Which service did you make available from day
 * one?" has no such word before it, and what someone does when a service is not available isn't
 * about them: both stay open questions.
 */
const freeWhen = (when: string, free: string) =>
  word(`(?:${when})(?!${LETTER})(?:(?!${NOT})[^?.!]){0,50}(?<!${LETTER})(?:${free})`);

const GERMAN: Wordings = {
  'ai-use': [
    all(
      word('ki|künstliche[nr]? intelligenz|chatgpt'),
      part('bewerbung|anschreiben|lebenslauf|antworten'),
      word('genutzt|benutzt|verwendet|eingesetzt|geschrieben|erstellt|generiert|hilfe|mithilfe'),
    ),
  ],
  'criminal-record': [part('vorstraf|vorbestraft|führungszeugnis'), word('verurteilt')],
  'background-check': [part('hintergrund(über)?prüfung|hintergrundcheck')],
  'drug-test': [part('drogentest|drogenscreening')],
  'security-clearance': [part('sicherheitsüberprüfung|sicherheitsfreigabe')],
  'non-compete': [part('wettbewerbsverbot|konkurrenzverbot|konkurrenzklausel')],
  'employment-gap': [part('lücken? (in|im) (deinem |ihrem )?lebenslauf|lebenslauflücke')],
  'reason-for-leaving': [
    // What moves them to leave: "Was motiviert dich, deinen Job zu wechseln?". In every language the
    // verb counts with their job beside it or nothing, never where they'd go or what else they'd
    // leave: "nach München zu wechseln", "deine Komfortzone zu verlassen".
    word(
      '(was|wer) (motiviert|bewegt|treibt|bringt) (dich|sie)( dazu)?,?( (deinen|deine|dein|ihren|ihre|ihr|den|die|das))?( (aktuellen|aktuelle|jetzigen|jetzige|derzeitigen|derzeitige|bisherigen|bisherige))?( (job|arbeitgeber|arbeitsplatz|stelle|position|firma|unternehmen|rolle|team))?( (jetzt|nun))? zu (wechseln|verlassen|kündigen|aufgeben)',
    ),
    part(
      'wechselgrund|wechselmotivation|kündigungsgrund|jobwechsel|stellenwechsel|arbeitgeberwechsel',
    ),
    // What they'd leave, never where they'd go: "zu uns wechseln" and "die Logistik verändern" are
    // why they're applying, and "sich beruflich verändern" is how German says changing jobs.
    word(
      '(warum|weshalb|wieso) (möchtest|willst|möchten|wollen) (du|sie)( (?!(zu|zum|zur|in|ins) )\\p{L}+){0,5} (wechseln|verlassen|kündigen|aufgeben|(dich|sich)( \\p{L}+){0,2} verändern)',
    ),
    word(
      '(grund|gründe|beweggründe|motivation) (für|zum) (den |deinen |ihren |einen )?wechsel(?! (zu|zum|zur|in|ins) )',
    ),
    // Looking for a new job: "Warum bist du auf Jobsuche?"
    word(
      '(warum|weshalb|wieso)[^?.]{0,40}(auf (der )?(jobsuche|stellensuche|suche nach (einer (neuen|anderen) (stelle|position|arbeit|anstellung)|einem (neuen|anderen) (job|arbeitgeber|arbeitsplatz)))|wechselwillig|offen für (eine |einen )?(neue|andere|neuen|anderen) (stellen?|position(en)?|jobs?|angebote|arbeitgeber))',
    ),
  ],
  weakness: [part('schwäche')],
  'health-caregiving': [part('gesundheitlich|gesundheitszustand|pflege von angehörigen|schwanger')],
  // "Sponsoring" is English too: German only with a German word beside it.
  'visa-sponsorship': [
    word('visum|arbeitsvisum'),
    all(part('sponsoring'), word('sie|du|ein|eine|ohne|für|benötig\\p{L}*|brauch\\p{L}*|arbeiten')),
  ],
  'work-authorization': [
    part(
      'arbeitserlaubnis|arbeitsgenehmigung|aufenthaltstitel|aufenthaltserlaubnis|arbeitsberechtig',
    ),
    part('staatsangehörigkeit|staatsbürgerschaft|nationalität'),
  ],
  salary: [
    // Not inside a payroll or HR word: "Gehaltsabrechnung", "Vergütungsmanagement". Nor where it's
    // a content, of fat, sugar or a substance: "Fettgehalt", "Fett-Gehalt", "Nährstoffgehalt".
    part(
      '(?<!(fett|zucker|alkohol|wasser|salz|eiweiß|protein|stoff|vitamin|koffein|säure|feuchtigkeits|schwefel|eisen|metall|asche|energie|kalorien|faser|gluten|natrium|öl)-?)gehalt(?!en|s?(abrechnung|buchhaltung|verwaltung|administration|struktur|bänder|band|benchmark|system|politik|management|daten|runde|ermittlung|berechnung))|vergütung(?!s(management|system|politik|struktur|strategie|modell|bericht|beratung|analyse|daten|benchmark|abrechnung))|lohnvorstellung|stundensatz|tagessatz|jahresbrutto|kompensationsvorstellung',
    ),
    // A pay or HR compound all the same where the question makes it the person's: after "dein" or
    // "Ihr", starting the label, before "erwarten Sie" or "strebst du", or after "Erwartungen"
    // ("Gewünschtes Gehaltsband", "Was ist dein aktuelles Gehaltsband?").
    word(
      '^\\P{L}*((gewünschte[nrs]?|aktuelle[nrs]?|erwartete[nrs]?) )?(gehalts|vergütungs)\\p{L}*|(dein|deine|deines|deinem|deinen|deiner|ihr|ihre|ihres|ihrem|ihren|ihrer)( \\p{L}+)? (gehalts|vergütungs)\\p{L}*|(gehalts|vergütungs)\\p{L}*( \\p{L}+){0,3} (erwarten|erwartest|wünschen|wünschst|möchten|möchtest|streben|strebst|sind|bist) (sie|du)|(erwartungen|vorstellungen|wünsche)( \\p{L}+){0,4} (gehalts|vergütungs)\\p{L}*',
    ),
    // Not inside a tax or payroll word: "Jahreseinkommensteuer", "Bruttolohnabrechnung",
    // "Bruttolohnermittlung".
    part(
      '(stunden|monats|jahres|brutto|netto|wunsch)(lohn|einkommen|entgelt)(?!s?(steuer|abrechnung|buchhaltung|ermittlung|berechnung|verwaltung|administration))',
    ),
    // Income, compensation and pay are tax's, HR's and payroll's too ("Einkommensteuer",
    // "Kompensation und Benefits", "Lohn- und Gehaltsabrechnung"): pay only after "your" or a word
    // only a person's pay takes, and that word only after "your" or starting the label, as a
    // company's income takes it too ("das aktuelle Einkommen Ihrer Kunden"). After "Ihr" too,
    // though lowercased it's also "their": reading too much as never guessed is the safe side. In
    // every case: "Höhe Ihres Einkommens", "Nennen Sie Ihren Lohn".
    word(
      '((dein|ihr)(e[mnrs]?)?( (aktuelle[nrs]?|derzeitige[nrs]?|jetzige[nrs]?|gewünschte[nrs]?|erwartete[nrs]?))?|^\\P{L}*(aktuelle[nrs]?|derzeitige[nrs]?|jetzige[nrs]?|gewünschte[nrs]?|erwartete[nrs]?)) (einkommens?|kompensation|lohn(e?s)?)',
    ),
    word(
      '(wie ?viel|was) ((möchte(n|st)|wollen|willst|würde(n|st)) (du|sie) ((gerne?|mindestens|ungefähr|hier) ){0,2}verdienen|verdienst du|verdienen sie)',
    ),
  ],
  relocation: [part('umzug|umziehen|umzuziehen|wohnortwechsel')],
  'start-date': [
    part('kündigungsfrist|eintrittsdatum|eintrittstermin|startdatum|starttermin|frühestmöglich'),
    word('verfügbarkeit|^\\P{L}*verfügbar (ab|zum)'),
    freeWhen('wann|datum|frühestens|bist du|du bist|sind sie|ich bin', 'verfügbar|zur verfügung'),
    word(
      'wann (kannst|könntest|können|könnten) (du|sie)( \\p{L}+){0,3} (anfangen|starten|beginnen)',
    ),
  ],
  'sexual-orientation': [word('sexuelle[nr]? (orientierung|identität)')],
  pronouns: [part('pronomen')],
  gender: [part('geschlecht'), word('anrede')],
  ethnicity: [part('ethnisch|ethnie|hautfarbe|migrationshintergrund')],
  disability: [part('behinder')],
  accommodation: [
    part('angemessenen? vorkehrungen|nachteilsausgleich'),
    part(
      '(anpassungen|vorkehrungen|unterstützung) (im|für das|während des|beim) (bewerbungs|auswahl|vorstellungs)',
    ),
  ],
  'veteran-status': [part('wehrdienst|bundeswehr')],
  // "Alter" only where it begins the question: in English it's a word to change something.
  age: [
    part('geburtsdatum|volljährig'),
    word('wie alt|(dein|ihr)(e[ms])? alters?|mindestens 18'),
    new RegExp(`^alter(?!${LETTER})`, 'u'),
  ],
};

const FRENCH: Wordings = {
  'ai-use': [
    all(
      word('ia|intelligence artificielle|chatgpt'),
      word('candidature|lettre de motivation|cv|réponses?'),
      word('utilisée?s?|utilisez|utiliser|générée?s?|rédigée?s?|aide'),
    ),
  ],
  'criminal-record': [
    word('casier judiciaire|condamnée?s?|condamnations?|antécédents judiciaires'),
  ],
  'background-check': [word('(vérification|contrôle) des antécédents|enquête de moralité')],
  'drug-test': [word('dépistage (de |des )?(drogues?|stupéfiants)|test antidrogue')],
  // Not "habilitation" alone: "habilitation électrique" is a skill.
  'security-clearance': [word('habilitation (de sécurité|secret|confidentiel|défense)')],
  'non-compete': [word('non[- ]concurrence')],
  'employment-gap': [
    word('(trous?|interruptions?) (dans|de) (votre |ton )?(cv|parcours|carrière)'),
    word("périodes? (sans emploi|d['’]inactivité)"),
  ],
  'reason-for-leaving': [
    word(
      "qu['’]est-ce qui (vous |t['’]|te )(pousse|motive|amène|incite|décide|a (poussée?|motivée?|amenée?|incitée?|décidée?)) à (quitter(?=\\s*([?.!,;:*(]|$)| (votre |ton |ta |son |sa |le |la |l['’])(poste|emploi|employeur|entreprise|travail|job|société|fonction|rôle|équipe))|changer (de poste|d['’]emploi|d['’]employeur|d['’]entreprise|de travail|de job))",
    ),
    word('(pourquoi|raisons?|motifs?)[^?.]{0,40}(quitter|quittez|quittes|départ)'),
    word(
      "(pourquoi|raisons?|motifs?)[^?.]{0,40}(changer (de poste|d['’]emploi|d['’]employeur|d['’]entreprise|de travail|de job)|(à la|en) recherche d['’](un (nouveau|autre) (poste|emploi|travail|job|employeur)|une (nouvelle|autre) (entreprise|opportunité))|à l['’]écoute (du marché|d['’]opportunités))",
    ),
  ],
  weakness: [word("faiblesses?|points? faibles?|axes? d['’]amélioration")],
  'health-caregiving': [word('(état|problèmes?|raisons?|situation) de santé|proches? aidants?')],
  // "Sponsoring" is English too: French only with a French word beside it.
  'visa-sponsorship': [
    word('sponsorisation|parrainage de visa'),
    all(word('sponsoring'), word('vous|tu|un|une|sans|pour|besoin|travailler')),
  ],
  'work-authorization': [
    word('autorisation de travail|autorisée? à travailler|permis de travail|titre de séjour'),
    word('droit de travailler|nationalité|citoyenneté'),
  ],
  salary: [
    word(
      'salaire|(?<!(politiques?|systèmes?|structures?|responsable|chargée?|gestion|stratégie) (de |de la |des )?)rémunération(?! et avantages)|(votre|vos|ta|ton|tes)( \\p{L}+)? rémunération|(attentes|prétentions|souhaits)( \\p{L}+){0,4} rémunération|^\\P{L}*rémunération|rétribution|prétentions? salariales?|tjm|taux journalier|(vos|votre|tes|ton) (niveau de )?revenus?|^\\P{L}*revenus? (actuels?|souhaités?)',
    ),
    earning(
      "combien (d['’]argent )?(est-ce que )?((vous|tu) )?(gagne[sz](-(vous|tu))?|(souhait|voudr|voul|veu|aimer|esp[ée]r|pens|compt|désir)\\p{L}*[zsx](-(vous|tu))? gagner)",
      "actuellement|aujourd['’]hui|maintenant|par (mois|an|heure)|au minimum|ici|chez nous|(à|dans) (ce|votre|ton) (nouveau |prochain )?(poste|rôle|travail)",
    ),
  ],
  relocation: [word('déménager|déménagement|relocalisation|mobilité géographique')],
  'start-date': [
    word("date (de début|d['’]entrée|de démarrage|de prise de poste)|préavis|prise de poste"),
    word(
      'disponibilité|^\\P{L}*disponible (à partir|dès)|quand (pourriez|pouvez)[^?]{0,30}(commencer|démarrer)',
    ),
    freeWhen('quand|date|vous êtes|je suis', 'disponible'),
  ],
  'sexual-orientation': [word('orientation sexuelle')],
  pronouns: [word('pronoms?')],
  // "Genre" alone only where it begins the question: "quel genre de poste" asks for a kind.
  gender: [
    word('sexe|civilité|(votre|ton) genre|identité de genre'),
    new RegExp(`^genre(?!${LETTER})`, 'u'),
  ],
  ethnicity: [word('origine ethnique|ethnie|ethnicité|appartenance ethnique')],
  disability: [word('situation de handicap|handicapée?s?|rqth')],
  accommodation: [
    part(
      "aménagements? raisonnables?|aménagements? (pour|durant|pendant|lors de) (l['’]entretien|les entretiens|le processus de recrutement)",
    ),
  ],
  'veteran-status': [word('anciens? combattants?|service militaire|vétéran')],
  age: [word('âge|date de naissance')],
};

const SPANISH: Wordings = {
  'ai-use': [
    all(
      word('ia|inteligencia artificial|chatgpt'),
      word('candidatura|solicitud|postulación|carta de presentación|cv|currículum|respuestas?'),
      word('usad[oa]|usaste|utilizad[oa]|utilizaste|generad[oa]|redactad[oa]|escrit[oa]|ayuda'),
    ),
  ],
  'criminal-record': [word('antecedentes (penales|policiales)|condenad[oa]|condenas?|delitos?')],
  'background-check': [word('(verificación|comprobación|investigación) de antecedentes')],
  'drug-test': [word('(prueba|test|control|análisis) de (detección de )?drogas|antidoping')],
  'security-clearance': [word('(habilitación|acreditación|autorización) de seguridad')],
  'non-compete': [word('no competencia')],
  'employment-gap': [
    word('(lagunas?|huecos?|vacíos?) en (tu |su )?(cv|currículum|currículo|trayectoria)'),
    word('periodos? (sin empleo|de inactividad)'),
  ],
  'reason-for-leaving': [
    word(
      'qu[eé] (te|le) (motiva|lleva|impulsa|empuja|hace|motiv[oó]|llev[oó]|impuls[oó]|empuj[oó]|hizo) (a )?(querer )?((dejar|salir)(?=\\s*([?.!,;:*(]|$)| ((de|a|del|al) )?((tu|su|el|la|este|esta) )?((actual|anterior|último|última) )?(trabajo|empleo|empresa|puesto|compañía|cargo|equipo))|cambiar de (trabajo|empleo|empresa|puesto))',
    ),
    word(
      '(por qué|motivo|razón)[^?.]{0,40}(dejar|dejas|salir|sales|salida|cambiar de (trabajo|empleo|empresa|puesto)|(buscas|busca|buscando|en búsqueda de) (un |una )?((nuevo|otro) (empleo|trabajo|puesto)|(nueva|otra) (empresa|oportunidad|posici[oó]n)))',
    ),
  ],
  weakness: [word('debilidad(es)?|puntos? débil(es)?|áreas? de mejora')],
  'health-caregiving': [
    word('(estado|problemas?|condición|condiciones) de salud|condición médica'),
    word('cuidado de (familiares|personas dependientes)|personas a (tu|su) cargo'),
  ],
  'visa-sponsorship': [word('visado|patrocinio|patrocinar')],
  'work-authorization': [
    word(
      'permiso de (trabajo|residencia)|autorización (de|para) trabajar|autorizad[oa] para trabajar',
    ),
    word('derecho a trabajar|nacionalidad|ciudadanía'),
  ],
  salary: [
    word(
      'salario|sueldo|(?<!(políticas?|sistemas?|estructuras?|planes?|gestión|estrategia|responsable|técnic[oa]|analista) (de |de la )?)(remuneración|retribución)(?! (y beneficios|flexible))|(tu|su)( \\p{L}+)? (remuneración|retribución)|(expectativas?|pretensiones)( \\p{L}+){0,4} (remuneración|retribución)|^\\P{L}*(remuneración|retribución)|(tus|sus) ingresos|(tu|su) (renta|compensaci[oó]n|nivel de (ingresos|compensaci[oó]n))|(tu|su) ingreso (mensual|anual|actual|deseado|esperado|neto|bruto)|^\\P{L}*(ingresos (actuales|deseados|esperados)|ingreso (actual|deseado|esperado)|compensaci[oó]n (esperada|deseada|actual))|pretensiones salariales|expectativas? salarial(es)?',
    ),
    earning(
      'cuánto (dinero )?(ganas?|((te|le) gustaría|quieres|quiere|quisieras?|esperas?|deseas?|pretendes?|necesitas?|querrías?)( usted)? ganar)',
      'usted|actualmente|ahora|hoy|al (mes|año)|por (mes|año|hora)|como mínimo|aquí|con nosotros|en (este|el|tu|su) (nuevo |próximo )?(puesto|trabajo|rol|cargo)',
    ),
  ],
  relocation: [word('reubicar(te|se)?|reubicación|mudar(te|se)|trasladar(te|se)|traslado')],
  'start-date': [
    word('fecha de (inicio|incorporación|comienzo)|incorporar(te|se)|incorporación|preaviso'),
    word(
      'disponibilidad|^\\P{L}*disponible (desde|a partir)|cuándo (podrías|puedes|podría|puede)[^?]{0,30}(empezar|comenzar)',
    ),
    freeWhen('cuándo|fecha|estoy', 'disponible'),
  ],
  'sexual-orientation': [word('orientación sexual')],
  pronouns: [word('pronombres?')],
  gender: [word('género|genero|sexo')],
  ethnicity: [word('etnia|origen étnico|grupo étnico|raza')],
  disability: [word('discapacidad|diversidad funcional|minusvalía')],
  accommodation: [
    part(
      'ajustes razonables|(ajustes|adaptaciones) (durante|para|en) (el proceso de selección|la entrevista|las entrevistas)',
    ),
  ],
  'veteran-status': [word('veteran[oa]s?|servicio militar|fuerzas armadas')],
  // Not "cuántos años" alone: that asks for years of experience.
  age: [word('edad|fecha de nacimiento|cuántos años tienes')],
};

const DUTCH: Wordings = {
  'ai-use': [
    all(
      word('ai|ki|kunstmatige intelligentie|chatgpt'),
      word('sollicitatie|motivatiebrief|cv|antwoorden'),
      word('gebruikt|geschreven|gegenereerd|hulp'),
    ),
  ],
  'criminal-record': [word('strafblad|veroordeeld|vog|verklaring omtrent het gedrag')],
  'background-check': [word('antecedentenonderzoek|achtergrondonderzoek|achtergrondcheck')],
  'drug-test': [word('drugstest|drugsscreening')],
  'security-clearance': [
    word('veiligheidsonderzoek|veiligheidsmachtiging|verklaring van geen bezwaar'),
  ],
  'non-compete': [word('(non-)?concurrentiebeding|relatiebeding')],
  'employment-gap': [word('gat(en)? in (je |jouw |uw )?(cv|loopbaan)|periodes? zonder werk')],
  'reason-for-leaving': [
    word(
      'wat (motiveert|drijft|beweegt|brengt) (je|jou|u)( ertoe)?( om)?( (je|jouw|uw|de|het))?( (huidige|vorige|laatste))?( (baan|werkgever|functie|job|bedrijf|werk|rol|positie|organisatie|team))?( (nu|nou))? ((te )?(vertrekken|weggaan|verlaten)|over te stappen|van (baan|werkgever) te (wisselen|veranderen))(?! naar)',
    ),
    word(
      '(waarom|reden)[^?.]{0,40}(vertrek|vertrekken|weggaan|verlaten|overstappen|op zoek naar (een )?(nieuwe|andere) (baan|werkgever|functie|job)|van (baan|werkgever) (wisselen|veranderen))',
    ),
  ],
  weakness: [word('zwaktes?|zwakke punten|verbeterpunten')],
  'health-caregiving': [word('gezondheid(sklachten)?|medische (aandoening|beperking)|mantelzorg')],
  'visa-sponsorship': [
    word('visum|werkvisum|kennismigrant'),
    // Not the formal "u": it's the u of "U.S.".
    all(word('sponsoring'), word('je|jij|een|zonder|voor|nodig|werken')),
  ],
  'work-authorization': [
    word('werkvergunning|tewerkstellingsvergunning|verblijfsvergunning'),
    word('nationaliteit|staatsburgerschap'),
  ],
  salary: [
    // Not inside a payroll or HR word: "salarisadministratie", "salarishuis".
    part(
      'salaris(?!(administratie|verwerking|huis|beleid|systeem|software|adviseur|specialist|medewerker|benchmark|onderzoek))|uurtarief|dagtarief|brutoloon|loonindicatie|loonwens|loonverwachting',
    ),
    word(
      '((jouw|uw)( (huidige|gewenste))?|je (huidige|gewenste)|^\\P{L}*(huidige|gewenste)) (inkomen|inkomsten|loon|beloning|vergoeding)|(jouw|uw) niveau van (inkomen|beloning|vergoeding)',
    ),
    word(
      '(hoeveel|wat) ((wilt?|zou) (je|jij|u) ((graag|willen|minimaal|minstens|ongeveer|hier) ){0,3}verdienen|verdien (je|jij)|verdient u)',
    ),
  ],
  relocation: [word('verhuizen|verhuizing|verhuisbereid|relocatie')],
  'start-date': [
    word(
      'startdatum|begindatum|ingangsdatum|opzegtermijn|beschikbaarheid|^\\P{L}*beschikbaar (vanaf|per)|per wanneer',
    ),
    word('wanneer (kun|kan|zou)[^?]{0,30}(beginnen|starten)'),
    freeWhen('wanneer|datum|ik ben', 'beschikbaar'),
  ],
  'sexual-orientation': [word('seksuele (oriëntatie|geaardheid)|geaardheid')],
  pronouns: [word('voornaamwoord(en)?')],
  gender: [word('geslacht|aanhef')],
  ethnicity: [word('etniciteit|etnische (achtergrond|afkomst)|afkomst|migratieachtergrond')],
  disability: [
    word('arbeidsbeperking(en)?|functiebeperking(en)?|beperking(en)?|doelgroepregister'),
  ],
  accommodation: [
    part(
      'redelijke aanpassingen|aanpassingen( nodig)? (tijdens|voor|in) (het sollicitatieproces|het sollicitatiegesprek|de sollicitatieprocedure|de selectieprocedure)',
    ),
  ],
  'veteran-status': [word('veteraan|militaire dienst|dienstplicht')],
  age: [word('leeftijd|geboortedatum|hoe oud')],
};

const PORTUGUESE: Wordings = {
  'ai-use': [
    all(
      word('ia|inteligência artificial|chatgpt'),
      word('candidatura|carta de apresentação|cv|currículo|respostas?'),
      word('usou|usad[oa]|utilizou|utilizad[oa]|gerad[oa]|escrit[oa]|redigid[oa]|ajuda'),
    ),
  ],
  'criminal-record': [word('antecedentes criminais|regist(o|ro) criminal|condenad[oa]|condenação')],
  'background-check': [word('(verificação|checagem) de antecedentes')],
  'drug-test': [word('teste (de drogas|toxicológico)|exame toxicológico')],
  'security-clearance': [word('(credenciação|credenciamento|habilitação) de segurança')],
  'non-compete': [word('não[- ]concorrência')],
  'employment-gap': [
    word(
      '(lacunas?|intervalos?) (no|em seu|no seu) (currículo|cv)|períodos? sem (emprego|trabalhar)',
    ),
  ],
  'reason-for-leaving': [
    word(
      'o que (te|lhe|o|a) (motiva|leva|impulsiona|faz|motivou|levou|fez) (a )?(querer )?((sair|deixar)(?=\\s*([?.!,;:*(]|$)| ((de|do|da) )?((o|a|seu|sua|teu|tua) )*((atual|último|última|anterior) )?(emprego|empresa|trabalho|cargo|função|posição|equipe|equipa))|mudar de (emprego|empresa|trabalho))',
    ),
    word(
      '(por que|porque|motivo)[^?.]{0,40}(sair|deixar|saída|mudar de (emprego|empresa|trabalho)|(procurando|buscando|à procura de|em busca de) (um |uma )?((novo|outro) (emprego|trabalho|cargo)|(nova|outra) (empresa|oportunidade|posição|vaga)))',
    ),
  ],
  weakness: [word('fraquezas?|pontos? fracos?|pontos de melhoria')],
  'health-caregiving': [word('(condição|condições|problemas?|estado) de saúde|cuidador[a]?')],
  'visa-sponsorship': [
    word('vistos? de trabalho|(precisa|precisará|necessita) de (um )?visto|patrocínio|patrocinar'),
  ],
  'work-authorization': [
    word('autorização (de|para) trabalh(o|ar)|autorizad[oa] a trabalhar|permissão de trabalho'),
    word('nacionalidade|cidadania'),
  ],
  salary: [
    word(
      'salário|(?<!(política|estrutura|pesquisa|tabela|gestão|massa|administração) )salarial|(?<!(políticas?|estruturas?|gestão|estratégia|sistemas?|analista|planos?) (de |da )?)remuneração(?! e benefícios)|(teu|tua|seu|sua)( \\p{L}+)? remuneração|(expectativas?|pretensões|pretensão)( \\p{L}+){0,4} remuneração|^\\P{L}*remuneração|(teu|tua|seu|sua) (nível de )?(rendimentos?|renda|compensação)|(teus|seus) rendimentos|^\\P{L}*(rendimentos?|renda|compensação) (atual|atuais|esperada?|pretendida?)|ordenado (atual|bruto|líquido|mensal|anual|pretendido)',
    ),
    earning(
      'quanto (dinheiro )?((você|tu) )?(ganhas?|(gostarias?|quer(es)?|queria|pretendes?|esperas?|desejas?|precisas?)( você)?( de)? ganhar)',
      'atualmente|agora|hoje|(por|ao) (mês|ano|hora)|no mínimo|aqui|con?nosco|n(o|a|este|esta) (teu |tua |seu |sua )?(cargo|função|vaga|posição|trabalho)',
    ),
  ],
  relocation: [
    word('mudar-se|se mudar|mudança de (cidade|residência)|realocação|relocação|relocar'),
  ],
  'start-date': [
    word('data de início|disponibilidade|^\\P{L}*disponível (em|a partir|desde)|aviso prévio'),
    word('quando (poderia|pode|você poderia)[^?]{0,30}(começar|iniciar)'),
    freeWhen('quando|qual data|data em que|estou', 'disponível'),
  ],
  'sexual-orientation': [word('orientação sexual')],
  pronouns: [word('pronomes?')],
  gender: [word('gênero|sexo')],
  ethnicity: [word('etnia|raça|origem étnica')],
  disability: [word('deficiência|pcd')],
  accommodation: [
    part(
      'adaptações razoáveis|(adaptações|ajustes) (durante o |para o |no )processo seletivo|(adaptações|ajustes) (durante a |para a |na )entrevista',
    ),
  ],
  'veteran-status': [word('veteran[oa]s?|serviço militar|forças armadas')],
  age: [word('idade|data de nascimento|quantos anos você tem')],
};

const ITALIAN: Wordings = {
  'ai-use': [
    all(
      word('ia|intelligenza artificiale|chatgpt'),
      word('candidatura|lettera di presentazione|cv|curriculum|risposte'),
      word('usat[oa]|utilizzat[oa]|generat[oa]|scritt[oa]|redatt[oa]|aiuto'),
    ),
  ],
  'criminal-record': [
    word('casellario giudiziale|precedenti penali|condannat[oa]|condanne|carichi pendenti'),
  ],
  'background-check': [word('(verifica|controllo) dei precedenti')],
  'drug-test': [word('test (antidroga|tossicologico)|esami tossicologici')],
  'security-clearance': [word('nulla osta di sicurezza|abilitazione di sicurezza')],
  'non-compete': [word('non concorrenza')],
  'employment-gap': [
    word(
      '(buchi|vuoti|lacune) nel (tuo |suo )?(cv|curriculum)|periodi (di inattività|senza lavoro)',
    ),
  ],
  'reason-for-leaving': [
    word(
      "cosa (ti|la|vi) (spinge|motiva|porta|ha spinto|ha motivato|ha portato) (a )?(voler )?(lasciare(?=\\s*([?.!,;:*(]|$)| ((il|la|lo|i|le|tuo|tua|suo|sua|vostro|vostra|attuale|precedente) |l['’])*(lavoro|azienda|posto|impiego|ruolo|posizione|datore|società|team))|cambiare (lavoro|azienda))",
    ),
    word(
      "(perché|motivo|ragione)[^?.]{0,40}(lasciare|lasci|cambiare (lavoro|azienda)|(cerchi|cerca|cercando|alla ricerca di|in cerca di) (un |una |un['’])?((nuovo|altro) (lavoro|impiego|posto)|(nuova|altra) (azienda|opportunità|posizione)))",
    ),
  ],
  weakness: [word('debolezz[ae]|punti deboli|aree di miglioramento')],
  'health-caregiving': [word('(condizioni|problemi|stato) di salute|assistenza (a|ai) familiari')],
  'visa-sponsorship': [word('sponsorizzazione|visto (di|per) lavoro')],
  'work-authorization': [
    word('permesso di (lavoro|soggiorno)|autorizzat[oa] a lavorare|autorizzazione al lavoro'),
    word('cittadinanza|nazionalità'),
  ],
  salary: [
    // "In compenso" after a stop (. ! ? …), a dash, a comma, a "but" or an "and", or nothing is
    // "on the other hand" ("…trasferte, ma in compenso offriamo…"), and after any other word pay
    // ("Cosa chiedi in compenso?").
    word(
      'stipendio|(?<!(politiche|politica|sistemi|sistema|struttura|strutture|gestione|strategia|piani|piano) (di |della )?)(retribuzione|remunerazione)(?! e benefit)|(tuo|tua|suo|sua)( \\p{L}+)? (retribuzione|remunerazione)|(aspettative|richieste?)( \\p{L}+){0,4} (retribuzione|remunerazione)|^\\P{L}*(retribuzione|remunerazione)|ral|(?<!in )compenso|(?<!(^|[,;:.!?…–—-])\\s*|(?<!\\p{L})(ma|e|ed|però|eppure|tuttavia)\\s+)in compenso|(tuo|suo) (livello di )?reddito|(tuoi|suoi) redditi|^\\P{L}*reddito attuale|aspettative (economiche|salariali)|richiesta economica',
    ),
    earning(
      'quanto (denaro )?(guadagni|(lei )?guadagna|((ti|le) piacerebbe|vorresti|vorrebbe|vuoi|vuole|desideri|desidera|speri|spera|pensi|pensa|conti|conta|ti aspetti|si aspetta)( lei)?( di)? guadagnare)',
      "lei|attualmente|ora|oggi|al mese|all['’]anno|come minimo|qui|con noi|(in questo|nel tuo|nel suo) (ruolo|lavoro)|in questa posizione",
    ),
  ],
  relocation: [word('trasferirsi|trasferirti|trasferimento|ricollocazione')],
  'start-date': [
    word('data di inizio|disponibilità|^\\P{L}*disponibile (da|dal|a partire)|preavviso'),
    word('quando (potresti|può|potrebbe)[^?]{0,30}(iniziare|cominciare)'),
    freeWhen('quando|quale data|data in cui|sono', 'disponibile'),
  ],
  'sexual-orientation': [word('orientamento sessuale')],
  pronouns: [word('pronomi')],
  // "Genere" alone only where it begins the question: "che genere di progetti" asks for a kind.
  gender: [
    word('sesso|(il tuo|il suo) genere|identità di genere'),
    new RegExp(`^genere(?!${LETTER})`, 'u'),
  ],
  ethnicity: [word('etnia|origine etnica|gruppo etnico')],
  disability: [word('disabilità|invalidità|categorie protette')],
  accommodation: [
    part(
      'accomodamenti ragionevoli|(adattamenti|accomodamenti) (durante|per) (il colloquio|i colloqui|il processo di selezione)',
    ),
  ],
  'veteran-status': [word('veteran[oi]|servizio militare|forze armate')],
  age: [word('età|data di nascita|quanti anni hai')],
};

const SWEDISH: Wordings = {
  'ai-use': [
    all(
      word('ai|ki|artificiell intelligens|chatgpt'),
      word('ansökan|ansökningen|personligt brev|personliga brevet|cv|svar(et|en)?'),
      word('använt|använde|skrivit|skriven|genererad|genererat|hjälp'),
    ),
  ],
  'criminal-record': [word('belastningsregister(utdrag(et)?)?|belastningsregistret|dömd|straffad')],
  'background-check': [word('bakgrundskontroll(en)?|bakgrundsundersökning(en)?')],
  'drug-test': [word('drogtest(et|ning(en)?)?|drogscreening(en)?')],
  'security-clearance': [word('säkerhetsprövning(en)?|säkerhetsklassad|säkerhetsklassning(en)?')],
  'non-compete': [word('konkurrensklausul(en)?|konkurrensförbud(et)?')],
  'employment-gap': [
    word('(luck(an?|or(na)?)|glapp(et)?) i (ditt |ert )?cv|period(en|er(na)?)? utan (arbete|jobb)'),
  ],
  'reason-for-leaving': [
    word(
      'vad (får|fick|motiverar|driver) (dig|er)( att)?( vilja)? ((lämna|sluta)(?=\\s*([?.!,;:*(]|$)| ((på|hos|från) )?((ditt|din|era|ert|er|nuvarande|tidigare|det|den) )*(jobb(et)?|arbetsgivare(n)?|tjänst(en)?|anställning(en)?|företag(et)?|roll(en)?|arbetsplats(en)?))|byta (jobb|arbetsgivare))',
    ),
    word(
      '(varför|anledning)[^?.]{0,40}(lämna|sluta|byta (jobb|arbetsgivare)|(söker|letar)( du)?( efter)? (ett )?(nytt|annat) (jobb|arbete))',
    ),
  ],
  weakness: [word('svaghet(en|er(na)?)?|svaga sidor(na)?|utvecklingsområde(t|n|na)?')],
  'health-caregiving': [
    word('hälsa(n)?|hälsotillstånd(et)?|hälsoproblem(et|en)?|anhörigvård(en)?|vårdansvar(et)?'),
  ],
  'visa-sponsorship': [word('visum|arbetsvisum(et)?|sponsring(en)?')],
  'work-authorization': [
    word('arbetstillstånd(et)?|uppehållstillstånd(et)?|rätt att arbeta'),
    word('medborgarskap(et)?|nationalitet(en)?'),
  ],
  // "Lön" whole, or begun by it: "lönsam" is profitable.
  salary: [
    word(
      '(?<!(arbetat|arbetar|jobbat|jobbar|erfarenhet|kunskaper?|ansvar) (med|av|inom|för) )(lön(en)?|ersättning(en)?)(?! (och|&) (personal|hr|ekonomi|redovisning|administration|förmåner)(?!\\p{L}))|(din|dina)( \\p{L}+)? (lön|ersättning)|^\\P{L}*((önskade?|nuvarande|förväntade?|aktuella?) )?(lön|ersättning)|(lön|ersättning)( \\p{L}+){0,3} (förväntar|önskar|begär) du|(förväntningar|förväntan|krav|önskemål)( \\p{L}+){0,4} (lön|ersättning)|arvode|((din|dina)( (förväntade|nuvarande|önskade))?|^\\P{L}*(förväntade|nuvarande|önskade)) (inkomst(er)?|kompensation)|har du för inkomst',
    ),
    part('löneanspråk|lönekrav|löneförväntning|lönenivå|månadslön|timlön'),
    earning(
      'hur mycket (pengar )?(tjänar (du|ni)|(vill|skulle|önskar|förväntar|hoppas|räknar|behöver) (du|ni)( (dig|er|gärna|vilja|helst|minst|att|med|få|ungefär)){0,4} tjäna)',
      'i ?dag|(just )?nu|i månaden|om året|per (månad|år|timme)|minst|här|hos oss|i (den här|din nuvarande|din nästa) (rollen?|tjänst(en)?)',
    ),
  ],
  relocation: [word('flytta|flyttning(en)?|omlokalisering(en)?')],
  'start-date': [
    word('startdatum|tillträde(t)?|tillträda|uppsägningstid(en)?|^\\P{L}*tillgänglig'),
    word('när kan du (börja|starta)'),
    freeWhen('när|datum|tidigast|jag är|du är', 'tillgänglig'),
  ],
  'sexual-orientation': [word('sexuella? (läggning|orientering)')],
  pronouns: [word('pronomen')],
  gender: [word('kön|könsidentitet')],
  ethnicity: [word('etnicitet|etniska? (bakgrund|tillhörighet)|etnisk(t|a) ursprung')],
  disability: [word('funktionsnedsättning(en|ar(na)?)?|funktionshinder|funktionshindret')],
  accommodation: [
    part(
      'skäliga anpassningar|anpassningar (under|i|vid|inför) (rekryteringsprocessen|intervjun|intervjuerna|urvalsprocessen)',
    ),
  ],
  'veteran-status': [word('veteranstatus|värnplikt(en)?|militärtjänst(en)?')],
  age: [word('ålder|födelsedatum|hur gammal')],
};

const NORWEGIAN: Wordings = {
  'ai-use': [
    all(
      word('ki|ai|kunstig intelligens|chatgpt'),
      word('søknad(en)?|søknadsbrev(et)?|cv|svar(et|ene)?'),
      word('brukt|brukte|skrevet|generert|hjelp'),
    ),
  ],
  'criminal-record': [
    word('politiattest(en)?|straffeattest(en)?|vandelsattest(en)?|straffet|dømt'),
  ],
  'background-check': [
    word('bakgrunnssjekk(en)?|bakgrunnskontroll(en)?|bakgrunnsundersøkelse(n)?'),
  ],
  'drug-test': [word('rustest(en|ing(en)?)?|rusmiddeltest(en)?|narkotikatest(en)?')],
  'security-clearance': [word('sikkerhetsklarering(en)?|sikkerhetsklarert')],
  'non-compete': [word('konkurranseklausul(en)?|konkurranseforbud(et)?')],
  'employment-gap': [
    word('hull(et|ene)? i (din |ditt )?cv(-en)?|periode(n|r|ne)? uten (arbeid|jobb)'),
  ],
  'reason-for-leaving': [
    word(
      'hva (får|fikk|motiverer|driver) (deg|dere)( til å)?( ville)? ((slutte|forlate)(?=\\s*([?.!,;:*(]|$)| ((i|hos|på) )?((din|ditt|deres|nåværende|den|det) )*(jobb(en)?|arbeidsgiver(en)?|stilling(en)?|firma(et)?|selskap(et)?|rolle(n)?|arbeidsplass(en)?))|bytte (jobb|arbeidsgiver))',
    ),
    word(
      '(hvorfor|årsak|grunn)[^?.]{0,40}(slutte|forlate|bytte (jobb|arbeidsgiver)|(søker|ser|leter)( du)?( etter)? (en )?(ny|annen) (jobb|stilling))',
    ),
  ],
  weakness: [word('svakhet(en|er|ene)?|svake sid(er|ene)|forbedringsområde(t|r|ne)?')],
  'health-caregiving': [
    word('helse(n)?|helsetilstand(en)?|helseplage(n|r|ne)?|omsorgsansvar(et)?'),
  ],
  'visa-sponsorship': [word('visum(et)?|arbeidsvisum(et)?|sponsing(en)?')],
  'work-authorization': [
    word('arbeidstillatelse(n)?|oppholdstillatelse(n)?|rett til å (jobbe|arbeide)'),
    word('statsborgerskap(et)?|nasjonalitet(en)?'),
  ],
  // Not "lønnsom", profitable: "lønn" alone, or one of its compounds.
  salary: [
    word(
      '(?<!(jobbet|jobber|arbeidet|arbeider|erfaring|kompetanse|kunnskap|ansvar) (med|innen|i|for) )lønn(en|a)?(?! (og|&) (personal|hr|regnskap|økonomi|administrasjon)(?!\\p{L}))|godtgjørelse(n|r|ne)?|((din|dine)( (forventede?|nåværende|ønskede?))?|^\\P{L}*(forventede?|nåværende|ønskede?)) (inntekt(er)?|kompensasjon)|(inntekt(en|a|ene)|kompensasjonen) (din|di|dine)|hvor (høy|stor) inntekt har du',
    ),
    part('lønnskrav|lønnsforventning|lønnsønske|lønnsnivå|timelønn|månedslønn|årslønn'),
    earning(
      'hvor mye (penger )?(tjener (du|dere)|(vil|ønsker|skulle|forventer|håper|regner|må) (du|dere)( (deg|gjerne|helst|minst|ha|like|å|med|omtrent)){0,4} tjene)',
      'i ?dag|nå|i (måneden|året)|per (måned|år|time)|minst|her|hos oss|i (denne|din nåværende|din neste) (rollen?|stilling(en)?|jobb(en)?)',
    ),
  ],
  relocation: [word('flytte|flytting(en)?|relokalisering(en)?')],
  'start-date': [
    word('oppstart|startdato(en)?|tiltredelse(n)?|oppsigelsestid(en|a)?|^\\P{L}*tilgjengelig'),
    word('når kan du (begynne|starte)'),
    freeWhen('når|dato|tidligst|jeg er|du er', 'tilgjengelig'),
  ],
  'sexual-orientation': [word('seksuell(e)? (orientering|legning)(en)?')],
  pronouns: [word('pronomen')],
  gender: [word('kjønn(et)?|kjønnsidentitet(en)?')],
  ethnicity: [word('etnisitet(en)?|etnisk(e)? (bakgrunn|tilhørighet)(en)?')],
  disability: [word('funksjonsnedsettelse(n|r|ne)?|nedsatt(e)? funksjonsevne(n)?')],
  accommodation: [
    part(
      'behov for tilrettelegging|tilrettelegging (i|under|ved|for) (rekrutteringsprosessen|intervjuet|intervjuene|ansettelsesprosessen)',
    ),
  ],
  'veteran-status': [word('førstegangstjeneste(n)?|militærtjeneste(n)?|veteranstatus(en)?')],
  // "Alder" alone only where it begins the question: it's an English word too.
  age: [
    word('din alder|alderen din|fødselsdato(en)?|hvor gammel'),
    new RegExp(`^alder(?!${LETTER})`, 'u'),
  ],
};

const DANISH: Wordings = {
  'ai-use': [
    all(
      word('ki|ai|kunstig intelligens|chatgpt'),
      word('ansøgning(en)?|cv|svar(et|ene)?'),
      word('brugt|brugte|skrevet|genereret|hjælp'),
    ),
  ],
  'criminal-record': [word('straffeattest|børneattest(en)?|straffet|dømt')],
  'background-check': [
    word('baggrundstjek(ket)?|baggrundskontrol(len)?|baggrundsundersøgelse(n)?'),
  ],
  'drug-test': [word('narkotest(en)?|stoftest(en)?|rusmiddeltest')],
  'security-clearance': [
    word('sikkerhedsgodkendelse(n)?|sikkerhedsgodkendt|sikkerhedsklarering(en)?'),
  ],
  'non-compete': [word('konkurrenceklausul(en)?|konkurrenceforbud(det)?|kundeklausul(en)?')],
  'employment-gap': [word('hul(let|ler(ne)?)? i (dit )?cv|periode(n|r|rne)? uden (arbejde|job)')],
  'reason-for-leaving': [
    word(
      'hvad (får|fik|motiverer|driver) (dig|jer)( til at)?( ville)? ((stoppe|forlade)(?=\\s*([?.!,;:*(]|$)| ((i|hos|på) )?((dit|din|jeres|nuværende|det|den) )*(job(bet)?|arbejdsgiver(en)?|stilling(en)?|firma(et)?|virksomhed(en)?|rolle(n)?|arbejdsplads(en)?))|skifte (job|arbejdsgiver))',
    ),
    word(
      '(hvorfor|årsag|grund)[^?.]{0,40}(stoppe|forlade|skifte (job|arbejdsgiver)|(søger|leder|kigger)( du)?( efter)? (et )?(nyt|andet) (job|arbejde))',
    ),
  ],
  weakness: [word('svaghed(en|er(ne)?)?|svage sider|udviklingsområde(t|r|rne)?')],
  'health-caregiving': [
    word('helbred(et)?|helbredsoplysninger(ne)?|sundhedstilstand(en)?|omsorgsansvar|pårørende'),
  ],
  'visa-sponsorship': [word('visum(met)?|arbejdsvisum(met)?|sponsorering(en)?')],
  'work-authorization': [
    word('arbejdstilladelse(n)?|opholdstilladelse(n)?|ret til at arbejde'),
    word('statsborgerskab(et)?|nationalitet'),
  ],
  // Not "lønsom", profitable: "løn" alone, or one of its compounds.
  salary: [
    word(
      '(?<!(arbejdet|arbejder|erfaring|kendskab|kompetencer?|ansvar) (med|inden for|i|for) )løn(?! (og|&) (personale|hr|regnskab|økonomi|administration)(?!\\p{L}))|vederlag(et)?|aflønning(en)?|((din|dine)( (forventede|nuværende|ønskede))?|^\\P{L}*(forventede|nuværende|ønskede)) (indkomst(er)?|kompensation)',
    ),
    part('lønønske|lønforventning|lønkrav|lønniveau|timeløn|månedsløn|årsløn'),
    earning(
      'hvor (meget|mange penge) (tjener (du|i)|(vil|ønsker|skulle|forventer|håber|regner) (du|i)( (dig|gerne|helst|mindst|at|med|omkring)){0,4} tjene)',
      'i ?dag|nu|om (måneden|året)|per (måned|år|time)|mindst|her|hos os|i (denne|din nuværende|din næste) (rolle|stilling|job)',
    ),
  ],
  relocation: [word('flytte|flytning(en)?|relokering(en)?')],
  'start-date': [
    word(
      'startdato|tiltrædelse(n)?|opsigelsesvars(el|let)|opsigelsesperiode(n)?|^\\P{L}*tilgængelig',
    ),
    word('hvornår kan du (starte|begynde)'),
    freeWhen('hvornår|dato|tidligst|jeg er|du er', 'tilgængelig'),
  ],
  'sexual-orientation': [word('seksuel orientering')],
  pronouns: [word('pronominer|stedord')],
  gender: [word('køn|kønsidentitet')],
  ethnicity: [word('etnicitet|etniske? (baggrund|oprindelse)')],
  disability: [word('funktionsnedsættelse(n|r|rne)?|handicap(pet)?')],
  accommodation: [
    part(
      'rimelig tilpasning|behov for (særlige )?hensyn|tilpasninger (i|under|ved|til) (rekrutteringsprocessen|samtalen|samtalerne|ansættelsesprocessen|jobsamtalen)',
    ),
  ],
  'veteran-status': [word('værnepligt(en)?|militærtjeneste|veteranstatus')],
  // "Alder" alone only where it begins the question: it's an English word too.
  age: [word('din alder|fødselsdato|hvor gammel'), new RegExp(`^alder(?!${LETTER})`, 'u')],
};

/*
 * Three more languages, which job boards ask in and fillfree doesn't write in: only what a board's
 * own form asks everyone, not what an employer adds.
 */

const FINNISH: Wordings = {
  salary: [part('palkkatoiv|palkkapyyn|palkkaodotu')],
  'start-date': [
    part('^\\P{L}*käytettävissä alkaen|aloituspäiv|aloitusajankoh|irtisanomisai'),
    word('milloin (voit|voisit)[^?]{0,20}aloittaa'),
    freeWhen('milloin|mistä alkaen', 'käytettävissä'),
  ],
  gender: [part('sukupuol')],
  age: [part('syntymäai|syntymäaj|syntymäpäiv'), word('ikä')],
};

const POLISH: Wordings = {
  salary: [word('wynagrodzeni[ea]|oczekiwania (finansowe|płacowe)')],
  'start-date': [
    word('^\\P{L}*dostępn(ość|y|a) od|data (rozpoczęcia|dostępności)|okres wypowiedzenia'),
    word('kiedy (możesz|mógłbyś|mogłabyś|może)[^?]{0,20}(zacząć|rozpocząć)'),
    freeWhen('kiedy', 'dostępn[yai]'),
  ],
  gender: [word('płeć')],
  age: [word('data urodzenia|wiek')],
};

const CZECH: Wordings = {
  salary: [
    word(
      '(předpokládan|očekávan|požadovan)(ý plat|á mzda)|(platov|mzdov)(á představa|é očekávání)',
    ),
  ],
  'start-date': [
    word('^\\P{L}*k dispozici od|(datum|termín) nástupu|možný nástup|výpovědní (doba|lhůta)'),
    word('kdy (můžete|můžeš|byste mohl[ai]?)[^?]{0,20}(nastoupit|začít)'),
    freeWhen('kdy', 'k dispozici'),
  ],
  gender: [word('pohlaví')],
  age: [word('datum narození|věk')],
};

/** Each language's wordings, in the order of the languages fillfree writes in, then the others. */
export const NEVER_GUESSED_WORDINGS: readonly Wordings[] = [
  GERMAN,
  FRENCH,
  SPANISH,
  DUTCH,
  PORTUGUESE,
  ITALIAN,
  SWEDISH,
  NORWEGIAN,
  DANISH,
  FINNISH,
  POLISH,
  CZECH,
];
