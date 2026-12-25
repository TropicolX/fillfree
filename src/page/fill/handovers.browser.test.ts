import { afterEach, describe, expect, it } from 'vitest';
import { blockerOf, sentOf } from './handovers';

/*
 * What a page puts in the way that only the person gets past, and whether an application went,
 * read on a real page as fillfree's script there reads them for the auto-apply agent. Each
 * check's frame is given `srcdoc`, so its address is read and nothing is loaded.
 */

afterEach(() => {
  document.body.replaceChildren();
  document.title = '';
});

const page = (html: string) => {
  document.body.innerHTML = html;
};

/** A frame from a check's host, drawn at a size, in a box styled as given. */
const frame = (address: string, box = '') =>
  `<div style="${box}"><iframe srcdoc="" src="${address}" width="300" height="150"></iframe></div>`;

const RECAPTCHA = 'https://www.google.com/recaptcha/enterprise/bframe?hl=en';
const BADGE = 'https://www.google.com/recaptcha/enterprise/anchor?ar=1&size=invisible';
const HCAPTCHA = 'https://newassets.hcaptcha.com/captcha/v1/0a1b2c3/static/hcaptcha.html';
const TURNSTILE = 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b/turnstile';
const PARKED = 'visibility: hidden; position: absolute; top: -10000px';

describe('what a page puts in the way', () => {
  it('is a bot check where a check’s challenge is drawn for the person to answer', () => {
    for (const address of [RECAPTCHA, HCAPTCHA, TURNSTILE]) {
      page(`<form><input aria-label="Name"></form>${frame(address)}`);
      expect(blockerOf(document)).toBe('bot-check');
    }
  });

  it('isn’t one where a check only waits on the page, as on real forms', () => {
    // reCAPTCHA's invisible badge, its challenge parked off the page, hCaptcha's frame not
    // drawn, and a frame of a check's host too small to ask anything.
    page(`
      <form><input aria-label="Name"><button>Submit application</button></form>
      ${frame(BADGE)}
      ${frame(RECAPTCHA, PARKED)}
      ${frame(HCAPTCHA, 'display: none')}
      <iframe srcdoc="" src="${TURNSTILE}" width="1" height="1"></iframe>
      <iframe srcdoc="" src="https://player.example/embed/1" width="300" height="150"></iframe>`);

    expect(blockerOf(document)).toBeUndefined();
  });

  it('isn’t one once the person has passed it: a box ticked stays drawn, with its answer beside it', () => {
    const widget = (address: string, answer: string, value: string) =>
      `<div class="check"><div>${frame(address)}</div>
        <textarea name="${answer}" style="display: none">${value}</textarea></div>`;
    const ANCHOR = 'https://www.google.com/recaptcha/api2/anchor?ar=1&size=normal';
    const TICK =
      'https://newassets.hcaptcha.com/captcha/v1/0a1b2c3/static/hcaptcha.html#frame=checkbox';

    for (const [address, answer] of [
      [ANCHOR, 'g-recaptcha-response'],
      [TICK, 'h-captcha-response'],
      [TURNSTILE, 'cf-turnstile-response'],
    ] as const) {
      page(widget(address, answer, ''));
      expect(blockerOf(document)).toBe('bot-check');
      page(widget(address, answer, '03AFcWeA-passed'));
      expect(blockerOf(document)).toBeUndefined();
    }
  });

  it('is a bot check on a challenge page in place of the site’s', () => {
    page(`<h1>Verify you are human</h1><form id="challenge-form"></form>`);
    expect(blockerOf(document)).toBe('bot-check');

    page(`<p>Checking your browser</p>`);
    document.title = 'Just a moment...';
    expect(blockerOf(document)).toBe('bot-check');
  });

  it('is an account where the page asks for a password, and not where one is hidden', () => {
    page(`<h1>Create account</h1><label>Email<input type="email"></label>
      <label>Password<input type="password"></label>`);
    expect(blockerOf(document)).toBe('account');

    page(`<form><input aria-label="Name"><input type="password" hidden></form>`);
    expect(blockerOf(document)).toBeUndefined();
  });

  it('is an email to verify where the page says so or asks for the code, and not where the code’s field is hidden or a question asks the email twice', () => {
    page(`<h2>Check your email</h2><p>Open the link to go on.</p>`);
    expect(blockerOf(document)).toBe('verify-email');

    page(`<label>Code<input autocomplete="one-time-code"></label>`);
    expect(blockerOf(document)).toBe('verify-email');

    page(`<label>Code<input autocomplete="section-signup One-Time-Code"></label>`);
    expect(blockerOf(document)).toBe('verify-email');

    page(`<form><input aria-label="Name"><input autocomplete="one-time-code" hidden></form>`);
    expect(blockerOf(document)).toBeUndefined();

    page(`<form><label>Email<input type="email"></label>
      <label>Confirm your email<input type="email"></label></form>`);
    expect(blockerOf(document)).toBeUndefined();
  });

  it('reads inside an open shadow root too', () => {
    page(`<div id="host"></div>`);
    const root = document.getElementById('host')?.attachShadow({ mode: 'open' });
    if (root) root.innerHTML = `<label>Password<input type="password"></label>`;

    expect(blockerOf(document)).toBe('account');
  });
});

describe('whether the application went', () => {
  it('went where the page says so in a heading or an announcement', () => {
    page(`<h1>Thank you for applying!</h1>`);
    expect(sentOf(document)).toBe('sent');

    page(`<div role="status">Your application has been submitted.</div>`);
    expect(sentOf(document)).toBe('sent');

    page(`<h2>We've received your application</h2>`);
    expect(sentOf(document)).toBe('sent');
  });

  it('went where a sentence says so under a heading in the employer’s own words, the form gone', () => {
    // As a board's own page is built, with a heading that only thanks them for their interest.
    page(`<main><h1>Thank you for your interest in Northwind Freight!</h1>
      <p>Your application has been received. <span>If we see a match, we’ll be in touch.</span></p>
      <a href="#jobs">View more jobs</a></main>
      <footer><form><input type="email" aria-label="Email"><button>Send me news</button></form></footer>`);
    expect(sentOf(document)).toBe('sent');

    page(
      `<h2>Success</h2><div>Your application was successfully submitted. Goodbye for now.</div>`,
    );
    expect(sentOf(document)).toBe('sent');

    page(`<h1>Thanks for applying, we’ll write if there’s a match</h1>`);
    expect(sentOf(document)).toBe('sent');

    page(`<h1>All done</h1><p>We’ve received your application</p>`);
    expect(sentOf(document)).toBe('sent');

    page(`<h1>All done</h1><p>Thank you for submitting your application to Northwind.</p>`);
    expect(sentOf(document)).toBe('sent');
  });

  it('went where the board has moved to the page it thanks them on, whatever that page says', () => {
    page(`<h1>Bedankt voor je interesse in Northwind!</h1><form><input aria-label="Email"></form>`);
    const job = 'https://job-boards.greenhouse.io/northwindfreight/jobs/4417702';

    expect(sentOf(document, `${job}/confirmation`)).toBe('sent');
    expect(sentOf(document, job)).toBe('unknown');
  });

  it('didn’t where the form is back with a question marked wrong or an alert', () => {
    page(`<form><input aria-label="Email" aria-invalid="true"><button>Submit</button></form>`);
    expect(sentOf(document)).toBe('not-sent');

    page(`<form><div role="alert">Please answer the required questions.</div></form>`);
    expect(sentOf(document)).toBe('not-sent');
  });

  it('can’t be told where nothing says, nor from a form’s own words, a posting’s thanks or an empty alert', () => {
    page(`<form><input aria-label="Email"><button>Submit</button></form><div role="alert"></div>`);
    expect(sentOf(document)).toBe('unknown');

    // A last step whose one control is Submit, in a footer or a header of the form's own.
    for (const row of ['footer', 'header']) {
      page(`<p>Thank you for applying to Northwind. Check your answers before you send them.</p>
        <form><${row}><button>Submit application</button></${row}></form>`);
      expect(sentOf(document), row).toBe('unknown');
    }

    // A form's own paragraph can say it; only a heading or an announcement counts.
    page(`<form><p>Once your application has been submitted, we'll be in touch.</p>
      <input aria-label="Email"></form><h1 hidden>Application submitted</h1>`);
    expect(sentOf(document)).toBe('unknown');

    page(`<h1>Thank you for your interest in Northwind</h1><p>Apply below.</p>`);
    expect(sentOf(document)).toBe('unknown');

    // A sentence counts only with nothing left to fill in or send, and only of what's done.
    page(`<p>Your application has been received.</p><input aria-label="Phone">`);
    expect(sentOf(document)).toBe('unknown');

    page(`<p>Thank you for applying. Check your answers.</p><button>Submit application</button>`);
    expect(sentOf(document)).toBe('unknown');

    page(`<h1>How we hire</h1><p>Once your application has been received, we’ll be in touch.</p>
      <p>As soon as we’ve received your application, a person reads it.</p>`);
    expect(sentOf(document)).toBe('unknown');

    // Nor a heading about what's to come, over the form it's still to be sent from.
    for (const heading of [
      'What happens once your application is submitted?',
      'After we’ve received your application',
    ]) {
      page(`<h3>${heading}</h3><form><input aria-label="Email"><button>Submit</button></form>`);
      expect(sentOf(document), heading).toBe('unknown');
    }

    page(`<h1>One moment</h1><p hidden>Your application has been received.</p>`);
    expect(sentOf(document)).toBe('unknown');
  });
});
