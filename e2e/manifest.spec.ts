import { expect, test } from '@playwright/test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NOT_APPLICATIONS, OPTIONAL_HOSTS, REQUIRED_HOSTS } from '../src/permissions/hosts';

/**
 * Every permission the built extension asks for at install, and why. Adding one means adding its
 * reason here, in the same PR, so the list stays the least the features need (SPEC 2.5).
 */
const INSTALL_PERMISSIONS: Readonly<Record<string, string>> = {
  storage: 'Settings, API keys and tokens live in extension storage (SPEC 2.5).',
  notifications:
    'The agent says when it needs the person or ends, so they needn’t watch it (SPEC 4.9), and reminders arrive as notifications (SPEC 4.11).',
  alarms:
    'The feed refreshes every 20 minutes in the background, though fillfree’s service worker sleeps between (SPEC 4.3), and the agent’s queue carries on within a minute of the browser putting it to sleep (SPEC 4.9).',
  sidePanel:
    'The side panel holds fillfree on job pages; on LinkedIn it holds all of it (SPEC 2.6). Chrome and Edge only.',
  contextMenus:
    'Every web page’s own menu has “Save this job to fillfree”, so a job on a site fillfree may not use can be saved (SPEC 4.11).',
  activeTab:
    'That menu’s press lets fillfree read the tab it was pressed in, for that press only, so no site is added to the ones it may use and nothing is asked (SPEC 2.7, 4.11).',
  scripting:
    'At that press, the script that reads the job is put in the page, gives the job back and stays nowhere (SPEC 4.11).',
  offscreen:
    'The queue reads a posting’s words from its board, as the side panel does, for its rule on AI (SPEC 2.4). That takes an HTML parser, and the background’s service worker has none. Chrome and Edge only: Firefox’s background has one.',
};

/**
 * Every permission the built extension may ask for later, on a person's click, and why: never at
 * install, so an update never adds one (SPEC 2.7).
 */
const OPTIONAL_PERMISSIONS: Readonly<Record<string, string>> = {
  power:
    'The computer is kept awake while the agent’s queue runs (SPEC 4.9). Chrome and Edge only: Firefox has no power API.',
};

interface Manifest {
  permissions?: string[];
  optional_permissions?: string[];
  host_permissions?: string[];
  optional_host_permissions?: string[];
  content_scripts?: { matches?: string[]; exclude_matches?: string[] }[];
  web_accessible_resources?: unknown[];
  externally_connectable?: unknown;
  icons?: Record<string, string>;
  action?: { default_icon?: Record<string, string> };
}

/** A match pattern whose host is a bare wildcard, so it covers every site. */
const ALL_SITES = /^[a-z*]+:\/\/\*\//;

function contentScriptMatches(manifest: Manifest): string[] {
  return (manifest.content_scripts ?? []).flatMap((script) => script.matches ?? []);
}

/**
 * Code that turns strings into code: `eval(…)`, the Function constructor called (`Function(…)`,
 * `new Function(…)`), or kept to call later (`=Function,`), as minified bundles write it.
 */
const COMPILES_STRINGS = /(?<![\w$.])(?:eval|Function)\(|=Function[,;)]/;

/** Every script in a build, as paths relative to it. */
const scripts = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.js'));

/** Width and height from a PNG's header: the 8-byte signature, then IHDR's length and type. */
function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

for (const build of ['chrome-mv3', 'edge-mv3', 'firefox-mv3']) {
  test.describe(`the ${build} manifest`, () => {
    const dir = resolve(import.meta.dirname, '../.output', build);
    const manifest = JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf8')) as Manifest;

    test('ships every icon it names, at the size it names', () => {
      const icons = { ...manifest.icons, ...manifest.action?.default_icon };
      expect(Object.keys(icons).length).toBeGreaterThan(0);
      for (const [size, file] of Object.entries(icons)) {
        expect(pngSize(resolve(dir, file)), file).toEqual({
          width: Number(size),
          height: Number(size),
        });
      }
    });

    test('requires access only to the job boards and ATS sites in SPEC 2.7', () => {
      expect(manifest.host_permissions).toEqual(REQUIRED_HOSTS.map((host) => host.pattern));
      const outside = contentScriptMatches(manifest).filter(
        (pattern) => !manifest.host_permissions?.includes(pattern),
      );
      expect(outside).toEqual([]);
    });

    test('puts its page reader into no page of a board’s own', () => {
      expect(NOT_APPLICATIONS).toContain('https://app.recruitee.com/*');
      expect(NOT_APPLICATIONS).toContain('https://app.na.teamtailor.com/*');
      for (const { exclude_matches: left = [] } of manifest.content_scripts ?? []) {
        expect([...left].sort()).toEqual([...NOT_APPLICATIONS].sort());
      }
    });

    test('has no <all_urls>, and all-sites patterns only where they are optional (SPEC 2.7)', () => {
      expect(JSON.stringify(manifest)).not.toContain('<all_urls>');
      const required = [...(manifest.host_permissions ?? []), ...contentScriptMatches(manifest)];
      expect(required.filter((pattern) => ALL_SITES.test(pattern))).toEqual([]);
      expect(manifest.optional_host_permissions).toEqual([...OPTIONAL_HOSTS]);
    });

    test('ships no script that turns strings into code', () => {
      // Manifest V3 forbids it in extension pages, and Firefox's add-on lint flags it for Mozilla.
      const offenders = scripts(dir).filter((file) =>
        COMPILES_STRINGS.test(readFileSync(resolve(dir, file), 'utf8')),
      );
      expect(offenders).toEqual([]);
    });

    test('exposes no file to web pages (SPEC 2.6)', () => {
      expect(manifest.web_accessible_resources ?? []).toEqual([]);
    });

    test('lets no web page connect to it (SPEC 2.6)', () => {
      expect(manifest.externally_connectable).toBeUndefined();
    });

    test('opens its side panel from the toolbar icon, never by itself', () => {
      // Chrome and Edge never open the side panel by themselves. Firefox opens a sidebar when the
      // add-on is installed, unless told not to.
      expect(manifest).toMatchObject(
        build === 'firefox-mv3'
          ? { sidebar_action: { default_panel: 'sidepanel.html', open_at_install: false } }
          : { side_panel: { default_path: 'sidepanel.html' } },
      );
    });

    test('asks only for permissions with a recorded reason', () => {
      const unexplained = (manifest.permissions ?? []).filter(
        (permission) => !(permission in INSTALL_PERMISSIONS),
      );
      expect(unexplained, 'add a reason to INSTALL_PERMISSIONS').toEqual([]);
      const later = (manifest.optional_permissions ?? []).filter(
        (permission) => !(permission in OPTIONAL_PERMISSIONS),
      );
      expect(later, 'add a reason to OPTIONAL_PERMISSIONS').toEqual([]);
    });

    test('asks to keep the computer awake only later, and never in Firefox', () => {
      const asked = [...(manifest.permissions ?? []), ...(manifest.optional_permissions ?? [])];
      expect(manifest.permissions ?? []).not.toContain('power');
      if (build === 'firefox-mv3') expect(asked).not.toContain('power');
      else expect(manifest.optional_permissions).toEqual(['power']);
    });

    test('reads postings off-screen only in Chrome and Edge, where the page to do it is', () => {
      const page = existsSync(resolve(dir, 'offscreen.html'));
      if (build === 'firefox-mv3') {
        expect(manifest.permissions).not.toContain('offscreen');
        expect(page).toBe(false);
      } else {
        expect(manifest.permissions).toContain('offscreen');
        expect(page).toBe(true);
      }
    });
  });
}
