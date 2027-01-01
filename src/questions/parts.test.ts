import { describe, expect, it } from 'vitest';
import type { Language } from './language';
import { partsLeftOut, partsOf, partsOfStory } from './parts';

/**
 * Questions as forms word them, each with its parts. All in my own words.
 */
const SET: readonly (readonly [question: string, parts: string[]])[] = [
  ['Why do you want to work here?', ['Why do you want to work here?']],
  [
    'Why this role, and what would you bring to it?',
    ['Why this role', 'What would you bring to it?'],
  ],
  ['What did you learn and how did you apply it?', ['What did you learn', 'How did you apply it?']],
  [
    'What do you like and dislike about remote work?',
    ['What do you like and dislike about remote work?'],
  ],
  // Asks listed with commas, each with its own question word, are parts too.
  [
    'What was the goal, what got in the way, and what did you do about it?',
    ['What was the goal', 'What got in the way', 'What did you do about it?'],
  ],
  [
    'Tell us what you built, how it worked, and why it mattered.',
    ['Tell us what you built', 'How it worked', 'Why it mattered.'],
  ],
  ['Why this crossing, why now?', ['Why this crossing', 'Why now?']],
  // Nor is a list of bare question words, joined by a comma or "and", one ask each.
  [
    'Explain what, how and why you changed the rota.',
    ['Explain what, how and why you changed the rota.'],
  ],
  [
    'How do you decide what, how and when to ship?',
    ['How do you decide what, how and when to ship?'],
  ],
  ['Tell us how and why you joined the crew.', ['Tell us how and why you joined the crew.']],
  // Nor is a question word that asks only where it's needed or possible.
  [
    'Describe your approach and where possible the results.',
    ['Describe your approach and where possible the results.'],
  ],
  [
    'Share your figures and when relevant the sources.',
    ['Share your figures and when relevant the sources.'],
  ],
  [
    'Explain what, how, and why you changed the rota.',
    ['Explain what, how, and why you changed the rota.'],
  ],
  // A comma before "which" is what the ask is about, not one more.
  [
    'Describe how you planned the refit, which ran for six weeks.',
    ['Describe how you planned the refit, which ran for six weeks.'],
  ],
  // But a question word after an aside, or after words that only lead up to the question, isn't
  // one more ask.
  ['In your own words, what does a deckhand do?', ['In your own words, what does a deckhand do?']],
  ['Explain, in plain words, how a ferry docks.', ['Explain, in plain words, how a ferry docks.']],
  [
    'Knowing what you know now, what would you change?',
    ['Knowing what you know now, what would you change?'],
  ],
  ['When you joined, what did you change first?', ['When you joined, what did you change first?']],
  [
    'Describe a project you led. What went wrong, and how did you fix it?',
    ['Describe a project you led.', 'What went wrong', 'How did you fix it?'],
  ],
  [
    'We care about craft. Tell us about something you made that you are proud of.',
    ['Tell us about something you made that you are proud of.'],
  ],
  [
    'Please answer: (1) why Northwind; (2) your favourite tool; (3) one thing you would change.',
    ['Why Northwind', 'Your favourite tool', 'One thing you would change.'],
  ],
  [
    'a) What is your notice period? b) Where are you based?',
    ['What is your notice period?', 'Where are you based?'],
  ],
  [
    'Have you managed a team? If so, how large was it?',
    ['Have you managed a team?', 'If so, how large was it?'],
  ],
  [
    'Tell us about a time you worked in a team of 5 people.',
    ['Tell us about a time you worked in a team of 5 people.'],
  ],
  // An instruction softened by a word before it.
  [
    'We value teamwork. Please describe a time you helped a colleague. What did you learn?',
    ['Please describe a time you helped a colleague.', 'What did you learn?'],
  ],
  [
    'Briefly describe your last role. Why are you leaving?',
    ['Briefly describe your last role.', 'Why are you leaving?'],
  ],
  // What's asked before the numbered parts.
  [
    'Tell us about yourself. Then answer: 1) your notice period 2) your salary expectation.',
    ['Tell us about yourself.', 'Your notice period', 'Your salary expectation.'],
  ],
  // A lead-in that only introduces the numbered parts isn't one.
  [
    'Please describe the following: (1) your notice period (2) your salary expectation.',
    ['Your notice period', 'Your salary expectation.'],
  ],
  ['Tell us: 1) why Northwind 2) your favourite tool.', ['Why Northwind', 'Your favourite tool.']],
  // An abbreviation inside a part doesn't end it.
  [
    'Describe a tool you use often, e.g. Python. Why do you like it?',
    ['Describe a tool you use often, e.g. Python.', 'Why do you like it?'],
  ],
  // A rule after a question goes on it, in brackets or not, and leaves it a question.
  [
    'Tell us about a time you disagreed with your captain. What did you learn? (150 words max)',
    [
      'Tell us about a time you disagreed with your captain.',
      'What did you learn? (150 words max)',
    ],
  ],
  [
    'Tell us about yourself. Why do you want to work here? 200 words or fewer.',
    ['Tell us about yourself.', 'Why do you want to work here? 200 words or fewer.'],
  ],
  ['Describe a hard crossing. (Max 200 words)', ['Describe a hard crossing. (Max 200 words)']],
  // A figure after a full stop goes on the sentence: an abbreviation before a number.
  ['What makes us your No. 1 choice?', ['What makes us your No. 1 choice?']],
  [
    'Tell us about your work since Jan. 2020 on the team.',
    ['Tell us about your work since Jan. 2020 on the team.'],
  ],
  [
    'Describe a team of approx. 5 people you led.',
    ['Describe a team of approx. 5 people you led.'],
  ],
  // A bracket goes on the question before it, with a rule in it too.
  [
    'Have you led a team? (If so, describe how you did it.)',
    ['Have you led a team? (If so, describe how you did it.)'],
  ],
  [
    'Why this role? (Please include what drew you to us.)',
    ['Why this role? (Please include what drew you to us.)'],
  ],
  ['What did you learn? (Give an example.)', ['What did you learn? (Give an example.)']],
  [
    'Tell us about a time you disagreed with your captain. What did you learn? (Give an example.)',
    [
      'Tell us about a time you disagreed with your captain.',
      'What did you learn? (Give an example.)',
    ],
  ],
  [
    'Have you led a team? (If so, describe how, in 100 words at most.)',
    ['Have you led a team? (If so, describe how, in 100 words at most.)'],
  ],
  // Two pairs of brackets apart aren't one round the whole, and an aside
  // before an ask leaves it an ask.
  [
    '(Optional) Describe a project you led (any size)',
    ['(Optional) Describe a project you led (any size)'],
  ],
  [
    'Tell us about your last crossing. (Optional) Describe a project you led (any size).',
    ['Tell us about your last crossing.', '(Optional) Describe a project you led (any size).'],
  ],
  // An aside before the question mark leaves it a question.
  ['Why this role (in brief)?', ['Why this role (in brief)?']],
  // A figure after a question goes on it, and the question still asks
  // with it after a sentence that sets the scene.
  ['Why should we hire you? 3 reasons, please.', ['Why should we hire you? 3 reasons, please.']],
  ['Why us? 2 examples from your work.', ['Why us? 2 examples from your work.']],
  [
    'Tell us about yourself. Why should we hire you? 3 reasons, please.',
    ['Tell us about yourself.', 'Why should we hire you? 3 reasons, please.'],
  ],
];

describe('splitting a question into its parts', () => {
  it('splits each question in the set into its parts, and leaves one that asks one thing whole', () => {
    expect(SET.map(([question]) => [question, partsOf(question)])).toEqual(SET);
  });
});

describe('checking a draft covers every part', () => {
  it('catches a draft that leaves out a part, on every question in the set with several', () => {
    for (const [question, parts] of SET.filter(([, parts]) => parts.length > 1)) {
      const all = parts.map((part) => `My answer to “${part}”.`);
      expect(partsLeftOut(parts, all), question).toEqual([]);
      for (const left of parts.keys()) {
        const without = all.map((answer, index) => (index === left ? '' : answer));
        expect(partsLeftOut(parts, without), `${question}: part ${String(left + 1)}`).toEqual([
          left,
        ]);
      }
      expect(partsLeftOut(parts, all.slice(0, -1)), `${question}: the last part`).toEqual([
        parts.length - 1,
      ]);
    }
  });

  it('counts a part answered with only marks as left out', () => {
    expect(partsLeftOut(['Why us', 'What would you bring?'], ['The tide charts.', ' - '])).toEqual([
      1,
    ]);
  });
});

describe('the parts a story answers', () => {
  const answered = (question: string, language?: Language) =>
    partsOfStory(partsOf(question, language), language);

  it('are what’s asked of it, and not that one is told', () => {
    for (const asks of [
      'Tell us about a time a plan fell through.',
      'Describe a crossing you led.',
      'Please give an example of a mistake.',
      'Share something you built.',
      'Can you describe a crossing you led?',
      'Could you please tell us about a time a plan fell through?',
      'Tell us a bit about a time a plan fell through.',
      'Tell us about when you failed.',
      'Tell us in detail about a time a plan fell through.',
      'Describe your proudest crossing.',
      'Describe your most difficult crossing.',
      'Tell us about the hardest crossing you led.',
      'Describe the most complex repair you have made.',
      'Tell us about one crossing you led.',
      'Tell us about a time you and your crew fell behind.',
    ])
      expect(answered(`${asks} What did you do, and how did it end?`), asks).toEqual([
        'What did you do',
        'How did it end?',
      ]);
    // The word for where or when may only join on what the story is of.
    for (const [language, asks, first] of [
      ['de', 'Beschreiben Sie eine Panne.', 'Was haben Sie getan?'],
      ['fr', 'Décrivez une situation où un plan a échoué.', 'Quel était votre rôle ?'],
      ['da', 'Beskriv en situation, hvor en plan gik galt.', 'Hvad gjorde du?'],
      ['sv', 'Berätta om en gång när en plan gick fel.', 'Vad gjorde du?'],
      ['it', 'Raccontaci di quando hai fallito.', 'Cosa hai fatto?'],
      ['es', 'Describe una situación en la que fallaste.', '¿Qué hiciste?'],
      ['de', 'Erzählen Sie uns kurz von einer Panne.', 'Was haben Sie getan?'],
      ['de', 'Describe a crossing you led.', 'Was haben Sie getan?'],
    ] as const)
      expect(answered(`${asks} ${first}`, language), asks).toEqual([first]);
  });

  it('are all of them where the first asks something of its own', () => {
    for (const question of [
      'What did you learn and how did you apply it?',
      'Tell us what you built, how it worked, and why it mattered.',
      'Have you led a crew? What went well?',
      'Tell us, have you led a crew? What went well?',
      'Can you tell us what you built? Why did it matter?',
      'In your own words, describe what you built and how it ended.',
      'Walk us through what you did and why.',
      'Outline how you planned it, and what went wrong.',
      'Tell us about what you built and why it mattered.',
      'Tell us which project you are proudest of, and why it mattered.',
      'Describe your role in the project. What was the result?',
      'Describe briefly what you built and why.',
      'Tell us a bit about what you built and why.',
      'Tell us where you worked and what you learned.',
      'Tell us whether you have led a crew. What went well?',
      'Explain the steps you took, and how it ended.',
      'Tell us about a time you failed: what happened, what did you do, and how did it end?',
      'Tell us about a time you failed, what you did, and how it ended.',
      'Tell us about a time you failed – what did you do and what did you learn?',
      'Tell us about a project you are proud of and why.',
      'Describe a decision you made and why you made it.',
      'Describe the role you had on a crew. What went well?',
      'Describe your approach to a hard crossing. What went well?',
      'Tell us how you led a crew. What went well?',
      'Tell us about a time you failed - what did you do and what did you learn?',
      'Tell us about a time you failed (what happened?) and what you learned.',
      'Tell us when you can start. What notice do you give?',
      'Tell us about your interest in this role. What would you bring?',
      'Tell us about your greatest strength. How do you use it?',
      'Tell us in a few words what you built and how it went.',
      'Tell us whether you have a licence. What kind?',
      'Describe experience leading a team. What went well?',
      'Describe skills that others say make you a leader. What did you learn?',
      'Tell us a little about your role on the crew. What went well?',
      'Give a brief overview of your last crossing. What went well?',
      'Describe a crossing you led, your role in it, and what you learned.',
      'Tell us about a time you failed, including what you did and what you learned.',
      'Describe your hardest crossing, including how many people were on it and what you did.',
      'Describe a crossing you led and your role. What was the result?',
      'Describe a crossing you led, and the boat you took. What was the result?',
      'Describe a repair you led: kind of boat, your role, and how you checked it.',
      'Tell us about your most recent role and what you are looking for next.',
      'Describe your latest role. What are you looking for next?',
      'Describe a typical day in your current job. What tools do you use?',
      'Share a link to your portfolio. What are you proudest of?',
      'Share a link to one drawing of yours. What was your role?',
      'Name one harbour we should sail to. What would you do first?',
      'Please include a statement of what drives you. What did you learn?',
      'Tell us one thing you would change about our boats, and how you would do it.',
      'Tell us one of your strengths. How do you use it?',
      'Describe any experience you have with ropes. What would you teach a new deckhand?',
      'Tell us the best way to reach you. What hours suit you?',
      'Tell us something about yourself. What drives you?',
    ])
      expect(answered(question), question).toEqual(partsOf(question));
    expect(answered('Beschreiben Sie, was Sie gebaut haben. Warum war es wichtig?', 'de')).toEqual([
      'Beschreiben Sie, was Sie gebaut haben.',
      'Warum war es wichtig?',
    ]);
    for (const [language, asks, next] of [
      ['de', 'Beschreiben Sie, wo Sie gearbeitet haben.', 'Was haben Sie gelernt?'],
      ['de', 'Erzählen Sie uns, wo Sie gearbeitet haben.', 'Was haben Sie gelernt?'],
      ['de', 'Beschreiben Sie kurz, was Sie gebaut haben.', 'Was haben Sie gelernt?'],
      ['fr', 'Racontez-nous où vous avez travaillé.', 'Pourquoi ?'],
      ['es', 'Describe cómo lideraste al equipo.', '¿Qué aprendiste?'],
      // ... with none of its question words.
      ['fr', 'Décrivez ce que vous avez fait.', 'Pourquoi ?'],
      ['it', 'Descrivi quello che hai fatto.', 'Perché?'],
      ['sv', 'Berätta om det du byggde.', 'Varför var det viktigt?'],
      ['de', 'Beschreiben Sie Ihre Rolle im Projekt.', 'Was war das Ergebnis?'],
      ['nl', 'Beschrijf je rol in het project.', 'Wat was het resultaat?'],
      ['de', 'Beschreiben Sie kurz Ihre Rolle.', 'Was war das Ergebnis?'],
      ['de', 'Erzählen Sie uns von Ihrer Rolle in einem Projekt.', 'Was war das Ergebnis?'],
      ['fr', 'Décrivez brièvement ce que vous avez fait.', 'Quel était le résultat ?'],
      ['fr', 'Décrivez un projet dont vous êtes fier.', 'Pourquoi ?'],
      ['de', 'Beschreiben Sie in einem Satz Ihre Rolle.', 'Was war das Ergebnis?'],
      ['it', 'Parlaci del tuo ruolo.', 'Cosa hai fatto?'],
      ['de', 'Erzählen Sie uns etwas über sich.', 'Was treibt Sie an?'],
      ['es', 'Cuéntanos algo sobre ti.', '¿Qué te motiva?'],
      ['de', 'Geben Sie einen Überblick über Ihre Arbeit.', 'Was können Sie am besten?'],
      ['sv', 'Ge en kort beskrivning av dig själv.', 'Vad driver dig?'],
      ['it', 'Raccontaci quando puoi iniziare.', 'Cosa sai fare?'],
      ['sv', 'Beskriv din roll i ett projekt.', 'Vad gjorde du?'],
    ] as const)
      expect(answered(`${asks} ${next}`, language), asks).toEqual([asks, next]);
    expect(answered('1) Ihre Rolle 2) Was haben Sie gelernt?', 'de')).toEqual([
      'Ihre Rolle',
      'Was haben Sie gelernt?',
    ]);
  });

  it('are the one there is where that’s all it asks', () => {
    expect(answered('Tell us about a time a plan fell through.')).toEqual([
      'Tell us about a time a plan fell through.',
    ]);
  });
});
