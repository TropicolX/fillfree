import { AT_A_DESK } from './at-a-desk';
import { ON_YOUR_FEET } from './on-your-feet';

/** What a story was about, by the line of work it comes from. */
export const BY_WORK = { ...AT_A_DESK, ...ON_YOUR_FEET };

export type LineOfWork = keyof typeof BY_WORK;

/** Words as a title has them, each whole, with its plural. */
const any = (...words: readonly string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join('|')})s?(?![\\p{L}\\p{N}])`, 'iu');

/**
 * What a title says somebody does, tried in this order, as one word can be in two: a "sales
 * assistant" is in a shop and a "sales executive" isn't, and a "data engineer" writes software.
 */
const SAYS: readonly (readonly [LineOfWork, RegExp])[] = [
  ['teaching', any('nursery nurse', 'school business manager', 'teaching', 'teacher', 'tutor')],
  [
    'service',
    any(
      '(?:sales|shop|store|retail|floor|counter) (?:assistant|associate|advisor|adviser|worker|supervisor|manager)',
      '(?:assistant|deputy|general) (?:store|shop) manager',
      'kitchen (?:porter|assistant|manager)|(?:crew|team) member|front of house|cabin crew|flight attendant',
      'barista|bar ?tender|bar staff|waiter|waitress|waiting staff|chef|cook|cashier|host(?:ess)?|server',
      'house ?keep(?:er|ing)|hotel \\p{L}+|restaurant \\p{L}+|caf[eé] \\p{L}+|hair ?(?:dresser|stylist)|beautician|steward(?:ess)?',
      'retail|hospitality|catering',
    ),
  ],
  [
    'care',
    any(
      'nurse|nursing|midwife|paramedic|doctor|physician|surgeon|dentist|dental \\p{L}+|pharmacist|pharmacy \\p{L}+',
      '(?:care|support|healthcare|health care|nursing|key) (?:assistant|worker|aide|manager)|carer|care ?giver|health visitor',
      '(?:physio|occupational |speech |massage )?therapist|radiographer|phlebotomist|clinical \\p{L}+|veterinary \\p{L}+|optometrist|social worker',
    ),
  ],
  [
    'hands',
    any(
      'warehouse|driver|courier|fork ?lift|picker|packer|operative|loader|labourer|laborer|(?:machine|plant|production|crane) operator',
      'electrician|plumber|carpenter|joiner|welder|mechanic|machinist|fitter|roofer|painter|decorator|bricklayer|builder|handyman|rigger|deckhand',
      'cleaner|cleaning|janitor|caretaker|gardener|landscaper|farm \\p{L}+|maintenance|construction|site (?:manager|supervisor)|assembler|assembly',
      '(?:service|field|maintenance|hvac|installation|automotive|electrical) technician|security (?:guard|officer)|production (?:worker|assistant)',
    ),
  ],
  [
    'data',
    any(
      '(?:data|research|statistical|insight|quantitative|bi|business intelligence|product) (?:analyst|scientist|associate|assistant|fellow)',
      'scientist|researcher|statistician|post ?doc(?:toral)?(?: \\p{L}+)?|lab(?:oratory)? \\p{L}+|biologist|chemist|physicist|economist|analytics',
    ),
  ],
  [
    'design',
    any(
      '(?:product|ux|ui|ux ?/ ?ui|ui ?/ ?ux|web|graphic|visual|interaction|brand|motion|service|digital) designer|ux|ui',
      'product (?:manager|owner|lead|management)|(?:head|director|vp) of (?:product|design)|art director|illustrator|animator|creative director',
      'designer',
    ),
  ],
  [
    'software',
    any(
      'software|developer|programmer|dev ?ops|sre|site reliability|front ?-?end|back ?-?end|full ?-?stack|coder|web ?master|cto',
      '(?:data|machine learning|ml|ai|cloud|platform|security|systems?|network|infrastructure|qa|test|automation|mobile|web|embedded|firmware|solutions|android|ios|integration) engineer',
      '(?:system|systems|network|database|it) administrator|it (?:support|technician|manager)|qa|tester|(?:software|solutions|cloud|technical) architect|engineering manager',
    ),
  ],
  [
    'selling',
    any(
      'sales|marketing|marketer|business development|account (?:executive|manager|director)|customer (?:success|service|support|care|experience)(?: \\p{L}+)?',
      'call cent(?:re|er)(?: \\p{L}+)?|support (?:agent|specialist|representative)|social media|seo|content (?:\\p{L}+ )?(?:writer|creator|manager|strategist)|copy ?writer',
      'brand|community manager|public relations|pr|communications|fund ?rais(?:er|ing)|estate agent|real estate|growth|telesales|advertising|e-?commerce',
    ),
  ],
  [
    'office',
    any(
      'account(?:ant|ing|s)|book ?keeper|financ(?:e|ial)|payroll|audit(?:or)?|tax|treasury|admin|administrator|administrative|administration',
      'secretary|receptionist|clerk|office|(?:executive|personal|virtual|legal|programme|program|project) assistant|co-?ordinator|human resources|hr|recruit(?:er|ment|ing)|talent|people (?:partner|operations)',
      'paralegal|legal|lawyer|solicitor|attorney|counsel|(?:project|program|programme|operations|procurement|compliance|risk|contracts?|change|delivery) \\p{L}+|operations|buyer|procurement|compliance',
      '(?:business|financial|credit|risk|policy) analyst|consultant|underwriter|claims|insurance|civil servant|planner|scrum master|bank(?:er|ing)?|event (?:manager|planner)',
    ),
  ],
  [
    'teaching',
    any(
      'lecturer|professor|instructor|learning support|childcare|child ?minder|nanny|educator|early years|head ?teacher|school \\p{L}+|youth worker',
    ),
  ],
  ['student', any('student|undergraduate|pupil')],
];

/** The line of work a job's title says, or none where it says none of them. */
export const lineOf = (title: string): LineOfWork | undefined =>
  SAYS.find(([, says]) => says.test(title))?.[0];
