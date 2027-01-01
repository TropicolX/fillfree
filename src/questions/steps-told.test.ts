import { describe, expect, it } from 'vitest';
import { saysItEnded, toldBesides } from './steps-told';

/* What somebody has told already, in saying what was going on (SPEC 4.14): a step asked or not. */

describe('what their words for what was going on tell besides', () => {
  it('is nothing where they only say how things stood', () => {
    for (const words of [
      'My manager wanted to ship on Friday and our tests weren’t finished yet',
      'My teammate wanted to rewrite the checkout and we had a release in two weeks',
      'I was new on the ward and the nurse in charge had her own way of doing it',
      'We were two people short on the night run and the boat was late coming in',
      'I worked on a team of five and my manager and I disagreed about the plan',
      'We had a customer who came in and shouted at everyone about the tickets',
      'I joined the crew in May, and nobody had written anything down about the rota',
      'I was tired and my manager asked for the numbers again',
      'I was out when he came and shouted at everyone in the shop',
      'I was late because the bus stopped and waited for the bridge',
      'I was new and my manager came in and shouted at all of us',
      'The crew was short on the night run and it all went fine in the end',
    ])
      expect(toldBesides(words, 'any'), words).toEqual([]);
  });

  it('is what they did, where they say it, and not how it ended where they don’t', () => {
    for (const words of [
      'My mate wanted to move the night sailing and I didn’t, and I rang him about it',
      'The release was slipping and I told my manager we’d be late and asked for two days',
      'We argued for about two days and eventually I just called him to talk about it',
      'I was worried about the rota and rang round everyone to see who could swap',
      'The ramp kept icing over so we quickly asked if we could salt it at night',
      'The skipper was ill, so I took the crossing. The weather got worse.',
      'The skipper was ill, so I took the crossing. I’d never done it better.',
      'Our lead left, so I took over. We kept the old rota for a week.',
      'The ramp iced over, so I salted it. I told her the boat was late',
      'The crane was late and the boat never came, so I rang the yard',
      "I wasn't sure it'd hold and rang him to ask",
      'I built my own sheet beside theirs, and now we had two of them to fill in',
    ])
      expect(toldBesides(words, 'any'), words).toEqual(['did']);
  });

  it('is both, where they tell it all', () => {
    for (const words of [
      'I didn’t want to move it, so I rang him and we talked. In the end we moved it.',
      'The release was slipping so I cut two features and we shipped the next week',
      'The ramp kept icing over so I salted it every night, and it worked',
      'We wanted different days, so I wrote both plans down and my manager went with hers',
      'I forgot to book the crane. I rang the yard, they fitted us in, but we finished late',
      'I rang the yard about the crane, and now I always book it a week before',
      'I rang the yard about the crane, and now they ring us',
      'I rang the yard about the crane. Eventually, after a week of it, it came.',
      'I rang the yard about the crane and it didn’t help',
      'I rang the yard about the crane and we ended up hiring two',
      'I sat down with the new starters and finished up learning as much as they did, and I’ve learned to ask first',
      'Two people rang in sick. I moved onto picking myself. Every boat left on time.',
      "I wrote the code out again and it didn't work",
    ])
      expect(toldBesides(words, 'any'), words).toEqual(['did', 'ended']);
  });

  it('is never the mistake itself, where that’s what they’re telling', () => {
    for (const words of [
      'I deleted the wrong table in production by accident and we lost a day of orders',
      'I pushed a bad config to the live site on a Friday and the site went down for an hour',
      'I sent the wrong file to a customer and it went out to the whole list',
      'I was rushing, so I sent the wrong file to the whole list and it went badly',
      'I forgot to check the address and I sent the crate to the wrong port and it went late',
      'We were short that week. I booked the crane for the wrong day. It never came.',
      'The booking was for the wrong day and nobody saw it until the crane never came',
      'I made a mistake in my first month. I deleted the wrong table in production and we lost a day of orders',
      'I made a big mistake last year. I sent the wrong file to a customer and it went out to everyone',
      'I messed up a release last spring. I pushed a bad config and the site went down for an hour',
      'I messed up a release last spring. I fixed a bug on the live site and it went down for an hour',
      'I got something wrong in May. I fixed a bug on the live site and it went down',
      'I made a silly mistake in May. I fixed a bug on the live site and it went down',
      'We ran the night boats that year. I booked the crane for the wrong day and it never came',
      'We ran the night boats that year. I told the crew the wrong time and we finished late',
      'We ran the night boats that year. I asked them all by mistake and it went badly',
      'We ran the newsletter that year. I emailed the whole list and it went badly',
      'I led the checkout team. I told the client we could ship in two weeks and we finished late',
      'In my first job I answered the phones. I told the caller her order was on its way and it never came',
      'I ran the site by myself. I cleaned the old tables out of production and we lost a day of orders',
      'I didn’t know the client. I told the client we could ship in two weeks and we finished late',
    ])
      expect(toldBesides(words, 'mistake'), words).toEqual([]);
    for (const words of [
      'I sent the wrong file to the whole list. I rang every one of them that afternoon',
      'I’d been up all night and left the gate open, so I rang the yard to say so',
      'I made a mistake and sent the wrong file to the whole list. I rang every one of them',
      'I forgot to book the crane for the night boat and I told my manager',
      'I booked the crane for Tuesday instead of Monday. I rang the yard to say so',
      'I sent the wrong file to the whole list and it went badly, so I rang every one of them',
    ])
      expect(toldBesides(words, 'mistake'), words).toEqual(['did']);
    for (const words of [
      'I deleted the wrong table, so I restored it from the backup and we lost nothing',
      'I made a mistake in my first month. I deleted the wrong table, so I restored it and we lost nothing',
      'I gave the wrong dose. I told the nurse in charge straight away and the patient was fine',
      'I priced a job too low. I owned up to it the same day and my manager agreed',
      'I priced a job too low. I told my manager, who said to keep to it, and in the end we did',
      'I forgot to book the crane. I rang the yard, they fitted us in, but we finished late',
      'I sent a code to about 400 customers and it didn’t work. I had tested it, but only on my own account. I told my manager and we sent a new one that morning. It wasn’t a huge deal in the end.',
    ])
      expect(toldBesides(words, 'mistake'), words).toEqual(['did', 'ended']);
  });
});

it('knows what somebody does to put a mistake right', () => {
  for (const words of [
    'told my manager',
    'rang the yard',
    'emailed them all',
    'asked her for another day',
    'wrote to everyone on the list',
    'went to our supervisor',
    'owned up the same day',
    'apologised to the crew',
    'explained what I’d done',
    'fixed it that night',
    'rolled it back',
    'put it back how it was',
    'took them off the site',
    'sent out a new one',
    'sent the right one',
    'went back and checked each',
  ])
    expect(
      toldBesides(`I booked the crane for the wrong day, so I ${words}`, 'mistake'),
      words,
    ).toEqual(['did']);
});

it('hears how it ended in what they say they did', () => {
  expect(saysItEnded('Rang him, talked it over, and in the end we moved the sailing')).toBe(true);
  expect(saysItEnded('I asked her to show me. New starters made far fewer mistakes.')).toBe(true);
  expect(saysItEnded('I told them the checks weren’t finished and we should wait')).toBe(false);
  expect(saysItEnded('We agreed to try his plan, and I helped him build it')).toBe(false);
  expect(saysItEnded('I asked her to show me. It wasn’t any better.')).toBe(false);
  expect(saysItEnded('I’d like to make it better, so I asked her')).toBe(false);
  // Why they did it, from some time before, is no end to it.
  expect(saysItEnded('I asked for two days because we finished late the last time')).toBe(false);
});
