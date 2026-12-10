import { commands } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { readDocx } from './docx';
import { ResumeError } from './text';

/** A fixture's bytes, by its path from the repo root (scripts/fixtures/resumes.ts writes them). */
const fixture = async (name: string) =>
  Uint8Array.from(atob(await commands.readFile(`src/resume/fixtures/${name}`, 'base64')), (c) =>
    c.charCodeAt(0),
  );

describe('reading a Word resume', () => {
  it('reads every paragraph in order, text boxes once, table cells and line breaks included, keeping tabs', async () => {
    const lines = await readDocx(await fixture('mei-tanaka.docx'));

    expect(lines.map(({ text }) => text)).toEqual([
      'Mei Tanaka',
      'Contact',
      // The text box, once: not merged into the line around it, nor repeated from its fallback copy.
      'Open to remote work',
      'mei.tanaka@example.com · +81 90 0000 0000 · Osaka, Japan',
      'Experience',
      'Product Designer, Kumo',
      'Osaka\t2021 to now',
      'Led the checkout redesign',
      'Shipped the design system',
      'portfolio.example.com',
      'Education',
      'B.A. Design, Example University',
      '2014 to 2018',
      'Skills',
      'Figma, prototyping, user research',
    ]);
  });

  it('marks headings from their styles, and lines set in bold all through', async () => {
    const lines = await readDocx(await fixture('mei-tanaka.docx'));

    expect(lines.filter(({ heading }) => heading).map(({ text }) => text)).toEqual([
      'Mei Tanaka',
      'Experience',
      'Education',
      'Skills',
    ]);
    // One bold word in a line doesn't make the line bold.
    expect(lines.filter(({ bold }) => bold).map(({ text }) => text)).toEqual([
      'Product Designer, Kumo',
    ]);
  });

  it("says so when a file isn't a Word document", async () => {
    await expect(readDocx(new TextEncoder().encode('%PDF-1.7'))).rejects.toThrow(ResumeError);
    await expect(readDocx(new TextEncoder().encode('%PDF-1.7'))).rejects.toMatchObject({
      message: "fillfree couldn't open that Word file.",
      code: 'E405',
    });
  });
});
