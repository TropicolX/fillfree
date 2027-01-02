/**
 * What the helper answers to a stranger's question, to show it has a key without saying it: whoever
 * asks has the key too, and works out the same. Another program can have the helper's place, so this
 * comes first, and the key itself and the person's words only after.
 *
 * The port is in it, so a program at one place can't pass the question on to the helper at another
 * and give its answer as its own. Both sides use this, in Node and in the browser.
 */
export async function proofOf(key: string, port: number, question: string): Promise<string> {
  const bytes = (words: string) => new TextEncoder().encode(words);
  const signing = { name: 'HMAC', hash: 'SHA-256' };
  const secret = await crypto.subtle.importKey('raw', bytes(key), signing, false, ['sign']);
  const signed = await crypto.subtle.sign('HMAC', secret, bytes(`${String(port)} ${question}`));
  return Array.from(new Uint8Array(signed), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
