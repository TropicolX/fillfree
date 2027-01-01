import { describe, expect, it } from 'vitest';
import { askedIn, type Among } from './asked';
import { levelOf } from '../search';
import { jobsIn, townsAmong } from './made-up';

/* What a sentence asks for, each part by the ways people say it. */

const AMONG: Among = {
  // "Harbour" is a word of more titles than it has jobs.
  towns: townsAmong([
    ...jobsIn('Kiel, Germany', 'Bergen, Norway', 'Leeds, UK', 'Harbour, UK'),
    ...jobsIn('Kiel', 'Kiel').map((job) => ({ ...job, title: 'Harbour Pilot' })),
  ]),
  currenciesIn: (where) => (where === 'Norway' ? ['NOK', 'USD'] : ['EUR', 'CAD']),
  sources: ['Greenhouse', 'Startup Jobs', 'Ashby', 'Work at a Startup'],
};

const asked = (sentence: string) => askedIn(sentence, AMONG);

/** Every way a phrase can be said: "{last,past} week" is two, and "{my ,}visa" two. */
function waysToSay(phrase: string): string[] {
  const [, before = '', some, after = ''] = /^([^{]*)\{([^}]*)\}(.*)$/s.exec(phrase) ?? [];
  if (some === undefined) return [phrase];
  return some.split(',').flatMap((one) => waysToSay(`${before}${one}${after}`));
}

/** Every way of saying any of these asks for the same search. */
const eachAsks = (search: object, ...phrases: readonly string[]) => {
  for (const sentence of phrases.flatMap(waysToSay)) {
    expect(asked(sentence), sentence).toStrictEqual({ search, isNewest: false, isNamed: true });
  }
};

describe('what a sentence asks for', () => {
  it('is each part it names, and the words left', () => {
    eachAsks(
      {
        role: 'deckhand',
        where: 'UK or Germany',
        levels: ['graduate'],
        moving: 'helps',
        pay: { atLeast: 40_000, currency: 'EUR' },
        posted: 'week',
      },
      'Can you find me new grad deckhand jobs in the UK or Germany that help with moving, over €40k, posted this week?',
    );
  });

  it('is nothing for a title or a company', () => {
    for (const none of [
      '',
      ' ',
      'purser',
      'Northwind Freight ',
      'software engineer',
      'cook or vet',
    ]) {
      expect(asked(none), none).toBeUndefined();
    }
  });

  it('is only a title’s words where it names nothing else, a level among them', () => {
    for (const [sentence, search] of [
      ['purser jobs', { role: 'purser' }],
      ['pursers wanted', { role: 'purser' }],
      ['backend developers', { role: 'backend developer' }],
      ['show me jobs', {}],
      ['software jobs', { role: 'software' }],
      ['junior deckhand jobs', { role: 'deckhand', levels: ['junior'] }],
      ['senior purser', { role: 'purser', levels: ['senior'] }],
      ['lead cook', { role: 'cook', levels: ['lead'] }],
      ['jr. cook', { role: 'cook', levels: ['junior'] }],
      ['staff engineer', { role: 'engineer', levels: ['lead'] }],
      ['head of ferries', { role: 'ferries', levels: ['director'] }],
      ['intern', { levels: ['intern'] }],
      ['jobs on Lever', { role: 'Lever' }],
    ] as const) {
      const is = { search, isNewest: false, isNamed: false };
      expect(asked(sentence), sentence).toStrictEqual(is);
    }
  });

  it('is nothing for a text too long to be a sentence', () => {
    const ofLength = (length: number) => `cook in Kiel${' '.repeat(length - 12)}`;
    expect(asked(ofLength(200))).toBeDefined();
    expect(asked(ofLength(201))).toBeUndefined();
  });

  it('is a title’s level too, beside anything else', () => {
    for (const [level, said] of [
      ['junior', '{junior,juniors,junior-level,junior level,jr,jr.}'],
      ['mid', '{mid-level,mid level,middle-level,mid-career,mid career}'],
      ['senior', '{senior,seniors,senior-level,senior level,sr,sr.,snr,snr.}'],
      ['lead', '{lead,leads,lead-level,team lead,tech lead,technical lead}'],
      ['lead', '{senior lead,senior team lead,sr. tech lead}'],
      ['lead', '{staff,principal}{-, }level'],
      ['director', '{director,directors,director-level,senior director,head of,heads of,vp,vps}'],
      ['intern', 'intern'],
    ] as const) {
      eachAsks({ role: 'cook', where: 'Kiel', levels: [level] }, `${said} cook in Kiel`);
    }
  });

  it('is none that’s ruled out with a word between, and leaves no “recently” behind', () => {
    for (const said of ['no unpaid internships', 'no more internships'])
      expect(asked(`${said}, cook in Kiel`)?.search.levels, said).toBeUndefined();
    expect(asked('no small startups, cook in Kiel')?.search.foundOn).toBeUndefined();
    expect(asked('paid internships in Kiel')?.search).toEqual({
      where: 'Kiel',
      levels: ['intern'],
    });
    expect(asked('recently graduated cook in Kiel')?.search.role).toBe('cook');
  });

  it('is one level where a rank has two words with others between them', () => {
    expect(asked('senior account director in Kiel')?.search).toMatchObject({
      role: 'senior account',
      levels: ['director'],
    });
    expect(asked('no senior team lead roles, cook in Kiel')?.search.levels).toBeUndefined();
    expect(asked('senior or lead cook in Kiel')?.search.levels).toEqual(['senior', 'lead']);
    expect(asked('senior lead generation specialist in Kiel')?.search.levels).toEqual(['senior']);
  });

  it('is the level the filter gives the title that’s typed, so that title is found', () => {
    for (const rank of [
      ...['senior', 'sr.', 'lead', 'staff', 'principal', 'senior principal', 'senior staff'],
      ...['junior', 'intern', 'head of', 'director', 'vp', 'senior vp', 'senior vice president'],
      ...['associate', 'chief', 'trainee', 'apprentice', 'senior distinguished'],
    ])
      for (const job of ['engineer', 'data analyst', 'product manager', 'consultant', 'cook']) {
        const levels = asked(`${rank} ${job} in Kiel`)?.search.levels;
        const title = `${rank} ${job}`;
        expect(levels ?? [levelOf(title)], title).toContain(levelOf(title));
      }
  });

  it('is each of two that are joined, whichever comes first, and neither is in the title', () => {
    const rungs = [
      ...(['entry', 'junior', 'jr', 'mid', 'senior', 'sr'] as const),
      ...(['staff', 'principal', 'lead', 'director'] as const),
    ];
    const levelsOf = {
      entry: ['graduate', 'junior'],
      junior: ['junior'],
      jr: ['junior'],
      mid: ['mid'],
      senior: ['senior'],
      sr: ['senior'],
      staff: ['lead'],
      principal: ['lead'],
      lead: ['lead'],
      director: ['director'],
    } as const;
    for (const [at, one] of rungs.entries())
      for (const other of rungs.slice(at + 1))
        for (const join of ['/', ' / ', ' or ', ' and ', ', '])
          for (const [first, second] of [
            [one, other],
            [other, one],
          ] as const) {
            const said = `${first}${join}${second} engineer in Kiel`;
            const { role, levels = [] } = asked(said)?.search ?? {};
            expect([role, new Set(levels)], said).toEqual([
              'engineer',
              new Set([...levelsOf[first], ...levelsOf[second]]),
            ]);
          }
  });

  it('is no rank joined to what isn’t a level', () => {
    for (const [said, role] of [
      ['principal, posted this week, Kiel', 'principal'],
      ['school principal, £80k in Kiel', 'school principal'],
      ['principal and visa sponsorship in Kiel', 'principal'],
      ['senior or mid shift nurse in Kiel', 'mid shift nurse'],
      ['senior or mid-shift nurse in Kiel', 'mid-shift nurse'],
      ['senior or midweight designer in Kiel', 'designer'],
      ['mid-weight or senior designer in Kiel', 'designer'],
      ['senior or mid-market sales in Kiel', 'mid-market sales'],
      ['data entry/senior administrator in Kiel', 'data entry administrator'],
      ['data entry or junior clerk in Kiel', 'data entry or clerk'],
      ['order entry, senior clerk in Kiel', 'order entry clerk'],
      ['staff or senior nurse in Kiel', 'staff or nurse'],
    ] as const)
      expect(asked(said)?.search.role, said).toBe(role);
    expect(asked('posted this week, senior or principal product manager')?.search).toMatchObject({
      role: 'product manager',
      levels: ['senior', 'lead'],
    });
    expect(asked('no mid/senior engineers, cook in Kiel')?.search.levels).toBeUndefined();
  });

  it('is a level only of the titles that have it', () => {
    for (const role of [
      ...['engineer', 'developer', 'programmer', 'scientist', 'architect', 'designer', 'analyst'],
      ...['consultant', 'researcher', 'ferry engineer', 'ferry port engineer'],
    ]) {
      eachAsks({ role, where: 'Kiel', levels: ['lead'] }, `principal ${role} in Kiel`);
      eachAsks({ role, where: 'Kiel', levels: ['mid'] }, `mid ${role} in Kiel`);
      // "Staff" is a rank here where the filter has it as one, or the title typed isn't found.
      const isRank = levelOf(`staff ${role}`) === 'lead';
      eachAsks(
        {
          role: isRank ? role : `staff ${role}`,
          where: 'Kiel',
          ...(isRank && { levels: ['lead'] }),
        },
        `staff ${role} in Kiel`,
      );
    }
    for (const rank of ['vice president', 'vice-president', 'senior vice president', 'svp of'])
      expect(levelOf(`${rank} ferries`), rank).toBe('director');
    eachAsks(
      { role: 'ferries', where: 'Kiel', levels: ['director'] },
      '{,senior ,sr. ,snr ,executive ,assistant }{vice president,vice-president,vp} ferries in Kiel',
    );
    for (const role of [
      ...[
        'staff cook',
        'staff port data platform engineer',
        'principal',
        'assistant principal',
        'principal cook',
        'lead generation',
        'lead-generation specialist',
        'lead-gen rigger',
      ],
      ...['mid-ship cook', 'mid cook', 'mid market', 'mid market analyst', 'mid Atlantic cook'],
      ...[
        'senior living',
        'senior citizen centre',
        'senior center',
        'senior centre',
        'senior housing',
      ],
      ...['junior high cook', 'junior school', 'junior college cook'],
      ...['campus', 'campus cook', 'placement coordinator', 'placement cook'],
    ]) {
      eachAsks({ role, where: 'Kiel' }, `${role} in Kiel`);
    }
    // Sales leads are nobody's rank, and "principal" is one beside another, whatever the job.
    for (const role of ['leads coordinator', 'leads manager'])
      eachAsks({ role, where: 'Kiel' }, `${role} in Kiel`);
    for (const said of ['senior or principal', 'senior/principal', 'principal or senior'])
      expect(asked(`${said} product manager in Kiel`)?.search, said).toEqual({
        ...{ role: 'product manager', where: 'Kiel' },
        levels: expect.arrayContaining(['senior', 'lead']) as string[],
      });
    // Whoever runs a scheme isn't on it.
    const runs =
      '{coordinator,manager,adviser,advisor,officer,assessor,recruiter,tutor,trainer}{,s}';
    for (const role of ['internship', 'apprenticeship', 'traineeship']) {
      for (const its of waysToSay(`${role} ${runs}`)) {
        const said = asked(`${its} in Kiel`)?.search;
        expect(said, its).toEqual({ role: its.replace(/s$/, ''), where: 'Kiel' });
      }
    }
    for (const role of [
      ...waysToSay('{internship,student placement} {scheme,program,programme}{,s} coordinator'),
      ...waysToSay('{student placement,placements} officer'),
      ...waysToSay('grad{,uate} {scheme,program,programme}{,s} {coordinator,manager,officer}'),
      ...waysToSay('{grad,graduate,early career,early careers} {,program ,programme }recruiter'),
      ...waysToSay('{graduate,early careers} {sourcer,talent partner,talent acquisition partner}'),
      ...waysToSay(
        '{grad,graduate,early careers} recruit{ing,ment} {manager,partner,coordinator,specialist}',
      ),
      ...waysToSay(
        'early careers {,program ,programme }{manager,partner,specialist,adviser,advisor}',
      ),
    ]) {
      // "Scheme" is a word of a sentence, and a title is of one.
      const kept = role.replace(/ schemes?/, '').replace('careers', 'career');
      expect(asked(`${role} in Kiel`)?.search, role).toEqual({ role: kept, where: 'Kiel' });
    }
    // A graduate can be one who recruits.
    eachAsks(
      { role: 'recruitment consultant', where: 'Kiel', levels: ['graduate'] },
      '{graduate,early careers} recruitment consultant in Kiel',
    );
    // "Senior care assistant" is a care assistant.
    eachAsks(
      { role: 'care assistant', where: 'Kiel', levels: ['senior'] },
      'senior care assistant in Kiel',
    );
  });

  it('is a level no title says so, by itself', () => {
    eachAsks(
      { levels: ['graduate'] },
      ...['{,new ,recent ,fresh ,university ,college }grad{,s,uate,uates}', 'New-grad'],
      ...['grad{,uate} {scheme,schemes,program,programs,programme,programmes}'],
      ...['early{ ,-}career{,s}', 'campus {hire,hires,hiring}', 'fresher{,s}', 'fresher jobs'],
    );
    eachAsks({ levels: ['graduate', 'junior'] }, 'entry{ ,-}level{,s}');
    eachAsks(
      { levels: ['intern'] },
      ...['{,summer ,winter ,spring }internship{,s}', '{,summer }interns'],
      ...['{,summer ,industrial ,student }placement{,s}', 'a placement, please'],
      ...['placement {year,years,student,students,scheme,schemes,program,programme,programmes}'],
      ...['working student{,s}', '{coop,co-op,co-ops}'],
    );
    eachAsks({ levels: ['junior'] }, '{apprentice,trainee}ship{,s}');
    eachAsks({ levels: ['mid'] }, 'mid{,-level, level}', 'middle{ ,-}level');
    eachAsks({ levels: ['mid', 'senior'] }, 'mid{ to ,-, }senior', 'middle{ to , }senior');
    // Several are in the filter's own order.
    eachAsks({ levels: ['graduate', 'senior'] }, 'senior or new grad');
  });

  it('is a way of working', () => {
    eachAsks(
      { work: 'remote' },
      ...['remote', 'remote jobs', '{fully,full,100%,completely}{ ,-}remote', 'WFH', 'remotely'],
      ...['remote{ ,-}{first,only,friendly}{, work, working}', '{work ,working ,}from home'],
      ...['home{ ,-,}{based,office}'],
    );
    eachAsks({ work: 'hybrid' }, 'hybrid{, work, working}');
    for (const role of [
      'cloud',
      'clouds',
      'infrastructure',
      'vehicle',
      'vehicles',
      'car',
      'cars',
    ]) {
      const its = `hybrid ${role} engineer`;
      eachAsks({ role: its, where: 'Kiel' }, `${its} in Kiel`);
    }
    eachAsks({ role: 'Home Office', where: 'Kiel' }, 'jobs at the Home Office in Kiel');
    eachAsks(
      { work: 'onsite' },
      ...[
        '{,fully ,100% }on{-, ,}site',
        'in{ , the ,-}office',
        'office{ ,-}based',
        'in{ ,-}person',
      ],
    );
    eachAsks({ work: 'remote', from: 'NO' }, 'remote from Norway');
    eachAsks(
      { where: 'Anywhere', work: 'remote' },
      'remote from {,anywhere }{in,around,across,all over} the world',
    );
    // Part of a job's own name.
    eachAsks({ role: 'remote-pilot', where: 'Kiel' }, 'remote pilot{,s} in Kiel');
    eachAsks(
      { role: 'remote-sensing scientist', where: 'Kiel', work: 'hybrid' },
      'hybrid remote sensing scientist in Kiel',
    );
    for (const role of ['remote sensing scientist', 'remote pilot']) {
      expect(asked(`${role} in Kiel`)?.search.work, role).toBeUndefined();
      expect(asked(`${role} in Kiel`)?.search.role, role).toBe(role.replace(' ', '-'));
      expect(asked(`fully remote ${role} in Kiel`)?.search.work, role).toBe('remote');
    }
    // The filter holds one, so two are only words.
    eachAsks({ role: 'remote or hybrid', where: 'Kiel' }, 'remote or hybrid in Kiel');
    eachAsks({ role: 'hybrid or onsite', where: 'Kiel' }, 'hybrid or onsite in Kiel');
    eachAsks({ where: 'Kiel or remote' }, 'Kiel or remote');
  });

  it('is a visa', () => {
    eachAsks(
      { moving: 'sponsors' },
      ...['{visa,permit}{,s}', 'visa{,s} {,and ,or }sponsor{,s,ship,ships,ed,ing}', 'visa support'],
      ...['sponsor{,s,ship,ships,ed,ing}', 'sponsor{,s,ing} {a,an,my,your,the} {visa,permit}{,s}'],
      ...['sponsorship {for a visa,of visas,for me}', 'sponsors {work permits,blue card visas}'],
      ...['{skilled worker,skilled-worker,work,working,tier 2,tier-2,h1b,h-1b,blue card} visa{,s}'],
      ...['{h1b,H-1B}{, sponsor, sponsors, sponsorship, sponsoring}', '{,EU }blue card{,s}'],
      ...['tier 2 sponsorship', 'skilled worker sponsors', 'will sponsor my visa'],
      ...['companies that offer visa sponsorship'],
    );
    // Beside a title, so what's not read of it would be a word of that.
    eachAsks(
      { role: 'cook', moving: 'sponsors' },
      ...['cook {visa,permit}{,s} {sponsor,sponsors,sponsorship,support}'],
      ...['cook sponsorship {available,offered,provided,included,needed,required,necessary}'],
      ...['cook sponsorship {is,are} provided', 'cook {visa support,blue card,H1B} provided'],
      ...['cook sponsorship {is,are,please,at,for,near,from,or,and,with,that,where}'],
      ...['sponsor {me,my} cook', 'cook sponsor {visas,permits,work permits,blue cards}'],
      ...['sponsored {job,jobs,role,roles,position,positions} cook'],
      ...['sponsoring {company,companies,employer,employers} cook'],
    );
    eachAsks(
      { moving: 'could' },
      ...['licen{s,c}ed {,visa }sponsor{,s}', 'licensed to sponsor{, visa, visas}'],
      ...[
        'with a {,visa }sponsor{,ship} licen{s,c}e',
        'sponsor licence{s, holder,s holder, holders}',
      ],
      ...['{could,might,may} sponsor{, a visa, an visa, my visa}'],
    );
    // Those that aren't for a visa.
    for (const role of [
      ...['permit clerk', 'sponsorship sales', 'sponsorship manager', 'sponsor dedicated'],
      ...['visa officer', 'visa consultant', 'visa processing clerk'],
    ]) {
      eachAsks({ role, where: 'Kiel' }, `${role} in Kiel`);
    }
    for (const job of [
      ...['officer', 'manager', 'coordinator', 'consultant', 'adviser', 'advisor', 'specialist'],
      ...['clerk', 'administrator'],
    ]) {
      eachAsks({ role: `permit ${job}`, where: 'Kiel' }, `permit to work ${job}{,s} in Kiel`);
      eachAsks(
        { role: `visa immigration ${job}`, where: 'Kiel' },
        `visa and immigration ${job} in Kiel`,
      );
      eachAsks(
        { role: `relocation travel ${job}`, where: 'Kiel' },
        `relocation and travel ${job} in Kiel`,
      );
    }
    for (const job of ['processing', 'processor']) {
      eachAsks({ role: `visa ${job}`, where: 'Kiel' }, `I have visa ${job} jobs in Kiel`);
    }
    // Who has one needs none, and who has none does.
    eachAsks(
      { role: 'cook', where: 'Kiel' },
      ...['I {have,hold} {a ,my ,}{valid ,current ,}{work ,working ,student ,}visa, cook in Kiel'],
      ...['{I’m,I am} {,here ,currently }on a {student,graduate,spouse} visa, cook in Kiel'],
      ...['I’m a cook on a student visa in Kiel', 'Currently on a student visa, cook in Kiel'],
      ...['I’m a cook, on a student visa, in Kiel', 'I’m moving to Kiel on a student visa, cook'],
      'I’m looking to be a cook in Kiel on a student visa',
      ...['I have {a,my} work permit, cook in Kiel', 'with {a,my} {visa,permit}, cook in Kiel'],
      ...['I{’m, am} a cook with a visa, in Kiel', 'in Kiel, with a work permit, cook'],
      ...['I have {a German,a German work,a residence,an open working} permit, cook in Kiel'],
      ...['I{ have, already have, have got, hold,’ve,’ve got} a visa, cook in Kiel'],
      ...['I have {an H1B,an H-1B visa,a blue card,an EU blue card,a green card}, cook in Kiel'],
      ...['I have a {skilled worker,skilled-worker,tier 2,tier2} visa, cook in Kiel'],
      ...['I’m a cook with {an H1B,a blue card}, in Kiel'],
      ...['I have a {youth mobility,post-study work,working holiday} visa, cook in Kiel'],
      ...['I{’m, am} a {green card,H1B visa,visa,UK work permit} holder, cook in Kiel'],
      ...['{,an }H1B holder, cook in Kiel', '{,a }{work ,working ,}visa holder, cook in Kiel'],
    );
    eachAsks(
      { role: 'cook', where: 'Kiel', moving: 'sponsors' },
      ...['I {have no,don’t have a,dont have a,haven’t a,haven’t got a} visa, cook in Kiel'],
      ...['I {have no,don’t have a} {work permit,blue card,H1B}, cook in Kiel'],
      ...['I {do not,don’t}{, currently, yet} have a visa, cook in Kiel'],
      ...['I have not {,got }a visa, cook in Kiel'],
      // Nor do they have one that they say they need.
      ...['I have {,to }{to get,to have} a visa, cook in Kiel'],
      ...['I have offers and {need,want,require} a visa, cook in Kiel'],
      ...['I have an offer {needing,requiring} a visa, cook in Kiel'],
      ...['a cook job that requires a visa in Kiel'],
      ...['cook jobs in Kiel for {H1B,work visa} holders', 'cook jobs, visa holders in Kiel'],
      ...['I have {,a }visa {sponsor,sponsorship,support}, cook in Kiel'],
      ...['I’m a cook with a visa {sponsorship,support} need, in Kiel'],
      ...[
        'cook jobs in Kiel with a visa',
        'I’m looking for a cook {job,role,position} in Kiel with a visa',
      ],
      ...['I{’m, am} interested in cook {jobs,roles,positions,work} in Kiel with a visa'],
      ...['cook jobs {that,which} have visas in Kiel'],
    );
    // It's a company's name too, and so is "Co-op".
    eachAsks({ role: 'Visa', where: 'Kiel' }, 'jobs at Visa in Kiel', 'working for Visa in Kiel');
    eachAsks({ role: 'Co-op', where: 'Kiel' }, 'jobs at {,the }Co-op in Kiel');
  });

  it('is one named by its kind before anything, and any other before a place', () => {
    const kinds = '{skilled worker,skilled-worker,tier 2,tier2,work,working} visa{,s}';
    const others = '{H1B,H-1B,blue card,EU blue card,green card}{, visa, visas}';
    eachAsks(
      { role: 'cook', where: 'Kiel', moving: 'sponsors' },
      ...[`${kinds} cook in Kiel`, `${others} cook in Kiel`, `cook {in ,}Kiel ${others}`],
      ...['cook {visa,visas,permit,permits} Kiel', 'cook {with ,}{sponsorship,sponsored} Kiel'],
      ...['work visa sponsorship cook in Kiel', 'H1B sponsorship cook in Kiel'],
    );
    eachAsks(
      { role: 'cook', where: 'Kiel', moving: 'helps' },
      'cook {relocation,relocating,relocates} Kiel',
    );
    eachAsks({ role: 'cook', where: 'New York', moving: 'sponsors' }, 'cook visa New York');
    eachAsks(
      { role: 'cook', where: 'Bosnia and Herzegovina', moving: 'helps' },
      'cook relocation Bosnia and Herzegovina',
    );
    // There's a place after it, but not right after.
    eachAsks({ role: 'visa officer', where: 'Kiel' }, 'visa officer Kiel');
    eachAsks({ role: 'relocation officer', where: 'Kiel' }, 'relocation officer Kiel');
  });

  it('is help with moving, or with either', () => {
    eachAsks(
      { moving: 'helps' },
      ...['relocat{ion,e,es,ing}', 'moving {help,support,cost,costs,allowance}'],
      ...['companies that relocate{,s} {me,us,you}', 'relocation to a job'],
      ...['companies {,willing to ,able to ,happy to ,ready to }relocate {me,us,you}'],
      ...['relocation {support,package,packages,assistance,help,aid,allowance,cost,costs}'],
      ...['relocation{, package} {,is }provided'],
      ...['help{,s,ing} {,me ,us ,you }{,with ,to }{,my ,the }{move,moves,moving,relocation}'],
      ...['help {relocate,relocating}'],
    );
    eachAsks(
      { moving: 'either' },
      ...['visa sponsorship and relocation', 'relocation, licensed to sponsor'],
    );
    eachAsks(
      { where: 'Norway', moving: 'helps' },
      ...['help {moving,relocating} to Norway', 'relocation to Norway'],
    );
    for (const role of ['specialist', 'consultant', 'coordinator', 'team driver', 'advisor']) {
      eachAsks({ role: `relocation ${role}`, where: 'Kiel' }, `relocation ${role}{,s} in Kiel`);
    }
    // Where they're moving is only where the jobs are.
    eachAsks(
      { where: 'Norway' },
      ...['{move,moving} from Kiel to Norway', 'move to Norway from Kiel', 'I’m in Norway'],
      ...['I’m moving to Norway', 'I want to move to Norway'],
      ...['{willing,able,happy,ready,open} to {move,relocate} to Norway'],
      ...['{want,wanting,hoping,planning,looking} to {move,relocate}, in Norway'],
      ...['I’m not {willing,able} to {move,relocate}, in Norway', 'don’t want to move, in Norway'],
      ...['{relocate,relocating} to Norway', '{relocate,relocating} from Kiel to Norway'],
      ...['I{’m, am} {moving,relocating}, in Norway'],
    );
  });

  it('asks for nothing with a visa they don’t need, and keeps what else they don’t want', () => {
    eachAsks(
      { where: 'Kiel' },
      ...['{no,without,not,non,never} {,a ,an ,any ,the }visa in Kiel'],
      ...['{no,without} visa {sponsor,sponsorship,support} in Kiel', 'no permit in Kiel'],
      ...['not {need,needing,require,requiring,to need,to be,for} a visa in Kiel'],
      ...['{don,doesn}’t {need,want,require,offer} a visa in Kiel', 'dont need a visa in Kiel'],
      // However the apostrophe is typed.
      ...['don{\x27,‘}t need a visa in Kiel'],
      ...['{can,won,isn,aren}’t sponsor in Kiel', 'cannot sponsor in Kiel', 'no H1B in Kiel'],
      ...['no visa {,is }{needed,required,necessary} in Kiel', 'no permits are needed in Kiel'],
      ...['no certificate{,s} of sponsorship needed in Kiel'],
      ...['no visa {or,nor} {,a ,an ,any }{sponsorship,relocation} in Kiel'],
      ...['I don’t need a visa or sponsorship or relocation in Kiel'],
      ...['companies {not willing to,that can’t,that don’t} sponsor {,a }visa{,s} in Kiel'],
      ...['companies not sponsoring {,a }visa{,s} in Kiel'],
      ...['no relocation {,support ,package }needed in Kiel', 'without a visa to work in Kiel'],
    );
    eachAsks({ role: 'not remote', where: 'Kiel' }, 'not remote in Kiel');
    eachAsks({ role: 'no internships', where: 'Kiel' }, 'no internships in Kiel');
    for (const except of ['except', 'excepting', 'excluding', 'nothing', 'avoid', 'avoiding']) {
      eachAsks({ role: `cook ${except} senior`, where: 'Kiel' }, `cook ${except} senior in Kiel`);
    }
    eachAsks({ role: 'except internships', where: 'Kiel' }, 'anything but internships in Kiel');
    eachAsks(
      { role: 'cook other than internships', where: 'Kiel' },
      'cook other than internships in Kiel',
    );
    expect(asked('cook in Kiel, apart from internships')?.search.levels).toBeUndefined();
    for (const not of waysToSay('{not,nothing} {too,very,overly} senior, cook in Kiel')) {
      expect(asked(not)?.search.levels, not).toBeUndefined();
    }
    for (const not of [
      ...['no senior/lead roles', 'no internship/apprenticeship'],
      ...waysToSay('no senior {and,&,/} lead roles'),
      ...['no internships and apprenticeships', 'no internships, and apprenticeships'],
      ...waysToSay('no internships, apprenticeships {and,&} graduate schemes'),
    ]) {
      expect(asked(`${not}, cook in Kiel`)?.search.levels, not).toBeUndefined();
    }
    eachAsks(
      { role: 'cook', where: 'Kiel', levels: ['senior', 'lead'] },
      'senior/lead cook in Kiel',
    );
    // Said of a place, as "not" is, but a company can be called Nothing.
    expect(asked('nothing remote, cook in Kiel')?.search).toEqual(
      asked('not remote, cook in Kiel')?.search,
    );
    expect(asked('cook in Kiel, nothing in Leeds')?.search.where).toBe('Kiel');
    for (const near of ['near', 'from', 'based in']) {
      const none = `nothing ${near} Leeds, cook in Kiel`;
      expect(asked(none)?.search.where, none).toBe('Kiel');
    }
    for (const word of ['at', 'for', 'with', 'by']) {
      const company = `jobs ${word} Nothing in Kiel`;
      expect(asked(company)?.search.where, company).toBe('Kiel');
      expect(asked(company)?.search.role, company).toContain('Nothing');
    }
    eachAsks({ role: 'non-remote', where: 'Kiel' }, 'non-remote in Kiel');
    for (const [role, ...ways] of [
      ['not internships', 'not {looking for,interested in} internships'],
      ['not open internships', 'not open to internships'],
      [
        'don’t internships',
        'don’t {show me,want,need} {,any }internships',
        'I don’t want internships',
      ],
      ['no grad', 'no new grad roles'],
      ['not startup', 'not {at,in,for,working at} a startup'],
      ['don’t office', 'I don’t want to {work,be} in the office'],
      [
        'no junior or senior',
        'no junior {,role ,roles ,job ,jobs ,position ,positions }or {,a ,an ,any }senior',
      ],
      ['no junior nor senior', 'no junior nor senior roles'],
      [
        'no junior or senior or lead',
        'no junior, senior or lead{, role, roles, jobs, positions}',
        'no junior, senior, or lead roles',
        'no junior roles, senior roles or lead roles',
      ],
      ['no junior or senior or lead or hybrid', 'no junior, senior, lead or hybrid jobs'],
      ['cannot onsite', 'I cannot work onsite', 'cannot be onsite'],
      ...(['able', 'willing', 'happy', 'ready'] as const).map(
        (is) => [`not ${is} onsite`, `not ${is} to work onsite`] as const,
      ),
      ['not office', 'not based in the office'],
    ] as const) {
      eachAsks({ role, where: 'Kiel' }, ...ways.map((way) => `${way} in Kiel`));
    }
    // Each of two, whichever is said first.
    for (const other of [
      ...['new grad', 'grad', 'graduate', 'intern', 'internship', 'placement', 'apprenticeship'],
      ...['entry-level', 'entry level', 'mid', 'mid-level', 'senior', 'lead', 'director', 'hybrid'],
      ...['onsite', 'on-site', 'in-office', 'principal', 'staff', 'head of', 'vp', 'co-op'],
      ...['trainee', 'trainees', 'apprentice', 'apprentices', 'working student', 'traineeship'],
      ...['graduate scheme', 'graduate schemes', 'graduate program', 'graduate programme'],
      ...['lead program', 'lead programme', 'lead programmes', 'principal level'],
    ]) {
      expect(asked(`no ${other} or junior cooks`)?.search.levels, other).toBeUndefined();
    }
    // Those after it are what they're after.
    eachAsks(
      { role: 'no internships or cook', levels: ['junior', 'mid'], where: 'Kiel' },
      'no internships, junior or mid level cook in Kiel',
    );
    eachAsks(
      { role: 'no internships cook', levels: ['senior'], where: 'Kiel' },
      'no internships and senior cook in Kiel',
    );
    // What they have none of isn't a level.
    eachAsks(
      { role: 'no experience', levels: ['junior'], where: 'Kiel' },
      'no experience {,or }junior in Kiel',
    );
    eachAsks({ role: 'Not US', where: 'Kiel' }, 'Kiel. Not the US');
    eachAsks({ role: 'except US', where: 'Anywhere' }, 'anywhere {but,except} the US');
  });

  it('is no visa or move that isn’t needed, whichever is said first', () => {
    eachAsks(
      { role: 'cook', where: 'Kiel' },
      '{visa,permit,work permit,working visa,visa sponsorship,sponsorship,relocation} not {needed,required,necessary}, cook in Kiel',
      '{H1B,visa,visas} {is not,isn’t,are not,aren’t,isnt,arent} needed, cook in Kiel',
      'visa {or,nor,and} relocation not needed, cook in Kiel',
      'cook in Kiel, visa sponsorship is not required',
    );
    eachAsks(
      { role: 'experience not required cook', where: 'Kiel' },
      'experience not required, cook in Kiel',
    );
  });

  it('is no help with a move they’re only open to', () => {
    eachAsks(
      { role: 'cook', where: 'Kiel' },
      '{,I’m }open to {relocation,relocating}, cook in Kiel',
      '{I,I’ll,I’d,I can,I will,I could,I would} relocate, cook in Kiel',
      '{relocation,visa} support not needed, cook in Kiel',
      'relocation {package,packages,assistance,help} not needed, cook in Kiel',
    );
    eachAsks(
      { role: 'cook', where: 'Kiel', moving: 'helps' },
      'open to relocation {support,package,packages,assistance,help,aid,allowance,cost,costs}, cook in Kiel',
      'companies that can relocate {me,us,you}, cook in Kiel',
    );
    // Whoever is asked, it's them who are moved.
    for (const who of ['me', 'us', 'you']) {
      const said = asked(`cook in Kiel, I can relocate ${who}`);
      expect(said?.search.moving).toBe('helps');
    }
  });

  it('is only a title where a way of working or a level is part of one', () => {
    for (const role of [
      'care home office clerk',
      'nursing home office cook',
      'hybrid electric vehicle clerk',
      'hybrid car clerk',
      'co-op coordinator',
      'co-op program manager',
    ])
      eachAsks({ role, where: 'Kiel' }, `${role} in Kiel`);
    eachAsks({ role: 'clerk', where: 'Kiel', levels: ['intern'] }, 'co-op clerk in Kiel');
    eachAsks({ role: 'clerk', where: 'Kiel', work: 'remote' }, 'home office clerk in Kiel');
    eachAsks({ role: 'electrician', where: 'Kiel', work: 'hybrid' }, 'hybrid electrician in Kiel');
  });

  it('is a visa somebody helps with, or that an employer sponsors anyone for', () => {
    eachAsks(
      { role: 'cook', where: 'Kiel', moving: 'sponsors' },
      'jobs that help{,s} {,me ,us ,you }with {,a ,an ,my ,the }visa, cook in Kiel',
      'help{,ing} {to get,getting} a {work permit,visa,H1B}, cook in Kiel',
      'cook in Kiel with visa help',
      'cook with {,a }certificate of sponsorship in Kiel',
      'I’m a cook hoping to move to Kiel on a {skilled worker visa,blue card}',
      'I’m a cook moving to Kiel on a blue card',
      'cook jobs in Kiel, on a {work visa,work permit,sponsored visa}',
      'I’m looking to move to Kiel on a work visa, cook',
      'companies that help with sponsorship, cook in Kiel',
    );
    // Nobody’s on this one: it's on-call work.
    expect(asked('on call cook visa in Kiel')?.search.moving).toBe('sponsors');
    eachAsks(
      { role: 'cook', where: 'Kiel', moving: 'either' },
      'companies that help with visas and relocation, cook in Kiel',
    );
    eachAsks({ role: 'cook', where: 'Kiel' }, 'cook in Kiel, no help with a visa needed');
    eachAsks(
      { role: 'nurse', where: 'Kiel', moving: 'sponsors' },
      '{companies,employers} {that,which,who} {,can ,will ,would }sponsor nurses in Kiel',
      '{who,companies,employers} sponsor{,s,ing} nurses in Kiel',
      'employers who will sponsor a nurse in Kiel',
    );
    for (const role of ['sponsor relations manager', 'don’t sponsor nurse']) {
      eachAsks({ role, where: 'Kiel' }, `${role} in Kiel`);
    }
  });

  it('is a visa of the job’s, and none they have, where the job is between', () => {
    eachAsks(
      { role: 'cook', where: 'Kiel', moving: 'sponsors' },
      'do you have cook jobs with a visa in Kiel',
      'do you have cook {jobs,job,roles,role,positions,position} offering a visa in Kiel',
    );
    eachAsks(
      { role: 'experience', where: 'Kiel', moving: 'sponsors' },
      'I have experience {for,looking for,seeking} a visa in Kiel',
    );
    eachAsks({ where: 'Kiel', moving: 'sponsors' }, 'do you have work with a visa in Kiel');
    eachAsks(
      { where: 'Kiel', moving: 'sponsors' },
      'do you have visa {jobs,roles,positions} in Kiel',
    );
    eachAsks({ role: 'cook', where: 'Kiel' }, 'I have a visa, cook in Kiel');
  });

  it('is only English', () => {
    eachAsks(
      { languages: ['English'] },
      ...['English{ ,-}only', 'only {,in ,need ,needs }English', '{,in }English{ ,-}speaking'],
      ...['English speaker{,s}', 'in English', 'only English {,is }{needed,required,necessary}'],
      ...['{no,without,not,no any} German', 'no German {,is }{needed,required,skill,skills}'],
      ...['no German speaking', '{don,doesn}’t {need,require,speak,ask for} {,any }German'],
      ...['no {Dutch,French,Swedish,Norwegian,Danish,Spanish,Italian,Polish,Finnish}'],
      ...['no {Portuguese,Japanese}'],
    );
  });

  it('is how long ago they were posted, the longer of two', () => {
    eachAsks(
      { posted: 'day' },
      ...['{,posted ,added ,listed ,published ,new ,just posted }today', '{last,past} day'],
      ...['{in,within,from,since,during,over} the {last,past} 24{h, h, hour, hours, hr, hrs}'],
    );
    eachAsks(
      { posted: '3-days' },
      'yesterday',
      '{last,past} {2,3,two,three,few,couple,couple of} days',
    );
    eachAsks(
      { posted: 'week' },
      '{this,last,past} week',
      '{last,past} {4,5,6,7,four,five,six,seven} days',
      '{this,last} week’s jobs',
    );
    eachAsks(
      { posted: 'month' },
      ...['{this,last,past} month{,’s}', 'last {2,3,4,two,three,four,few} weeks'],
      ...['last {10,14,30} days', 'this week or this month'],
    );
  });

  it('is how many hours ago, or within how long', () => {
    eachAsks(
      { role: 'cook', where: 'Kiel', posted: 'day' },
      'cook posted in the {last,past} hour in Kiel',
      'cook {,posted }within {24 hours,24h,24 hrs,a day,one day,the last day} in Kiel',
    );
    eachAsks(
      { role: 'cook', where: 'Kiel', posted: '3-days' },
      'cook in the last {48,72} {hours,hrs} in Kiel',
      'cook within {2 days,a few days,a couple of days,48 hours,72h} in Kiel',
    );
    eachAsks(
      { role: 'cook', where: 'Kiel', posted: 'week' },
      'cook within {a week,one week,this week,7 days,the past week} in Kiel',
    );
    eachAsks(
      { role: 'cook', where: 'Kiel', posted: 'month' },
      'cook within {a month,2 weeks,30 days} in Kiel',
    );
  });

  it('is no more for when they can start', () => {
    eachAsks(
      { role: 'cook', where: 'Kiel' },
      'cook in Kiel, {,can ,to }{start,starting,join,joining,available,leave} today',
      'cook in Kiel, start {immediately,asap,this week,this month}',
      'cook in Kiel, start within {a,an,one,2,two,three,a few} {day,days,week,weeks,month,months}',
    );
  });

  it('is near a place, however far off they’d go', () => {
    eachAsks(
      { role: 'cook', where: 'Kiel' },
      'cook within {10 mile,10 miles,a mile,5 mi,5km,5 kms,5 kilometre,5 kilometres,5 kilometers} of Kiel',
      'cook {,about ,up to ,less than ,under }30 {minute,minutes,mins,min} from Kiel',
      'cook within {an hour,2 hours,half an hour’s drive,an hours walk} of Kiel',
      'cook within a 10 mile {radius,commute} of Kiel',
      'cook an hour’s train from Kiel',
    );
    eachAsks({ role: 'cook 20 hours', where: 'Kiel' }, 'cook 20 hours in Kiel');
    // Not the hour that's paid for.
    const pay = { atLeast: 52_000, currency: 'GBP' };
    eachAsks({ role: 'cook', where: 'Kiel', pay }, 'cook £25 an hour from Kiel');
    eachAsks({ role: 'cook', work: 'remote', pay }, 'cook £25 an hour from home');
  });

  it('is the newest first', () => {
    for (const newest of [
      ...['{,the }{latest,newest,most recent} jobs', '{recently,just,newly} {posted,added,listed}'],
      ...['{new,recent} {job,role,opening,position,listing}{,s}'],
    ].flatMap(waysToSay)) {
      const is = { search: {}, isNewest: true, isNamed: true };
      expect(asked(newest), newest).toStrictEqual(is);
    }
    for (const cook of [
      'newest cook jobs in Kiel',
      'cook in Kiel, newest first',
      'most recent first, cook in Kiel',
      'sort by newest, cook in Kiel',
      'most recently posted cook jobs in Kiel',
      'cook in Kiel, recently posted first',
      'cook jobs posted recently in Kiel',
    ])
      expect(asked(cook), cook).toStrictEqual({
        search: { role: 'cook', where: 'Kiel' },
        isNewest: true,
        isNamed: true,
      });
    expect(asked('latest first aider jobs')?.search.role).toBe('first aider');
    // "New" is a word of a name too.
    eachAsks({ role: 'business', where: 'Kiel' }, 'new business in Kiel');
  });

  it('is where they were found, of the boards there are', () => {
    eachAsks({ foundOn: 'Ashby' }, 'jobs on Ashby', 'via ashby', 'from Ashby');
    eachAsks(
      { foundOn: 'Work at a Startup' },
      ...['{,at ,in ,for ,from ,with }{,a }startup{,s}', 'start{-, }ups'],
      ...['{,at ,at a ,a ,for }start up', 'on Work at a Startup'],
      ...['{early-stage,early stage,seed,YC,series A} startups', 'an early-stage startup'],
    );
    const among = (...sources: string[]) =>
      askedIn('cook at startups', { ...AMONG, sources })?.search;
    expect(among('Startup Jobs', 'Ashby')).toEqual({ role: 'cook', foundOn: 'Startup Jobs' });
    expect(among('Ashby')).toEqual({ role: 'cook startups' });
    eachAsks(
      { role: 'commissioning start-up clerk', where: 'Kiel' },
      'commissioning {,and ,& }start-up clerk in Kiel',
    );
    eachAsks(
      { role: 'startup commissioning clerk', where: 'Kiel' },
      'startup {and,&} commissioning clerk in Kiel',
    );
    for (const said of ['start up and ', 'start-up/', 'start-up / '])
      expect(asked(`${said}commissioning clerk`)?.search.foundOn, said).toBeUndefined();
    for (const said of ['onsite', 'on-site'])
      expect(asked(`${said} startup clerk`)?.search, said).toMatchObject({
        role: 'clerk',
        work: 'onsite',
        foundOn: 'Work at a Startup',
      });
    for (const said of ['commissioning/', 'commissioning / '])
      expect(asked(`${said}start-up clerk`)?.search.foundOn, said).toBeUndefined();
    // A trial's, or a factory's.
    for (const role of [
      'dock start up clerk',
      '{site,study,trial,commissioning} {startup,start-up} clerk',
    ]) {
      for (const its of waysToSay(role)) eachAsks({ role: its, where: 'Kiel' }, `${its} in Kiel`);
    }
  });

  it('is pay, in the currency the jobs there are paid in where it says none', () => {
    eachAsks({ pay: { atLeast: 60_000, currency: 'GBP' } }, 'over £60k');
    eachAsks({ pay: { atLeast: 60_000, currency: 'EUR' } }, '60k+');
    eachAsks({ pay: { atLeast: 60_000, currency: 'CAD' } }, '$60k');
    eachAsks(
      { where: 'Norway', pay: { atLeast: 600_000, currency: 'NOK' } },
      'paying 600k in Norway',
    );
    eachAsks(
      { work: 'remote', from: 'NO', pay: { atLeast: 600_000, currency: 'NOK' } },
      'remote from Norway, 600k',
    );
    // Another number is no pay, but one after it can be.
    eachAsks(
      { role: '2027', where: 'Kiel', pay: { atLeast: 60_000, currency: 'GBP' } },
      'starting 2027, £60k in Kiel',
    );
  });
});

describe('the words left of a sentence', () => {
  const left = (sentence: string) => asked(`${sentence} in Kiel`)?.search.role;

  it('are those a title or a company could have', () => {
    for (const sentence of [
      '{can,could,would} you {show,give,find,get,tell,help,bring} {me,us} cook jobs',
      'please show me all the cook jobs that are available',
      'I{’m, am} a cook',
      'I{’d, would} {like,love} a cook job',
      'I {want,need} to cook',
      '{looking,look,searching,search,hunting} for a job as a cook',
      'a cook {which,who,whose,that,with,having,within,via,near,around,from,of,by,as,at} jobs',
      'cook {opening,vacancy,opportunity,listing,gig,career,role,position,job}',
      'cook {openings,vacancies,opportunities,listings,gigs,careers,roles,positions}',
      'cook {offer,offers,offering,working,based,available,posted,only,also,now,there,level,levels}',
      '{company,companies,employer,employers} {providing,provides,provide,giving,gives} cook jobs',
      '{company,companies,employer,employers} {hiring,hire,hires} a cook',
      '{company,companies,employer,employers} offering a cook job',
      'jobs offered to a cook',
      '{the,any,all,some,my,your,our,this,best,top,good,great,starting} cook',
      '{show,find,get,give} a cook job',
      '{I,we,you,they} {have,has,want,need,will,do,are,is,am} a cook job',
      '{are there any,is there a} cook opening',
      '{what,where,which,who,how} cook',
      '{what,who,where,how}{’s,’re} cook',
      'open to cook',
      'I’m interested in cook',
      'but cook',
      'who would hire a cook',
      'cook jobs {right now,at the moment,currently,for me,for us}',
      '{full-time,full time,permanent} cook',
      'cook {timezone,timezones}',
      'cook jobs {accept,accepts,accepting} candidates',
      '{eligible,authorized,authorised} to work as a cook',
      '“cook” jobs!',
      '{must,should} be a cook',
      '{prefer,preferred,preferably,ideally,maybe,perhaps,possibly,either,both,even,just} cook',
      'cook {too,still,ok,okay,fine,if possible,so,then,this year,asap,thanks,thank you}',
      '{hi,hello,hey}, cook',
      'jobs that {let,lets} me cook',
      'I {hold,have} an {Irish,Italian,Chinese,French} passport, cook',
      '{Irish,Italian} passport holder, cook',
      '{Irish,Italian} citizen{,ship}, cook',
      '{the ,a ,}right to work, cook',
      '{graduated,graduating,studied,studying}, cook',
      'employed as a cook',
      'a cook {somewhere,anything}',
      'cook jobs in {any,a} {,big ,major }{city,town}',
      'cook jobs in {big,major} cities, or',
      'cook, not {just,only}',
      'I’m a {,first year ,second-year ,third year ,final year ,last year }student in Leeds, cook',
      'a student {at,from,in} Leeds, cook',
      'I {graduated,studied} {at,from,in} Leeds, cook',
      '{employed,self-employed,self employed} in Leeds, cook',
      '{graduating,studying,employed} {at,from,in} Leeds, cook',
      'a student {looking for,searching for,seeking,and,with} cook jobs',
    ]) {
      eachAsks({ role: 'cook', where: 'Kiel' }, `${sentence} in Kiel`);
    }
    // What's read is a gap: "in" says nothing of what's after it.
    eachAsks(
      { role: 'harbour pilot', posted: 'week' },
      'posted {in,since,during,over} the last week harbour pilot',
    );
    // One that's still being typed.
    for (const so of waysToSay('cook jobs {in,near,around,within,from,at}')) {
      expect(asked(so)?.search, so).toStrictEqual({ role: 'cook' });
    }
    expect(left('companies hiring cooks')).toBe('cook');
    expect(left('city planner')).toBe('city planner');
    expect(left('a city planner')).toBe('city planner');
    expect(left('jobs')).toBeUndefined();
    expect(left('student officer')).toBe('student officer');
  });

  it('have no “I’ll” or “there’s”, however the apostrophe is typed', () => {
    const said = [
      'I’ll',
      'I’d',
      'we’re',
      'you’ve',
      'they’re',
      'it’s',
      'that’s',
      'there’s',
      'here’s',
    ];
    for (const word of [...said, 'let’s', 'I\x27d', 'we‘re']) {
      eachAsks({ role: 'cook', where: 'Kiel' }, `${word} a cook job in Kiel`);
    }
  });

  it('have those of a sentence that are a title’s beside another', () => {
    for (const role of [
      ...['social work', 'youth work', 'shift work', 'field work', 'senior living cook'],
      ...['assisted living', 'independent living', 'company driver', 'company nurse'],
      ...['company secretary', 'career coach', 'career adviser', 'career advisor'],
      ...['level designer', 'work coach', 'job coach', 'hire controller'],
      ...['career consultant', 'career counsellor', 'career counselor'],
    ]) {
      expect(left(role), role).toBe(role);
    }
    expect(left('company drivers')).toBe('company driver');
    expect(left('work coaches')).toBe('work coach');
    expect(left('football coaches')).toBe('football coach');
    for (const role of [
      ...['sales executive', 'warehouse operative', 'customer service representative'],
      ...['sales rep', 'paralegal', 'apprentice', 'trainee', 'paramedic', 'attorney', 'barista'],
      ...['farm hand', 'RN'],
    ])
      expect(left(`${role}s`), role).toBe(role);
    expect(left('medical secretaries')).toBe('medical secretary');
    expect(left('midwives')).toBe('midwife');
    expect(left('waitresses')).toBe('waitress');
    expect(left('foremen')).toBe('foreman');
    expect(left('recent cook jobs')).toBe('cook');
    expect(left('careers advisers')).toBe('career adviser');
    expect(left('career in the company')).toBeUndefined();
  });

  it('have “live” in a title, but not where they say where they live', () => {
    expect(left('live sound cook')).toBe('live sound cook');
    expect(left('live-in cook')).toBe('live-in cook');
    for (const said of [
      ...['jobs near where I live', 'and I currently live here', 'I now live here'],
      ...['I want to live here', 'I work and live here'],
    ]) {
      expect(left(`cook ${said}`)?.split(' ')).not.toContain('live');
    }
    for (const said of ['im a cook', 'living here, cook', 'I’m living here, cook']) {
      expect(left(said)?.split(' ')).not.toContain(said.split(' ')[0]);
      expect(left(said)?.split(' ')).not.toContain('living');
    }
  });

  it('have IT, and not “it”', () => {
    for (const said of ['IT support', 'it support', 'IT', 'it jobs']) {
      expect(left(said), said).toBe(said.replace(' jobs', ''));
    }
    expect(left('jobs in it')).toBe('IT');
    for (const does of [
      ...['is remotely ok', 'was', 'has', 'does', 'doesn’t', 'can', 'could', 'must', 'should'],
      ...['will', 'would', 'gives', 'helps', 'needs', 'offers', 'pays'],
    ]) {
      expect(left(`cook, it ${does}`), does).not.toMatch(/\bit\b/);
    }
    expect(left('cook, if it sponsors a visa')).toBe('cook');
    for (const said of ['well paid cook', 'highly-paid cook', 'cook, if it pays well'])
      expect(left(said), said).toBe('cook');
    expect(left('paid media manager')).toBe('paid media manager');
  });

  it('are as a title has them: one engineer, not several', () => {
    for (const one of [
      ...['backend developer', 'driver', 'doctor', 'florist', 'dietitian', 'night analyst'],
      ...['accountant', 'agent', 'care aide', 'architect', 'associate', 'chef', 'clerk', 'cook'],
      ...['guard', 'maid', 'mechanic', 'nurse', 'pilot', 'student', 'vet'],
    ]) {
      expect(left(`${one}s`), one).toBe(one);
    }
    expect(left('sales')).toBe('sales');
    for (const swe of ['SWE', 'swes', 'SDE', 'sdes']) {
      expect(left(`junior ${swe}`), swe).toBe('software engineer');
    }
    expect(left('platform engineering')).toBe('platform engineer');
    expect(left('engineering manager')).toBe('engineering manager');
  });

  it('start and end with no “or” or “and”', () => {
    expect(left('or cook and')).toBe('cook');
    expect(left('cook or purser')).toBe('cook or purser');
    expect(left('cook and purser')).toBe('cook purser');
  });
});
