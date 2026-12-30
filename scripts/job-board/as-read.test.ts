import { describe, expect, it } from 'vitest';
import { asRead } from './as-read';

describe('some words of a site as they’re read', () => {
  it.each([
    ['Night Pilot &#8211; Pellworth', 'Night Pilot – Pellworth'],
    ['F&ouml;hrhafen, K&#246;chin &amp; Koch', 'Föhrhafen, Köchin & Koch'],
    ['Pilot&#146;s Cook &#150; Pellworth', 'Pilot’s Cook – Pellworth'],
    ['Pilot\u0092s Cook \u0096 80\u0096100%', 'Pilot’s Cook – 80–100%'],
    // Written for a page more than once over, and with its tags.
    ['Ropes &amp;amp;amp; Sails', 'Ropes & Sails'],
    ['Night Pilot&lt;br /&gt;Pellworth', 'Night Pilot Pellworth'],
    ['Night Pilot<br><BR/>(m/w/d)</p>', 'Night Pilot (m/w/d)'],
    ['<h2 class="job"><a href="/jobs/1">Cook</a></h2>', 'Cook'],
    ['CO<sub>2</sub> Diver', 'CO 2 Diver'],
    // With what nobody sees, or that's on more than one line.
    ['Hafen&shy;meister', 'Hafenmeister'],
    ['Ha\u00adfen\u200bmei\u2060ster\ufeffin', 'Hafenmeisterin'],
    [' Night\n\tPilot &nbsp;\u0007 (m/w/d) ', 'Night Pilot (m/w/d)'],
    // What's meant to be there stays.
    ['Pilot <your town> & Cook', 'Pilot <your town> & Cook'],
    ['Under 5 < 10 m, > 3 m', 'Under 5 < 10 m, > 3 m'],
    ['Pilot <Aft> <brig>', 'Pilot <Aft> <brig>'],
    ['Q&A; R&D', 'Q&A; R&D'],
    ['Matros', 'Matros'],
    ['', ''],
  ])('reads %j', (words, read) => {
    expect(asRead(words)).toBe(read);
  });

  it('stops where they’ve been written so over and over', () => {
    expect(asRead(`Ropes &${'amp;'.repeat(5)} Sails`)).toBe('Ropes & Sails');
    expect(asRead(`Ropes &${'amp;'.repeat(6)} Sails`)).toBe('Ropes &amp; Sails');
  });

  it('takes no longer for a title that’s broken', () => {
    const began = performance.now();
    for (const broken of ['<a ', '<', '&', '&amp;', ' ']) asRead(broken.repeat(100_000));
    expect(performance.now() - began).toBeLessThan(1000);
  });
});
