import { describe, expect, it } from 'vitest';
import { claiming, claimsIn, claimsOf } from './claims';

/*
 * Claim strength (SPEC 4.14: "I helped" never becomes "I led"): the claims a draft makes of them
 * that a made-up deckhand's own words never do.
 */

const THEIRS = 'The skipper was ill, so I helped the mate with the night crossing.';

describe('the claims some words make beyond theirs', () => {
  it('names each, as the words say it, once', () => {
    expect(claimsIn('I led the crossing and then I led the crew.', THEIRS)).toEqual(['led']);
    expect(claimsIn('We Built the rota and ran it alone.', THEIRS)).toEqual([
      'ran',
      'Built',
      'alone',
    ]);
    expect(claimsIn('I was in charge of the night crossing.', THEIRS)).toEqual(['in charge']);
  });

  it('names none that theirs makes too, in any form of its word', () => {
    expect(claimsIn('I ran the night rota.', 'I run the night rota.')).toEqual([]);
    expect(claimsIn('I led the night crossing.', `${THEIRS} Then I was leading it.`)).toEqual([]);
  });

  it('names none that is an aim, not something they did', () => {
    for (const aim of [
      'I’d like to lead a crossing one day.',
      'I would gladly run the night rota.',
      'I want to help build a calmer crossing.',
      'I’m keen to manage a crew.',
      'I’ll own the rota from day one.',
      'We could design it together.',
      'I look forward to leading a crew.',
    ]) {
      expect(claimsIn(aim, THEIRS)).toEqual([]);
    }
  });

  it('names a claim beside an aim, one an aim word sits too far from, and one that happened', () => {
    expect(claimsIn('I led the crossing and would gladly lead another.', THEIRS)).toEqual(['led']);
    expect(claimsIn('I’d like to lead again, as I led the crossing.', THEIRS)).toEqual(['led']);
    expect(claimsIn('I stepped up to lead the crossing.', THEIRS)).toEqual(['lead']);
    expect(claimsIn('I wanted to sail, so I ran the crossing.', THEIRS)).toEqual(['ran']);
    // A chance taken, and "I'd" as "I had".
    expect(claimsIn('I had the chance to lead the night crossing.', THEIRS)).toEqual(['lead']);
    expect(claimsIn('I got the opportunity to run the rota.', THEIRS)).toEqual(['run']);
    expect(claimsIn('I’d led the crossing twice before.', THEIRS)).toEqual(['led']);
    expect(claimsIn('I’d managed the rota for a year.', THEIRS)).toEqual(['managed']);
  });

  it('names no cause, trouble met, way gone, or title or “own” that is someone’s', () => {
    for (const plain of [
      'I helped the mate, which led to a calm crossing.',
      'I helped the mate in my own way.',
      'I ran into a storm on the crossing.',
      'We ran out of fuel by the harbour wall.',
      'I managed to help the mate.',
      'I headed home after the crossing.',
      'We drove to the harbour at dawn.',
      'I told my manager.',
      'Our team leader asked me to help.',
      'I’d gone over the crossing in my head.',
    ]) {
      expect(claimsIn(plain, THEIRS)).toEqual([]);
    }
    expect(claimsIn('I led the crew to safety.', THEIRS)).toEqual(['led']);
    expect(claimsIn('I own the night rota.', THEIRS)).toEqual(['own']);
    expect(claimsIn('I managed the rota.', THEIRS)).toEqual(['managed']);
    expect(claimsIn('I headed up the night crew.', THEIRS)).toEqual(['headed']);
    expect(claimsIn('I was the night manager.', THEIRS)).toEqual(['manager']);
  });

  it('names nothing that somebody or something else did', () => {
    for (const others of [
      'I was glad it ran on time.',
      'I liked how the harbour ferry actually ran.',
      'I was glad the late ferry ran all night, and the tannoy ran fine.',
      'I helped my manager, who led the crossing.',
      'I fixed the tannoy that ran all night.',
      'I looked at what broke, which ran off a battery.',
      'I like how the skipper runs a crossing.',
      'I like how Kelpline runs its ramps.',
      'I heard they quietly built a second ramp.',
      'I worked with a skipper who built the ramp.',
      'I was the assistant to the skipper who led it.',
      'I was a deckhand with a crew that ran it.',
      'I heard my manager had also led it.',
      'I helped, and Femi quietly led it.',
      'As my skipper had led it, I helped.',
      'I heard another company built it.',
      'I heard their team had led it.',
      'After my supervisor’s call she’d quietly built it.',
      'I saw it was the skipper who led it.',
      'I drew the ramps they were building.',
      'I asked about the ramp she’s quietly building.',
    ])
      expect(claimsIn(others, THEIRS), others).toEqual([]);
    // But what they did to it, what they are, and what they did beside someone, is theirs.
    expect(claimsIn('There were six crew and they were led by me.', THEIRS)).toEqual(['led']);
    expect(claimsIn('It was the crossing I led.', THEIRS)).toEqual(['led']);
    expect(claimsIn('It was the crossing I ran.', THEIRS)).toEqual(['ran']);
    expect(claimsIn('I was the one who led the crossing.', THEIRS)).toEqual(['led']);
    expect(claimsIn('I was the person who quietly ran the crossing.', THEIRS)).toEqual(['ran']);
    expect(claimsIn('I’m someone who built the rota.', THEIRS)).toEqual(['built']);
    expect(claimsIn('We were the ones who built the rota.', THEIRS)).toEqual(['built']);
    expect(claimsIn('I’ve been the one who ran the rota.', THEIRS)).toEqual(['ran']);
    expect(claimsIn('I became the person who ran the rota.', THEIRS)).toEqual(['ran']);
    expect(claimsIn('I was also the one who led the crossing.', THEIRS)).toEqual(['led']);
    expect(claimsIn('I was one of the people who led the crossing.', THEIRS)).toEqual(['led']);
    expect(claimsIn('I’m proud to be the one who led it.', THEIRS)).toEqual(['led']);
    expect(claimsIn('I led it.', 'I was the one who led the crossing.')).toEqual([]);
    expect(claimsIn('They were short, so I was building it.', THEIRS)).toEqual(['building']);
    expect(claimsIn('It was me and they who were building it.', THEIRS)).toEqual(['building']);
    expect(claimsIn('I was the night lead.', THEIRS)).toEqual(['lead']);
    expect(claimsIn('I was ill. Then ran the crossing.', THEIRS)).toEqual(['ran']);
    expect(claimsIn('I helped the mate and ran the crossing.', THEIRS)).toEqual(['ran']);
    // Beside somebody, where a clause starts, they did it too: in theirs as in a draft.
    for (const both of [
      'Me and my mate built the ramp.',
      'It was wet, so me and Sam built it.',
      'Myself and a colleague built the ramp.',
      'Last year me and my mate built the ramp.',
      'Both me and my mate built it.',
      'Me and Ahmed built it.',
      'The ramp me and my mate built won a prize.',
      'What me and my mate built still works.',
      'It rained and me and my mate built it.',
      'After me and Sam built it we sold it.',
      'A ramp built by me and Sam won.',
      'A small team built it, but the gate was built by me.',
      'Me, my mate and Sam built it.',
      'Me and my two best mates built it.',
    ])
      expect(claimsIn('I built the ramp.', both), both).toEqual([]);
    expect(claimsIn('I and my mate built the ramp.', THEIRS)).toEqual(['built']);
    expect(claimsIn('I built it.', 'She helped me and the skipper built it.')).toEqual(['built']);
    // And what someone else did is no claim of theirs either, whoever helped.
    for (const others of [
      'My manager led it and I helped.',
      'Our night crew led it.',
      'Me and Sam helped and Femi led it.',
      'Me and my mate watched while Femi led it.',
      'Me and my mate helped when she led it.',
      'Me and Sam helped as my manager led it.',
      'A small team led by Femi won, and I helped.',
      'I was helped by a mate and a skipper who led it.',
      // How they were first, and not what.
      'I was nervous, and a colleague who led the crossing helped me.',
      'I was new and a mate who led the crossing showed me.',
      'I was off sick and a colleague who led the crossing covered for me.',
      'I’m grateful to my manager and a colleague who led the crossing.',
      'I’m still learning from a mate and a skipper who led it.',
    ])
      expect(claimsIn('I led the crossing.', others), others).toEqual(['led']);
  });

  it('takes only somebody for who did it, not when it was, how, or what it was done to', () => {
    for (const [claim, said] of [
      ['ran', 'I started as a deckhand and within a year ran the night crossing.'],
      ['led', 'I started on the ropes and by the end led the crossing.'],
      ['ran', 'I started in January and by March ran the crossing.'],
      ['ran', 'I joined on a Monday and by Friday ran the crossing.'],
      ['built', 'I got the ramp built in a week.'],
      ['designed', 'I had the new rota designed by May.'],
      ['built', 'I’m proud the ramp was built by me.'],
      ['designs', 'I drew up the ramp designs.'],
      ['runs', 'I handled the night runs.'],
      ['built', 'I got it built in a week.'],
      ['ran', 'I helped the mate and after that ran the night crossing.'],
      ['built', 'I trained in Kelpwick and with my team built the ramp.'],
      ['ran', 'I trained at Kelp Ferries and at Kelpline ran the rota.'],
      ['ran', 'I planned and ran all the crossings.'],
      ['ran', 'I also ran all the night crossings.'],
      ['ran', 'I set up and ran at least ten crossings.'],
      ['built', 'As someone who built the rota, I know the crossing.'],
      ['led', 'As the person who led the crossing, I know it.'],
      ['built', 'I know it was me that built it.'],
      ['built', 'We as a team built the ramp.'],
      ['built', 'We as a small crew built the ramp.'],
      ['ran', 'Ran 12 night crossings a week'],
      ['ran', '- Ran at least ten crossings'],
      ['ran', 'Successfully ran in-store events'],
      ['ran', 'At Kelpline ran 5 crossings'],
      ['ran', 'I helped the mate and later ran 5 crossings.'],
      ['ran', 'I started as a deckhand and within a year ran 5 crossings.'],
      ['ran', 'I was the one who ran 5 crossings.'],
      ['led', 'I’d been the one who led it.'],
      ['led', 'I ended up being the one who led it.'],
      ['led', 'Being the one who led it, I know it.'],
      ['built', 'I was the only one on the crew who built ramps.'],
      ['led', 'I was the first person there who led a crossing.'],
      ['ran', 'I joined in 2020 and before that ran the night crossing.'],
      ['ran', 'I helped the mate and alongside that ran the rota.'],
      ['built', 'I helped the mate and on top of that built the ramp.'],
      ['led', 'As a volunteer led weekly tours'],
      ['ran', 'As a deckhand ran the rota'],
      ['led', 'Reporting to the skipper led a crew of five'],
      ['built', 'With the help of my team built it'],
      ['led', 'I started small and as a volunteer led weekly tours.'],
      ['ran', 'I helped, and during Covid ran the food bank.'],
      ['led', 'At University of Saltmarsh led the debate club'],
      ['ran', 'At the Harbour Trust ran the stall'],
      ['managed', 'As Treasurer managed the budget'],
      ['led', 'I was one of the deckhands who led it.'],
      ['led', 'I’d ended up being the mate who led it.'],
      ['head', 'I was their head of sales.'],
      ['head', 'I was hired as their head of sales.'],
      ['head', 'They made me our first head of sales.'],
      ['head', 'I was their head chef.'],
      ['head', 'I was hired as their head teacher.'],
      // What they did next, after "then".
      ['built', 'I planned it then built it.'],
      ['ran', 'I tried it once then ran the rota.'],
      ['led', 'I helped the mate and the skipper then led the crossing.'],
      ['built', 'I learned Rigging and Splicing then built a ramp.'],
      ['ran', 'I was the one who ran and promoted the tours.'],
      ['ran', 'At Kelpline ran and stocked the stall'],
      ['ran', 'For two years ran and staffed the stall'],
      // As what they were.
      ['built', 'As the only rigger built the ramp'],
      ['built', 'As the first designer built the site'],
      ['built', 'As our first hire built the site'],
      ['built', 'While a student built a ramp'],
      ['ran', 'As my own boss ran a stall'],
      // Or a second thing they were, and what they say they are.
      ['built', 'I’m Femi, a rigger who built the ramp.'],
      ['ran', 'I’m a nurse and a mother who ran the rota.'],
      ['ran', 'I’m currently a student and a mother who ran the rota.'],
      ['ran', 'I’m Femi from Kelpwick, a nurse who ran the rota.'],
      ['ran', 'I’m Femi de Pike, a nurse who ran the rota.'],
      ['ran', 'I’m Femi Pike from Kelpwick, a nurse who ran the rota.'],
      ['ran', 'I’m Femi, 24, a nurse who ran the rota.'],
      ['ran', 'I’m Femi – a nurse who ran the rota.'],
      ['ran', 'I’m Femi (a nurse who ran the rota).'],
      ['ran', 'I’m a nurse by training and a mother who ran the rota.'],
      ['built', 'I’m originally a nurse and now a designer who built apps.'],
      ['led', 'I was a deckhand, then a mate who led the crossing.'],
      ['built', 'I grew into a rigger who built ramps.'],
      ['led', 'I took on the role of the mate who led it.'],
      // Theirs, by who it says did it.
      ['led', 'We were a small team led by me.'],
      ['ran', 'I loved the stall me and Sam ran.'],
      ['built', 'I went solo and as my own boss built a shop.'],
      // A word for how, with a capital as it starts a line.
      ['led', 'Kelp Ferries: Successfully led 5 crossings'],
      ['ran', 'Deckhand, Kelp Ferries: Also ran the rota'],
      ['led', 'In 2020, Personally led a crew'],
      ['built', 'I was still the mate who built it.'],
      ['built', 'I was not just the mate who built it.'],
      ['built', 'I was among the deckhands who built it.'],
      ['ran', 'I was promoted to the mate who ran the rota.'],
      ['ran', 'They made me the mate who ran it, and I loved it.'],
      ['built', 'Getting it built took me a week.'],
    ] as const) {
      expect(
        claimsIn(said, THEIRS).map((one) => one.toLowerCase()),
        said,
      ).toEqual([claim]);
      // And said by them, it's theirs to say again.
      expect(claimsIn(`I ${claim} it.`, said), said).toEqual([]);
    }
  });

  it('lets “we” say what their team did, and never “I”', () => {
    for (const ours of [
      'Our team built the ramp.',
      'I was on the small crew that built the ramp.',
    ]) {
      expect(claimsIn('We built the ramp.', ours), ours).toEqual([]);
      for (const we of ['We quickly', 'We then', 'We’ve', 'We have also'])
        expect(claimsIn(`${we} built the ramp.`, ours), `${we}, ${ours}`).toEqual([]);
      expect(claimsIn('I built the ramp.', ours), ours).toEqual(['built']);
      expect(claimsIn('We built the ramp, and I built the gate.', ours), ours).toEqual(['built']);
    }
    for (const others of ['My manager', 'Another company', 'Their team', 'His crew'])
      expect(claimsIn('We built the ramp.', `${others} built the ramp.`), others).toEqual([
        'built',
      ]);
    // "I" past "we" is them alone.
    for (const alone of [
      'When we started I built it.',
      'While we sailed I built it.',
      'When we started I’d built it.',
    ])
      expect(claimsIn(alone, 'Our team built it.'), alone).toEqual(['built']);
    // What claims nothing of the team claims nothing for "we" either.
    for (const [claim, plain] of [
      ['managed', 'Our team managed to finish on time.'],
      ['managed', 'Our team manager asked me to help.'],
      ['led', 'Our team leader asked me to help.'],
      ['ran', 'Our crew ran into a storm.'],
    ] as const)
      expect(claimsIn(`We ${claim} the crossing.`, plain), plain).toEqual([claim]);
  });

  it('reads “on my own” of theirs as “by myself”', () => {
    expect(claimsIn('I did the last one by myself.', THEIRS)).toEqual(['by myself']);
    for (const own of ['I did the last one on my own.', 'On my own for two nights', 'On my own'])
      expect(claimsIn('I did the last one by myself.', own), own).toEqual([]);
    for (const own of ['I did it on my own time.', 'I went on my own boat', 'on my own initiative'])
      expect(claimsIn('I did the last one by myself.', own), own).toEqual(['by myself']);
  });

  it('reads theirs as it reads the words: what claims nothing there is no claim of theirs', () => {
    const led = 'I led the crossing.';
    expect(claimsIn(led, 'I helped the mate, which led to a calm crossing.')).toEqual(['led']);
    expect(claimsIn(led, 'I’d like to lead one day.')).toEqual(['led']);
    expect(claimsIn(led, `${THEIRS}\nLed the night crossing`)).toEqual([]);
    // A line of its own, whatever the one above ends with.
    expect(claimsIn(led, 'Kept the rota\nLed the night crossing')).toEqual([]);
    expect(claimsIn(led, 'Deckhand, Kelp Ferries\nLed the night crossing')).toEqual([]);
  });
});

describe('the claims a sentence makes of them', () => {
  it('counts only a sentence where they do something, with "I" or "we"', () => {
    expect(claimsOf('I led the night crossing.', THEIRS)).toEqual(['led']);
    expect(claimsOf('We ran the crossing.', THEIRS)).toEqual(['ran']);
    expect(claimsOf('So we ran the crossing.', THEIRS)).toEqual(['ran']);
    expect(claimsOf('The skipper led us home.', THEIRS)).toEqual([]);
    expect(claimsOf('My manager ran the rota.', THEIRS)).toEqual([]);
  });

  it('finds the sentences of a draft that claim more, where they sit', () => {
    const draft = 'I helped the mate. I led the crew home. The skipper ran the rota.';
    expect(claiming(draft, THEIRS)).toEqual([
      { start: 19, end: 39, words: 'I led the crew home.' },
    ]);
  });
});
