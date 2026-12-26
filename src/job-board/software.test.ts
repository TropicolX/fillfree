import { describe, expect, it } from 'vitest';
import { isSoftware } from './software';

/** Titles too common to be any one employer's, or invented, by what each shows. */
const SOFTWARE = {
  'says it outright': [
    'Software Engineer',
    'Senior Software Engineer II, Harbour Systems',
    'Staff Software Engineer - Test',
    'Software Engineering Intern (Summer 2027)',
    'Graduate Software Developer',
    'Site Reliability Engineer',
    'SDET',
    'Member of Technical Staff, Training',
    'QA Automation Engineer',
    'Test Automation Developer',
  ],
  'says it with software’s own words': [
    'Full-Stack Engineer',
    'Front End Developer',
    'Senior Backend Engineer (Remote)',
    'iOS Engineer',
    'Machine Learning Engineer, Tide Forecasts',
    'AI Platform Engineer',
    'Data Engineer',
    'Embedded Systems Engineer - Winch Control',
    'Forward Deployed Engineer',
    'Flutter Engineer',
    'AI Product Developer',
    'Engineer, Go',
    'ServiceNow Developers',
  ],
  'names a language written with a mark': [
    'C++ Engineer',
    'Senior C# Developer',
    '.NET Developer',
    'C#/.NET Senior Developer',
  ],
  'has a field others share, before the role or after it': [
    'Platform Engineer',
    'Security Engineer',
    'Founding Engineer',
    'Senior Engineer, Payments',
    'Staff Engineer II, Infrastructure',
    'Threat Detection Engineer',
    'Algorithm Engineer',
    'Developer Experience Engineer',
  ],
  'is a role that’s software’s where nothing says otherwise': [
    'Engineering Manager',
    'Director of Engineering',
    'VP Engineering',
    'Web Developer',
    'Programmer Analyst',
    'Computer Programmer',
    'Business Intelligence Developer',
    'Power BI Developer',
  ],
  'says it in another language': [
    'Softwareentwickler (m/w/d)',
    'Senior Java-Entwicklerin',
    'Développeur Full Stack (H/F)',
    'Développeur.euse Python',
    'Ingénieur·e logiciel',
    'Desarrollador Backend',
    'Desenvolvedora Mobile',
    'Sviluppatore Web',
    'Programista Python',
    'Systemutvecklare',
    'Webbutvecklare',
    'Odoo-Entwickler/in',
    'Entwicklungsingenieur Software',
    'Desarrollador de aplicaciones',
    'Programador de sistemas',
    'Werkstudent Softwareentwicklung',
    'Développeur Python, équipe hardware',
    'Ontwikkelaar',
  ],
} as const;

const OTHER_WORK = {
  'is another field’s engineer': [
    'Mechanical Engineer',
    'Senior Electrical Design Engineer',
    'Civil Engineer - Harbour Walls',
    'Manufacturing Engineer, Data Systems',
    'Quality Engineer',
    'Controls Engineer',
    'Test Engineer',
    'Data Center Engineer',
    'Mobile Building Engineer',
    'Product Engineer, Battery Packs',
    'Engineering Manager, Electrical',
    'Go-to-Market Engineer',
    'Engineer, Go-to-Market',
    'Developer, Go-to-Market',
    'Founding GTM Engineer',
    'CNC Programmer',
    'NC Programmer',
    'AV Programmer',
    'Programista CNC',
    'Programador CNC',
    'Programmatore PLC',
    'SPS-Entwickler',
    'Hardware-Entwickler (m/w/d)',
    'Elektronikentwickler',
    'Ontwikkelaar Hardware',
  ],
  'sells it or supports it': [
    'Sales Engineer, Platform',
    'Solutions Engineer',
    'Cloud Support Engineer',
    'AI Value Engineer',
    'Engineer, Product Support',
    'Developer Advocate',
    'Developer Relations Manager',
    'Engineer, Developer Relations',
    'Founding Developer Relations',
    'Developer Education Lead',
    'Developer Experience',
  ],
  'is another role beside it': [
    'Technical Recruiter, Software Engineering',
    'Product Manager, Developer Platform',
    'Engineering Program Manager',
    'Talent Acquisition Partner (Platform & SRE)',
    'Product Designer, Web',
    'Full-Stack Developer - AI Trainer',
  ],
  'develops something else': [
    'Business Developer',
    'Real Estate Developer',
    'Business and Product Developer',
    'Product Developer',
    'Food Product Developer',
    'Recipe Developer',
    'Workforce Developer',
    'eLearning Developer',
    'Projektentwickler (m/w/d)',
    'Projekt-Entwickler (m/w/d)',
    'Personalentwicklerin',
    'Unternehmensentwickler',
    'Affärsutvecklare',
    'Projectontwikkelaar',
    'Développeur commercial (H/F)',
    'Développeur.se Immobilier',
    'Desarrollador de negocios',
    'Desarrollador de producto',
    'Programador de producción',
    'Développeur de territoire',
    'Desenvolvedor de negócios',
    'Sviluppatore commerciale',
  ],
  'says nothing of either': [
    'Engineer',
    'Accountant',
    'Head of Marketing',
    'Data Analyst',
    'Ingénieur mécanique',
    '',
  ],
} as const;

describe('isSoftware', () => {
  it.each(Object.entries(SOFTWARE))('takes a title that %s', (_, titles) => {
    expect(titles.filter((title) => !isSoftware(title))).toEqual([]);
  });

  it.each(Object.entries(OTHER_WORK))('leaves out a title that %s', (_, titles) => {
    expect(titles.filter((title) => isSoftware(title))).toEqual([]);
  });

  it('isn’t put off by who the software is for, after the role', () => {
    const teams = [
      'Sales',
      'Energy',
      'Marketing',
      'Hardware',
      'Manufacturing',
      'Commercial',
      'GTM',
    ];
    expect(teams.filter((team) => !isSoftware(`Software Engineer, ${team}`))).toEqual([]);
    expect(teams.filter((team) => !isSoftware(`AI Engineer, ${team}`))).toEqual([]);
  });
});
