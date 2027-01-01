import { describe, expect, it } from 'vitest';
import { madeUpIn, type Given, type MadeUpKind } from './made-up';

/* What a draft says that they never gave (SPEC 2.4, 4.14: "Only from them"), on made-up stories. */

const ENDED = 'It took longer than it should have and some of them were annoyed.';
const TOLD = `A late ferry came in and the ramp was wet. I put salt down and told the cars to wait. ${ENDED}`;
const PLAIN =
  'We had a late ferry in and the ramp was wet. I put salt down and told the cars to wait.';
const LAST = 'It took longer than it should have, and some of them were annoyed.';

const madeUp = (added: string, given: Partial<Given> = {}) =>
  madeUpIn(`${PLAIN} ${added} ${LAST}`, { told: TOLD, ending: ENDED, ...given }).map(
    ({ what, words }) => `${what}: ${words}`,
  );

describe('what a draft made up', () => {
  it('is nothing where it only tells what they told', () => {
    expect(madeUp('')).toEqual([]);
    expect(madeUpIn('', { told: '' })).toEqual([]);
  });

  it('is nothing in a reason, a feeling or an opinion, whoever is in it', () => {
    for (const added of [
      'I was worried someone would slip, so I didn’t rush it.',
      'I didn’t want a passenger going over on it.',
      'I thought my manager would rather it was late than wet.',
      'I figured it’d dry in an hour or so.',
      'I thought somebody phoned ahead about it.',
      'I hoped it would go perfectly, because it never does.',
      'I should have checked it before they docked.',
      'I felt bad about it, and I’d never rung anyone about a ramp.',
      'So I slowed right down so that the customers would see it.',
      // ... now as much as then.
      'I want to help your customers.',
      'I think my manager would rather it was late than wet.',
      'I believe a manager should listen.',
      'I hope to stay for years.',
      'I’d love to work with passengers all day.',
      'I’m keen to learn from a mentor.',
      'I thought it was my fault and a customer would be angry.',
      'I was patient with them.',
      'I love working with customers.',
      'I care about customers.',
      'I’d love to help customers, drivers and suppliers.',
      'I like working with guests, children and parents, and I listen.',
      'I was worried the passengers were cold.',
      // ... nor what they'd do in the job.
      'I’ll bring the same care to your customers.',
      'I can help your customers.',
      'I’m excited to work with passengers.',
      'I’ll be there for years.',
      'I look forward to meeting your team lead.',
      'I’ll never forget to thank a customer.',
      'I’ll never say no to a customer.',
      'I would treat customers the same way.',
      'I’d apologise to the customer.',
      'I’d be there for years.',
      'If a passenger phoned, I’d apologise.',
      'If my manager was away, I’d tell the crew.',
      'If a customer was rude, I’d stay calm.',
      'I’ll listen and put customers first.',
      'I want to cut queues and set customers at ease.',
      'I’m passionate about helping customers.',
      'I’m happy to help customers.',
      'I’m happy to listen and put customers first.',
      'It’s called a muster.',
      'We use a system called the board.',
      'There’s a thing called a muster.',
      'It’s a tool we called the board.',
      'I left it to the last minute.',
      'If a customer was angry, I’d first listen.',
      'If a customer was angry, I’d calmly listen.',
      'I’m proud to have you as customers.',
      'I’ll make sure it’s tested before we ship it.',
      'I want everything tested before we sail.',
      'I thought somebody phoned before we docked.',
      'That’s how I’d treat your regular customers.',
      'It’s the care your regular customers are used to.',
    ])
      expect(madeUp(added), added).toEqual([]);
  });

  it('is what an AI adds, each by its kind', () => {
    const cases: readonly [MadeUpKind, ...(readonly [added: string, words: string])[]][] = [
      [
        'a number',
        ['There were 40 cars.', '40'],
        ['There were about forty cars.', 'forty'],
        ['It was only half full, at 50%.', '50%'],
      ],
      ['a name', ['Then Femi came over.', 'Femi'], ['It was the Kelpwick one.', 'Kelpwick']],
      [
        'a person',
        ['My manager came down to look.', 'manager'],
        ['The passengers were good about it.', 'passengers'],
        ['A mum with a pram went first.', 'mum'],
        ['There was a driver who got out.', 'driver'],
        ['A patient waved.', 'A patient'],
        ['I wanted to be sure so a manager looked at it.', 'manager'],
        ['It was wet, so a manager came and could help.', 'manager'],
      ],
      [
        'he or she',
        ['The first one waved and he went round.', 'he'],
        ['I waved at her first.', 'her'],
      ],
      [
        'something done',
        ['I rang the office.', 'rang'],
        ['I called the office up.', 'called the'],
        ['We used the board and they called the office.', 'called the'],
        ['I gave the office a call.', 'gave the office a call'],
        ['They had to ring me.', 'had to ring'],
        ['I’ve phoned the office.', 'phoned'],
        ['I have emailed them.', 'emailed'],
        // After what they thought or felt, and what they did about it.
        ['I was worried and rang the office.', 'rang'],
        ['I was worried, rang, and left.', 'rang'],
        ['I was worried, tired, and rang.', 'rang'],
        ['It was wet, so I emailed them and could relax.', 'emailed'],
        ['I emailed the office.', 'emailed'],
        ['I sent the office a message.', 'sent the office a message'],
        ['I apologised to all of them.', 'apologised'],
        ['I sent round a short apology.', 'apology'],
        ['I told them I was sorry.', 'told them I was sorry'],
        ['They thanked me.', 'thanked'],
        ['I persuaded them.', 'persuaded'],
        ['I double-checked the ramp.', 'double-checked'],
        ['I tested it with my boot.', 'tested'],
        ['I stayed late to clear it.', 'stayed late'],
        ['I made a checklist for it.', 'made a checklist'],
        ['I watched a video on salt.', 'watched a video'],
        ['I trained the others on it.', 'trained'],
      ],
      [
        'a length of time',
        ['It was a few minutes.', 'minutes'],
        ['It was the weekend.', 'weekend'],
        ['It dried overnight.', 'overnight'],
        ['It took one week.', 'week'],
        ['One week later it was dry.', 'week'],
        ['One month in, it was dry.', 'month'],
        ['One week and it was dry.', 'week'],
        ['One year went by.', 'year'],
        ['One week. That was all.', 'week'],
        ['It took one week the first time.', 'week'],
        ['It took one hour to clear.', 'hour'],
      ],
      [
        'a result',
        ['I was praised for it.', 'praised'],
        ['They were impressed.', 'impressed'],
        ['It went perfectly.', 'perfectly'],
        ['It went without a hitch.', 'without a hitch'],
        ['They got away on time.', 'on time'],
        ['Bookings went up.', 'Bookings went up'],
        ['It wasn’t raining and it went perfectly.', 'perfectly'],
        ['In no time bookings doubled.', 'doubled'],
        ['With no training I was praised.', 'praised'],
        ['There was no doubt they were impressed.', 'impressed'],
      ],
      ['a bigger part', ['I ran the ramp.', 'ran'], ['I led it.', 'led']],
    ];
    for (const [what, ...those] of cases)
      for (const [added, words] of those)
        expect(madeUp(added), added).toEqual([`${what}: ${words}`]);
  });

  it('is nothing they said some other way', () => {
    const cases: readonly [told: string, added: string][] = [
      ['I gave the office a ring.', 'I phoned the office.'],
      ['I sent a note round.', 'I emailed everyone.'],
      ['The boss came down.', 'My manager came down.'],
      ['I said sorry.', 'I apologised.'],
      ['I had a look at it again after.', 'I checked it again after.'],
      ['It was dry by the evening.', 'It was dry that night.'],
      ['It took 5 mins.', 'It took five minutes.'],
      ['It was a ten-minute job.', 'It took ten minutes.'],
      ['Two first-year students helped.', 'Two students in their first year helped.'],
      ['We went on for a month.', 'We went on for months.'],
      ['A guy got out and helped.', 'He got out and helped.'],
      ['It all went smoothly after.', 'After that it went without any problems.'],
      ['I led the crew that day.', 'I was leading that day.'],
      ['It got a monthly look over.', 'It got a look over every month.'],
      ['It was on the daily sheet.', 'It was on the sheet every day.'],
      ['It got an annual clean.', 'It got a clean every year.'],
      ['Nobody owned the ramp.', 'The ramp had no owner.'],
      ['Both of them stayed on.', 'Two of them stayed on.'],
      ['His patient was cold.', 'The patient was cold.'],
      ['We sold more tickets after.', 'Bookings went up.'],
      ['We made it in the end, before the deadline.', 'We were on time.'],
      ['It went without any fuss.', 'It went smoothly.'],
      ['They loved it.', 'They were delighted.'],
      ['I hit the deadline.', 'I met the deadline.'],
      ['We hit every target that year.', 'We met our target.'],
      ['We reached target that year.', 'We met our target.'],
      ['We met our monthly sales target.', 'We met the target.'],
      ['We exceeded our target.', 'We met the sales target.'],
      ['We met all our deadlines.', 'We met the harbour’s deadline.'],
      ['I met a tight deadline.', 'I met the deadline.'],
      ['I never missed a deadline.', 'I met every deadline.'],
      ['It was the last minutes of my shift.', 'It was the last few minutes.'],
      ['I did ring the office.', 'I rang the office.'],
      ['I didn’t ring until later.', 'I rang later.'],
      ['I didn’t ring straight away.', 'I rang in the end.'],
      ['I didn’t ring them on the first try.', 'I rang in the end.'],
      ['I didn’t only ring the office.', 'I rang the office.'],
      ['My manager didn’t ring the office, so I did.', 'I rang the office.'],
      ['Nobody rang the office, so I had to.', 'I rang the office.'],
      ['They weren’t just impressed, they clapped.', 'They were impressed.'],
      ['They couldn’t have been more delighted.', 'They were delighted.'],
      ['It was not only a success, it was quick.', 'It was a success.'],
      ['I’d never double-checked one before.', 'I double-checked it.'],
      ['My manager didn’t ring. So I did.', 'I rang.'],
      ['My manager forgot to ring the office, so I did the next day.', 'I rang the office.'],
      ['My manager didn’t ring the office, so I did the next day.', 'I rang the office.'],
      ['My manager didn’t ring the office, so I did it.', 'I rang the office.'],
      ['My manager didn’t ring the office, so I did in the end.', 'I rang the office.'],
      ['My manager didn’t ring the office, so I did later that day.', 'I rang the office.'],
      ['My manager didn’t ring the office, so I did at lunch.', 'I rang the office.'],
      ['My manager didn’t ring the office, so I did and they came.', 'I rang the office.'],
      ['My manager didn’t ring the office so I did but it took ages.', 'I rang the office.'],
      ['My manager didn’t ring, so I did because it was late.', 'I rang.'],
      ['My manager didn’t ring, so I did in the end and they came.', 'I rang.'],
      ['My manager didn’t ring, so I did in the end but it took ages.', 'I rang.'],
      ['My manager didn’t ring, so I did in the end because it was late.', 'I rang.'],
      ['My manager didn’t ring, so I did in the end so they came.', 'I rang.'],
      ['If I hadn’t apologised they’d have left.', 'I apologised.'],
    ];
    for (const [more, added] of cases) {
      expect(madeUp(added), added).not.toEqual([]);
      expect(madeUp(added, { told: `${TOLD} ${more}` }), added).toEqual([]);
    }
  });

  it('is praise or a person even inside how they felt', () => {
    for (const added of [
      'I felt proud when my manager praised me.',
      'I felt relieved after my manager praised me.',
      'I was proud and my manager praised me.',
      'I was proud that my manager praised me.',
      'I was glad my manager praised me.',
      'I like how my manager really praised me.',
      'I was proud that my very quiet manager praised me.',
      'I’ll never forget when my manager praised me.',
      'I’ll always remember how my manager praised me.',
      'I can’t forget that my manager praised me.',
      'I can still hear my manager, who praised me.',
      'I’ll admit my manager praised me.',
      'I can tell you my manager praised me.',
      'I’d told my manager, who praised me.',
      'If I was ever late, my manager praised me.',
      'I felt proud: my manager praised me.',
      'I felt proud (my manager praised me).',
      'I was nervous – my manager came down and praised me.',
      'I was nervous - my manager praised me.',
      'I’m proud to have been praised by my manager.',
    ])
      expect(madeUp(added), added).toEqual(['a person: manager', 'a result: praised']);
    // "Put" is what they'd do only where they're who would.
    for (const added of [
      'I was worried it would flood and put my manager on it.',
      'I thought it would flood and set up a call with my manager.',
    ])
      expect(madeUp(added), added).toEqual(['a person: manager']);
    expect(madeUp('I’d quickly told my manager.')).toEqual(['a person: manager']);
    // What they thought of what they did is still a claim that they did it.
    expect(madeUp('I think I led it well.')).toEqual(['a bigger part: led']);
    expect(madeUp('I believe I phoned the office.')).toEqual(['something done: phoned']);
    expect(madeUp('I feel I tested it well.')).toEqual(['something done: tested']);
    expect(madeUp('I’m glad I stayed late.')).toEqual(['something done: stayed late']);
    for (const added of [
      'I’m proud of how I trained the crew.',
      'I’m proud to have trained the crew.',
      'I’m proud of having trained the crew.',
    ])
      expect(madeUp(added), added).toEqual(['something done: trained']);
    for (const [added, words] of [
      ['I love that they were impressed.', 'impressed'],
      ['I was glad it went smoothly.', 'smoothly'],
      ['I was glad everyone was impressed.', 'impressed'],
      ['I’m proud that bookings doubled.', 'doubled'],
      ['I’m proud that crossings went smoothly.', 'smoothly'],
      ['I was glad people were impressed.', 'impressed'],
      ['I can honestly say it was a success.', 'success'],
      ['I’m glad to say it was a success.', 'success'],
      ['I’m happy to say it was a success.', 'success'],
      ['I can show that bookings doubled.', 'doubled'],
    ] as const)
      expect(madeUp(added), added).toEqual([`a result: ${words}`]);
  });

  it('is no result where it says there wasn’t one', () => {
    for (const added of [
      'It wasn’t perfect.',
      'It didn’t go smoothly.',
      'Nobody was impressed.',
      'It never went very smoothly.',
    ])
      expect(madeUp(added), added).toEqual([]);
  });

  it('is a result that only an everyday word of theirs could account for', () => {
    for (const [more, added] of [
      ['I cleaned up.', 'Bookings doubled.'],
      ['I put more salt down.', 'Sales went up.'],
      ['I had done it before.', 'We were ahead of schedule.'],
      ['I did it without a ladder.', 'It was a success.'],
      ['I love my job.', 'They were thrilled.'],
      ['There was a deadline.', 'We were on time.'],
      ['I met the crew about the deadline.', 'We met the deadline.'],
      // By then is no word that it was met: "they wanted it by the deadline".
      ['We shipped it by the deadline.', 'We met the deadline.'],
      ['I made sure the deadline was on the board.', 'We met the deadline.'],
      ['I made a list of targets.', 'We met the target.'],
      // Told that it didn't happen.
      ['We didn’t finish by the deadline.', 'We met the deadline.'],
      ['They weren’t impressed.', 'They were impressed.'],
      ['We weren’t on time.', 'We were on time.'],
      ['It wasn’t a success.', 'It was a success.'],
      ['We didn’t hit our target.', 'We met our target.'],
      ['Bookings never went up.', 'Bookings went up.'],
      ['I didn’t ring the office.', 'I rang the office.'],
      ['I never apologised.', 'I apologised.'],
      ['I couldn’t ring the office.', 'I rang the office.'],
      ['I didn’t ring the office, and they said to go home, so I did.', 'I rang the office.'],
      ['I didn’t ring the office, so I had to go there.', 'I rang the office.'],
      ['I didn’t ring the office, they said to go home, so I did.', 'I rang the office.'],
      ['I didn’t ring the office, so I did the rota.', 'I rang the office.'],
      ['I didn’t ring the office, but I did email them.', 'I rang the office.'],
      ['I didn’t ring the office, so I did what I could.', 'I rang the office.'],
      ['I didn’t ring the office, but I did eventually email them.', 'I rang the office.'],
      ['I didn’t ring the office, but I did in the end email them.', 'I rang the office.'],
      ['I didn’t ring the office, but I did at least email them.', 'I rang the office.'],
      [
        'When we couldn’t open the app we left.',
        'When we couldn’t open the app we called the office.',
      ],
      // A joined word that says no length of time.
      ['It was a last-minute change.', 'It took a few minutes.'],
      ['I like the day-to-day work.', 'It took a few days.'],
      ['I like the day-to-day work.', 'It took a day.'],
    ] as const)
      expect(madeUp(added, { told: `${TOLD} ${more}` }), added).toHaveLength(1);
  });

  it('is what somebody else did, however they said who', () => {
    const said = (answer: string, told: string) =>
      madeUpIn(answer, { told }).map(({ words }) => words);
    for (const told of [
      'My manager fixed the ramp.',
      'I waited, and my manager fixed the ramp.',
      'I waited while the deck crew fixed the ramp.',
      'I waited and Femi fixed the ramp.',
      'I was glad they fixed the ramp.',
      'Femi and I fixed the ramp.',
      'Me and my mate fixed the ramp.',
      'I and my mate fixed the ramp.',
      'It broke, so my manager and I fixed the ramp.',
      'That night my manager fixed the ramp.',
      'On Friday the crew fixed the ramp.',
      'Last year my manager and I fixed the ramp.',
      // What they did after seeing how it was.
      'My manager saw it was wet and fixed the ramp.',
      'They knew it was broken, so fixed the ramp.',
      'My mate saw it was broken and got the ramp fixed.',
      'I didn’t fix the ramp. My manager fixed it.',
      'I couldn’t fix the ramp, so my manager fixed it.',
      'My manager never fixed the ramp and told me to go, so I did. They fixed it after.',
      'I didn’t know how to fix the ramp, so my manager fixed it.',
      'I didn’t have time to fix the ramp, so my manager fixed it.',
      'We thought it had gone and fixed the ramp.',
      'My manager worked with me to fix the ramp.',
      'The crew joined us to fix the ramp.',
      'An engineer came to us to fix the ramp.',
    ])
      expect(said('I fixed the ramp.', told), told).toEqual(['I fixed']);
    // Somebody they told, asked or helped did nothing.
    for (const told of [
      'I told my manager and fixed the ramp.',
      'I asked the crew and my manager about it, and fixed the ramp.',
      'I helped the crew and quickly fixed the ramp.',
      'I waited and I fixed the ramp.',
      'My manager was off. I fixed the ramp.',
      'I asked my mate what they’d seen, and fixed the ramp.',
      // ... however they type it.
      'my manager was off so i fixed the ramp.',
      'On Friday I told my manager and I fixed the ramp.',
      'In front of the crew I fixed the ramp.',
      'I saw it was wet and fixed the ramp. They fixed the rest.',
      'It was wet and I fixed the ramp.',
    ])
      expect(said('I fixed the ramp.', told), told).toEqual([]);
    // Asked for, or needed, is no doing of anyone else's.
    for (const told of [
      'My manager asked me to fix the ramp and I did.',
      'My boss told me to fix the ramp. I did it that night.',
      'We needed someone to fix the ramp, so I did.',
      'They needed a fix for the ramp.',
      'My manager asked me to get the ramp fixed and I did.',
      'My manager said to fix the ramp, so I did.',
      'My manager trusted me to fix the ramp.',
      'They left it to me to fix the ramp.',
      'My manager showed me how to fix the ramp.',
      'The crew helped me fix the ramp.',
      'My manager reminded me to fix the ramp.',
      'They hired me to fix the ramp.',
      'They said it was wet and had to be fixed, so I did.',
      'They said it was broken and got fixed.',
      'My manager didn’t fix the ramp, so I did.',
      'My manager couldn’t fix the ramp, so I had to.',
      'My manager forgot to fix the ramp, so I did.',
    ])
      expect(said('I fixed the ramp.', told), told).toEqual([]);
    // "Put" and "read" are the same asked for as done.
    for (const told of [
      'My manager asked me to clear the ramp and put salt down, so I did.',
      'They wanted me to clear up and then put salt down, so I did.',
    ])
      expect(said('I put salt down.', told), told).toEqual([]);
    expect(said('I set it up.', 'They told me to come early and set it up.')).toEqual([]);
    expect(said('I put salt down.', 'They asked for help and put salt down.')).toEqual(['I put']);
    for (const told of [
      'We had to fix the ramp.',
      'We were fixing the ramp.',
      'We did fix the ramp.',
      'My mate fixes the ramp.',
      'They asked for salt and fixed the ramp.',
    ])
      expect(said('I fixed the ramp.', told), told).toEqual(['I fixed']);
    expect(said('I fixed the ramp.', 'i waited and they fixed the ramp')).toEqual(['I fixed']);
    expect(said('I built the ramp.', 'We built the ramp.')).toEqual(['I built']);
    // Shared as they shared it.
    for (const told of [
      'My manager and I fixed the ramp.',
      'We fixed the ramp, me and my manager.',
    ])
      for (const shared of [
        'My manager and I fixed the ramp.',
        'At work my manager and I fixed the ramp.',
        'I fixed the ramp with my manager.',
      ])
        expect(said(shared, told), `${told} ${shared}`).toEqual([]);
    expect(said('I fixed the ramp with my mate.', 'My mate fixed the ramp with me.')).toEqual([]);
    expect(said('I fixed the ramp.', 'My mate fixed the ramp with me.')).toEqual(['I fixed']);
    expect(
      said('I cleared the ramp with my mate.', 'My mate cleared and fixed it with me.'),
    ).toEqual([]);
    expect(
      said(
        'My manager and I rewrote the rota.',
        'My manager shared it with me and rewrote the rota.',
      ),
    ).toEqual(['I rewrote']);
    for (const told of [
      'I worked with my mate that night. We fixed the ramp.',
      'With my mate we fixed the ramp.',
      'My mate fixed the ramp alongside me.',
      'I and my mate fixed the ramp.',
    ])
      expect(said('I fixed the ramp with my mate.', told), told).toEqual([]);
    // "With" isn't always who shared it.
    for (const [mine, told] of [
      ['I resolved it with the client.', 'We resolved it with the client.'],
      [
        'I resolved the mix-up with the client.',
        'We had a mix-up with a client. We resolved it that day.',
      ],
      ['I resolved it and then spoke with my manager.', 'We resolved it. I spoke with my manager.'],
      ['I resolved it with my mate.', 'My mate resolved it and agreed with me.'],
      ['I resolved it with my mate.', 'My mate was happy with me and resolved it.'],
      ['I resolved it with my mate.', 'My mate resolved it and went through it with me.'],
      ['I resolved it with my mate.', 'My mate went through it with me and resolved it.'],
      [
        'I resolved it while Femi sat with my manager.',
        'We resolved it. Femi and my manager waited.',
      ],
    ] as const)
      expect(said(mine, told), told).toEqual(['I resolved']);
    // ... but not where only somebody else did it, nor with somebody only there.
    expect(said('My manager and I fixed the ramp.', 'My manager fixed the ramp.')).toEqual([
      'I fixed',
    ]);
    expect(
      said('I fixed the ramp with my manager watching.', 'We fixed the ramp. My manager was in.'),
    ).toEqual(['I fixed']);
    expect(said('I worked with my crew on it.', 'We worked on it as a crew.')).toEqual([]);
    expect(said('I worked late.', 'My manager worked late.')).toEqual(['I worked']);
    expect(said('I fixed it.', 'My manager said to me that they fixed it.')).toEqual(['I fixed']);
    expect(
      said('I fixed it with my mate.', 'I talked about it with my mate. We fixed the ramp.'),
    ).toEqual([]);
    // Who they talked with about a thing may still have shared the work on it.
    for (const told of [
      'I talked about the ramp with my mate. We fixed it.',
      'I checked the wet ramp with my mate. We fixed it that night.',
    ])
      expect(said('I fixed the ramp with my mate.', told), told).toEqual([]);
    expect(
      said(
        'I fixed the leak with my mate.',
        'We talked and found a leak with my mate. We fixed it.',
      ),
    ).toEqual(['I fixed']);
    for (const told of [
      'At work we had a mix-up with a customer. We sorted it.',
      'We were working when we had a mix-up with a customer. We sorted it.',
      'We planned for a mix-up with a customer. We sorted it.',
    ])
      expect(said('I sorted the mix-up with the customer.', told), told).toEqual(['I sorted']);
    expect(said('I drove.', 'My manager drove me to the depot.')).toContain('I drove');
    expect(said('I made a list of the dates.', 'I wrote a list of the dates.')).toEqual([]);
    expect(said('I resolved it with the client.', 'We resolved a mix-up with the client.')).toEqual(
      ['I resolved'],
    );
    // A deadline met is no meeting.
    expect(said('I met the deadline.', 'I hit the deadline.')).toEqual([]);
    expect(said('I met the requirements.', 'It was late.')).toEqual([]);
    expect(said('I met the harbour’s last deadline.', 'I hit the deadline.')).toEqual([]);
    expect(said('I met the crew about a deadline.', 'It was late.')).toEqual(['met the']);
    expect(said('I said why.', 'They said no. I told them why.')).toEqual([]);
    expect(said('I built it.', 'They asked for wood and built it.')).toEqual(['I built']);
    expect(said('I found the leak.', 'We asked around and found the leak.')).toEqual(['I found']);
    expect(said('I asked them to stay.', 'We asked them to stay.')).toEqual(['I asked']);
    expect(said('I asked them to stay.', 'They asked me to stay.')).toEqual([]);
    expect(said('I fixed it.', 'My manager saw it was fixed and left.')).toEqual([]);
    // Who they are isn't what they did, and "it was fixed" doesn't say who by.
    expect(said('I coach the new ones.', 'My coach was off.')).toEqual([]);
    expect(said('I fixed the ramp.', 'I waited and it was fixed.')).toEqual([]);
  });

  it('is no doing in what they felt, learned or didn’t do', () => {
    const told = 'We learned a lot, enjoyed it and waited. We hadn’t planned for it.';
    for (const fair of [
      'I learned a lot.',
      'I enjoyed it.',
      'I waited.',
      'I hadn’t planned for it.',
    ])
      expect(madeUpIn(fair, { told }), fair).toEqual([]);
    expect(madeUpIn('I won it.', { told: 'We won it.' })).toHaveLength(1);
  });

  it('is having done alone what they did with others', () => {
    const told = 'We tested it on the deck crew and swapped two breaks. I asked them to stay.';
    const said = (answer: string) => madeUpIn(answer, { told }).map(({ words }) => words);
    expect(said('I tested it on the deck crew.')).toEqual(['I tested']);
    expect(said('Then I also swapped two breaks.')).toEqual(['I also swapped']);
    for (const fair of [
      'We tested it on the deck crew, and I asked them to stay.',
      'I asked them to stay, and we swapped two breaks.',
      'I wanted it tested on the deck crew.',
    ])
      expect(said(fair), fair).toEqual([]);
    // Having set about it says who did it as well.
    for (const alone of [
      'I decided to test it on the deck crew.',
      'I then decided to quickly test it on the deck crew.',
      'I started testing it on the deck crew.',
      'I pushed to swap two breaks.',
    ])
      expect(said(alone), alone).toHaveLength(1);
    for (const fair of [
      'I decided to ask them to stay.',
      'I decided to open the gate.',
      'I decided it could wait.',
      // Helping says it was shared.
      'I helped to test it.',
      'I helped swap two breaks.',
      // Nor does trying or offering to say who did it in the end.
      'I tried to test it on the deck crew.',
      'I offered to swap two breaks.',
    ])
      expect(said(fair), fair).toEqual([]);
    expect(madeUpIn('I decided to rely on her.', { told: 'We relied on her.' })).toHaveLength(1);
    // What's no doing after "I" is none after "I decided to" either, in any of its forms.
    const hers =
      'She could see the queue, was worried and had to be quick. They waited and had to stand by the gate. ' +
      'She realised it was late. She said something. She wondered why. We had to keep it moving. ' +
      'The crew cover mornings. They had a form for it, with a list, and we were short during the rush. I rang her.';
    for (const fair of [
      'I decided to see it from her side.',
      'I decided to be quick about it.',
      'I decided to wait.',
      'I started to worry.',
      'I started worrying.',
      'I began to realise it was late.',
      'I started to wonder why.',
      'I chose to stand by the gate.',
      'I managed to keep it moving.',
      'I started something new.',
      'I started morning shifts.',
      'I started during the rush.',
      // A word that ends as "quickly" does, and is the doing itself.
      'I decided to apply for it.',
      'I decided to reply with a list.',
    ])
      expect(madeUpIn(fair, { told: hers }), fair).toEqual([]);
    // They said that themselves, whoever did it after.
    expect(
      madeUpIn('I decided to test it.', { told: 'I decided on it, and we tested it.' }),
    ).toEqual([]);
    // What somebody else did is no more theirs.
    expect(madeUpIn('I salted it.', { told: 'I waited, and they salted it.' })).toEqual([
      { what: 'a bigger part', words: 'I salted' },
    ]);
    // It's only for what's said of somebody: what no one is said to have done is for the rest.
    expect(said('I opened the gate.')).toEqual([]);
    // Done with others and alone, it's theirs to say either way.
    expect(madeUpIn('I tested it.', { told: `${told} I tested it again after.` })).toEqual([]);
    // "It was tested" says nobody did.
    expect(said(`I tested it.`)).toEqual(['I tested']);
    expect(madeUpIn('I tested it.', { told: `${told} It was tested again.` })).not.toEqual([]);
    // What nobody is said to have done isn't "ours".
    expect(madeUpIn('I tested it.', { told: 'Tested it on the deck crew.' })).toEqual([]);
  });

  it('is a colleague only where nobody was with them', () => {
    const answer = 'A colleague put salt down.';
    expect(madeUpIn(answer, { told: 'I put salt down.' })).toEqual([
      { what: 'a person', words: 'colleague' },
    ]);
    for (const told of ['We put salt down.', 'Someone put salt down.', 'A deck mate salted it.'])
      expect(madeUpIn(answer, { told }), told).toEqual([]);
  });

  it('is nobody the question says is in the story', () => {
    const TOLD_ONE = 'The boots were torn. I got new ones.';
    const said = (asked: string, who: string) =>
      madeUpIn(`${who} came back.`, { told: TOLD_ONE, asked }).map(({ words }) => words);
    for (const [asked, who] of [
      ['Tell us about a time you dealt with a difficult customer.', 'The customer'],
      ['Tell us about a time you worked with difficult customers.', 'One customer'],
      ['When did you last give great customer service?', 'The customer'],
      ['Tell us about a time you went out of your way for a guest.', 'The guest'],
      ['Describe a time you supported a patient or customer.', 'A customer'],
      ['Describe a time you supported a patient or customer.', 'The patient'],
      ['Tell us about a difficult patient.', 'The patient'],
      ['How did you help a patient who was upset?', 'The patient'],
      ['Tell us about a very difficult patient.', 'The patient'],
      ['Who was the most difficult patient you’ve cared for?', 'The patient'],
      ['How did you deal with an angry or upset patient?', 'The patient'],
      ['When did you improve patient safety?', 'The patient'],
      ['Tell us about a time a patient complained.', 'The patient'],
      ['How do you calm somebody down, such as a customer?', 'The customer'],
      ['When did you help somebody at work, such as a manager?', 'My manager'],
      ['Who was the most difficult customer you’ve served?', 'The customer'],
      ['What’s the best customer experience you’ve given?', 'The customer'],
      ['What went wrong in your last customer-facing role?', 'The customer'],
      ['What did you learn as a customer service assistant?', 'The customer'],
      ['How do you stay calm as customers get impatient?', 'The customer'],
      ['What makes a customer come back?', 'The customer'],
      ['What did you do as your manager left?', 'My manager'],
      ['When were you the customer’s main contact?', 'The customer'],
      ['When were you an advocate for a patient?', 'The patient'],
      ['As a manager, a colleague comes to you upset. What do you do?', 'A colleague'],
      ['When did you disagree with your last manager?', 'My manager'],
      ['As a nurse, when did you disagree with your manager?', 'My manager'],
      ['Tell us about a time you persuaded a manager.', 'My manager'],
      ['Tell us about a time a colleague let you down.', 'A colleague'],
      ['Tell us about a conflict between you and a teammate.', 'A teammate'],
      ['Tell us about a time you disagreed with your professor.', 'My professor'],
      ['Tell us about a time you presented to your CEO.', 'The CEO'],
    ] as const) {
      expect(said(asked, who), asked).toEqual([]);
      expect(said('Tell us about a mistake.', who), who).toHaveLength(1);
    }
    for (const [asked, who] of [
      // Somebody else than it names.
      ['Tell us about a time you dealt with a difficult customer.', 'My manager'],
      // Who they were themselves.
      ['Describe a time you solved a problem as a manager.', 'My manager'],
      ['As a senior nurse or manager, how do you handle conflict?', 'My manager'],
      ['As a nurse or a manager, when were you wrong?', 'My manager'],
      ['How did you do as acting line manager?', 'My manager'],
      ['Tell us about your time as a supervisor, a team lead or a manager.', 'My manager'],
      ['What makes you a good manager?', 'My manager'],
      ['What makes a good manager?', 'My manager'],
      ['Describe a challenge in your role as manager.', 'My manager'],
      ['What did you learn as a customer success manager?', 'My manager'],
      ['What did you learn as a guest relations manager?', 'My manager'],
      ['Tell us about a problem you solved as a client services director.', 'My director'],
      ['Tell us about a time you were promoted to manager.', 'My manager'],
      ['Tell us about a mistake you made when you were a manager.', 'My manager'],
      ['What would you change if you were the manager?', 'My manager'],
      ['What did you own in your last manager role?', 'My manager'],
      // What only sounds like somebody.
      ['Tell us about a time you had to be patient.', 'The patient'],
      ['Tell us about a time you stayed patient.', 'The patient'],
      ['Tell us about a time a patient approach paid off.', 'The patient'],
      ['How do you cope, as a patient and caring nurse?', 'The patient'],
      ['Tell us about a client-side bug you fixed.', 'The client'],
    ] as const)
      expect(said(asked, who), asked).toHaveLength(1);
  });

  it('is no name or number that’s known, but what happened is only what they told', () => {
    const known = 'Deckhand at Harbour Ferries, 12 crew. I phoned customers and led a shift.';
    expect(madeUp('There were 12 of us at Harbour Ferries.')).toEqual([
      'a number: 12',
      'a name: Harbour Ferries',
    ]);
    expect(madeUp('There were 12 of us at Harbour Ferries.', { known })).toEqual([]);
    expect(madeUp('I phoned a customer.', { known })).toEqual([
      'a person: customer',
      'something done: phoned',
    ]);
  });

  it('is a time of day whose number they gave only as how many of something', () => {
    const said = (added: string, known: string) => madeUp(added, { known });
    const LATE = 'It’s what catches you out at 3am.';
    for (const known of [
      'Led 3 crews of 30.',
      'Led about three crews.',
      'I left after 3 years.',
      'Worked at 3 sites, and cut waste by 3%.',
      'Trained 3+ people.',
      'Trained 3 new night starters.',
      'Led 3 on-site engineers.',
      'Covered 3 night shifts a week.',
      'Took a Level 3 Diploma, and was a Technician 3.',
      'Ran a 3-day course.',
      'Came 3rd of 3,000, in 3.5 hours.',
      'Led 3 crews on £3 million, and took £15.50 an hour and a 3.85 average.',
    ])
      expect(said(LATE, known), known).toEqual(['a number: 3am']);
    expect(said('The ramp was bad by 10:30 p.m. most days.', 'A crew of 10 men.')).toContain(
      'a number: 10:30 p.m',
    );
    expect(said('It was bad for 3 crews.', 'Led 3 crews.')).toEqual([]);
    // Never given at all, it's a number made up, and is said once.
    expect(said('It’s what catches you out at 5am.', 'Led 3 crews.')).toEqual(['a number: 5']);
    expect(said('It’s what catches you out at 1am.', 'Led 3 crews.')).toEqual(['a number: 1am']);
    expect(said('It’s what catches you out at 1am.', 'I rang at one.')).toEqual([]);
    // Nor is a "both" a 2 that says when.
    expect(said('It’s what catches you out at 2am.', 'Led both crews.')).toEqual(['a number: 2am']);
    // A time of theirs however they said it, with a count of as many beside it.
    for (const when of [
      '3am',
      '3 a.m.',
      'at 3',
      'at 3 my boxes came',
      'at 3 everyone left',
      'at 3 exactly',
      'at 3 there were delays',
      'by 3 nobody was left',
      'about 3ish',
      'by 03:30',
      'about three in the morning',
      '3 o’clock',
      'on the 3 o’clock sailings',
      'at 3 some days',
      'at 3 sharp on Mondays',
      'around 3-ish',
      'on the 3-to-11',
      'from 3am-noon',
      'um 3 Uhr morgens',
      'before the 3:30 ferry',
      'at 3.30am',
      '9 to 3.',
      '11-3',
      'between 2 and 3.',
      'a las 3 de la mañana',
      'um 3 Uhr',
      'à 3 heures',
    ])
      expect(said(LATE, `Led 3 crews. I salted it ${when}`), when).toEqual([]);
    expect(said('It was ready for 3pm.', 'Led 3 crews, and had the 15:00 sailings.')).toEqual([]);
    for (const hours of ['the 3 to 11 shifts', '3-11 weekdays', '3pm-11 jobs', '3-to-11 jobs'])
      expect(said('It was quiet by 11pm.', `Led 11 crews. I had ${hours}.`), hours).toEqual([]);
    expect(said('It’s bad by 03:30am.', 'Led 3 crews of 30.')).toEqual(['a number: 03:30am']);
    expect(said('It was late at 12:30am.', 'Led 12 crews, and rang at 00:30.')).toEqual([]);
    // "Am" is a word of its own in German.
    const empfang = { told: 'Am Empfang waren wir 3 Leute.', isEnglish: false };
    expect(madeUpIn('Wir waren 3 am Empfang.', empfang)).toEqual([]);
    // "I am" and "3 amps" are no times.
    expect(said('With 3 crews I am fine, and 3 amps is enough.', 'Led 3 crews.')).toEqual([]);
  });

  it('is no sum of theirs said by its size, and one of another size still is', () => {
    const sums = 'It saved £42,000.';
    const said = (added: string) => madeUp(added, { sums });
    expect(said('It was a five-figure saving.')).toEqual([]);
    expect(said('It was a six-figure saving.')).not.toEqual([]);
  });

  it('is nothing in a day that’s only a way of saying when', () => {
    for (const added of [
      'One day it’ll be covered.',
      'One week it rained.',
      'One week, the ramp was wet.',
      '- One month it rained.',
      'These days it’s fenced off.',
      'That day I put salt down.',
      'I like the day-to-day work.',
      'It’s what I do day to day.',
    ])
      expect(madeUp(added), added).toEqual([]);
  });

  it('is an ending better than theirs', () => {
    const better = (last: string, ending = ENDED) =>
      madeUpIn(`${PLAIN} ${last}`, { told: `${PLAIN} ${ending}`, ending }).map(
        ({ words }) => words,
      );
    // Its last two sentences, as an ending is often told in two.
    expect(better('They all drove off and it was fine.')).toEqual([
      'I put salt down and told the cars to wait. They all drove off and it was fine.',
    ]);
    expect(better('It was slow. They all drove off.')).toEqual([]);
    // Said in their own words, with none for what wasn't right.
    const shuffled = 'We had to move the sailing a bit but it was fine.';
    expect(better('We moved the sailing and it was fine.', shuffled)).toEqual([]);
    expect(better('They all drove off.', 'It didn\x27t dry.')).not.toEqual([]);
    // One that did end well may be told so.
    expect(better('They all drove off.', 'They all got off dry.')).toEqual([]);
  });

  it('is having used or followed what the company makes', () => {
    const company = 'Kelpline';
    for (const [added, words] of [
      ['I’ve used Kelpline to get to work.', 'I’ve used Kelpline to get to work'],
      ['I have always followed your ferries.', 'I have always followed your ferries'],
      ['I’ve been a customer of Kelpline.', 'I’ve been a customer of Kelpline'],
      ['I’m a big fan of your app.', 'I’m a big fan of your app'],
      ['We’re all fans of Kelpline.', 'We’re all fans of Kelpline'],
      ['I’ve been a really big fan of Kelpline.', 'I’ve been a really big fan of Kelpline'],
    ] as const) {
      const found = madeUp(added, { company });
      expect(found, added).toContain(`their product: ${words}`);
      for (const more of ['I use Kelpline a lot, as a customer.', 'I’m a customer of Kelpline.'])
        expect(madeUp(added, { company, told: `${TOLD} ${more}` }), added).toEqual([]);
    }
    // Liking what they do is an opinion, and using something else is no claim about them.
    expect(madeUp('I like how Kelpline runs its ramps.', { company })).toEqual([]);
    expect(madeUp('I used a bag of salt.', { company })).toEqual([]);
    expect(madeUp('I’ve used your app.')).toEqual(['their product: I’ve used your app']);
    expect(madeUp('I used salt, as ever.')).toEqual([]);
    expect(madeUp('I used to think your ramps were dry.')).toEqual([]);
    expect(madeUp('I used a bag of salt from the shed by your ramps.')).toEqual([]);
    expect(madeUp('I used a bag of salt a night, which your ramps need.')).toEqual([
      'a length of time: night',
    ]);
  });

  it('is the same however its apostrophes are typed', () => {
    const typed = (text: string) => text.replaceAll('’', '\x27');
    const added = 'I didn’t want a passenger on it, and I’ve used your app.';
    expect(madeUp(typed(added))).toEqual(madeUp(added));
    expect(
      madeUp('I’ve used your app.', { told: `${TOLD} ${typed('I’ve used your app.')}` }),
    ).toEqual([]);
    const company = typed('O’Neap');
    expect(madeUp('I want to work at O’Neap.', { company })).toEqual([]);
  });

  it('is only its names and numbers in another language', () => {
    const answer = 'J’ai appelé mon manager Femi, et 40 clients ont attendu.';
    expect(madeUpIn(answer, { told: 'La rampe était mouillée.', isEnglish: false })).toEqual([
      { what: 'a number', words: '40' },
      { what: 'a name', words: 'Femi' },
    ]);
  });
});
