import { describe, expect, it } from 'vitest';
import { linkedInPersonAddress } from './linkedin-person';

describe('someone’s own page on LinkedIn, by its address', () => {
  it.each([
    ['https://www.linkedin.com/in/ama-mensah', 'https://www.linkedin.com/in/ama-mensah/'],
    ['https://www.linkedin.com/in/ama-mensah/', 'https://www.linkedin.com/in/ama-mensah/'],
    [
      'https://www.linkedin.com/in/ama-mensah/?trk=people-search',
      'https://www.linkedin.com/in/ama-mensah/',
    ],
    [
      'https://www.linkedin.com/in/ama-mensah/overlay/contact-info/',
      'https://www.linkedin.com/in/ama-mensah/',
    ],
    [
      'https://gh.linkedin.com/in/kofi-asante-4a1b2c/',
      'https://www.linkedin.com/in/kofi-asante-4a1b2c/',
    ],
    ['https://www.linkedin.com/in/n%C3%A6ss-ama/', 'https://www.linkedin.com/in/n%C3%A6ss-ama/'],
  ])('reads %s as %s', (address, own) => {
    expect(linkedInPersonAddress(address)).toBe(own);
  });

  it.each([
    'http://www.linkedin.com/in/ama-mensah/',
    'https://www.linkedin.com/in/ama-mensah/details/experience/',
    'https://www.linkedin.com/in/',
    'https://www.linkedin.com/jobs/view/4100000000/',
    'https://www.linkedin.com/company/harbourline/',
    'https://linkedin.example/in/ama-mensah/',
    'not an address',
  ])('reads %s as no one’s page', (address) => {
    expect(linkedInPersonAddress(address)).toBeUndefined();
  });
});
