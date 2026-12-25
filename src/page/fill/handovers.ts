import { thanksAt } from '../../boards/posting';
import { isControl } from '../snapshot/controls';
import { rendered } from '../snapshot/rendered';
import { sendingPress } from './actions';

/*
 * What a page puts in the way that only the person gets past, and whether an application went
 * once its submit was pressed, read by fillfree's script on the page for the auto-apply agent
 * (SPEC 2.4 and 3). Nothing here touches the page: it's only read.
 */

/** What a page can put in the way that only the person gets past (SPEC 2.4, 4.9). */
export type Blocker = 'bot-check' | 'account' | 'verify-email';

/** Whether the application went, as the page shows it after its submit was pressed. */
export type Sent = 'sent' | 'not-sent' | 'unknown';

/** Where a bot check's challenge is drawn from, in a frame of its own. */
const CHECK_FRAMES = [
  /^https:\/\/(www\.)?(google\.com|recaptcha\.net)\/recaptcha\//,
  /^https:\/\/([a-z0-9-]+\.)?hcaptcha\.com\//,
  /^https:\/\/challenges\.cloudflare\.com\//,
];
/** The least a check's frame is drawn, each way, when a person has something to do in it. */
const DRAWN = 40;

/** Words a heading or an announcement says only once the application went. */
const WENT =
  /\b(thanks? (you )?for (applying|(submitting )?your application)|application (has been |was |is )?(successfully )?(submitted|received|sent)|we('ve| have)? (successfully )?received your application)\b/i;
/** The same, as a sentence of its own says it: whose application, and that it went. */
const WENT_IN_FULL =
  /\b(thanks? (you )?for (applying|(submitting )?your application)|your application (has been|was|is) (successfully )?(submitted|received|sent)|we('ve| have)? (successfully )?received your application)\b/i;
/** Words that, before it, make it about what's still to come: "Once your application has been…". */
const TO_COME = /\b(once|when|whenever|after|if|until|till|unless|before|as soon as)\b/i;
/** Round what a page is about: a sign-up in a site's footer asks nothing of the application. */
const ROUND = 'nav, [role="navigation"], [role="banner"], [role="contentinfo"]';
/** What a header or a footer in it is part of, not the site's own: a form's row of buttons, say. */
const PART = 'main, article, aside, section, form, dialog, [role="dialog"]';
/** Words a page asks with when an email must be verified first. */
const VERIFY =
  /\b((verify|confirm) your email|check your (email|inbox)|we('ve)? sent (you )?(a|an|the) (code|link|email))\b/i;
/** Where a page says what happened: its headings, and what it announces. */
const SAYS = 'h1, h2, h3, [role="heading"], [role="alert"], [role="status"], [aria-live]';

/** Whether a person sees the element: drawn, and on the page, not moved off it. */
function seen(element: Element): boolean {
  if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  const box = element.getBoundingClientRect();
  const view = element.ownerDocument.defaultView;
  const left = box.right + (view?.scrollX ?? 0);
  const top = box.bottom + (view?.scrollY ?? 0);
  return box.width > 0 && box.height > 0 && left > 0 && top > 0;
}

/**
 * Where a check writes its answer once it's passed, beside its frame in the check's own box:
 * reCAPTCHA's, hCaptcha's and Turnstile's.
 */
const ANSWERS =
  '[name="g-recaptcha-response"], [name="h-captcha-response"], [name="cf-turnstile-response"]';
/** How far up from its frame a check's box is, holding its answer field. */
const CHECK_BOX_UP = 3;

/**
 * Whether the check this frame draws has been passed: its box holds its answer. A box ticked, or
 * a Turnstile widget that passed by itself, stays drawn, and only its answer says it's done.
 * A challenge drawn over the page has no answer beside it, so it's never passed.
 */
function passed(frame: Element): boolean {
  let box = frame.parentElement;
  for (let up = 0; up < CHECK_BOX_UP && box !== null; up += 1, box = box.parentElement) {
    const answers = [...box.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(ANSWERS)];
    if (answers.length > 0) return answers.some((answer) => answer.value !== '');
  }
  return false;
}

/** Everything on the page, open shadow roots included, in the order a person sees it. */
const all = (page: Document) => [...rendered(page.documentElement)];

/** A challenge a person has to answer: a check's frame drawn on the page, or a challenge page. */
function botCheck(page: Document): boolean {
  // Cloudflare's page in place of the site's, as Workday can answer.
  if (page.getElementById('challenge-form') !== null || page.title === 'Just a moment...')
    return true;
  return all(page).some((frame) => {
    if (!(frame instanceof HTMLIFrameElement)) return false;
    const from = frame.src;
    // reCAPTCHA's invisible badge is on every page that has one, and asks the person nothing.
    if (!CHECK_FRAMES.some((check) => check.test(from)) || from.includes('size=invisible')) {
      return false;
    }
    const box = frame.getBoundingClientRect();
    return seen(frame) && box.width >= DRAWN && box.height >= DRAWN && !passed(frame);
  });
}

/** The page's headings and what it announces, as a person sees them. */
const said = (page: Document) =>
  all(page)
    .filter((element) => element.matches(SAYS) && seen(element))
    .map((element) => element.textContent.replace(/\s+/g, ' ').trim());

/**
 * Whether a field asks for a code sent to the person, by its `autocomplete` tokens. They're read
 * from the attribute: Firefox's `autocomplete` property can be empty (it is for every token but
 * `off` and `webauthn` in the Firefox tests run in), and a section's name can come first.
 */
const asksCode = (input: HTMLInputElement) =>
  (input.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/).includes('one-time-code');

/**
 * What the page puts in the way that only the person gets past, if anything: a bot check to
 * answer, an account to make or sign in to (a password to type), or an email to verify.
 */
export function blockerOf(page: Document): Blocker | undefined {
  if (botCheck(page)) return 'bot-check';
  const inputs = all(page).filter((element) => element instanceof HTMLInputElement);
  if (inputs.some((input) => input.type === 'password' && seen(input))) return 'account';
  const code = inputs.some((input) => asksCode(input) && seen(input));
  if (code || said(page).some((words) => VERIFY.test(words))) return 'verify-email';
  return undefined;
}

/**
 * Whether a sentence of these words says the application went, as `went` reads it: of what's done,
 * not of what's to come ("What happens once your application is submitted?"). Words after it
 * change nothing: "Thanks for applying, we'll write if there's a match".
 */
const saysIt = (went: RegExp, words: string): boolean =>
  words
    .replaceAll('’', "'")
    .split(/\n+|(?<=[.!?])\s+/)
    .some((sentence) => {
      const found = went.exec(sentence);
      return found !== null && !TO_COME.test(sentence.slice(0, found.index));
    });

/** Whether these words, as a heading or an announcement has them, say the application went. */
export const saysWent = (words: string) => saysIt(WENT, words);

/** Whether an element is round what the page is about, in the site's navigation, header or footer. */
function isRound(element: Element): boolean {
  if (element.closest(ROUND) !== null) return true;
  const end = element.closest('header, footer');
  return end !== null && end.closest(PART) === null;
}

/**
 * Whether a page is the one that thanks the person once the application is in: by its address,
 * where the board moves there (`thanksAt`); else by a sentence anywhere on it that says so, once
 * there's nothing left to fill in or send. The employer writes the words, so they can be under a
 * heading that says only "Thank you for your interest in Northwind!". A form's own words can say
 * it of what's to come, so a page with a form on it is never read this way.
 */
function isThanks(page: Document, address: string): boolean {
  if (thanksAt(address)) return true;
  const asks = all(page).some(
    (element) =>
      (isControl(element) || sendingPress(element)) && !isRound(element) && seen(element),
  );
  if (asks) return false;
  return saysIt(WENT_IN_FULL, page.body.innerText);
}

/**
 * Whether the application went, as the page shows it after its submit was pressed: a heading or an
 * announcement that says so, or the page that thanks the person for it ('sent'); the form back with
 * a question marked wrong or an alert ('not-sent'); or nothing that says ('unknown').
 */
export function sentOf(page: Document, address = page.location.href): Sent {
  if (said(page).some(saysWent) || isThanks(page, address)) return 'sent';
  const back = all(page).some(
    (each) =>
      seen(each) &&
      (each.getAttribute('aria-invalid') === 'true' ||
        (each.getAttribute('role') === 'alert' && each.textContent.trim() !== '')),
  );
  return back ? 'not-sent' : 'unknown';
}
