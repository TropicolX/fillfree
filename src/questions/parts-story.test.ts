import { describe, expect, it } from 'vitest';
import type { Language } from './language';
import { partsOf } from './parts';
import { partsOfStory } from './parts-story';

/* Which parts of a question a story answers one at a time (SPEC 4.14), on made-up questions. */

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
      'Describe your proudest project.',
      'Describe your most difficult decision.',
      'Tell us about the hardest crossing you led.',
      'Describe the most complex repair you have made.',
      'Tell us about one crossing you led.',
      'Tell us about a time you and your crew fell behind.',
      'Describe one difficult, drawn-out problem.',
      'Tell us about a leak or problem that took days to find.',
      'Describe a river, harbour or open-sea crossing you personally planned.',
      'Tell us about a crossing you’ve really had to fight for.',
      'Tell us about a time you could have done better.',
      'Describe a decision you made that you would make differently now.',
      'Tell us about a time you failed (200 words at most).',
      'Tell us about a time you failed and had to start again.',
      'Tell us about your last project.',
      'Describe a keel you laid.',
      'Describe one launch where you personally owned the ramp.',
    ])
      expect(answered(`${asks} What did you do, and how did it end?`), asks).toEqual([
        'What did you do',
        'How did it end?',
      ]);
    // The word for where or when may only join on what the story is of.
    for (const [language, asks, first] of [
      ['de', 'Beschreiben Sie eine Panne.', 'Was haben Sie getan?'],
      ['fr', 'Décrivez une situation, où un plan a échoué.', 'Quel était votre rôle ?'],
      ['da', 'Beskriv en situation, hvor en plan gik galt.', 'Hvad gjorde du?'],
      ['sv', 'Berätta om en gång när en plan gick fel.', 'Vad gjorde du?'],
      ['es', 'Describe una situación en la que fallaste.', '¿Qué hiciste?'],
      ['de', 'Erzählen Sie uns kurz von einer Panne.', 'Was haben Sie getan?'],
      ['de', 'Describe a crossing you led.', 'Was haben Sie getan?'],
      ['de', 'Nennen Sie uns ein großes Werftprojekt.', 'Was haben Sie getan?'],
      [
        'fr',
        'Parlez-nous d’une situation où vous et votre équipe avez échoué.',
        'Quel était votre rôle ?',
      ],
      ['nl', 'Vertel ons kort over een conflict.', 'Wat deed je?'],
      ['fr', 'Donnez-nous un exemple d’erreur.', 'Quel était votre rôle ?'],
      ['pt', 'Fale-nos de um erro.', 'O que fez?'],
      ['no', 'Fortell oss om en utfordring.', 'Hva gjorde du?'],
      ['it', 'Parlaci di un’esperienza difficile.', 'Cosa hai fatto?'],
    ] as const)
      expect(answered(`${asks} ${first}`, language), asks).toEqual([first]);
  });

  it('are what’s asked of it with no “did” either', () => {
    expect(answered('Describe a crossing you led. Who else had a part in it?')).toEqual([
      'Who else had a part in it?',
    ]);
    // In English in a question that’s in another language.
    expect(answered('Describe a crossing you led. What did you do?', 'de')).toEqual([
      'What did you do?',
    ]);
    expect(answered('Describe a hard crossing you led and how you planned it.')).toEqual([
      'How you planned it.',
    ]);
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
      'Tell us about a time you failed: what happened, and how did it end?',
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
      'Tell us a few things about yourself. What drives you?',
      'Tell us about a few crossings you led. What went well?',
      'Tell us about any problem with our boats. What would you change?',
      'Tell us about some problem you had. What did you learn?',
      'Describe any crossing you led. What went well?',
      'Describe some work you did. What went well?',
      'Describe a tool for project work. What did you change?',
      'Tell us about a strength and one mistake. What did you learn?',
      'Give an outline of one project. What went well?',
      'Share a link to a crossing you led. What went well?',
      'Tell us in a line what you built and how it went.',
      'Tell us about a weakness. How do you work on it?',
      'Describe your highest qualification. What did you learn?',
      'Tell us about a skill you picked up. How did you use it?',
      'Give a summary of the crossings you led. What went well?',
      'Describe a situation in which you would refuse to sail. What would you say?',
      'Describe a problem you’d like to solve. What would you do first?',
      'Describe a boat you like. What would you change?',
      'Give an example of your work. What was hard about it?',
      'Describe a plan for a project. What would you do first?',
      'Describe a crossing you led, highlighting your role. What was the result?',
      'Describe a crossing you led and explain your role. What was the result?',
      'Tell us about a time you failed and one thing it taught you. How did it end?',
      'Describe a crossing you led & your role. How did it end?',
      'Describe a crossing you led. What interests you about this role?',
      'Describe a crossing you led. Where did you hear about us?',
      'Describe a crossing you led. Where did you hear about this role?',
      'Describe a crossing you led. What did you like about our boats?',
      'Tell us about any problem. What did you do?',
      'Describe a crossing you led, explain your role. What did you learn?',
      'Describe a crossing you led. When can you start?',
      'Describe a decision-making habit. How did it help?',
      'Describe a harbour you lived in. What did it have?',
      'Describe a project manager you had. What did they do well?',
      'Describe a crossing you led, and explain how you planned it. What was the result?',
      'Tell us when you learned to sail. What did you learn?',
      'Describe a boat you used. What did you like?',
      'Tell us about the best skipper you had. What did they do well?',
      'Tell us about a problem in our harbour. How would you fix it?',
      'Describe the most important problem we should solve. How would you start?',
      'Tell us about a project manager you look up to. What do they do well?',
      'Describe a typical project. What do you do first?',
      'Describe your most relevant experience. What did you learn?',
      'Describe a crossing you led, the boat you took, and what you learned.',
      'Describe a crossing you led and discuss the risks. What did you learn?',
      'Describe a project and its cost. What did you learn?',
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
      ['de', 'Nennen Sie eine Stärke.', 'Wie haben Sie sie genutzt?'],
      ['de', 'Beschreiben Sie ein Problem in unserem Hafen.', 'Wie würden Sie es lösen?'],
      ['de', 'Beschreiben Sie ein Projekt.', 'Wie haben Sie von uns gehört?'],
      ['fr', 'Décrivez un problème que vous aimeriez résoudre.', 'Que feriez-vous ?'],
      ['es', 'Describe un problema de nuestro puerto.', '¿Cómo lo resolverías?'],
      ['fr', 'Décrivez un projet et précisez votre rôle.', 'Quel était le résultat ?'],
      ['pt', 'Descreva um projeto e os resultados.', 'O que aprendeu?'],
      ['de', 'Geben Sie uns ein Beispiel Ihrer Arbeit.', 'Was war schwierig?'],
      ['es', 'Danos un ejemplo de tu trabajo.', '¿Qué fue difícil?'],
      ['fr', 'Citez une qualité.', 'Comment vous aide-t-elle ?'],
      ['de', 'Beschreiben Sie ein Projekt und Ihre Rolle.', 'Was war das Ergebnis?'],
      ['de', 'Beschreiben Sie ein Projekt und erläutern Sie Ihre Rolle.', 'Was war das Ergebnis?'],
      ['fr', 'Décrivez un projet et le rôle que vous aviez.', 'Quel était le résultat ?'],
      ['es', 'Describe un proyecto y tu papel.', '¿Cuál fue el resultado?'],
      ['fr', 'Décrivez un projet et votre rôle.', 'Quel était le résultat ?'],
      ['fr', 'Décrivez un projet, votre rôle.', 'Quel était le résultat ?'],
      ['sv', 'Beskriv ett projekt, din roll.', 'Vad gjorde du?'],
      ['de', 'Beschreiben Sie ein Projekt, Ihre Rolle.', 'Was war das Ergebnis?'],
      ['de', 'Beschreiben Sie ein Projekt, erläutern Sie die Lage.', 'Was war das Ergebnis?'],
      ['it', 'Descrivi un progetto e la tua parte.', 'Cosa hai fatto?'],
      ['fr', 'Présentez-nous un projet et ce que vous avez fait.', 'Quel était le résultat ?'],
      ['de', 'Beschreiben Sie ein Projekt sowie Ihre Rolle.', 'Was war das Ergebnis?'],
      ['es', 'Describe un proyecto, incluyendo tu papel.', '¿Cuál fue el resultado?'],
      ['sv', 'Beskriv ett projekt och din roll.', 'Vad gjorde du?'],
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
