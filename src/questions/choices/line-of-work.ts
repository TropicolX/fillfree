import type { Where } from '../../bank/entry';
import type { Profile } from '../../profiles/profile';
import { AT_A_DESK } from './at-a-desk';
import { ON_YOUR_FEET } from './on-your-feet';

/** What a story was about, by the line of work it comes from. */
export const BY_WORK = { ...AT_A_DESK, ...ON_YOUR_FEET };

export type LineOfWork = keyof typeof BY_WORK;

/** Words as a title has them, each whole. */
const any = (...words: readonly string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join('|')})(?![\\p{L}\\p{N}])`, 'iu');

/** Not where one of these words comes just before, which makes it another line of work, or none. */
const notAfter = (words: string) => `(?<!(?<![\\p{L}\\p{N}])(?:${words}) )`;

/**
 * What a title says somebody does, tried in this order, as one word can be in two: a "sales
 * assistant" is in a shop and a "sales executive" isn't, and a "data engineer" writes software. Only
 * where a line's choices would fit: a swimming teacher's pupils have no worksheets, and a product
 * manager may have no page to draw, so neither is here, and they're given `FOR_ANYONE`'s.
 */
const SAYS: readonly (readonly [LineOfWork, RegExp])[] = [
  [
    'teaching',
    any(
      `${notAfter('graduate|undergraduate|postgraduate|university')}(?:teaching|classroom|learning support) assistant`,
      `${notAfter('tuition|infant|toddler|child care|childcare|day care|daycare|swim|swimming|soccer|football|tennis|dance|ballet|yoga|pilates|fitness|piano|guitar|violin|drums?|voice|singing')}teacher`,
    ),
  ],
  [
    'service',
    any(
      `${notAfter('inside|outside|territory|field|remote|branch|membership|insurance|financial|estate')}sales (?:assistant|associate|supervisor|clerk|crew)`,
      '(?:shop|store|retail|counter|checkout|deli|grocery|bakery|produce|meat|seafood) (?:assistant|associate|supervisor|clerk|crew)|food service (?:worker|assistant|associate)',
      '(?:store|(?<!machine )shop|restaurant|cafe|café|bar|kitchen|retail) (?:(?:assistant|deputy) )?(?:manager|supervisor|leader|porter|assistant|server|staff)',
      'barista|bar ?tender|waiter|waitress|waiting staff|chef(?! (?:de (?!partie|cuisine)|d[’\x27]))|cook|cashier|salesperson|key ?holder|front of house|kitchen staff|busser',
    ),
  ],
  [
    'care',
    any(
      `${notAfter('nursery|veterinary|vet')}(?:nurse|nursing)|midwife|paramedic|doctor|physician|${notAfter('tree|veterinary|vet')}surgeon|phlebotomist|radiographer|(?:physio|physical |occupational )therapist`,
      `(?:home |health|healthcare |health care |nursing |medical |patient )?${notAfter('customer|client|child|day|animal|pet|veterinary|vet|lawn|plant|skin|car')}(?:care|healthcare|health care|nursing|medical) (?:assistant|worker|aide|technician)`,
      `home health aide|support worker|${notAfter('foster')}carer|care ?giver`,
    ),
  ],
  [
    'hands',
    any(
      `${notAfter('data')}warehouse|${notAfter('bus|minibus|coach|train|tram')}driver|courier|fork ?lift|picker|packer|loader|labourer|laborer|material handler|(?:warehouse|production|machine|plant|crane|cnc|process) (?:operative|operator)`,
      `electrician|plumber|carpenter|joiner|welder|mechanic|machinist|fitter|roofer|bricklayer|${notAfter('product|ai|agent|web|website|community|business|team|brand')}builder|rigger|assembler|${notAfter('software|applications?|website')}maintenance \\p{L}+`,
      `${notAfter('it|social|human')}(?:service|field|hvac|installation|automotive|electrical|production|manufacturing|assembly) (?:technician|worker)`,
    ),
  ],
  [
    'design',
    any(
      '(?:product|ux|ui|web|graphic|visual|interaction|digital|(?:ux|ui) ?/ ?(?:ux|ui)) designer',
      '(?:head|director|vp) of design|art director',
    ),
  ],
  [
    'software',
    any(
      `software (?:\\p{L}+ )?(?:engineer|engineering|developer|development|architect|tester)|${notAfter('business|sales|market|product|project|content|curriculum|course|learning|elearning|training|program|property|estate|land')}developer|${notAfter('cnc|cmm|nc|cam|plc|robot|statistical')}programmer|dev ?ops|sre|site reliability|front ?-?end|back ?-?end|full ?-?stack`,
      '(?:data|data warehouse|machine learning|ml|ai|cloud|platform|infrastructure|qa|mobile|web|embedded|firmware|android|ios|integration) engineer',
      'qa (?:analyst|tester|lead)',
    ),
  ],
  [
    'data',
    any(
      '(?:data|research|statistical|insights?|quantitative|bi|business intelligence|analytics) (?:analyst|scientist|associate|assistant|engineer)',
      'data scientist|statistician|research (?:scientist|fellow)|analytics \\p{L}+',
    ),
  ],
  [
    'selling',
    any(
      'sales|marketing|marketer|business develop(?:ment|er)|account (?:executive|manager|director)|customer (?:success|service|support|care)',
      'call cent(?:re|er)|(?:client|member|phone|chat) support (?:agent|specialist|representative)|media buyer|social media|seo|copy ?writer|(?:brand|community|content|campaign) manager|telesales|fund ?raiser',
    ),
  ],
  [
    'office',
    any(
      `account(?:ant|ing|s)|book ?keeper|payroll|${notAfter('night')}audit(?:or)?|treasury|${notAfter('it|systems?|server|network|database|platform|application|security|cybersecurity|infrastructure|cloud|linux|windows|azure|basis|salesforce|servicenow|sharepoint|jira')}(?:admin|administrator)|administrative|administration|${notAfter('traffic|flight|pest|quality|production|materials?|network')}controller`,
      'finance|financial|secretary|receptionist|clerk|office (?:manager|assistant|coordinator|administrator)|(?:executive|personal|virtual|legal|programme|program|project) assistant|co-?ordinator',
      'human resources|hr (?:manager|officer|assistant|administrator|advisor|adviser|generalist|director|specialist|associate)|recruiter|paralegal|(?:project|program|programme|operations|procurement|compliance|contracts?) (?:manager|officer|analyst|administrator|lead|associate|assistant|support)|buyer',
      '(?:business|credit|risk|policy) analyst',
    ),
  ],
  [
    'data',
    any(
      `${notAfter('behaviou?r(?:al)?|it|systems?|security|cyber|cybersecurity|soc|noc|network|support|desk|functional|applications?|technical|technology|configuration|test|testing|qc|lab|laboratory|asbestos|language|response|threat|malware|vulnerability|protection')}analyst`,
    ),
  ],
];

/** The line of work a job's title says, or none where it says none of them. */
export const lineOf = (title: string): LineOfWork | undefined =>
  SAYS.find(([, says]) => says.test(title))?.[0];

/**
 * The line of work at a place a story is from: what their jobs there say, the first on their resume
 * that says any, or studying where it's a school. None for anywhere else, as what somebody does in
 * their own time isn't told by their job.
 */
export function workAt(
  where: Where | undefined,
  profile: Pick<Profile, 'experience'> | undefined,
): LineOfWork | undefined {
  if (where?.kind === 'school') return 'student';
  if (where?.kind !== 'job') return undefined;
  return profile?.experience
    .filter(({ company }) => company === where.name)
    .map(({ title }) => lineOf(title))
    .find((line) => line !== undefined);
}
