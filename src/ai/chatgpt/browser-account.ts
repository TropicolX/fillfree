import { browser } from 'wxt/browser';
import { SecretStore } from '../../secrets/secret-store';
import { ChatGptAccount } from './account';
import { SigningKeys } from './id-token';

/** The person's ChatGPT account, on the browser's own tabs and permissions, and fillfree's secrets. */
export function chatGptAccount(): ChatGptAccount {
  return new ChatGptAccount({
    browser: { permissions: browser.permissions, tabs: browser.tabs },
    secrets: new SecretStore(),
    keys: new SigningKeys(),
  });
}
