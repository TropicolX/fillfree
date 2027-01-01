import { describe, expect, it } from 'vitest';
import { habitsCost, habitsIn, readsAsMachine, TOO_MUCH, type Habit } from './habits';

/* The habits of an AI's answer (SPEC 4.14), on answers judged by a person and on made-up ones. */

/** Two answers that read as a person's, and one with nearly the same facts that "sounds like AI". */
const DISCOUNT_CODE =
  'At my last job I sent a discount email to about 400 customers and the code didn’t work. I had tested it, but only on my own account, and I didn’t realise staff accounts were set up differently. We started getting complaints maybe 20 minutes later. I told my manager and we got a new code out that same morning with a short apology. It wasn’t a huge deal in the end but I felt terrible about it. Now I always get someone else to try the code before anything goes out.';
const CHECKOUT =
  'My teammate wanted to rewrite our checkout page and I didn’t, because we had a release in two weeks and I thought we’d break something. We went back and forth on the PR for about two days. Eventually I just called him, and it turned out he was mostly worried about one part that kept causing bugs. So we fixed that part and left the rest until after the release. We did do the rewrite later, and he was right that it needed it.';
const TURNED_DOWN =
  'I once emailed 400 customers a discount code that didn’t work. I’d tested it on my own account, which turned out to be the only one it worked on. I told my manager before support could, sent a working code within the hour, and added a two-line apology that got more replies than the offer did. Now I test everything from an account that isn’t mine.';

const habits = (answer: string, theirs = '') =>
  habitsIn(answer, { theirs }).map(({ habit }) => habit);

describe('the habits that give an answer away', () => {
  it('are none in the two answers a person approved', () => {
    expect(habitsIn(DISCOUNT_CODE)).toEqual([]);
    expect(habitsIn(CHECKOUT)).toEqual([]);
  });

  it('are too many in the one they turned down, each with the words that show it', () => {
    const found = habitsIn(TURNED_DOWN);
    expect(found).toEqual([
      { habit: 'an opening made to impress', words: 'I once' },
      {
        habit: 'a twist in every sentence',
        words: 'that didn’t work / which turned out to be / before support could / isn’t mine',
      },
      {
        habit: 'three matched actions',
        words:
          'I told my manager before support could, sent a working code within the hour, and added',
      },
      { habit: 'a boast in an apology', words: 'more replies than' },
      { habit: 'a neat last line', words: 'isn’t mine' },
    ]);
    expect(readsAsMachine(found)).toBe(true);
    // As an AI may write it, with straight apostrophes.
    expect(habitsIn(TURNED_DOWN.replaceAll('’', '\x27'))).toEqual(found);
  });

  it('are each found where they are, and only there', () => {
    const plain = 'We had a late ferry in and the ramp was wet, so I put salt down first.';
    const cases: readonly [Habit, ...string[]][] = [
      [
        'an opening made to impress',
        `I once ran a ramp alone. ${plain}`,
        `Picture a wet ramp at six. ${plain}`,
        `It all started with a wet ramp. ${plain}`,
        `The thing I liked most was the ramp. ${plain}`,
      ],
      [
        'three matched actions',
        `I checked the ramp, put salt down, and called the deck. ${plain} That was it for the morning.`,
        `We just told the mate, moved the cars and then cleaned the ramp. ${plain}`,
      ],
      [
        'a boast in an apology',
        `The gate was broken and I said sorry on the tannoy, and it got more smiles than the free coffee. ${plain}`,
        `I forgot the gate and the captain thanked me for owning up to it that day. ${plain}`,
        `I got the time wrong but they were really impressed by the note I left for them. ${plain}`,
      ],
      [
        'a neat last line',
        `${plain} That’s why I check the ramp.`,
        `${plain} Looking back, I’m glad.`,
        `${plain} It’s stuck with me.`,
        `${plain} I’d still do it the same way.`,
        `${plain} Since then the ramp has been dry.`,
      ],
      [
        'a lesson',
        `That taught me to look down. ${plain}`,
        `I learned that ramps get wet. ${plain}`,
        `I realised how important salt is. ${plain}`,
        `I learned a few lessons that day. ${plain}`,
        `It’s a lesson I’ve learned twice now. ${plain}`,
        `It was a big lesson, honestly. ${plain}`,
        `It was a lesson I won’t forget. ${plain}`,
        `It was a lesson in how ramps work. ${plain}`,
        `That was a hard lesson, honestly. ${plain}`,
        `The lesson was to look down. ${plain}`,
        `I learned to always bring salt. ${plain}`,
        `I learned how important salt is. ${plain}`,
        `One of the lessons we learned was to ask. ${plain}`,
      ],
      [
        'not this but that',
        `It wasn’t about the ramp, it was about the crew. ${plain}`,
        `Not just the ramp but the deck was wet. ${plain}`,
        `I put salt down instead of just waiting for it to dry. ${plain}`,
      ],
      [
        'words of an advert',
        `I took ownership of the ramp. ${plain}`,
        `I kept the stakeholders in the loop. ${plain}`,
        `It was an efficient way to dry it. ${plain}`,
      ],
      [
        'a stock reason',
        `I rang the deck because I didn’t want the cars to slide. ${plain}`,
        `We did not want to guess, so we rang the deck. ${plain}`,
        `I just didn’t want a queue there, honestly. ${plain}`,
        `I rang the deck because I wanted to be sure. ${plain}`,
        `I’d wanted to make absolutely certain, so I rang the deck. ${plain}`,
      ],
      [
        'written punctuation',
        `The ramp was wet; the cars were waiting. ${plain}`,
        `There was one thing to do: salt it. ${plain}`,
        `I had one goal for 2024: a dry ramp. ${plain}`,
        `The ramp — all of it — was wet. ${plain}`,
        `The ramp was wet - all of it. ${plain}`,
      ],
    ];
    expect(habits(plain)).toEqual([]);
    for (const [habit, ...answers] of cases) {
      for (const answer of answers) expect(habits(answer), answer).toEqual([habit]);
    }
    // A time isn't a colon, a range isn't a dash, and three things done aren't always a list.
    expect(habits(`We left at 6:15 that day. ${plain}`)).toEqual([]);
    expect(habits(`It’s all on https://ramps.example now. ${plain}`)).toEqual([]);
    expect(habits(`My shift was 9am - 5pm, or 9 PM – 5 AM. ${plain}`)).toEqual([]);
    for (const range of ['4-5', '4 - 5', '4 – 5'])
      expect(habits(`It was a crew of ${range} people. ${plain}`), range).toEqual([]);
    for (const dash of ['It was wet - 5 cars were on it.', 'We had 5 - all of them wet.'])
      expect(habits(`${dash} ${plain}`), dash).toEqual(['written punctuation']);
    expect(habits(`I salted the ramp and called the deck. ${plain}`)).toEqual([]);
    // An amount isn't a boast, nor is "better than it was" a twist.
    expect(habits(`I told more than 40 cars the wrong ramp. ${plain}`)).toEqual([]);
    expect(habits(`${plain} It was better than it was.`)).toEqual([]);
    // Somebody else not wanting it is part of what happened.
    expect(habits(`The mate didn’t want to wait, so I rang the deck. ${plain}`)).toEqual([]);
    expect(habits(`The mate wanted to be sure, so I rang the deck. ${plain}`)).toEqual([]);
    // A class somebody gives isn't a moral, nor is being shown how, nor a skill picked up.
    for (const taught of [
      'I planned a lesson on ramps that was far too hard for them.',
      'The teacher said she was doing fine in her own lessons.',
      'The lesson was to be about ramps, and half of them were away.',
      'My manager taught me the tannoy on the first day.',
      'Somebody who’d been there for years had taught me how to salt it.',
      'I learned how to use the ramp in two days.',
      'I learned to use the ramp in two days.',
      'I learned to speak Spanish in a year.',
      'The quiet ones learned more in my lessons.',
      'I learned a lot in lessons.',
      'I learned the guitar through lessons.',
      'I gave them a lesson in how to use the till.',
      'One of them had learned the lesson by heart.',
      'In that lesson we learned the knots.',
      'I learned how the tannoy works from the mate.',
    ])
      expect(habits(`${taught} ${plain}`), taught).toEqual([]);
    // Nothing went wrong, so nothing is an apology.
    expect(habits(`We sold more tickets than the week before. ${plain}`)).toEqual([]);
  });

  it('are a twist in half the sentences or more, never in one alone', () => {
    const one = 'The ramp was wet and I called the only person who had salt.';
    const two = 'I asked the mate, which turned out to be the wrong call.';
    const plain = 'So we waited for an hour. Then we put it down together and let the cars off.';
    expect(habits(`${one} ${plain}`)).toEqual([]);
    // One of two sentences is half, and one turn is still only one.
    expect(habits(`${one} So we waited for about an hour.`)).toEqual([]);
    // Nor is an answer's one sentence its last line.
    expect(habits(one)).toEqual([]);
    expect(habits(`So we waited for about an hour. ${one}`)).toEqual(['a neat last line']);
    expect(habits(`${one} ${two} ${plain}`)).toEqual(['a twist in every sentence']);
    expect(habits(`${one} ${two} ${plain} The boat left at ten, and I went home.`)).toEqual([]);
  });

  it('are sentences all one length, where there are four or more', () => {
    const even = [
      'The ramp was wet when I got there.',
      'I went to find some salt for it.',
      'The mate had some in the store.',
      'We put it down before the cars came.',
    ];
    expect(habits(even.join(' '))).toEqual(['sentences all one length']);
    expect(habits(even.slice(0, 3).join(' '))).toEqual([]);
    expect(habits(`${even.slice(0, 3).join(' ')} It dried.`)).toEqual([]);
  });

  it('aren’t anything they said themselves', () => {
    const told = 'It taught me to look down, and they thanked me when the gate broke.';
    expect(habits(`The gate broke. They thanked me and it taught me to look down.`)).toEqual([
      'a boast in an apology',
      'a lesson',
    ]);
    expect(habits('The gate broke. They thanked me and it taught me to look down.', told)).toEqual(
      [],
    );
  });

  it('aren’t a stock reason where they gave that one, however they typed it', () => {
    const answer = 'I rang the deck because I didn’t want the cars to slide.';
    for (const theirs of [
      'I didn\x27t want the cars to slide',
      'I did not want the cars to slide',
      'I really didn’t want them to slide',
      'we didn’t want that',
      'I didnt want the cars to slide',
    ])
      expect(habits(answer, theirs)).toEqual([]);
    for (const theirs of ['The mate didn’t want to wait', 'I wanted the cars to stay put'])
      expect(habits(answer, theirs)).toEqual(['a stock reason']);
    const sure = 'I rang the deck because I wanted to be sure it was dry.';
    expect(habits(sure, 'I want to make sure it’s dry first')).toEqual([]);
    expect(habits(sure, 'I didn’t want the cars to slide')).toEqual(['a stock reason']);
    expect(habits(answer, 'I wanted to be sure')).toEqual(['a stock reason']);
    // Both is one habit, and it costs the same.
    expect(habits(`${answer} ${sure}`)).toEqual(['a stock reason']);
  });

  it('are the AI’s beside theirs, as only a phrase they said is passed over', () => {
    const plain = 'So I put salt down and let the cars off.';
    // Whether in one sentence, further on, or by another sign in the last line.
    expect(
      habitsIn(`I took ownership of the ramp. ${plain} The stakeholders were dry.`, {
        theirs: 'Ownership of the ramp',
      }),
    ).toEqual([{ habit: 'words of an advert', words: 'stakeholders' }]);
    expect(
      habitsIn(`I took ownership and it was crucial. ${plain}`, { theirs: 'I took ownership' }),
    ).toEqual([{ habit: 'words of an advert', words: 'crucial' }]);
    expect(
      habitsIn(`${plain} It was worth it, and it was the only ramp that wasn’t mine.`, {
        theirs: 'it was worth it',
      }),
    ).toEqual([{ habit: 'a neat last line', words: 'that wasn’t mine' }]);
    const twists =
      'The mate was the only person there. I asked him, which turned out to be wrong. It was dry.';
    expect(habits(twists)).toEqual(['a twist in every sentence']);
    expect(habits(twists, 'He was the only person there, so I asked him')).toEqual([]);
  });

  it('are a mark they don’t use themselves, whatever else has the same sign in it', () => {
    const dash = 'The ramp was wet - all of it.';
    const colon = 'There was one thing to do: salt it.';
    expect(habits(dash, 'I was there part-time')).toEqual(['written punctuation']);
    expect(habits(dash, 'I worked 9am - 5pm')).toEqual(['written punctuation']);
    expect(habits(colon, 'We left at 6:15')).toEqual(['written punctuation']);
    expect(habits(dash, 'It was wet - really wet')).toEqual([]);
    expect(habits(colon, 'One thing: salt')).toEqual([]);
    expect(habits(`${dash} ${colon}`, 'It was wet - really wet')).toEqual(['written punctuation']);
  });

  it('are its marks and its lengths alone in another language', () => {
    const french = 'J’ai amélioré la communication de l’équipe avec un impact.';
    expect(habits(french)).toEqual(['words of an advert']);
    expect(habitsIn(french, { isEnglish: false })).toEqual([]);
    expect(habitsIn(`${french} C’était simple ; on parlait.`, { isEnglish: false })).toEqual([
      { habit: 'written punctuation', words: ';' },
    ]);
  });

  it('are found however its apostrophes are typed', () => {
    const answer = 'The code didn’t work. The next one got more replies than the offer.';
    expect(habits(answer)).toEqual(['a boast in an apology']);
    expect(habits(answer.replaceAll('’', '\x27'))).toEqual(['a boast in an apology']);
    const last = 'So we waited for an hour. It’s stuck with me, and that’s why I check.';
    expect(habits(last)).toEqual(['a neat last line']);
    expect(habits(last, 'It stuck with me and that\x27s why I check')).toEqual([]);
  });

  it('are nothing in no answer', () => {
    expect(habitsIn('')).toEqual([]);
  });
});

describe('whether an answer reads as a machine’s', () => {
  it('isn’t for what somebody didn’t want alone, which only costs it a little', () => {
    const one = habitsIn('I rang the deck, as I didn’t want the cars to slide.');
    expect(habitsCost(one)).toBe(1);
    expect(readsAsMachine(one)).toBe(false);
  });

  it('is what its habits cost together, as one alone is something people do', () => {
    expect(readsAsMachine([])).toBe(false);
    expect(readsAsMachine(habitsIn('I once ran a ramp alone.'))).toBe(false);
    const two = habitsIn('I once ran a ramp alone. That’s why I check it.');
    expect(two.map(({ habit }) => habit)).toEqual([
      'an opening made to impress',
      'a neat last line',
    ]);
    expect(habitsCost(two)).toBe(TOO_MUCH);
    expect(readsAsMachine(two)).toBe(true);
  });
});
