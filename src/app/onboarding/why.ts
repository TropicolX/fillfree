/**
 * What someone may want from their next role, as the why card's chips (SPEC 4.1, step 7, and 4.14's
 * why card): each with its words on the chip, and the words a sentence uses for it, so taps read as
 * a sentence ("room to grow", not "growth").
 */
export const WANTS = [
  { id: 'growth', label: 'Growth', phrase: 'room to grow' },
  { id: 'team', label: 'A strong team', phrase: 'a strong team' },
  { id: 'remote', label: 'Remote work', phrase: 'remote work' },
  { id: 'impact', label: 'Impact', phrase: 'work that makes an impact' },
  { id: 'learning', label: 'Learning something new', phrase: 'something new to learn' },
  { id: 'mission', label: 'A mission I believe in', phrase: 'a mission I believe in' },
  { id: 'leading', label: 'Leading people', phrase: 'people to lead' },
  { id: 'flexibility', label: 'Flexibility', phrase: 'flexibility' },
] as const;

/**
 * What a mission or an impact can be about: the why card's one follow-up, so "a mission I believe in"
 * says which (SPEC 4.14: it asks only for what's missing, mostly with taps). Each with its words on
 * the chip and the words a sentence uses for it.
 */
export const AREAS = [
  { id: 'health', label: 'Health', phrase: 'health care' },
  { id: 'education', label: 'Education', phrase: 'education' },
  { id: 'climate', label: 'Climate', phrase: 'the climate' },
  { id: 'small-business', label: 'Small businesses', phrase: 'small businesses' },
  { id: 'public', label: 'Public services', phrase: 'public services' },
  { id: 'accessibility', label: 'Accessibility', phrase: 'accessibility' },
] as const;

/** The chips the follow-up says more about: the first tapped of these asks it. */
export const ASKS_ABOUT = ['mission', 'impact'] as const;

/** How an area picked in the follow-up is kept among the taps: `about:health`. */
export const areaTap = (id: string) => `about:${id}`;

/** The area among the taps, if the follow-up was answered. */
export const areaIn = (taps: readonly string[]) =>
  AREAS.find(({ id }) => taps.includes(areaTap(id)));

/** "x", "x and y", "x, y and z". */
const listed = (words: readonly string[]) =>
  words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${String(words.at(-1))}`;

/** A line as a sentence of its own: a capital first, and a full stop if it has no end. */
const asSentence = (line: string) => {
  const trimmed = line.trim().replace(/\s+/g, ' ');
  if (trimmed === '') return '';
  const capital = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?…]$/.test(capital) ? capital : `${capital}.`;
};

/** What the area picked says of the mission or the impact they tapped, or both, as a sentence. */
function aboutSentence(area: string, mission: boolean, impact: boolean): string {
  if (mission && impact) return `I want to make an impact on ${area}, a mission I believe in.`;
  return mission
    ? `I want to work on ${area}, a mission I believe in.`
    : `I want my work to make an impact on ${area}.`;
}

/**
 * The answer code writes from the why card's taps and line, with no model (SPEC 4.14: "taps become
 * plain sentences in code"): the taps in the chips' order as one sentence; then, where they said
 * what their mission or impact is about, a sentence of that; then the person's own line as they
 * wrote it. Nothing they didn't pick or write.
 */
export function sentenceOf(taps: readonly string[], line: string): string {
  const mission = taps.includes('mission');
  const impact = taps.includes('impact');
  const area = mission || impact ? areaIn(taps) : undefined;
  // The area's sentence says the mission or the impact, so the list doesn't say it again.
  const said: readonly string[] = area === undefined ? [] : ASKS_ABOUT;
  const phrases = WANTS.filter(({ id }) => taps.includes(id) && !said.includes(id)).map(
    ({ phrase }) => phrase,
  );
  const tapped = phrases.length === 0 ? '' : `I’m looking for ${listed(phrases)}.`;
  const about = area === undefined ? '' : aboutSentence(area.phrase, mission, impact);
  return [tapped, about, asSentence(line)].filter((part) => part !== '').join(' ');
}
