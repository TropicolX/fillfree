import { describe, expect, it } from 'vitest';
import { ResumeSummary } from './summary';

describe("a resume's summary", () => {
  it("reads a doubt named by a role or degree's place as one named by its id", () => {
    const summary = ResumeSummary.parse({
      fileName: 'ada-okafor.pdf',
      size: 182_000,
      readAt: 1,
      profileId: 'profile-1',
      counts: { roles: 2, degrees: 1, skills: 0 },
      unsure: [
        { field: 'contact.fullName', reason: 'changed from all capitals' },
        { field: 'experience.1.dates', reason: 'the dates were unclear' },
        { field: 'education.0.degree', reason: 'check which is the degree and which the school' },
        {
          field: 'experience.experience-0.title',
          reason: 'check which is the role and which the company',
        },
      ],
    });

    expect(summary.unsure.map(({ field }) => field)).toEqual([
      'contact.fullName',
      'experience.experience-1.dates',
      'education.education-0.degree',
      'experience.experience-0.title',
    ]);
  });
});
