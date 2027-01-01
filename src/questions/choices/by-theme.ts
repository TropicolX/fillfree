import type { StoryKind } from '../themes';

/*
 * What someone can tap to tell a story, in fillfree's own words, by what the question asks for
 * (SPEC 4.14, "Taps first, and the answer straight after"). They're there at once, with no AI or a
 * slow one. Each is what an ordinary person would say of an ordinary day, with a small real detail
 * in it, and nothing's true until it's tapped.
 *
 * What they did and how it ended are written to go with any of the kind's moments, and with each
 * other: none says how another step went, and none of the endings needs one of the four before it.
 * They run from good to not so good, as most stories end somewhere between.
 */

/** The choices at one step: four, a pill each. */
export type Four = readonly [string, string, string, string];

/** The three steps: what it was about, what they did, how it ended. */
export interface Steps {
  about: Four;
  did: Four;
  ended: Four;
}

/** What they did and how it ended, for each kind of story. */
export const AFTER: Readonly<Record<StoryKind, Omit<Steps, 'about'>>> = {
  disagreement: {
    did: [
      'I asked them to go through it from their side, and let them finish',
      'We’d been going round in circles, so I asked if we could sit down and talk',
      'I waited until things were calmer, and brought it up again',
      'I told them what I was worried about, and asked what I was missing',
    ],
    ended: [
      'We did it my way after that, and it went fine',
      'They were right about part of it, so we met in the middle',
      'We went with their way, and it turned out better than I’d thought',
      'We never really agreed, but it worked out all right',
    ],
  },
  mistake: {
    did: [
      'I owned up straight away, before anybody had to ask',
      'I did what I could to put it right, then told the people it affected',
      'I went back over everything, to see if there was anything else',
      'I asked somebody who knew more than me to help me put it right',
    ],
    ended: [
      'It was put right the same day and didn’t cause much trouble',
      'It got put right, but it took up somebody else’s time too',
      'It was sorted eventually, though it took up most of the day',
      'It was too late to put all of it right, and I had to say so',
    ],
  },
  lead: {
    did: [
      'I said I’d sort it out, and started with the bit causing the most trouble',
      'I suggested one thing we could try, and asked people what they thought',
      'I asked the people it affected what they’d want, and wrote it down',
      'I said I’d have a go, and people seemed happy with that',
    ],
    ended: [
      'It worked, and it’s been done like that since',
      'It helped, though not everybody took to it',
      'Most of it got sorted, and the rest is still a bit of a mess',
      'It was better for a few weeks, and then people slipped back',
    ],
  },
  learning: {
    did: [
      'I asked somebody who knew to go through it with me, and wrote it all down',
      'I took it slowly, and checked with somebody before I went on',
      'I read enough to start, and worked out the rest as I went',
      'I got it wrong a few times, and kept asking until it made sense',
    ],
    ended: [
      'I felt all right about it in the end',
      'It went fine, though I was slow to begin with',
      'I knew enough for what I needed, and still had to look some things up',
      'It took me longer than I’d hoped, and I still don’t find it easy',
    ],
  },
  deadline: {
    did: [
      'I wrote down everything that was left and did what people were waiting for first',
      'I said early on that it’d be tight, and kept people posted',
      'I asked somebody to help with the part I was slowest at',
      'I worked through it and didn’t stop for much',
    ],
    ended: [
      'All of it was done in time, but only just',
      'The main part was done in time, and the rest came a bit later',
      'It was late, but not by much, and people were fine about it',
      'Some of it didn’t get done, and had to be dropped',
    ],
  },
  proud: {
    did: [
      'I asked a few people what would help before I started',
      'I kept it small to begin with and added to it when people asked',
      'I worked on it whenever things were quiet',
      'I got it wrong the first time and started again',
    ],
    ended: [
      'It’s still in use, and nobody had to push for it',
      'A few people said it made their day easier',
      'It isn’t perfect, but it does what it needs to',
      'It was used for a while, and then something better came along',
    ],
  },
  helping: {
    did: [
      'I sat down with them and went through what was hard about it',
      'I told them what’d worked for me, and we tried it together',
      'I offered to help, and kept checking how they were getting on',
      'I asked them what’d help most, and mostly listened',
    ],
    ended: [
      'They were a lot happier about it by the end',
      'It got easier for them, though they still came to me with questions',
      'They got through it, and told me after that it’d helped',
      'It helped a bit, but they still found it hard',
    ],
  },
  any: {
    did: [
      'I asked a few questions first, to find out what was really going on',
      'I dealt with the most urgent bit and came back to the rest',
      'I talked to the person it mattered to most before I did anything',
      'I asked somebody who knew more about it than me',
    ],
    ended: [
      'It got sorted, and it hasn’t come up again',
      'It got sorted, but it took longer than it should have',
      'Part of it was sorted, and we had to live with the rest',
      'It didn’t really work out, and we did it another way',
    ],
  },
};

/**
 * What "Something else" brings: the closest things that could be true of nearly anyone, quieter
 * than the first four. They're written to go with each other.
 */
export const QUIETER: Readonly<Record<StoryKind, Steps>> = {
  disagreement: {
    about: [
      'I disagreed but went along with it',
      'We didn’t see eye to eye on something small',
      'Somebody disagreed with me, and I could see why',
      'Two other people couldn’t agree and I was in the middle',
    ],
    did: [
      'I said what I thought once, and left it there',
      'I didn’t push it, as I wasn’t completely sure myself',
      'I waited to see how it went before I said any more',
      'I said we could look at it again in a week or two',
    ],
    ended: [
      'It blew over, and we were fine after',
      'Nothing much changed, and we carried on',
      'We left it for later and never came back to it',
      'I still don’t know who was right',
    ],
  },
  mistake: {
    about: [
      'Somebody else spotted something I’d missed',
      'I got a small detail wrong in something other people used',
      'I got two things mixed up',
      'I got something wrong because I didn’t like to ask',
    ],
    did: [
      'I said sorry and did what I could about it',
      'I said it was me when somebody asked',
      'I asked what I should have done',
      'I had to ask for help with it',
    ],
    ended: [
      'It was fine, and nobody brought it up again',
      'Somebody else finished putting it right',
      'It was annoying for a day and then it was forgotten',
      'I never found out if it caused any trouble',
    ],
  },
  lead: {
    about: [
      'There was something nobody else wanted to do',
      'Somebody was away and I looked after their part',
      'I had a small idea for doing something better',
      'Somebody asked if I’d look after something',
    ],
    did: [
      'I just got on with it and told people after',
      'I did a little bit of it each day',
      'I did it together with somebody else',
      'I asked for help with the bits I wasn’t sure of',
    ],
    ended: [
      'It got done, and that was that',
      'Things carried on as normal',
      'Somebody else took it over later',
      'It didn’t change much, but it was one thing less to do',
    ],
  },
  learning: {
    about: [
      'Somebody showed me a better way to do something I already did',
      'I had to use something I’d only heard of',
      'I had to follow instructions I didn’t understand at first',
      'I had to do something I hadn’t done for years',
    ],
    did: [
      'I asked a lot of questions',
      'I copied how somebody else did it',
      'I looked things up as I went',
      'I practised a bit each day',
    ],
    ended: [
      'I got there, just slower than other people',
      'I knew enough to get by',
      'I can do it now without thinking about it',
      'I didn’t need it for long',
    ],
  },
  deadline: {
    about: [
      'It was a busy day and there weren’t enough of us',
      'Something took longer than we’d thought',
      'Somebody needed something sooner than they’d said',
      'I’d left something later than I should have',
    ],
    did: [
      'I did one thing at a time and tried not to panic',
      'I did the quick things first to get them out of the way',
      'I asked if some of it could wait',
      'I checked with somebody what mattered most',
    ],
    ended: [
      'We got through it',
      'It was close, but it was done',
      'Some of it waited until the next day',
      'It was a bit of a rush, and you could tell',
    ],
  },
  proud: {
    about: [
      'I worked on something that took me a long time',
      'I stuck with something I nearly gave up on',
      'I took on something I didn’t think I could do',
      'I did something properly when it would’ve been easier not to',
    ],
    did: [
      'I kept at it a bit at a time',
      'I asked for help when I got stuck',
      'I did it the slow way, and checked it as I went',
      'I just did what needed doing',
    ],
    ended: [
      'It got finished, which I hadn’t been sure about',
      'It was only small, but it helped somebody',
      'Not many people know about it, but it worked',
      'It could have gone better, but it was done',
    ],
  },
  helping: {
    about: [
      'Somebody asked me a quick question about something they were stuck on',
      'Somebody was struggling with a job and hadn’t said so',
      'Somebody was having a bad day and their work was piling up',
      'Somebody had to do something for the first time and was nervous',
    ],
    did: [
      'I gave them a hand for a bit',
      'I listened first, and then made a suggestion',
      'I told them who to ask',
      'I did part of it for them',
    ],
    ended: [
      'They said thanks and got on with it',
      'It made the day a bit easier for them',
      'It was sorted by the end of the day',
      'I’m not sure how much it helped',
    ],
  },
  any: {
    about: [
      'Something small went wrong and had to be put right',
      'Somebody needed something and I was the one there',
      'It was an ordinary day and then it got busy',
      'I ended up with a job that wasn’t really mine',
    ],
    did: [
      'I did the next thing that needed doing',
      'I asked somebody what was needed first',
      'I didn’t know what to do at first, so I went and found out',
      'I stopped for a minute to think, and then got on with it',
    ],
    ended: [
      'It was sorted, and everybody moved on',
      'It took a few goes, but it got done',
      'It worked, though there was probably a better way',
      'Nothing much came of it',
    ],
  },
};
