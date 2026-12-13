/*
 * Gmail's compose window with a note filled in, opened in a new tab for the person to send. Gmail
 * documents no address for it; this is the one in long use, which Gmail turns into its own compose
 * address as it opens: To in `to`, the subject in `su` and the message in `body`, each encoded
 * whole, so a "+" or an "&" in them stays as written and each line break is kept ("%0A").
 */

const COMPOSE = 'https://mail.google.com/mail/?view=cm&fs=1';

/** Gmail's compose window to `to`, with `subject` and `message` filled in. */
export const gmailCompose = (to: string, subject: string, message: string): string =>
  `${COMPOSE}&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}` +
  `&body=${encodeURIComponent(message)}`;
