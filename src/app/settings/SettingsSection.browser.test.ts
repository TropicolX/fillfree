import { createElement, createRef, type ComponentProps, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SettingsSection } from './SettingsSection';

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show(
  section: Omit<ComponentProps<typeof SettingsSection>, 'children'>,
  ...controls: ReactNode[]
) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(SettingsSection, section, ...controls));
  });
}

it('is a section by its name, with its line under it and its controls after', () => {
  show(
    { id: 'settings-x', title: 'Reminders', lead: 'When a step is due.', leadClass: 'wide' },
    createElement('button', { type: 'button', key: 'change' }, 'Change'),
    createElement('span', { key: 'saved' }, 'Saved'),
  );
  expect(page.getByRole('region', { name: 'Reminders' }).query()).not.toBeNull();
  const heading = page.getByRole('heading', { level: 2, name: 'Reminders' }).element();
  expect(heading.id).toBe('settings-x');
  // Nothing gave it a way to take the keyboard.
  expect(heading.hasAttribute('tabindex')).toBe(false);
  const lead = page.getByText('When a step is due.').element();
  expect(lead).toHaveClass('wide');

  // One gap throughout: between its name, its line and each control.
  const parts = [
    heading,
    lead,
    page.getByRole('button').element(),
    page.getByText('Saved').element(),
  ];
  const gaps = parts.slice(1).map((part, at) => {
    const over = parts[at]?.getBoundingClientRect().bottom ?? Number.NaN;
    return Math.round(part.getBoundingClientRect().top - over);
  });
  expect(new Set(gaps).size).toBe(1);
  expect(gaps[0]).toBeGreaterThan(0);
});

it('takes the keyboard on its name where it’s given a way to', () => {
  const heading = createRef<HTMLHeadingElement>();
  show({ id: 'settings-x', title: 'Job feed', heading });
  heading.current?.focus();
  expect(document.activeElement).toBe(page.getByRole('heading', { name: 'Job feed' }).element());
});

it('leaves no room for controls still being read', () => {
  show({ id: 'settings-x', title: 'Job feed', lead: 'Boards.' });
  const { bottom } = page.getByText('Boards.').element().getBoundingClientRect();
  const section = page.getByRole('region').element().getBoundingClientRect();
  expect(Math.round(section.bottom - bottom)).toBe(0);
});
