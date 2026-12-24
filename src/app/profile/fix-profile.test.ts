import { describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import {
  aboutDoubt,
  applyFix,
  checkFix,
  fixFieldsFor,
  newEntryField,
  pointsIn,
  pointsText,
  removalOf,
  removeEntry,
  restoreEntry,
  SKILL_TOO_LONG,
  valuesFor,
} from './fix-profile';

const profile = Profile.parse({
  id: 'profile-1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Designer',
  contact: { fullName: 'ADA OKAFOR', location: { city: 'Atlanta', region: 'Georgia' } },
  headline: 'Product Designer',
  experience: [{ id: 'experience-0', title: 'Parcel', company: 'Senior Designer' }],
  education: [{ id: 'education-0', institution: 'B.Sc.', degree: 'University of Lagos' }],
});

describe('fixing a doubt on "check your profile"', () => {
  it('fixes each doubt with its own fields, and offers none where it has no fix', () => {
    expect(fixFieldsFor('contact.fullName')?.map(({ label }) => label)).toEqual(['Name']);
    expect(fixFieldsFor('experience.experience-0.title')?.map(({ label }) => label)).toEqual([
      'Role',
      'Company',
    ]);
    expect(fixFieldsFor('education.education-0.degree')?.map(({ label }) => label)).toEqual([
      'Degree',
      'Field of study',
      'School',
    ]);
  });

  it('starts from what the profile holds now', () => {
    expect(valuesFor(profile, 'contact.location')).toEqual({
      city: 'Atlanta',
      region: 'Georgia',
      country: '',
    });
    expect(valuesFor(profile, 'experience.experience-0.title')).toEqual({
      title: 'Parcel',
      company: 'Senior Designer',
    });
  });

  it('puts the trimmed values in, and nothing the fix has no field for', () => {
    const fixed = applyFix(profile, 'experience.experience-0.title', {
      title: ' Senior Designer ',
      company: 'Parcel',
      start: '1999',
    });

    expect(fixed.experience[0]).toMatchObject({
      title: 'Senior Designer',
      company: 'Parcel',
      start: null,
    });
    expect(applyFix(profile, 'contact.fullName', { fullName: 'Ada Okafor' }).contact).toMatchObject(
      { fullName: 'Ada Okafor', location: { city: 'Atlanta' } },
    );
    expect(
      applyFix(profile, 'contact.location', { city: 'Atlanta', region: '', country: 'Georgia' })
        .contact.location,
    ).toMatchObject({ city: 'Atlanta', region: '', country: 'Georgia' });
    // The profile it was given is left as it was.
    expect(profile.experience[0]?.title).toBe('Parcel');
  });
});

describe('saying what a doubt is about, on a line with more than one', () => {
  it('says nothing where the doubt names it', () => {
    const role = 'experience.experience-1.title';
    const dates = 'experience.experience-1.dates';
    expect(aboutDoubt('Check which is the role and which the company', [role])).toBeUndefined();
    expect(aboutDoubt('The dates were unclear', [dates])).toBeUndefined();
    const degree = 'education.education-0.degree';
    expect(aboutDoubt('Check which is the degree and which the school', [degree])).toBeUndefined();
  });

  it('names the field where the doubt doesn’t, or each of them', () => {
    expect(aboutDoubt('Changed from all capitals', ['contact.fullName'])).toBe('Name');
    expect(aboutDoubt('It may be a state or a country', ['contact.location'])).toBe('Place');
    const filled = 'Your AI filled this in';
    expect(aboutDoubt(filled, ['experience.experience-1.title'])).toBe('Role');
    expect(
      aboutDoubt(filled, ['experience.experience-1.title', 'experience.experience-1.dates']),
    ).toBe('Role and dates');
    // One it names and one it doesn't: both, or it would seem to be about the one alone.
    expect(
      aboutDoubt('The dates were unclear', [
        'experience.experience-1.title',
        'experience.experience-1.dates',
      ]),
    ).toBe('Role and dates');
    expect(aboutDoubt(filled, ['contact.email', 'contact.phone', 'contact.location'])).toBe(
      'Email, phone and place',
    );
  });

  it('says nothing for a field it has no name for', () => {
    expect(aboutDoubt('It was too long, so the end was left out', ['projects.0.summary'])).toBe(
      undefined,
    );
  });
});

describe("fixing dates fillfree couldn't read", () => {
  const dated = Profile.parse({
    ...profile,
    experience: [
      {
        id: 'experience-0',
        title: 'Designer',
        company: 'Kumo',
        start: '2017-04',
        end: null,
        current: true,
      },
    ],
    education: [
      { id: 'education-0', institution: 'University of Lagos', start: '2010', end: '2014' },
    ],
  });

  it('asks from and to, and for a role, whether it still goes on', () => {
    expect(fixFieldsFor('experience.experience-0.dates')?.map(({ label }) => label)).toEqual([
      'From',
      'To',
      'I still work here',
    ]);
    expect(fixFieldsFor('education.education-0.dates')?.map(({ label }) => label)).toEqual([
      'From',
      'To',
    ]);
    expect(valuesFor(dated, 'experience.experience-0.dates')).toEqual({
      start: 'Apr 2017',
      end: '',
      current: 'true',
    });
    expect(valuesFor(dated, 'education.education-0.dates')).toEqual({ start: '2010', end: '2014' });
  });

  it("says what's wrong: a date it can't read, or an end before its start", () => {
    const field = 'experience.experience-0.dates';
    expect(checkFix(field, { start: 'summer 2017', end: '2019' })).toEqual({
      start: 'Write a year, like 2019, or a month and year, like Apr 2019.',
    });
    expect(checkFix(field, { start: 'Apr 2019', end: '2017' })).toEqual({
      end: 'This comes before the start.',
    });
    // Still going: the end isn't looked at. A month inside its year isn't before it.
    expect(checkFix(field, { start: '2019', end: 'nonsense', current: 'true' })).toEqual({});
    expect(checkFix(field, { start: 'Mar 2019', end: '2019' })).toEqual({});
    expect(checkFix('contact.fullName', { fullName: '' })).toEqual({});
  });

  it('keeps dates as a profile does, and a role still going has no end', () => {
    const fixed = applyFix(dated, 'experience.experience-0.dates', {
      start: 'Apr 2017',
      end: 'March 2021',
      current: '',
    });
    expect(fixed.experience[0]).toMatchObject({ start: '2017-04', end: '2021-03', current: false });
    expect(
      applyFix(dated, 'experience.experience-0.dates', {
        start: '2017',
        end: '2021',
        current: 'true',
      }).experience[0],
    ).toMatchObject({ start: '2017', end: null, current: true });
    expect(
      applyFix(dated, 'education.education-0.dates', { start: '2010', end: '' }).education[0],
    ).toMatchObject({ start: '2010', end: null });
  });
});

describe('fixing skills the AI filled in', () => {
  const skilled = Profile.parse({
    ...profile,
    skills: [
      { id: 'skill-0', name: 'Figma' },
      { id: 'skill-1', name: 'prototyping' },
      { id: 'skill-2', name: 'user research' },
    ],
  });

  it('lists them, and keeps only those still listed', () => {
    expect(fixFieldsFor('skills')).toEqual([
      { name: 'skills', label: 'Skills', max: 0, kind: 'tags' },
    ]);
    expect(valuesFor(skilled, 'skills')).toEqual({ skills: 'skill-0\nskill-1\nskill-2' });
    expect(
      applyFix(skilled, 'skills', { skills: 'skill-0\nskill-2\nskill-9' }).skills.map(
        ({ name }) => name,
      ),
    ).toEqual(['Figma', 'user research']);
  });

  it('adds those named after the ones kept, each once, with one written and not yet added', () => {
    const fixed = applyFix(skilled, 'skills', {
      skills: 'skill-0\nskill-2',
      added: `Wireframing\nfigma\n${'x'.repeat(101)}`,
      adding: ' Card sorting, wireframing ,',
    });
    expect(fixed.skills.map(({ name }) => name)).toEqual([
      'Figma',
      'user research',
      'Wireframing',
      'Card sorting',
    ]);
    expect(new Set(fixed.skills.map(({ id }) => id)).size).toBe(4);
  });

  it('says when a name written and not yet added is too long to be a skill, not a long list', () => {
    expect(checkFix('skills', { adding: `Card sorting, ${'x'.repeat(101)}` })).toEqual({
      adding: SKILL_TOO_LONG,
    });
    const many = Array.from({ length: 20 }, (_, each) => `Skill ${String(each)}`).join(', ');
    expect(many.length).toBeGreaterThan(100);
    expect(checkFix('skills', { adding: many })).toEqual({});
  });
});

describe('editing the headline and the summary', () => {
  const summarised = Profile.parse({ ...profile, summary: 'Designs tools for small teams.' });

  it('starts from what the profile holds, and keeps new words trimmed, nothing else', () => {
    expect(valuesFor(summarised, 'summary')).toEqual({ summary: 'Designs tools for small teams.' });
    const fixed = applyFix(summarised, 'summary', {
      summary: ' Designs tide charts for harbour crews. ',
      headline: 'Chart designer',
    });
    expect(fixed.summary).toBe('Designs tide charts for harbour crews.');
    expect({ ...fixed, summary: summarised.summary }).toEqual(summarised);
    expect(applyFix(summarised, 'headline', { headline: ' Chart designer ' }).headline).toBe(
      'Chart designer',
    );
  });
});

describe('editing a whole line, doubted or not', () => {
  const full = Profile.parse({
    ...profile,
    contact: {
      fullName: 'Ada Okafor',
      email: 'ada@example.com',
      phone: '+234 800 000 0000',
      location: { city: 'Lagos', region: '', country: 'Nigeria' },
    },
    experience: [
      {
        id: 'experience-0',
        title: 'Designer',
        company: 'Kumo',
        location: 'Lagos',
        start: '2019-04',
        end: '2021',
        current: false,
        summary: 'With the payments team',
      },
    ],
    education: [
      {
        id: 'education-0',
        institution: 'University of Lagos',
        degree: 'B.Sc.',
        field: 'Design',
        grade: 'First Class',
        start: '2014',
        end: '2018',
      },
    ],
  });

  it('offers every field on the line', () => {
    expect(fixFieldsFor('contact')?.map(({ label }) => label)).toEqual([
      'Name',
      'Email',
      'Phone',
      'City',
      'Region',
      'Country',
    ]);
    expect(fixFieldsFor('experience.experience-0')?.map(({ label }) => label)).toEqual([
      'Role',
      'Company',
      'Location',
      'From',
      'To',
      'I still work here',
      'Description',
      'Bullets',
    ]);
    expect(fixFieldsFor('education.education-0')?.map(({ label }) => label)).toEqual([
      'Degree',
      'Field of study',
      'School',
      'Grade',
      'From',
      'To',
      'Bullets',
    ]);
  });

  it('starts from what the line holds now', () => {
    expect(valuesFor(full, 'contact')).toEqual({
      fullName: 'Ada Okafor',
      email: 'ada@example.com',
      phone: '+234 800 000 0000',
      city: 'Lagos',
      region: '',
      country: 'Nigeria',
    });
    expect(valuesFor(full, 'experience.experience-0')).toEqual({
      title: 'Designer',
      company: 'Kumo',
      location: 'Lagos',
      start: 'Apr 2019',
      end: '2021',
      current: '',
      summary: 'With the payments team',
      highlights: '',
    });
    expect(valuesFor(full, 'education.education-0')).toMatchObject({ grade: 'First Class' });
  });

  it("says when an email isn't one, and checks the line's dates", () => {
    expect(checkFix('contact', { email: 'ada at example' })).toEqual({
      email: 'Write an email address, like ada@example.com.',
    });
    expect(checkFix('contact', { email: ' ada@example.com ' })).toEqual({});
    expect(checkFix('contact', { email: '' })).toEqual({});
    expect(
      checkFix('education.education-0', { degree: 'B.Sc.', start: '2018', end: '2014' }),
    ).toEqual({ end: 'This comes before the start.' });
  });

  it('keeps every value on the line', () => {
    const contact = applyFix(full, 'contact', {
      fullName: 'Ada Okafor',
      email: ' ada.okafor@example.com ',
      phone: '',
      city: 'Abuja',
      region: '',
      country: 'Nigeria',
    }).contact;
    expect(contact).toMatchObject({
      email: 'ada.okafor@example.com',
      phone: '',
      location: { city: 'Abuja', country: 'Nigeria' },
    });
    expect(
      applyFix(full, 'experience.experience-0', {
        title: 'Senior Designer',
        company: 'Kumo',
        start: 'Apr 2019',
        end: '',
        current: 'true',
      }).experience[0],
    ).toMatchObject({ title: 'Senior Designer', start: '2019-04', end: null, current: true });
    expect(
      applyFix(full, 'education.education-0', {
        degree: 'M.Sc.',
        field: 'Design',
        institution: 'University of Lagos',
        start: '2014',
        end: '2018',
      }).education[0],
    ).toMatchObject({ degree: 'M.Sc.', start: '2014', end: '2018' });
  });

  it("keeps a role's location and description, and a degree's grade, but only from its line", () => {
    const role = 'experience.experience-0';
    const moved = { ...valuesFor(full, role), location: ' Abuja ', summary: 'With the cards team' };
    expect(applyFix(full, role, moved).experience[0]).toMatchObject({
      location: 'Abuja',
      summary: 'With the cards team',
    });
    const degree = 'education.education-0';
    expect(
      applyFix(full, degree, { ...valuesFor(full, degree), grade: 'Distinction' }).education[0],
    ).toMatchObject({ grade: 'Distinction' });
    // A doubt's fix keeps to the doubt's own fields.
    expect(fixFieldsFor(`${role}.title`)?.map(({ label }) => label)).toEqual(['Role', 'Company']);
    expect(applyFix(full, `${role}.title`, { location: 'Abuja' }).experience[0]?.location).toBe(
      'Lagos',
    );
  });
});

describe("editing a role's points", () => {
  const read = ['Led the checkout redesign', 'Built the design system'];
  const pointed = Profile.parse({
    ...profile,
    experience: [{ id: 'experience-0', title: 'Designer', company: 'Kumo', highlights: read }],
  });
  const line = 'experience.experience-0';
  const withPoints = (points: string[]) => ({
    ...valuesFor(pointed, line),
    highlights: pointsText(points),
  });
  const pointsAfter = (field: string, values: Record<string, string>) =>
    applyFix(pointed, field, values).experience[0]?.highlights;

  it("starts from the role's points, or none, and only on its whole line", () => {
    expect(pointsIn(valuesFor(pointed, line)['highlights'] ?? '')).toEqual(read);
    expect(valuesFor(profile, line)['highlights']).toBe('');
    expect(pointsIn('')).toEqual([]);
    expect(fixFieldsFor(`${line}.title`)?.map(({ name }) => name)).not.toContain('highlights');
    expect(fixFieldsFor(`${line}.dates`)?.map(({ name }) => name)).not.toContain('highlights');
  });

  it('keeps them changed, removed or added to, in the order written', () => {
    const points = ['Led the checkout redesign, lifting orders by 18%', 'Ran the returns research'];
    expect(pointsAfter(line, withPoints(points))).toEqual(points);
    expect(pointsAfter(line, withPoints([]))).toEqual([]);
  });

  it('changes nothing when the line is kept as it opened', () => {
    expect(applyFix(pointed, line, valuesFor(pointed, line))).toEqual(pointed);
  });

  it('keeps each point to a line, leaves out empty ones, and keeps 30 at most', () => {
    const written = [' Led the checkout\nredesign ', '', '  ', 'Built it\r\n  together'];
    expect(pointsAfter(line, withPoints(written))).toEqual([
      'Led the checkout redesign',
      'Built it together',
    ]);
    const many = Array.from({ length: 31 }, (_, index) => `Point ${String(index + 1)}`);
    expect(pointsAfter(line, withPoints(many))).toEqual(many.slice(0, 30));
  });

  it('leaves them as they were when the fix has no points to give', () => {
    expect(pointsAfter(`${line}.dates`, { start: '2019', end: '', current: '' })).toEqual(read);
    // A doubt's fix has no points field, so points sent with it are no part of it.
    const title = { title: 'Designer', company: 'Kumo', highlights: pointsText([]) };
    expect(pointsAfter(`${line}.title`, title)).toEqual(read);
    const { highlights: _, ...rest } = valuesFor(pointed, line);
    expect(pointsAfter(line, rest)).toEqual(read);
  });

  it('gives a role added where fillfree found none the points written with it', () => {
    const role = applyFix(profile, 'experience.experience-new', {
      title: 'Product Designer',
      company: 'Kumo',
      start: '',
      end: '',
      current: '',
      highlights: pointsText(['Designed the onboarding flow']),
    });
    expect(role.experience.at(-1)).toMatchObject({
      id: 'experience-new',
      highlights: ['Designed the onboarding flow'],
    });
  });
});

describe("editing a degree's or a project's points", () => {
  const read = ['Wrote the thesis on tide tables', 'Ran the student design society'];
  const pointed = Profile.parse({
    ...profile,
    education: [
      {
        id: 'education-0',
        institution: 'Example State University',
        degree: 'B.A.',
        highlights: read,
      },
    ],
    projects: [{ id: 'project-0', name: 'Atlas', highlights: read }],
  });
  const degree = 'education.education-0';
  const project = 'projects.project-0';
  const many = Array.from({ length: 31 }, (_, index) => `Point ${String(index + 1)}`);
  const kept = (field: string, points: string[]) =>
    applyFix(pointed, field, { ...valuesFor(pointed, field), highlights: pointsText(points) });

  it('holds as many as a profile keeps: 30 for a role, 20 for a degree or a project', () => {
    const most = (field: string) =>
      fixFieldsFor(field)?.find(({ kind }) => kind === 'points')?.maxItems;
    expect(most('experience.experience-0')).toBe(30);
    expect(most(degree)).toBe(20);
    expect(most(project)).toBe(20);
  });

  it('starts from the points they have', () => {
    expect(pointsIn(valuesFor(pointed, degree)['highlights'] ?? '')).toEqual(read);
    expect(pointsIn(valuesFor(pointed, project)['highlights'] ?? '')).toEqual(read);
  });

  it('keeps them as written, 20 at most', () => {
    const one = ['Wrote the thesis on tide tables'];
    expect(kept(degree, one).education[0]?.highlights).toEqual(one);
    expect(kept(project, one).projects[0]?.highlights).toEqual(one);
    expect(kept(degree, many).education[0]?.highlights).toEqual(many.slice(0, 20));
    expect(kept(project, many).projects[0]?.highlights).toEqual(many.slice(0, 20));
  });

  it('leaves them as they were when the fix has no points to give', () => {
    const words = { degree: 'B.Sc.', highlights: pointsText([]) };
    expect(applyFix(pointed, `${degree}.degree`, words).education[0]?.highlights).toEqual(read);
    expect(applyFix(pointed, project, { name: 'Atlas Maps' }).projects[0]).toMatchObject({
      name: 'Atlas Maps',
      highlights: read,
    });
  });

  it('changes nothing when the line is kept as it opened', () => {
    expect(applyFix(pointed, degree, valuesFor(pointed, degree))).toEqual(pointed);
    expect(applyFix(pointed, project, valuesFor(pointed, project))).toEqual(pointed);
  });

  it('gives a degree or a project added where fillfree found none its points', () => {
    const highlights = pointsText(['Built the tide tables']);
    expect(
      applyFix(profile, 'projects.project-new', { name: 'Tide Tables', highlights }).projects.at(
        -1,
      ),
    ).toMatchObject({
      id: 'project-new',
      name: 'Tide Tables',
      highlights: ['Built the tide tables'],
    });
    const school = { degree: 'B.Sc.', field: '', institution: 'Example State University' };
    expect(
      applyFix(profile, 'education.education-new', {
        ...school,
        start: '',
        end: '',
        highlights,
      }).education.at(-1),
    ).toMatchObject({ id: 'education-new', highlights: ['Built the tide tables'] });
  });
});

describe('editing a project, certification, language or link', () => {
  const listed = Profile.parse({
    ...profile,
    projects: [{ id: 'project-0', name: 'Atlas', url: 'github.com/ada/atlas' }],
    certifications: [{ id: 'certification-0', name: 'Google UX Design', issuer: 'Google' }],
    languages: [{ id: 'language-0', name: 'Yoruba', proficiency: 'native' }],
    links: [
      { id: 'link-0', kind: 'github', url: 'github.com/ada-okafor' },
      { id: 'link-1', kind: 'portfolio', url: 'behance.net/ada' },
    ],
  });

  it('offers all a project or a certification keeps, a language its level, a link its address', () => {
    expect(fixFieldsFor('projects.project-0')?.map(({ label }) => label)).toEqual([
      'Project',
      'Link',
      'From',
      'To',
      'Description',
      'Bullets',
    ]);
    expect(fixFieldsFor('certifications.certification-0')?.map(({ label }) => label)).toEqual([
      'Certification',
      'Issuer',
      'Date',
      'Credential ID',
      'Link',
    ]);
    expect(fixFieldsFor('languages.language-0')?.map(({ label }) => label)).toEqual([
      'Language',
      'Level',
    ]);
    expect(fixFieldsFor('links.link-0')?.map(({ label }) => label)).toEqual(['Link']);
    // Their lines have no parts of their own.
    expect(fixFieldsFor('links.link-0.title')).toBeUndefined();
    expect(fixFieldsFor('awards.award-0')).toBeUndefined();
  });

  it('starts from what the line holds now', () => {
    expect(valuesFor(listed, 'projects.project-0')).toEqual({
      name: 'Atlas',
      url: 'github.com/ada/atlas',
      start: '',
      end: '',
      summary: '',
      highlights: '',
    });
    expect(valuesFor(listed, 'certifications.certification-0')).toEqual({
      name: 'Google UX Design',
      issuer: 'Google',
      date: '',
      credentialId: '',
      url: '',
    });
    expect(valuesFor(listed, 'languages.language-0')).toEqual({
      name: 'Yoruba',
      proficiency: 'native',
    });
    expect(valuesFor(listed, 'links.link-0')).toEqual({ url: 'github.com/ada-okafor' });
  });

  it("asks for what a profile can't keep empty, and a link that's a web address", () => {
    expect(checkFix('projects.project-0', { name: ' ' })).toEqual({
      name: 'Write the project’s name.',
    });
    expect(checkFix('certifications.certification-0', { name: '' })).toEqual({
      name: 'Write the certification’s name.',
    });
    expect(checkFix('languages.language-0', { name: '' })).toEqual({
      name: 'Write the language.',
    });
    for (const url of ['', 'ada okafor.com', 'my site']) {
      expect(checkFix('links.link-0', { url })).toEqual({
        url: 'Write a web address, like example.com/ada.',
      });
    }
    expect(checkFix('links.link-0', { url: ' https://ada.design ' })).toEqual({});
    expect(checkFix('projects.project-0', { name: 'Atlas' })).toEqual({});
  });

  it('keeps the new value, and nothing else on the entry changes', () => {
    expect(applyFix(listed, 'projects.project-0', { name: ' Atlas Maps ' }).projects[0]).toEqual({
      ...listed.projects[0],
      name: 'Atlas Maps',
    });
    expect(
      applyFix(listed, 'certifications.certification-0', { name: 'Google UX Design Certificate' })
        .certifications[0],
    ).toMatchObject({ name: 'Google UX Design Certificate', issuer: 'Google' });
    expect(applyFix(listed, 'languages.language-0', { name: 'Igbo' }).languages[0]).toMatchObject({
      name: 'Igbo',
      proficiency: 'native',
    });
  });

  it("reads a link's kind again from its new address, so it goes in the right field", () => {
    const linked = (id: string, url: string) =>
      applyFix(listed, `links.${id}`, { url }).links.find((link) => link.id === id);
    expect(linked('link-0', 'linkedin.com/in/ada-okafor')).toMatchObject({
      kind: 'linkedin',
      url: 'linkedin.com/in/ada-okafor',
    });
    expect(linked('link-0', 'ada.design')).toMatchObject({ kind: 'website' });
    // A portfolio stays one when its new address says only "a website".
    expect(linked('link-1', 'ada.design')).toMatchObject({ kind: 'portfolio', url: 'ada.design' });
    // The same address, written again, changes nothing.
    expect(applyFix(listed, 'links.link-1', { url: 'behance.net/ada ' })).toEqual(listed);
  });
});

describe("editing a project's link, dates and description", () => {
  const project = 'projects.project-0';
  const dated = Profile.parse({
    ...profile,
    projects: [
      {
        id: 'project-0',
        name: 'Atlas',
        url: 'github.com/ada/atlas',
        summary: 'Maps for small harbours',
        start: '2022-03',
        end: '2023',
      },
    ],
  });

  it('starts from what the project holds, its dates as a person reads them', () => {
    expect(valuesFor(dated, project)).toMatchObject({
      url: 'github.com/ada/atlas',
      start: 'Mar 2022',
      end: '2023',
      summary: 'Maps for small harbours',
    });
    expect(applyFix(dated, project, valuesFor(dated, project))).toEqual(dated);
  });

  it("keeps them, its dates read as a role's are", () => {
    const values = {
      ...valuesFor(dated, project),
      url: ' atlas.example.com ',
      start: 'April 2008',
      end: '',
      summary: 'Tide maps for six harbours',
    };
    expect(applyFix(dated, project, values).projects[0]).toMatchObject({
      url: 'atlas.example.com',
      start: '2008-04',
      end: null,
      summary: 'Tide maps for six harbours',
    });
    // A fix that gives no dates leaves them.
    expect(applyFix(dated, project, { name: 'Atlas Maps' }).projects[0]).toMatchObject({
      start: '2022-03',
      end: '2023',
    });
  });

  it('says when its link or its dates are wrong', () => {
    expect(checkFix(project, { name: 'Atlas', url: 'atlas maps' })).toEqual({
      url: 'Write a web address, like example.com/ada.',
    });
    expect(checkFix(project, { name: 'Atlas', url: '', start: '2023', end: '2021' })).toEqual({
      end: 'This comes before the start.',
    });
  });

  it('gives a project added where fillfree found none its link, dates and description', () => {
    const added = applyFix(profile, 'projects.project-new', {
      name: 'Tide Tables',
      url: 'tides.example.com',
      start: '2009',
      end: 'Jun 2010',
      summary: 'Tables for three ports',
      highlights: '',
    });
    expect(added.projects.at(-1)).toMatchObject({
      id: 'project-new',
      url: 'tides.example.com',
      start: '2009',
      end: '2010-06',
      summary: 'Tables for three ports',
    });
  });
});

describe("editing a certification's details and a language's level", () => {
  const certification = 'certifications.certification-0';
  const language = 'languages.language-0';
  const held = Profile.parse({
    ...profile,
    certifications: [
      {
        id: 'certification-0',
        name: 'Harbour Pilot Licence',
        issuer: 'Example Maritime Board',
        date: '2008-04',
        credentialId: 'HP-1234',
        url: 'licences.example.com/hp-1234',
      },
    ],
    languages: [{ id: 'language-0', name: 'Yoruba', proficiency: 'Native' }],
  });

  it('starts from what they hold, the date as a person reads it', () => {
    expect(valuesFor(held, certification)).toEqual({
      name: 'Harbour Pilot Licence',
      issuer: 'Example Maritime Board',
      date: 'Apr 2008',
      credentialId: 'HP-1234',
      url: 'licences.example.com/hp-1234',
    });
    expect(applyFix(held, certification, valuesFor(held, certification))).toEqual(held);
    expect(applyFix(held, language, valuesFor(held, language))).toEqual(held);
  });

  it("keeps them, the date read as a role's is", () => {
    const values = {
      ...valuesFor(held, certification),
      issuer: ' Example Board ',
      date: 'May 2010',
    };
    expect(applyFix(held, certification, values).certifications[0]).toMatchObject({
      issuer: 'Example Board',
      date: '2010-05',
    });
    expect(applyFix(held, certification, { ...values, date: '' }).certifications[0]?.date).toBe(
      null,
    );
    // A fix that gives no date leaves it.
    expect(applyFix(held, certification, { name: 'Pilot Licence' }).certifications[0]?.date).toBe(
      '2008-04',
    );
    expect(
      applyFix(held, language, { name: 'Yoruba', proficiency: 'Fluent' }).languages[0],
    ).toEqual({ id: 'language-0', name: 'Yoruba', proficiency: 'Fluent' });
  });

  it('says when the date or the link is wrong', () => {
    expect(checkFix(certification, { name: 'Pilot Licence', date: 'sometime' })).toEqual({
      date: 'Write a year, like 2019, or a month and year, like Apr 2019.',
    });
    expect(checkFix(certification, { name: 'Pilot Licence', url: 'my licence' })).toEqual({
      url: 'Write a web address, like example.com/ada.',
    });
  });

  it('gives a certification or a language added where fillfree found none its details', () => {
    const added = applyFix(profile, 'certifications.certification-new', {
      name: 'Harbour Pilot Licence',
      issuer: 'Example Maritime Board',
      date: '2009',
      credentialId: 'HP-1234',
      url: 'licences.example.com/hp-1234',
    });
    expect(added.certifications.at(-1)).toMatchObject({
      id: 'certification-new',
      issuer: 'Example Maritime Board',
      date: '2009',
      credentialId: 'HP-1234',
      url: 'licences.example.com/hp-1234',
    });
    const spoken = applyFix(profile, 'languages.language-new', { name: 'Igbo', proficiency: 'B2' });
    expect(spoken.languages.at(-1)).toEqual({
      id: 'language-new',
      name: 'Igbo',
      proficiency: 'B2',
    });
  });
});

describe("removing an entry that isn't the person's", () => {
  const listed = Profile.parse({
    ...profile,
    languages: [
      { id: 'language-0', name: 'English' },
      { id: 'language-1', name: 'C2' },
      { id: 'language-2', name: 'Yoruba' },
    ],
  });

  it('names what it removes, for every list a line can be from', () => {
    expect(removalOf('experience.experience-0')).toBe('this role');
    expect(removalOf('experience.experience-0.dates')).toBe('this role');
    expect(removalOf('education.education-0.degree')).toBe('this degree');
    expect(removalOf('languages.language-1')).toBe('this language');
    expect(removalOf('links.link-0')).toBe('this link');
    expect(removalOf('contact')).toBeUndefined();
    expect(removalOf('skills')).toBeUndefined();
  });

  it('takes it out, and puts it back where it was', () => {
    const taken = removeEntry(listed, 'languages.language-1');
    expect(taken?.profile.languages.map(({ name }) => name)).toEqual(['English', 'Yoruba']);
    expect(taken?.removed).toMatchObject({ list: 'languages', index: 1, entry: { name: 'C2' } });
    if (taken === undefined) return;
    expect(restoreEntry(taken.profile, taken.removed).languages).toEqual(listed.languages);
    // Put back twice, it's there once.
    expect(restoreEntry(listed, taken.removed).languages).toEqual(listed.languages);
    // Gone already, there's nothing to take.
    expect(removeEntry(taken.profile, 'languages.language-1')).toBeUndefined();
  });

  it('puts one back at the end when the list has grown shorter than its place', () => {
    const taken = removeEntry(listed, 'languages.language-2');
    if (taken === undefined) throw new Error('Not taken.');
    const shorter = { ...taken.profile, languages: [] };
    expect(restoreEntry(shorter, taken.removed).languages.map(({ name }) => name)).toEqual([
      'Yoruba',
    ]);
  });
});

describe('adding an entry to a list fillfree found none of', () => {
  it('gives it an id no entry has had, new each time, so Undo never finds it taken', () => {
    const first = newEntryField('projects');
    expect(first).toMatch(/^projects\.project-[0-9a-f]{8}$/);
    expect(newEntryField('projects')).not.toBe(first);
    expect(newEntryField('links')).toMatch(/^links\.link-/);
  });

  it("makes the entry once its name, or a link's address, is written, and not before", () => {
    expect(
      applyFix(profile, 'projects.project-0', { name: ' Tide Tables ' }).projects,
    ).toMatchObject([{ id: 'project-0', name: 'Tide Tables', summary: '' }]);
    expect(
      applyFix(profile, 'links.link-0', { url: 'github.com/ada-example' }).links,
    ).toMatchObject([{ id: 'link-0', url: 'github.com/ada-example', kind: 'github' }]);
    expect(applyFix(profile, 'languages.language-0', { name: '' }).languages).toEqual([]);
    expect(valuesFor(profile, 'certifications.certification-0')).toEqual({
      name: '',
      issuer: '',
      date: '',
      credentialId: '',
      url: '',
    });
  });

  it('makes a role or a degree once it is named, with its dates, and not from dates alone', () => {
    const role = applyFix(profile, 'experience.experience-new', {
      title: 'Product Designer',
      company: 'Kumo',
      start: '2021',
      end: '',
      current: 'true',
    });
    expect(role.experience.at(-1)).toMatchObject({
      id: 'experience-new',
      title: 'Product Designer',
      company: 'Kumo',
      start: '2021',
      end: null,
      current: true,
    });
    const dated = { title: '', company: '', start: '2021', end: '', current: '' };
    expect(applyFix(profile, 'experience.experience-new', dated).experience).toHaveLength(1);
    const degree = applyFix(profile, 'education.education-new', {
      degree: 'B.Sc.',
      field: 'Statistics',
      institution: 'Example State University',
      start: '2016',
      end: '2020',
    });
    expect(degree.education.at(-1)).toMatchObject({
      degree: 'B.Sc.',
      field: 'Statistics',
      institution: 'Example State University',
      start: '2016',
      end: '2020',
    });
  });

  it("won't keep a role or a degree that names nothing, from dates alone", () => {
    const dated = { title: '', company: '', start: '2021', end: '', current: '' };
    expect(checkFix('experience.experience-new', dated)).toEqual({
      title: 'Write the role or the company.',
    });
    const empty = { degree: '', field: '', institution: '', start: '', end: '' };
    expect(checkFix('education.education-0', empty)).toEqual({
      degree: 'Write the degree, the field or the school.',
    });
    expect(checkFix('experience.experience-new', { ...dated, company: 'Kumo' })).toEqual({});
    // A doubt's own fields are checked as before.
    expect(
      checkFix('experience.experience-0.dates', { start: '2021', end: '', current: '' }),
    ).toEqual({});
  });

  it('adds skills written with commas or new lines between, each once', () => {
    const skilled = applyFix(profile, 'skills.new', {
      skills: 'Sculpting, rigging\nretopology,, sculpting',
    });
    expect(skilled.skills.map(({ name }) => name)).toEqual(['Sculpting', 'rigging', 'retopology']);
    expect(checkFix('skills.new', { skills: ' ' })).toEqual({
      skills: 'Write a skill, or a few with commas between.',
    });
    // Nor anything that would add none without saying so.
    expect(checkFix('skills.new', { skills: ', ,' })).toEqual({
      skills: 'Write a skill, or a few with commas between.',
    });
    expect(checkFix('skills.new', { skills: `Sculpting, ${'x'.repeat(101)}` })).toEqual({
      skills: 'A skill is 100 characters at most: put commas between them.',
    });
    expect(checkFix('skills.new', { skills: 'Sculpting' })).toEqual({});
  });
});
