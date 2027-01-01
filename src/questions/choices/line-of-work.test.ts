import { describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import { lineOf, workAt, type LineOfWork } from './line-of-work';

/* The line of work a story's choices are from (SPEC 4.14: "The choices fit the person's work"). */

describe('the line of work a title says', () => {
  const TITLES: Readonly<Record<Exclude<LineOfWork, 'student'>, readonly string[]>> = {
    software: [
      'Rope Developer',
      'Senior Backend Rope Engineer',
      'Harbour Software Engineer',
      'Software Engineering Trainee',
      'Data Engineer',
      'Data Warehouse Engineer',
      'Software Maintenance Engineer',
      'Front-End Lead',
      'Full-Stack Developer',
      'DevOps Engineer',
    ],
    design: ['Product Designer', 'UX/UI Designer', 'Art Director', 'Head of Design'],
    data: [
      'Data Analyst',
      'Data Scientist',
      'Research Assistant',
      'Tide Analyst',
      'Data Warehouse Analyst',
    ],
    selling: [
      'Director of Product Marketing',
      'Business Developer',
      'Customer Care Assistant',
      'Sales Executive',
      'Marketing Assistant',
      'Account Manager',
      'Customer Support Agent',
      'Client Support Specialist',
      'Media Buyer',
      'Outside Sales Associate',
      'Real Estate Sales Associate',
      'Social Media Manager',
    ],
    office: [
      'Accounts Assistant',
      'Executive Assistant',
      'HR Manager',
      'School Administrator',
      // Only a whole word before it makes it another job: "it" is no part of this one.
      'Credit Administrator',
      'Internal Auditor',
      'Financial Controller',
      'Project Coordinator',
      'Receptionist',
      'Financial Analyst',
      'Operations Manager',
    ],
    care: [
      'Staff Nurse',
      'Healthcare Assistant',
      'Support Worker',
      'Home Care Assistant',
      'Carer',
      'Home Health Aide',
    ],
    teaching: ['Teaching Assistant', 'Primary School Teacher'],
    service: [
      'Sales Assistant',
      'Barista',
      'Chef de Partie',
      'Night Cook',
      'Shop Supervisor',
      'Deli Clerk',
      'Produce Clerk',
      'Food Service Worker',
      'Chef de Cuisine',
      'Assistant Store Manager',
      'Restaurant Manager',
    ],
    hands: [
      'Warehouse Operative',
      'Boat Builder',
      'Delivery Driver',
      'Electrician',
      'Forklift Operator',
      'Maintenance Engineer',
      'Field Technician',
    ],
  };

  it('is the one whose choices would fit', () => {
    for (const [line, titles] of Object.entries(TITLES))
      for (const title of titles) expect(lineOf(title), title).toBe(line);
  });

  it('is none where no line’s would, whatever else the title says', () => {
    for (const title of [
      'Deckhand',
      'Chef de projet',
      'Chef de secteur',
      'Machine Shop Manager',
      'Private Tuition Teacher',
      'Swimming Teacher',
      'Voice Teacher',
      'Toddler Teacher',
      'Graduate Teaching Assistant',
      'Foster Carer',
      'Tree Surgeon',
      'Veterinary Surgeon',
      'Veterinary Nurse',
      'Nursery Nurse',
      'Animal Care Assistant',
      'Child Care Worker',
      'Day Care Assistant',
      'Social Service Worker',
      'IT Field Technician',
      'Application Maintenance Engineer',
      'Curriculum Developer',
      'CNC Programmer',
      'AI Product Builder',
      'IT Support Specialist',
      'Peer Support Specialist',
      'Behavior Analyst',
      'Security Analyst',
      'IT Support Analyst',
      'Systems Administrator',
      'SAP Basis Administrator',
      'Night Auditor',
      'Senior Product Manager',
      'IT Admin',
      'Air Traffic Controller',
      'Bus Driver',
      'Minibus Driver',
      'Train Driver',
      'Night Cleaner, $20/hr',
      'Tidal Systems Engineer',
      'Harbour Pilot',
      'Outfitter',
      'Cookery Writer',
      '',
    ])
      expect(lineOf(title), title).toBeUndefined();
  });
});

describe('the line of work at a place', () => {
  const profile = Profile.parse({
    id: 'profile-1',
    name: 'Everything',
    createdAt: 1,
    updatedAt: 1,
    experience: [
      { id: 'job-1', company: 'Kelpline', title: 'Harbour Pilot' },
      { id: 'job-2', company: 'Kelpline ', title: 'Rope Developer' },
      { id: 'job-3', company: 'Kelp Ferries', title: 'Barista' },
    ],
  });

  it('is what their jobs there say, the first that says any', () => {
    expect(workAt({ kind: 'job', name: 'Kelpline' }, profile)).toBe('software');
    expect(workAt({ kind: 'job', name: 'Kelp Ferries' }, profile)).toBe('service');
    expect(workAt({ kind: 'job', name: 'Brightwater' }, profile)).toBeUndefined();
  });

  it('is studying at a school, and none anywhere else or where nothing’s known', () => {
    expect(workAt({ kind: 'school', name: 'School' }, profile)).toBe('student');
    expect(workAt({ kind: 'project', name: 'Kelpline' }, profile)).toBeUndefined();
    expect(workAt(undefined, profile)).toBeUndefined();
    expect(workAt({ kind: 'job', name: 'Kelpline' }, undefined)).toBeUndefined();
  });
});
