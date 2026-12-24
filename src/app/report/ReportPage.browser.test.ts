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
const goes = () => page.getByRole('region', { name: 'What goes' });
const title = () => goes().getByRole('heading', { level: 4 });
const preview = () => page.getByRole('region', { name: 'What goes' }).getByRole('paragraph');
const email = () => page.getByRole('link', { name: 'Email it' });
const issue = () => page.getByRole('link', { name: 'Open a GitHub issue' });

describe('report a problem', () => {
  it('opens on the brand ground as one of Settings’ parts: its way back, title and sentence', async () => {
    show('#/report', 'Chrome 150 on macOS');
    const rect = (element: Element) => element.getBoundingClientRect();
    await expect
      .element(page.getByRole('heading', { level: 1, name: 'Settings' }))
      .toBeInTheDocument();
    const heading = page.getByRole('heading', { level: 2, name: 'Report a problem' });
    await expect.element(heading).toBeVisible();
    await expect.element(page.getByRole('article', { name: 'Report a problem' })).toBeVisible();
    const head = heading.element().closest('header');
    if (head === null) throw new Error('No head');
    expect(head.dataset['surface']).toBe('brand');

    // The way back over the title, as a thing's page has it.
    const back = page.getByRole('link', { name: 'Back to Settings' });
    await expect.element(back).toHaveAttribute('href', '#/settings/look');
    expect(head.contains(back.element())).toBe(true);
    const words = back.element().querySelector('[data-words]');
    expect(words && rect(words).bottom).toBeLessThanOrEqual(rect(heading.element()).top);

    // Its sentence under the title, in the ground's muted text.
    const sentence = page.getByText(/^You see the whole report before it goes/u).element();
    expect(head.contains(sentence)).toBe(true);
    expect(rect(sentence).top).toBeGreaterThanOrEqual(rect(heading.element()).bottom);
    expect(getComputedStyle(sentence).color).toBe('rgb(227, 230, 255)');

    // Its ways with the form, under the head, as what goes is what's typed there.
    expect(head.contains(email().element())).toBe(false);
    expect(head.contains(box().element())).toBe(false);
    expect(head.querySelectorAll('a')).toHaveLength(1);
  });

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
    // Its title first, as the email's subject and the issue's title, and where their note goes.
    await expect.element(title()).toHaveTextContent('fillfree problem E104');
    const soon = goes().getByText('What you add shows here as you type.', { exact: true });
    await expect.element(soon).toBeVisible();
    expect(email().element().getAttribute('href')).toBe(emailLink(report));
    expect(issue().element().getAttribute('href')).toBe(issueLink(report));
    expect(issue().element().getAttribute('target')).toBe('_blank');

    await userEvent.fill(box(), 'It stopped on the second page.\nTwice.');
    const noted = { ...report, note: 'It stopped on the second page.\nTwice.' };
    await expect.element(soon).not.toBeInTheDocument();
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
    await expect.element(title()).toHaveTextContent('fillfree problem');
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

  it('sets the report beside the note from 1280px, from the note’s top to the caption’s foot', async () => {
    await page.viewport(1280, 900);
    try {
      show('#/report?code=E104&site=Greenhouse&step=form', 'Chrome 150 on macOS');
      const at = (found: { element: () => Element }) => found.element().getBoundingClientRect();
      const note = page.getByText('Anything to add? (optional)', { exact: true });
      const caption = page.getByText(/^Email opens your own email app/u);
      await expect.element(goes()).toBeVisible();
      const sheet = title().element().parentElement;
      const sheetBox = sheet?.getBoundingClientRect();
      // Beside the note, past the rule and its room each side.
      expect(at(goes()).left).toBeGreaterThanOrEqual(at(box()).right + 32);
      expect(sheetBox?.left).toBeGreaterThanOrEqual(at(goes()).left + 32);
      expect(at(goes()).top).toBeCloseTo(at(note).top, 0);
      expect(sheetBox?.bottom).toBeCloseTo(at(caption).bottom, 0);
      expect(sheet && getComputedStyle(sheet).backgroundColor).toBe('rgb(244, 245, 250)');

      // At most a line of reading wide, on a wide window.
      await page.viewport(1920, 900);
      await expect.poll(() => at(goes()).width).toBeGreaterThan(900);
      const wide = title().element().parentElement?.getBoundingClientRect().width ?? 0;
      expect(wide).toBeGreaterThan(0);
      expect(wide).toBeLessThan(at(goes()).width - 200);

      // One column under it: write, see, send down the page.
      await page.viewport(1279, 900);
      await expect.poll(() => at(goes()).top).toBeGreaterThan(at(box()).bottom);
      expect(at(email()).top).toBeGreaterThan(at(goes()).bottom);
    } finally {
      await page.viewport(414, 896);
    }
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
