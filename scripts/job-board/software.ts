import { plain } from '../../src/engine/fit';

/*
 * Which jobs are software work, from their titles alone: no board has a field that says it, and
 * an employer's departments are its own words. The first of these that answers wins:
 * - a role that's never it, whatever it's beside ("Recruiter, Software Engineering"), or a
 *   developer of land or a business;
 * - a title that says it outright ("Software Engineer", "Full-Stack Developer");
 * - a field that others engineer ("Mechanical Engineer", "Sales Engineer"), which isn't;
 * - a field software shares with others, before a role or after it ("Platform Engineer",
 *   "Senior Engineer, Payments"), or a role that's software's where nothing says otherwise.
 *
 * Engineers who sell or support software ("Solutions Engineer", "Support Engineer") aren't taken.
 * It was made by reading 6,700 real titles, then tried on 6,400 others: of the 613 it took, 16
 * weren't software, and it left out 17 that were. Most of those are put right since.
 */

/** Roles that aren't an engineer's, and paid-by-the-task work that borrows an engineer's title. */
const ANOTHER_ROLE = new RegExp(
  `\\b(${[
    'recruiter|sourcer|talent acquisition|account executive|product owner|scrum master',
    '(product|program|programme|project|account|sales|marketing|community|partner|office) manager',
    'expansion manager|designer|writer|instructor|teacher|teaching|lecturer|professor|tutor|trainer',
    'auditor|counsel|attorney|paralegal|accountant|technician|machinist|mechanic|nurse|coder',
  ].join('|')})\\b`,
);

/**
 * A developer or programmer in the languages of the countries it's read for: on its own, or
 * joined to what's developed, where that's software's ("Softwareentwickler", not
 * "Projektentwickler" or "Elektronikentwickler").
 */
const ELSEWHERE = [
  '(software|mjukvaru|programvare|webb?|app|anwendungs|applikations|applicatie|system|systeem' +
    '|datenbank|database|front ?end|back ?end|full ?stack|java|php|python|sap|abap|spiele|spel' +
    '|game|mobile|cloud|firmware|api)?' +
    '(entwickler(in|innen)?|ontwikkelaar|utvecklare|utvikler|udvikler)',
  'developpeu(r|se)|desarrollador(a|es)?|desenvolvedor(a|es)?|sviluppat(ore|ori|rice)',
  'programista|programador(a|es)?|programmat(ore|ori|rice)|programmeu(r|se)|programmierer(in)?',
].join('|');

/** Developers of land, people or a business, in those languages: "Développeur commercial". */
const DEVELOPS_ANOTHER = [
  /\b(projekt|project|personal|geschafts|unternehmens|immobilien|vastgoed|organisations|affars|forretnings) (entwickler(in)?|ontwikkelaar|utvecklare|utvikler|udvikler)\b/,
  /\b(developpeu(r|se)|desarrollador(a)?|desenvolvedor(a)?|sviluppat(ore|rice))( \w+){0,3} (commercial|commerciale|comercial|affaires|negocios?|business|foncier|immobilier|immobiliare|inmobiliari[oa]|imobiliari[oa])\b/,
];

/** What other engineers and developers work on, wherever in the title it's said. */
const ANOTHER_FIELD = [
  'electric(al)?|electronics?|mechanical|mechatronics?|hardware|manufacturing|civil|structural',
  'chemical|nuclear|reactor|process|industrial|quality|supplier|supply chain|sourcing|facilit(y|ies)',
  'equipment|materials?|metallurgy|thermal|thermo|turbomachinery|battery|batteries|rf|analog',
  'power(?! (bi|platform|apps|automate))',
  'asic|fpga|silicon|soc|dft|circuit|pcb|optical|optics|photonics?|laser|acoustics?|propulsion',
  'aerospace|aeronautical|avionics|flight|aircraft|powertrain|marine|piping|drilling|petroleum',
  'mining|geotechnical|environmental|ehs|hvac|plumbing|building|construction|implementation',
  'commissioning|maintenance|packaging|validation|biomedical|clinical|laboratory|lab|bioprocess',
  'cnc|cmm|plc|controls?|welding|physical|real estate|property|business(?! intelligence)|curriculum',
  'franchise|formulation|assay|combustion|test|data (hall|cent(er|re))|go to market|gtm',
  // The same in other languages.
  'sps|elektronik|elektro|elektrotechnik|mechanik|maschinenbau|electronique|electrique|mecanique',
  'electronic[oa]|electric[oa]|mecanic[oa]|elettronic[oa]|meccanic[oa]|maquinas|macchine|maszyn',
].join('|');

/**
 * What else is developed, and work with developers that isn't theirs. A software word before it
 * says otherwise: "AI Product Developer".
 */
const NOT_ITS_DEVELOPERS =
  '(product|brand|recipe|menu|food|housing|fund|workforce|instructional|e ?learning) developers?' +
  '|developers? (relations|advocates?|advocacy|evangelists?|education|community|success|partnerships?)';

/** The same, but only before the role: after it, it's who the software is for. */
const BEFORE_ONLY =
  'field|sales|presales|pre sales|value|solutions?|support|service|services|customer|energy|safety|land|market|marketing|content|course|training|leadership|talent|compliance|core|email|(?<!(machine|deep|reinforcement|representation) )learning';

const says = (words: string) => new RegExp(`\\b(${words})\\b`);
const OTHERS = says(`${ANOTHER_FIELD}|${NOT_ITS_DEVELOPERS}`);
const OTHERS_BEFORE = says(`${ANOTHER_FIELD}|${BEFORE_ONLY}`);

const ROLE = `(engineers?|engineering|developers?|programmers?|${ELSEWHERE})`;

/** Before a role, software's own words. */
const ITS_OWN = [
  'software|firmware|front ?end|back ?end|full ?stack|web|mobile|ios|android|macos',
  'machine learning|deep learning|ml|mlops|ai|artificial intelligence|genai|llm|computer vision',
  'data|databricks|snowflake|etl|java|javascript|typescript|python|go|golang|rust|kotlin|swift',
  'ruby|rails|php|laravel|scala|elixir|node ?js|react|angular|vue|svelte|flutter|django|graphql',
  'embedded|kubernetes|servicenow|salesforce|sap|abap',
  'wordpress|shopify|unity|unreal|solidity|smart contract|forward deploy(ed)?',
].join('|');

/** Its own words, then up to three more, then a role: "AI Platform Engineer". */
const OWN_ROLE = new RegExp(`\\b(${ITS_OWN})( \\w+){0,3}? ${ROLE}\\b`);

/** The other way round, as Romance languages say it: "Développeur Java". */
const ROLE_OWN = new RegExp(`\\b(${ELSEWHERE})( \\w+){0,3}? (${ITS_OWN})\\b`);

/** Titles that say it outright, whatever else is in them. */
const SAYS_SO = [
  /\bsoftware( \w+){0,2} (engineers?|developers?|programmers?)\b/,
  /\b(software|java|cloud native|front ?end|back ?end) architect\b/,
  /\bsoftware (development|intern|internship|apprentice|trainee|graduate|lead)\b/,
  /\b(sde|swe|sdet|sre|devops|devsecops|site reliability|member of technical staff)\b/,
  /\b(qa( automation)?|test automation|automation test|automated test) (engineer|developer)s?\b/,
  // The same in the languages of the countries it's read for.
  /\b(software|anwendungs)entwicklung\b/,
  /\b(software ?(entwicklungs)?ingenieur(in)?|entwicklungsingenieur(in)? software)\b/,
  /\b(ingenieur( ?e)? (logiciels?|etudes et developpement)|ingenier[oa] de software|engenheir[oa] de software)\b/,
];

/** Languages whose names lose their marks in plain words: "C#" would be "c". */
const MARKED_LANGUAGE =
  /(?:^|[^\w])(?:\.net|c#|c\+\+|f#)(?=[^\w]|$)[^,|–—]{0,40}\b(?:engineer|developer|programmer)s?\b/i;

/** Fields software shares with others. */
const SHARED = [
  'platform|cloud|infrastructure|infra|security|cyber ?security|cyber|threat|iam|appsec|linux|kernel',
  'compiler|algorithms?|database|storage|distributed systems|file systems?|nlp|perception|blockchain|crypto',
  'cryptography|protocols?|api|integrations|analytics|agents?|agentic|product|growth|founding',
  'research|game|gameplay|graphics|rendering|ui|ux|developer|release|search|payments|observability',
  'internal tools',
].join('|');
const BEFORE = new RegExp(`\\b(${SHARED})( \\w+){0,3}? ${ROLE}\\b`);
const AFTER = new RegExp(
  `\\bengineer( (i|ii|iii|iv))? (${ITS_OWN}|${SHARED}|applications? software)\\b(?! (support|sales|marketing)\\b)`,
);

/** A role that's software's where nothing says it's another's. */
const ALONE =
  /\b(engineering (manager|lead)|(director|head|vp|vice president)( of)? engineering|(?<!\b(nc|cad ?cam|machine|av|lighting) )programmers?|developers?(?! (experience|support)))\b/;

/** Not a developer of something said and not software's: "Desarrollador de producto". */
const ALONE_ELSEWHERE = new RegExp(
  `\\b(${ELSEWHERE})\\b(?! (de|di|do|da|del|des|du|d) (?!software|logiciels?|applicati|aplica|app|sistemas?|videojuegos|jogos|giochi))`,
);

/** Whether a job is software work, by its title. */
export function isSoftware(title: string): boolean {
  const words = plain(title);
  if (ANOTHER_ROLE.test(words) || DEVELOPS_ANOTHER.some((other) => other.test(words))) return false;
  if (MARKED_LANGUAGE.test(title) || SAYS_SO.some((pattern) => pattern.test(words))) return true;
  // Not where another field's word comes between: "Mobile Building Engineer".
  const own = [OWN_ROLE, ROLE_OWN].flatMap((pattern) => pattern.exec(words)?.[0] ?? []);
  if (own.some((said) => !OTHERS_BEFORE.test(said))) return true;
  if (OTHERS.test(words)) return false;
  return [BEFORE, AFTER, ALONE, ALONE_ELSEWHERE].some((pattern) => {
    const said = pattern.exec(words);
    // What's before the role, wherever it starts: "Business and Product Developer".
    return said !== null && !OTHERS_BEFORE.test(words.slice(0, said.index + said[0].length));
  });
}
