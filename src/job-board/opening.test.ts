import { describe, expect, it } from 'vitest';
import { isOpening } from './opening';

const NOT_ONE = `
General Application
2027 General Applications (Harbour)
Open Application – Deckhands
Spontaneous application
Speculative Application: Night Crew
Unsolicited application for students
Initiative application (m/f/x)
Proactive application
Open applications for engineers
General Interest - Engineering
General consideration
General Submission
Engineering: General Submissions
General Resume Collection
General CV form
General Candidate Application
General Candidate Pool
General Applicant Pool
Expression of Interest: Ferry Pilot
Call for expressions of interest
Kelpline - Register Your Interest
Register interest
Summer Crew - Interest Form
Diver (Future Opportunities)
Future Opportunity: Fleet Planner
Future Career Opportunities
Future Job Opening
Future Corporate Openings
For future vacancies
Future Vacancy
Cook, future consideration
Future Considerations
Night Cook - Future Roles
Future Role
Future Position: Diver
Apply for future positions
Submit Your Resume
Send us your CV
Drop your résumé
Share Your CV
Engineering Resume Drop Off
Resume Submission
Don't see your role?
Don’t See a Perfect Fit?
Don't see an opening for you?
Didn't find a job for you?
Can't find the exact position?
Do you want to join us but don’t see a match
Dont see what you're looking for? Say hello
Initiativbewerbung (m/w/d)
Initiativbewerbungen
Spontanansökan: Matros
Spontantansökan
Öppen ansökan
Åpen søknad – Matros
Uopfordret ansøgning
Avoin hakemus
Candidature spontanée
Candidatures spontanées
Matelot - candidature libre
Candidatures libres
Candidatura Espontânea (m/f)
Candidatura espontánea
Candidatura Spontanea
Open sollicitatie
Spontane sollicitatie: matroos
Open sollicitaties
Aplikacja spontaniczna
[BANCO DE TALENTOS] Marinheiro
Bolsa de Empleo
Bolsa de trabajo - cocina
Talent Pool: Cooks | Stewards
Diver (Talent Pool)
Join Our Talent Community!
Kelpline Talent Network
Fleet Planner - Talent Pipeline
Engineering Manager || Join the Talent Community
Talent Pool for Engineers
Talent Pool in Support
Talent Network at Partner Quays
Talent Community and Partners
General Application to Consulting
General Application for Night Managers
test
Test Job
Test job 7
[Quay] Test Posting B
Test position
Test Template
Test title
TEST 2
Testing
test test
2: test 14
Deckhand, do not apply
DO NOT USE Night Cook
Job Template: Diver
Deckhand Job Posting Template (Kelpwick)
Job Ad Template - Purser
Purser Template
[Diver Template]
TEMPLATE - Night Pilot
[Template] Diver
*Position Filled* Harbour Pilot
Night Cook, position has been filled
The position is filled: Diver
[HIRED!] Ship’s Cook
HIRED (Kelpwick) Night Cook
Filled – Harbour Pilot
[FILLED] Diver
CLOSED: Night Pilot
Closed | Night Pilot
Cancelled - Purser
Canceled - Purser
On hold - Purser
ON HOLD Purser
TILLSATT Matros
Tillsatt - Matros
-POURVU-Matelot
[Pourvue] Cuisinière de bord
BESETZT – Matrose
(Vervuld) Scheepskok
Diver (Filled)
Diver – FILLED!
Diver (on hold)
Diver | Closed
Purser [ hired ]
Matros - TILLSATT
Matelot (H/F) : pourvu
`;
const OPENINGS = `
Open Application Support Engineer
Test Engineer
Test Engineer 2
Test Pilot
Test Инженер
Инженер Test
工程师 Test
Testing Lead
Head of Testing
Contest Job Manager
Stress Test Positioning Engineer
Sample Coordinator
Senior Talent Partner
Account Lead, Northern Quays (Don't See Your City? Apply Here!)
Cook (Can't work weekends? No problem)
Join Our Team in Kelpwick: Night Cook
Night Cook (Evergreen)
Deckhand (Copy)
Director, Strategic Initiatives
Engineer, Future Systems
General Manager
Resume Writer
Interest Rate Analyst
Operations Associate, Proactive Care
Customer Interests Officer
Template Engineer
TEMPLATE Diver
Purser, Template Design
Contemplate - Yoga Teacher
Yoga Teacher (Hypertemplate)
On Holdover Crew Lead
Closed-Loop Engineer
Closed Loop Engineer
Hired Hands Coordinator
Filled Shell Inspector
Cancelled Sailings Agent
Diver (open until filled)
Diver - open until filled
Diver (open until position filled)
Diver - open until position is filled
Diver (until the position is filled)
Diver, until this position has been filled
Diver, semi-closed
Pilot, Position Fillers
Nurse, Closed
Cook, Hired
Unfilled – Diver
`;
const each = (list: string) => list.trim().split('\n');
/** Jobs that are to do with applications, or with talent. */
const ROLES = [
  ...['Engineer', 'Developer', 'Support', 'Specialist', 'Analyst', 'Manager', 'Consultant'].map(
    (role) => `General Applications ${role}`,
  ),
  'Open Applications Architect',
  'General Applications Program Manager',
  'Talent Pool Innovation Manager',
  ...['Manager', 'Specialist', 'Partner', 'Lead', 'Coordinator', 'Recruiter', 'Builder'].flatMap(
    (role) => [`Talent Community ${role}`, `Talent Pool Operations ${role}`],
  ),
  ...['Associate', 'Analyst', 'Sourcer', 'Director', 'President', 'Officer', 'Assistant'].map(
    (role) => `Talent Pipeline ${role}`,
  ),
  ...['Administrator', 'Head of Ports', 'VP'].map((role) => `Talent Network ${role}`),
  ...['Director', 'Manager', 'Head', 'Lead', 'Vice President', 'Specialist', 'Recruiter'].flatMap(
    (role) => [`${role}, Talent Network - Ports`, `${role} of Talent Pipeline`],
  ),
];

describe('whether a title is of a job that’s open', () => {
  it.each(each(NOT_ONE))('isn’t: %s', (title) => {
    expect(isOpening(title)).toBe(false);
    expect(isOpening(title.normalize('NFD'))).toBe(false);
  });

  it.each([...each(OPENINGS), ...ROLES])('is: %s', (title) => {
    expect(isOpening(title)).toBe(true);
  });
});
