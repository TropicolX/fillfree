import { expect, it } from 'vitest';
import { careersPage } from './careers';

it('has a job’s page on its employer’s own site, as the site writes it', () => {
  const page = 'us/en/job/R7/Software-Engineer?team=2';
  expect(careersPage('careers.northwind.example', page)).toBe(
    `https://careers.northwind.example/${page}`,
  );
});

it.each([
  'kelpline.example/careers.northwind.example',
  'careers.northwind.example@kelpline.example',
])('has no page on another site for a name that leads to one: %s', (name) => {
  expect(URL.canParse(careersPage(name, 'jobs/1'))).toBe(false);
});
