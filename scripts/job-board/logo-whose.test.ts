import { describe, expect, it } from 'vitest';
import { isCalled, isNamedFor } from './logo-whose';

describe('whether a domain is by a company’s name', () => {
  it.each([
    ['northwind', 'Northwind'],
    ['northwind', 'Northwind Freight'],
    ['northwindfreightgroup', 'Northwind Freight'],
    ['northwind-freight', 'Northwind Freight GmbH'],
    ['getkelpline', 'Kelpline'],
    ['klp', 'KLP'],
    ['pike', 'Pike and Harrow'],
    ['fjordvik', 'Fjørdvik A/S'],
    ['kelpandline', 'Kelp & Line'],
  ])('it is: %s, of %s', (domain, company) => {
    expect(isNamedFor(domain, company)).toBe(true);
  });

  it.each([
    ['harbour', 'Northwind Freight'],
    ['freight', 'Northwind Freight'],
    // Too short to tell it from any other that starts so.
    ['nor', 'Northwind Freight'],
    ['klpharbours', 'KLP'],
    ['', 'Northwind'],
    ['northwind', ''],
    ['jobs', '東風'],
  ])('it isn’t: %s, of %s', (domain, company) => {
    expect(isNamedFor(domain, company)).toBe(false);
  });
});

describe('whether a domain is by all of a company’s name', () => {
  it.each([
    ['northwind', 'Northwind GmbH', true],
    ['getnorthwind', 'Northwind', true],
    ['northwind', 'Northwind Freight', false],
    ['northwindfreight', 'Northwind', false],
    ['jobs', '東風', false],
  ])('%s, of %s: %s', (domain, company, is) => {
    expect(isCalled(domain, company)).toBe(is);
  });
});
