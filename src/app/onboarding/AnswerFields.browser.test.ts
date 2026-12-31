import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { CURRENCY_CODES, currencyName } from '../../bank/currencies';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SalaryRangeFields } from './AnswerFields';

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** What's offered for what's typed, by its code where it's a currency. */
async function offered(typed: string): Promise<string[]> {
  await page.getByRole('combobox', { name: 'Currency' }).fill(typed);
  const options = page.getByRole('option').elements();
  return options.map((option) => /\((\w+)\)$/.exec(option.textContent)?.[1] ?? option.textContent);
}

// Firefox's own list has "US Dollar (Next day)", "Mexican Investment Unit" and the old peseta.
it('offers the money that’s in use, and none that’s long gone', async () => {
  const container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  flushSync(() => root?.render(createElement(SalaryRangeFields, { onSave: () => undefined })));
  await expect.poll(() => offered('US Dollar')).toEqual(['USD']);
  await expect.poll(() => offered('Mexican')).toEqual(['MXN']);
  await expect.poll(() => offered('Naira')).toEqual(['NGN']);
  // Too new for Chrome to have a name for it.
  await expect.poll(() => offered('Caribbean')).toEqual(['XCD', 'XCG']);
  await expect.poll(() => offered('Peseta')).toEqual(['Nothing matches.']);
});

it('has a name for each', () => {
  expect(CURRENCY_CODES.filter((code) => currencyName(code) === code)).toEqual([]);
});
