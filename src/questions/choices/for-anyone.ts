import type { StoryKind } from '../themes';
import type { Four } from './by-theme';

/**
 * What a story was about, in words that could be true at any work, at school, or outside either:
 * for someone whose line of work fillfree can't tell, and for a place that isn't a job. Each says
 * how it started and no more: not what they did, nor how it ended.
 */
export const FOR_ANYONE: Readonly<Record<StoryKind, Four>> = {
  disagreement: [
    'Two of us wanted to do the same thing in different ways',
    'Somebody wanted to change something that was already working',
    'I thought we were rushing something, and somebody else didn’t',
    'I was asked to do something in a way that made no sense to me',
  ],
  mistake: [
    'I told somebody the wrong thing and they’d already acted on it',
    'I forgot something I’d said I would do',
    'I thought somebody else was doing it, and nobody was',
    'I did something in a hurry and missed a step',
  ],
  lead: [
    'Something kept going wrong and everybody just worked around it',
    'A job kept getting put off because it wasn’t anybody’s',
    'We all did the same thing differently and it kept causing trouble',
    'Nobody had written down how something was done, so people kept asking',
  ],
  learning: [
    'I was given something to do that I’d never done before',
    'The person who usually did it was away, so it came to me',
    'We changed to a new way of doing things and I had to keep up',
    'I said yes to something before I knew how to do it',
  ],
  deadline: [
    'Something changed at the last minute and it was still due the same day',
    'Two things were due at once and both were mine',
    'Somebody dropped out near the end and their part still had to be done',
    'We’d left too much until the end',
  ],
  proud: [
    'I wrote down how something was done so new people could follow it',
    'I set something up so nobody had to do it by hand any more',
    'I made a simpler version of something everybody found confusing',
    'I made something small for a problem that kept coming up',
  ],
  helping: [
    'Somebody new didn’t know how to do something and didn’t like to ask',
    'Somebody had been given a job that was too big for them',
    'Somebody was stuck on something I’d been stuck on before',
    'Somebody was about to give up on something they’d nearly finished',
  ],
  any: [
    'Something went wrong and people were waiting on me',
    'Plans changed late and a few people weren’t happy about it',
    'Somebody was upset about something and came to me with it',
    'Two people needed different things from me at the same time',
  ],
};
