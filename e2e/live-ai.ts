import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { expect } from './fixtures';

/*
 * A real AI for the live checks, which are opt-in: an Anthropic key read from LIVE_ENV_FILE, or
 * .env at the repo root. The key is never printed, and a spec that types it keeps no trace.
 */

/** The Anthropic key, or nothing where there's none to read. */
export function liveKey(): string | undefined {
  const file = process.env['LIVE_ENV_FILE'] ?? resolve(import.meta.dirname, '../.env');
  if (!existsSync(file)) return undefined;
  return /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim();
}

/** Connects the key in onboarding, with the smallest Claude model it lists. */
export async function connectLive(page: Page, extensionId: string): Promise<void> {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/connect/anthropic`);
  await page.getByLabel('Key', { exact: true }).fill(liveKey() ?? '');
  await page.getByRole('button', { name: 'Find my models' }).click();
  await page.getByRole('button', { name: /Model/ }).click();
  await page.getByRole('option', { name: /Haiku/ }).first().click();
  await page.getByRole('button', { name: 'Test and connect' }).click();
  await expect(page.getByRole('heading', { name: /is connected\.$/ })).toBeVisible({
    timeout: 30_000,
  });
}
