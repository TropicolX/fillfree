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
      'Describe a crossing you led during the winter.',
      'Describe a keel you laid.',
      'Describe one launch where you personally owned the ramp.',
      'Describe a hard problem that took several crews, with no clear owner or plan, that you solved.',
      'Tell us about a time you failed, when you were new to a job.',
      'Describe a crossing you led, without naming anyone.',
      'Describe a time you made something clear, such as a chart, a sign or a talk.',
      'Describe a time you made something clear, like a chart.',
      'Describe a situation that tested your patience.',
      'Describe a crossing you led for tourists, day trippers, commuters, or both.',
      'Share an example of a problem, tool or habit you had to learn.',
      'Tell us about a time you calmed somebody who was cold, lost or sea-sick.',
    ])
      expect(answered(`${asks} What did you do, and how did it end?`), asks).toEqual([
        'What did you do',
        'How did it end?',
      ]);
  });

  it('are what’s asked of it with no “did” either', () => {
    expect(answered('Describe a crossing you led. Who else had a part in it?')).toEqual([
      'Who else had a part in it?',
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
      'Describe a crossing you led, specifying your role. What was the result?',
      'Describe a crossing you led, including pictures. What was the result?',
      'Describe a crossing you led with a focus on your role. What did you learn?',
      'Describe a crossing you led as well as your role. What did you learn?',
      'Describe a crossing you led, giving details of the boat. What did you learn?',
      'Describe a crossing you led. How did you hear about the position?',
      'Describe a crossing you led. What made you apply?',
      'Describe a crossing you led. What made you want to work here?',
      'Describe a crossing you led including pictures. What was the result?',
      'Describe a crossing you led highlighting your role. What was the result?',
      'Describe a crossing you led giving details of the boat. What did you learn?',
      'Describe a crossing you led, the boat or ferry you took, and what you learned.',
      'Describe a crossing you led (include your role). What was the result?',
      'Describe a crossing you led, then explain your role. What was the result?',
      'Describe a crossing you led, especially your role. What was the result?',
      'Describe a crossing you led, when it took place, and what you did.',
      'Describe a crossing you led, with dates. What was the result?',
      'Describe a crossing you led, your role or the boat you took, and what you learned.',
      'Describe a crossing you led; say who was on it. What was the result?',
      'Describe a crossing you led: say who was on it. What was the result?',
      'Describe a crossing you led - with dates. What was the result?',
      'Describe a crossing you led – with dates. What was the result?',
      'Describe a crossing you led. Have you worked on ferries?',
      'Describe a crossing you led. How many years have you worked on ferries?',
      'Describe a crossing you led. Are you licensed to sail at night?',
      'Describe a decision you made. Explain why you made it.',
      'Describe a decision you made. And why did you make it?',
      'Tell us about a harbour whose success inspired you. What did they do well?',
      'Tell us about a skipper who shaped your biggest decision. What did they teach you?',
      'Describe a skill that helped your last project succeed. How did you learn it?',
      'Describe a knot which saved one project. How did you learn it?',
    ])
      expect(answered(question), question).toEqual(partsOf(question));
  });

  it('are all of them in any other language', () => {
    expect(answered('Beschreiben Sie eine Panne. Was haben Sie getan?', 'de')).toEqual([
      'Beschreiben Sie eine Panne.',
      'Was haben Sie getan?',
    ]);
    expect(answered('Describe a crossing you led. Was haben Sie getan?', 'de')).toEqual([
      'Describe a crossing you led.',
      'Was haben Sie getan?',
    ]);
  });

  it('are the one there is where that’s all it asks', () => {
    expect(answered('Tell us about a time a plan fell through.')).toEqual([
      'Tell us about a time a plan fell through.',
    ]);
  });
});
