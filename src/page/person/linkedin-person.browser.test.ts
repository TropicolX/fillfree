import { afterEach, describe, expect, it } from 'vitest';
import { linkedInPersonOn, personOn } from './linkedin-person';

/*
 * Someone's page on LinkedIn in the shape LinkedIn served a profile page in December 2026: no
 * `h1`, the name in the main part's first `h2`, a verification badge as a link beside it, the
 * headline the next line, then where they work now and their school, then the place and "Contact
 * info". The people, employers and schools are made up.
 */

afterEach(() => {
  document.body.replaceChildren();
  document.title = '';
});

/** A top card as LinkedIn sets one out, with the parts a test leaves out or changes. */
function card({
  name = 'Ama Mensah',
  badge = true,
  headline = '<p>Head of Talent | Harbourline Ferries</p>',
  work = `<p><a href="https://www.linkedin.com/in/ama-mensah/#">Harbourline Ferries + 1 more</a>
    <span></span> · University of Cape Coast</p>`,
}: { name?: string; badge?: boolean; headline?: string; work?: string } = {}) {
  return `
    <div>
      <div>
        <div data-display-contents><div componentkey="name"><h2>${name}</h2></div></div>
        ${
          badge
            ? `<div data-display-contents><div><a href="https://www.linkedin.com/trust/verification/">
                <div><svg></svg><p>Verified on LinkedIn</p></div></a></div></div>`
            : ''
        }
      </div>
      ${headline}
      ${work}
      <div>
        <p>Accra</p><p>·</p>
        <p><a href="https://www.linkedin.com/in/ama-mensah/overlay/contact-info/">Contact info</a></p>
      </div>
    </div>`;
}

function page({ title = '(3) Ama Mensah | LinkedIn', top = card() } = {}) {
  document.title = title;
  document.body.innerHTML = `
    <header><nav><a href="https://www.linkedin.com/feed/">Home</a><h2>Kofi Asante</h2></nav></header>
    <main>
      <section>
        ${top}
        <div><h2>About</h2><p>I hire deck officers and engineers for our ferries.</p></div>
      </section>
    </main>`;
}

describe('someone’s page on LinkedIn', () => {
  it('reads their name and headline from the top card, past the badge beside the name', () => {
    page();
    expect(linkedInPersonOn(document)).toEqual({
      name: 'Ama Mensah',
      headline: 'Head of Talent | Harbourline Ferries',
      company: 'Harbourline Ferries',
    });
  });

  it('reads a headline with no badge beside the name', () => {
    page({ top: card({ badge: false }) });
    expect(linkedInPersonOn(document)?.headline).toBe('Head of Talent | Harbourline Ferries');
  });

  it('reads the name alone where the card has no headline', () => {
    page({ top: card({ headline: '' }) });
    expect(linkedInPersonOn(document)).toEqual({
      name: 'Ama Mensah',
      company: 'Harbourline Ferries',
    });
  });

  it('takes the name as the tab’s title gives it, with no count before it', () => {
    page({ title: 'Ama Mensah | LinkedIn' });
    expect(linkedInPersonOn(document)?.name).toBe('Ama Mensah');
  });

  it('finds the card by the name the title gives, past a heading before it', () => {
    page({ top: `<div><h2>Open to work</h2></div>${card()}` });
    expect(linkedInPersonOn(document)).toEqual({
      name: 'Ama Mensah',
      headline: 'Head of Talent | Harbourline Ferries',
      company: 'Harbourline Ferries',
    });
  });

  it('takes the main part’s first heading where the title names no one', () => {
    page({ title: 'LinkedIn' });
    expect(linkedInPersonOn(document)).toEqual({
      name: 'Ama Mensah',
      headline: 'Head of Talent | Harbourline Ferries',
      company: 'Harbourline Ferries',
    });
  });

  it('cuts a headline at 200 characters, as a contact’s role keeps', () => {
    const long = 'Talent '.repeat(40).trim();
    page({ top: card({ headline: `<p>${long}</p>` }) });
    expect(linkedInPersonOn(document)?.headline).toBe(long.slice(0, 200).trim());
  });

  it('reads where they work now without the count of more places', () => {
    page({
      top: card({
        work: `<p><a href="https://www.linkedin.com/in/ama-mensah/#">Island Lines +2 more</a></p>`,
      }),
    });
    expect(linkedInPersonOn(document)?.company).toBe('Island Lines');
  });

  it('reads a company named alone, where they work in one place', () => {
    page({
      top: card({
        work: `<p><a href="https://www.linkedin.com/in/ama-mensah/#">Island Lines</a> · Harbourtown
          Maritime College</p>`,
      }),
    });
    expect(linkedInPersonOn(document)?.company).toBe('Island Lines');
  });

  it('reads no company from a line whose link isn’t to their experience', () => {
    page({
      top: card({
        work: `<p><a href="https://www.linkedin.com/school/harbourtown/">Harbourtown Maritime
          College</a></p>`,
      }),
    });
    expect(linkedInPersonOn(document)).toEqual({
      name: 'Ama Mensah',
      headline: 'Head of Talent | Harbourline Ferries',
    });
  });

  it('reads no one on a page with no name to read', () => {
    page({ title: 'Feed | LinkedIn', top: '' });
    document.querySelector('main')?.replaceChildren();
    expect(linkedInPersonOn(document)).toBeUndefined();
  });
});

describe('the person on the page beside the panel', () => {
  it('gives their page’s own address with who it is of', () => {
    page();
    const at = 'https://www.linkedin.com/in/ama-mensah/overlay/contact-info/';
    const { address, person } = personOn(document, at);
    expect(address).toBe('https://www.linkedin.com/in/ama-mensah/');
    expect(person?.name).toBe('Ama Mensah');
  });
});
