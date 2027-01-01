import { fitWords } from '../../engine/fit';
import { BankEntry } from '../../bank/entry';
import { settle } from '../../bank/settle';
import type { Answers } from '../../engine/plan';
import { SETTLE_STEP, type FormPage } from '../../engine/run';
import { MessageError } from '../../messaging/protocol';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { createApplication, type PanelServices, type Seen } from './application';
import type { World } from './panel-world';
import { recordsOf } from './records-world';
import { reasonsOf } from './voice-world';

/*
 * The stand-ins the side panel's tests share: a made-up person beside a made-up employer's
 * form, read and filled in memory, with what was asked of each stand-in kept.
 */

export const PERSON: Answers = {
  profile: Profile.parse({
    id: 'p1',
    createdAt: 1,
    updatedAt: 1,
    name: 'Harbour work',
    contact: { fullName: 'Linnea Haverkamp', email: 'linnea.h@example.com' },
  }),
  saved: [],
  workIn: null,
};
export const NOBODY: Answers = { profile: undefined, saved: [], workIn: null };

export const field = (id: string, label: string, more: Partial<Field> = {}): Field => ({
  id,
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

export const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e2', 'Last name'),
  field('e3', 'Email', { kind: 'email' }),
  field('e4', 'Will you now or in the future require visa sponsorship?'),
  field('e5', 'What draws you to working on the water?', { kind: 'longText' }),
];

export const TITLE = 'Harbour Pilot at Practice Studio';
export const AT = new Date(2026, 10, 30, 14, 2);

/**
 * The panel beside a tab holding `fields`, with stand-ins for everything it's given: the page is
 * read and filled in memory, and what was asked of each stand-in is kept.
 */
export function panel(fields: Field[] = FORM(), answers: Answers = PERSON) {
  const world: World = {
    beside: { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields },
    profiles: 1,
    pending: [],
    looks: 0,
    fills: [],
    forms: [],
    reloaded: [],
    typedIn: false,
    went: [],
    changed: () => undefined,
    watching: false,
    beforeFill: () => undefined,
    fillHeld: null,
    gone: false,
    others: [],
    refuses: [],
    forgets: [],
    lists: {},
    opened: [],
    listWait: Promise.resolve(),
    typeahead: {},
    searched: [],
    picks: [],
    canLookUp: true,
    page: null,
    ticks: [],
    attached: [],
    kept: [],
    keptAnswers: [],
    marked: [],
    companies: {},
    fits: {},
    whys: {},
    fitsAsked: [],
    letters: {},
    lettersAsked: [],
    cannotKeep: false,
    cannotKeepResume: false,
    cannotTurnOff: false,
    turningOffHeld: null,
    answersInBank: false,
    earlier: [],
    theirs: { applying: [], worked: [] },
    theirsLeaving: [],
    siteWrites: {},
    sendsOff: 0,
    overs: [],
    emptied: [],
    stuck: [],
    taken: {},
    shown: [],
    breaksAt: null,
    waited: [],
    pace: 0,
    counted: [],
    waiting: [],
    bank: [],
    notAsked: [],
    chosen: {},
    polish: 'polish',
    stories: [],
    cannotKeepStory: false,
    storiesInBank: false,
    storiesHeld: null,
    settled: [],
    cannotSettle: false,
    hasAi: false,
    tapsKept: [],
    shares: [],
    shareFails: false,
    turnedOff: [],
    moments: [],
    momentsAsked: [],
    momentsHeld: null,
    views: [],
    viewsAsked: [],
    viewsHeld: null,
    ways: { does: [], uses: [] },
    waysAsked: [],
    sorts: {},
    sortsAsked: [],
    sortsHeld: null,
    matches: {},
    matchesAsked: [],
    matchesHeld: null,
    postings: {},
    hooksAsked: [],
    hooksWithAi: [],
    noAiSaid: {},
    noAiChosen: {},
    noAiKept: [],
    sentBefore: [],
    toldAsked: [],
    agentMode: 'review-before-submit',
    filledBefore: false,
    noAiKeepHeld: null,
    hooksHeld: null,
    sites: {},
    siteReads: {},
    sitesFound: [],
    sitesRead: [],
    sitesHeld: null,
    searches: {},
    searchRuns: {},
    askedFor: [],
    searchesFound: [],
    searchesRun: [],
    searchesHeld: null,
    written: { ok: true, words: 'I swapped the ferry rota round.', broken: [] },
    writings: [],
    writingsHeld: null,
    writtenLate: false,
    cannotPick: false,
    reasonsHeld: null,
    changes: [],
    changesRead: [],
    answersKept: [],
    openings: [],
    openingsRead: [],
    openingsKinds: [],
    sentWith: {},
    uses: [],
  };
  // How many times the form has been read since a file was attached, if one was.
  let readsSince: number | undefined;
  let changesKept = 0;
  /** The page's fill, as its script does it; `fill` waits on a test's `fillHeld` first. */
  const fillNow: FormPage['fill'] = (id, fit, over) => {
    world.beforeFill(id);
    if (world.gone) return Promise.reject(new MessageError('NoReceiver', 'Nothing answered.'));
    world.fills.push(id);
    if (over !== undefined) world.overs.push([id, over]);
    const target = fields.find((each) => each.id === id);
    if (target === undefined) return Promise.resolve({ done: false, why: 'gone' });
    if (world.refuses.includes(id)) return Promise.resolve({ done: false, why: 'refused' });
    // As the page's script does: a field that holds something is changed only where it's told
    // what that was, and it still is that.
    const holds = Array.isArray(target.value) ? target.value[0] : target.value;
    if (holds !== '' && holds !== undefined && holds !== false && holds !== over) {
      return Promise.resolve({ done: false, why: 'filled' });
    }
    if (world.others.includes(id)) {
      target.value = 'Other';
      return Promise.resolve({ done: true, value: 'Other', other: true });
    }
    if (fit.kind === 'text' && fit.search !== undefined) {
      world.picks.push([id, fit.text, fit.search]);
    }
    const value = fitWords(fit);
    if (world.forgets.includes(id)) return Promise.resolve({ done: true, value });
    // A choice goes in as a page holds one: that option chosen, and its words the value.
    target.options = target.options.map((each) => ({ ...each, chosen: each.label === value }));
    target.value = value;
    return Promise.resolve({ done: true, value });
  };
  /** A file the site is sending off: the empty box it drew, and the reads until it shows in it. */
  let sending: { box: Field; name: string; reads: number } | undefined;
  const page: FormPage = {
    read: () => {
      if (sending !== undefined && (sending.reads -= 1) < 0) sending.box.value = [sending.name];
      if (readsSince !== undefined && (readsSince += 1) === 2) {
        for (const each of fields) each.value = world.siteWrites[each.id] ?? each.value;
      }
      return Promise.resolve(fields.map((each) => ({ ...each })));
    },
    choices: (id) => {
      if (world.gone) return Promise.reject(new MessageError('NoReceiver', 'Nothing answered.'));
      world.opened.push(id);
      return world.listWait.then(() => world.lists[id] ?? []);
    },
    tick: (id, boxes) => {
      if (world.gone) return Promise.reject(new MessageError('NoReceiver', 'Nothing answered.'));
      world.ticks.push([id, ...(boxes ?? []).map(({ label }) => label)]);
      const target = fields.find((each) => each.id === id);
      if (target === undefined) return Promise.resolve({ done: false, why: 'gone' });
      if (world.refuses.includes(id)) return Promise.resolve({ done: false, why: 'refused' });
      // As the page's script says each: a lone box "Ticked", a group its ticked boxes' words.
      if (boxes === undefined) {
        target.value = true;
        return Promise.resolve({ done: true, value: 'Ticked' });
      }
      // Its own boxes among those named, in the field's order, however they were asked for.
      const labels = target.options
        .map(({ label }) => label)
        .filter((label) => boxes.some((box) => box.label === label));
      target.options = target.options.map((each) => ({
        ...each,
        chosen: labels.includes(each.label),
      }));
      target.value = labels;
      return Promise.resolve({ done: true, value: labels.join('\n') });
    },
    get lookUp() {
      return world.canLookUp
        ? (id: string, words: string) => {
            if (world.gone) {
              return Promise.reject(new MessageError('NoReceiver', 'Nothing answered.'));
            }
            world.searched.push([id, words]);
            const found = (world.typeahead[id] ?? []).filter((each) =>
              each.toLowerCase().includes(words.toLowerCase()),
            );
            return Promise.resolve(found.map((label) => ({ label, value: label, chosen: false })));
          }
        : undefined;
    },
    empty: (id, was) => {
      if (world.gone) return Promise.reject(new MessageError('NoReceiver', 'Nothing answered.'));
      if (world.breaksAt === id) {
        return Promise.reject(new MessageError('Timeout', 'The page took too long.'));
      }
      world.emptied.push([id, was]);
      const target = fields.find((each) => each.id === id);
      const at = world.taken[was];
      if (at !== undefined) return Promise.resolve({ done: false, why: 'not-yet', at });
      if (target === undefined) return Promise.resolve({ done: false, why: 'gone' });
      if (world.stuck.includes(id)) return Promise.resolve({ done: false, why: 'not-yet' });
      // A tick, or a group's ticks, as the page's script takes them back.
      if (target.kind === 'checkbox' || target.kind === 'checkboxes') {
        const held = Array.isArray(target.value) ? target.value.join('\n') : 'Ticked';
        if (held !== was || target.value === false) {
          return Promise.resolve({ done: false, why: 'changed' });
        }
        target.value = Array.isArray(target.value) ? [] : false;
        target.options = target.options.map((each) => ({ ...each, chosen: false }));
        return Promise.resolve({ done: true });
      }
      const holds = Array.isArray(target.value) ? target.value[0] : target.value;
      if (holds !== was) return Promise.resolve({ done: false, why: 'changed' });
      target.value = Array.isArray(target.value) ? [] : '';
      target.options = target.options.map((each) => ({ ...each, chosen: false }));
      return Promise.resolve({ done: true });
    },
    show: (id) => {
      if (world.gone) return Promise.reject(new MessageError('NoReceiver', 'Nothing answered.'));
      world.shown.push(id);
      return Promise.resolve(fields.some((each) => each.id === id));
    },
    attach: (id, file) => {
      if (world.gone) return Promise.reject(new MessageError('NoReceiver', 'Nothing answered.'));
      const target = fields.find((each) => each.id === id);
      if (target === undefined) return Promise.resolve({ done: false, why: 'gone' });
      if (world.refuses.includes(id)) return Promise.resolve({ done: false, why: 'refused' });
      world.attached.push([id, file.name]);
      readsSince = 0;
      if (world.sendsOff > 0) {
        target.id = `${id}-next`;
        sending = { box: target, name: file.name, reads: world.sendsOff };
        return Promise.resolve({ done: true, value: file.name });
      }
      // A file input holds its files' names.
      target.value = [file.name];
      return Promise.resolve({ done: true, value: file.name });
    },
    fill: (id, fit, over) =>
      world.fillHeld === null
        ? fillNow(id, fit, over)
        : world.fillHeld.then(() => fillNow(id, fit, over)),
  };
  const services: PanelServices = {
    look: () => {
      world.looks += 1;
      return world.pending.shift() ?? Promise.resolve(world.beside);
    },
    watch: (changed) => {
      world.changed = changed;
      world.watching = true;
      return () => {
        world.watching = false;
      };
    },
    answers: () => Promise.resolve(answers),
    profileCount: () =>
      world.profiles === null
        ? Promise.reject(new Error('The profiles can’t be read'))
        : Promise.resolve(world.profiles),
    formIn: (tabId, frame) => {
      world.forms.push([tabId, frame]);
      return world.page ?? page;
    },
    reload: (tabId) => world.reloaded.push(tabId),
    typedIn: () => Promise.resolve(world.typedIn),
    go: (tabId, address) => {
      world.went.push({ tabId, address });
    },
    keepResume: (profileId, file) => {
      if (world.cannotKeepResume) return Promise.reject(new Error('The disk is full.'));
      world.kept.push([profileId, file.name]);
      return Promise.resolve();
    },
    keepAnswer: ({ question, words, company }) => {
      if (world.cannotKeep) return Promise.reject(new Error('The store can’t be written to.'));
      world.keptAnswers.push([question, words]);
      world.marked.push(company);
      if (world.answersInBank && world.bank !== 'unreadable') {
        world.bank.push(
          BankEntry.parse({
            id: `answer-${String(world.keptAnswers.length)}`,
            createdAt: 1,
            updatedAt: 1,
            profileId: null,
            shelf: 'answers',
            question,
            category: 'general',
            words,
          }),
        );
      }
      return Promise.resolve({ id: `answer-${String(world.keptAnswers.length)}` });
    },
    theirs: (address) => {
      world.theirsLeaving.push(address);
      return world.theirs === 'unreadable'
        ? Promise.reject(new Error('The store can’t be read.'))
        : Promise.resolve(world.theirs);
    },
    kept: () =>
      world.earlier === 'unreadable'
        ? Promise.reject(new Error('The store can’t be read.'))
        : Promise.resolve(
            world.earlier.map(([question, words, company], index) => {
              const entryId = `kept-${String(index + 1)}`;
              return company === undefined
                ? { question, words, entryId }
                : { question, words, company, entryId };
            }),
          ),
    stories: {
      asking: () =>
        world.bank === 'unreadable'
          ? Promise.reject(new Error('The store can’t be read.'))
          : Promise.resolve({
              entries: [...world.bank],
              notAsked: world.notAsked,
              canHear: world.hasAi,
              chosen: world.chosen,
              polish: world.polish,
            }),
      keep: (story, id) => {
        if (world.cannotKeepStory)
          return Promise.reject(new Error('The store can’t be written to.'));
        world.stories.push([story, id]);
        const kept = id ?? `story-${String(world.stories.length)}`;
        const save = () => {
          if (world.cannotKeepStory) throw new Error('The store can’t be written to.');
          const bank = world.bank;
          if (world.storiesInBank && bank !== 'unreadable') {
            const entry = BankEntry.parse({
              ...story,
              id: kept,
              createdAt: 1,
              updatedAt: 1,
              shelf: 'stories',
              profileId: null,
            });
            const at = bank.findIndex((each) => each.id === kept);
            if (at === -1) bank.push(entry);
            else bank[at] = entry;
          }
          return { id: kept };
        };
        const held = world.storiesHeld;
        return held === null
          ? Promise.resolve(save())
          : new Promise<void>((go) => held.push(go)).then(save);
      },
      suggest: (question, where, application) => {
        world.momentsAsked.push([question, where]);
        world.askedFor.push(['moments', application]);
        const read = () =>
          world.moments === 'fails'
            ? Promise.reject(new Error('The AI didn’t answer.'))
            : Promise.resolve(world.moments);
        const held = world.momentsHeld;
        return held === null ? read() : new Promise<void>((go) => held.push(go)).then(read);
      },
      settle: (id, settled) => {
        if (world.cannotSettle) return Promise.reject(new Error('The store can’t be written to.'));
        world.settled.push([id, settled]);
        if (world.bank !== 'unreadable') {
          world.bank = world.bank.map((entry) =>
            entry.id === id ? settle(entry, settled) : entry,
          );
        }
        return Promise.resolve();
      },
    },
    taps: {
      keep: (given) => {
        world.tapsKept.push(given);
        return Promise.resolve({ id: `kept-${String(world.tapsKept.length)}` });
      },
      share: (id, profileId) => {
        world.shares.push([id, profileId]);
        return world.shareFails ? Promise.reject(new Error('Not saved.')) : Promise.resolve();
      },
    },
    turnOffKind: (kind) => {
      if (world.cannotTurnOff) return Promise.reject(new Error('The store can’t be written to.'));
      world.turnedOff.push(kind);
      const held = world.turningOffHeld;
      return held === null ? Promise.resolve() : new Promise<void>((go) => held.push(go));
    },
    // As `writeAnswer`: nothing where the request fails or is let go.
    write: (answering, { signal, application }) => {
      world.writings.push({
        answering,
        signal,
        ...(application === undefined ? {} : { application }),
      });
      const answer = () =>
        (signal.aborted && !world.writtenLate) || world.written === 'fails'
          ? undefined
          : world.written;
      const held = world.writingsHeld;
      return held === null
        ? Promise.resolve(answer())
        : new Promise<void>((go) => held.push(go)).then(answer);
    },
    reasons: reasonsOf(world),
    records: recordsOf(world),
    // As the store: kept newest first with an ID and when, dropped by ID, read by profile.
    changes: {
      keep: (change) => {
        if (world.changes === 'unreadable') return Promise.reject(new Error('No store.'));
        const at = (changesKept += 1);
        const kept = { ...change, id: `change-${String(at)}`, createdAt: at, updatedAt: at };
        world.changes.unshift(kept);
        return Promise.resolve(kept);
      },
      drop: (id) => {
        if (Array.isArray(world.changes)) world.changes = world.changes.filter((c) => c.id !== id);
        return Promise.resolve();
      },
      under: (profileId) => {
        world.changesRead.push(profileId);
        return world.changes === 'unreadable'
          ? Promise.reject(new Error('No store.'))
          : Promise.resolve(world.changes.filter((change) => change.profileId === profileId));
      },
    },
    views: (question, application) => {
      world.viewsAsked.push(question);
      world.askedFor.push(['views', application]);
      const read = () =>
        world.views === 'fails'
          ? Promise.reject(new Error('The AI didn’t answer.'))
          : Promise.resolve(world.views);
      const held = world.viewsHeld;
      return held === null ? read() : new Promise<void>((go) => held.push(go)).then(read);
    },
    ways: (question, application) => {
      world.waysAsked.push(question);
      world.askedFor.push(['ways', application]);
      return world.ways === 'fails'
        ? Promise.reject(new Error('The AI didn’t answer.'))
        : Promise.resolve(world.ways);
    },
    sort: (question, application) => {
      world.sortsAsked.push(question);
      world.askedFor.push(['sort', application]);
      const read = () => {
        const said = world.sorts[question];
        return said === 'fails'
          ? Promise.reject(new Error('The AI didn’t answer.'))
          : Promise.resolve(said);
      };
      const held = world.sortsHeld;
      return held === null ? read() : new Promise<void>((go) => held.push(go)).then(read);
    },
    match: (now, earlier, application) => {
      world.matchesAsked.push([now, earlier]);
      world.askedFor.push(['match', application]);
      const read = () => {
        const { matches } = world;
        return matches === 'fails'
          ? Promise.reject(new Error('The AI didn’t answer.'))
          : Promise.resolve(
              new Map(
                now.flatMap((question) => {
                  const earlierOne = matches[question];
                  return earlierOne === undefined ? [] : [[question, earlierOne] as const];
                }),
              ),
            );
      };
      const held = world.matchesHeld;
      return held === null ? read() : new Promise<void>((go) => held.push(go)).then(read);
    },
    companyAt: (address) => Promise.resolve(world.companies[address]),
    whyAt: (address) => Promise.resolve(world.whys[address]),
    fitAt: (address, title) => {
      world.fitsAsked.push([address, title]);
      return Promise.resolve(world.fits[address]);
    },
    letterAt: (address, profile) => {
      world.lettersAsked.push([address, profile.id]);
      return Promise.resolve(world.letters[address]);
    },
    told: (company, address) => {
      world.toldAsked.push([company.name ?? '', address]);
      return world.sentBefore === 'fails'
        ? Promise.reject(new Error('The store can’t be read.'))
        : Promise.resolve(world.sentBefore);
    },
    agentMode: () =>
      world.agentMode === 'fails'
        ? Promise.reject(new Error('The store can’t be read.'))
        : Promise.resolve(world.agentMode),
    filled: {
      before: () =>
        world.filledBefore === 'fails'
          ? Promise.reject(new Error('The store can’t be read.'))
          : Promise.resolve(world.filledBefore),
      now: () => {
        world.filledBefore = true;
        return Promise.resolve();
      },
    },
    noAi: {
      asked: (address) => Promise.resolve(world.noAiSaid[address]),
      chosenAt: (company) => Promise.resolve(world.noAiChosen[company]),
      keep: (company, choice) => {
        if (world.cannotKeep) return Promise.reject(new Error('The store can’t be written to.'));
        // As the real one: nothing kept for a name with no words.
        if (!/[\p{L}\p{N}]/u.test(company)) return Promise.resolve(false);
        const keep = () => {
          world.noAiChosen[company] = choice;
          world.noAiKept.push([company, choice]);
          return true;
        };
        const held = world.noAiKeepHeld;
        return held === null
          ? Promise.resolve(keep())
          : new Promise<void>((go) => held.push(go)).then(keep);
      },
    },
    hooks: (address, application, how) => {
      world.hooksAsked.push(address);
      world.hooksWithAi.push(how?.withAi ?? true);
      world.askedFor.push(['hooks', application]);
      const read = () => {
        const found = world.postings[address] ?? [];
        if (found === 'fails') return Promise.reject(new Error('The posting couldn’t be read.'));
        return Promise.resolve('hooks' in found ? found : { hooks: [...found], planted: [] });
      };
      const held = world.hooksHeld;
      return held === null ? read() : new Promise<void>((go) => held.push(go)).then(read);
    },
    site: {
      find: (address) => {
        world.sitesFound.push(address);
        const found = world.sites[address];
        return found === 'fails'
          ? Promise.reject(new Error('The posting couldn’t be read.'))
          : Promise.resolve(found);
      },
      read: (address, application) => {
        world.sitesRead.push(address);
        world.askedFor.push(['site', application]);
        const read = () => {
          const gave = world.siteReads[address] ?? { read: false };
          return gave === 'fails'
            ? Promise.reject(new Error('Their AI didn’t answer.'))
            : Promise.resolve(gave);
        };
        const held = world.sitesHeld;
        return held === null ? read() : new Promise<void>((go) => held.push(go)).then(read);
      },
    },
    webSearch: {
      find: (address) => {
        world.searchesFound.push(address);
        const found = world.searches[address];
        return found === 'fails'
          ? Promise.reject(new Error('The posting couldn’t be read.'))
          : Promise.resolve(found);
      },
      run: (address, application) => {
        world.searchesRun.push(address);
        world.askedFor.push(['search', application]);
        const run = () => {
          const gave = world.searchRuns[address] ?? { read: false };
          return gave === 'fails'
            ? Promise.reject(new Error('Their AI didn’t answer.'))
            : Promise.resolve(gave);
        };
        const held = world.searchesHeld;
        return held === null ? run() : new Promise<void>((go) => held.push(go)).then(run);
      },
    },
    totals: {
      count: (counted, by) => {
        world.counted.push([counted, by ?? 1]);
        return Promise.resolve();
      },
    },
    now: () => AT,
    pace: () => world.pace,
    wait: (ms) =>
      new Promise<void>((over) => {
        world.waited.push(ms);
        // A form here changes at once or not at all, so a wait for it to settle is over at once.
        if (ms === SETTLE_STEP) over();
        else world.waiting.push(over);
      }),
  };
  const app = createApplication(services);
  return { app, world, fields };
}

/** The panel once its first look is in. */
export async function opened(...args: Parameters<typeof panel>) {
  const made = panel(...args);
  made.app.start();
  await settled();
  return made;
}

/** Lets every promise already under way finish. */
export const settled = () => new Promise<void>((done) => setTimeout(done, 0));

export const application = (seen: Seen) => {
  if (seen.is !== 'application') throw new Error(`The panel shows "${seen.is}".`);
  return seen;
};
