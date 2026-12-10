import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { emailLink, issueLink, type Report } from '../../report/report';
import { ReportPage } from './ReportPage';

/* Report a problem, opened from beside an error and from Settings (SPEC 4.15). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  location.hash = '';
});

function show(hash: string, browser: string | undefined) {
  location.hash = hash;
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(ReportPage, { version: '0.1.0', browser }));
  });
}

const box = () => page.getByRole('textbox', { name: 'Anything to add? (optional)' });
const preview = () => page.getByRole('region', { name: 'What goes' }).getByRole('paragraph');
const email = () => page.getByRole('link', { name: 'Email it' });
const issue = () => page.getByRole('link', { name: 'Open a GitHub issue' });

describe('report a problem', () => {
  it('shows the whole report from an error, and each way holds it as shown', async () => {
    show('#/report?code=E104&site=Greenhouse&step=form', 'Chrome 150 on macOS');
    const report: Report = {
      code: 'E104',
      site: 'Greenhouse',
      step: 'form',
      version: '0.1.0',
      browser: 'Chrome 150 on macOS',
    };

    await expect
      .element(preview())
      .toHaveTextContent(
        'Error code: E104 Where: Greenhouse, filling the form fillfree: 0.1.0 Browser: Chrome 150 on macOS',
      );
    expect(email().element().getAttribute('href')).toBe(emailLink(report));
    expect(issue().element().getAttribute('href')).toBe(issueLink(report));
    expect(issue().element().getAttribute('target')).toBe('_blank');

    await userEvent.fill(box(), 'It stopped on the second page.\nTwice.');
    const noted = { ...report, note: 'It stopped on the second page.\nTwice.' };
    await expect
      .element(preview())
      .toHaveTextContent(
        'Error code: E104 Where: Greenhouse, filling the form fillfree: 0.1.0 Browser: Chrome 150 on macOS Note: It stopped on the second page. Twice.',
      );
    // Line for line, as it's sent: the note's own lines kept.
    expect((preview().element() as HTMLElement).innerText).toBe(
      [
        'Error code: E104',
        'Where: Greenhouse, filling the form',
        'fillfree: 0.1.0',
        'Browser: Chrome 150 on macOS',
        'Note: It stopped on the second page.',
        'Twice.',
      ].join('\n'),
    );
    expect(email().element().getAttribute('href')).toBe(emailLink(noted));
    expect(issue().element().getAttribute('href')).toBe(issueLink(noted));
    await expect
      .element(
        page.getByText(
          'Email opens your own email app, to hello@fillfree.app. A GitHub issue is public, and needs a GitHub account.',
        ),
      )
      .toBeVisible();
  });

  it('from Settings has no error code, and leaves out what it doesn’t know', async () => {
    show('#/report?step=settings', undefined);

    await expect.element(preview()).toHaveTextContent('Where: Settings fillfree: 0.1.0');
    expect((preview().element() as HTMLElement).innerText).toBe(
      ['Where: Settings', 'fillfree: 0.1.0'].join('\n'),
    );
  });

  it('counts the note from 900 characters, an emoji as one, and takes no more than 1,000', async () => {
    show('#/report?step=settings', 'Chrome 150 on macOS');
    const help = (words: string) => page.getByText(words, { exact: true });

    await userEvent.fill(box(), 'a'.repeat(899));
    await expect.element(help('Leave out anything private.')).toBeVisible();
    await userEvent.fill(box(), `${'a'.repeat(899)}🚢`);
    await expect
      .element(help('Leave out anything private. 900 of 1,000 characters.'))
      .toBeVisible();
    await userEvent.fill(box(), `${'🚢'.repeat(990)}${'b'.repeat(20)}`);
    await expect
      .element(help('Leave out anything private. 1,000 of 1,000 characters.'))
      .toBeVisible();
    expect(box().element()).toHaveProperty('value', `${'🚢'.repeat(990)}${'b'.repeat(10)}`);
  });

  it('starts the note four lines tall and grows it to ten, past which it scrolls', async () => {
    show('#/report?step=settings', 'Chrome 150 on macOS');
    const area = box().element() as HTMLTextAreaElement;
    const linesOf = (count: number) =>
      Array.from({ length: count }, (_, at) => `Line ${String(at + 1)}`).join('\n');
    const inside = () => {
      const style = getComputedStyle(area);
      return (
        area.clientHeight -
        Number.parseFloat(style.paddingTop) -
        Number.parseFloat(style.paddingBottom)
      );
    };
    // A line's height as the box grows by one, as its words' "normal" line height gives it.
    await userEvent.fill(box(), linesOf(5));
    const five = inside();
    await userEvent.fill(box(), linesOf(6));
    const line = inside() - five;
    expect(line).toBeGreaterThan(0);
    const shown = () => Math.round(inside() / line);

    await userEvent.fill(box(), '');
    expect(shown()).toBe(4);
    await userEvent.fill(box(), linesOf(7));
    await expect.poll(shown).toBe(7);
    await userEvent.fill(box(), linesOf(30));
    await expect.poll(shown).toBe(10);
    expect(area.scrollHeight).toBeGreaterThan(area.clientHeight);
  });

  it('goes from the box to “Email it” to “Open a GitHub issue” from the keyboard', async () => {
    show('#/report?code=E104', 'Chrome 150 on macOS');

    await userEvent.click(box());
    await userEvent.tab();
    await expect.element(email()).toHaveFocus();
    await userEvent.tab();
    await expect.element(issue()).toHaveFocus();
  });
});
