/** What a redacted secret is replaced with. */
export const REDACTED = '[redacted]';

/**
 * Secret shapes that may appear in errors, URLs or provider replies. Patterns catch keys fillfree has
 * never seen; `registerSecret` catches the exact values the user saved.
 */
const PATTERNS: readonly [RegExp, string][] = [
  // Anthropic, OpenAI and OpenRouter keys (sk-ant-…, sk-proj-…, sk-or-v1-…, sk-…).
  [/\bsk-[A-Za-z0-9_-]{16,}/g, REDACTED],
  // Google API keys.
  [/\bAIza[0-9A-Za-z_-]{20,}/g, REDACTED],
  // Authorization headers.
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, `$1 ${REDACTED}`],
  // JSON Web Tokens, such as OAuth access and ID tokens.
  [/\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}/g, REDACTED],
  // Secrets passed in URLs or forms.
  [
    /\b(api[_-]?key|key|token|access_token|refresh_token|id_token|code|code_verifier|client_secret)=([^&\s"']+)/gi,
    `$1=${REDACTED}`,
  ],
];

const known = new Set<string>();

/** Makes `value` (a saved key or token) disappear from everything redacted from now on. */
export function registerSecret(value: string): void {
  if (value.length >= 8) known.add(value);
}

export function forgetSecret(value: string): void {
  known.delete(value);
}

export function redactText(text: string): string {
  let out = text;
  // Longest first: replacing a shorter value inside a longer one would leave the longer one's tail.
  for (const secret of [...known].sort((a, b) => b.length - a.length)) {
    out = out.split(secret).join(REDACTED);
  }
  for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement);
  return out;
}

/**
 * A copy of `value` with every secret replaced, safe to log. Walks arrays and plain objects, and
 * turns errors into their name, message and stack.
 */
export function redact(value: unknown, seen = new WeakSet()): unknown {
  if (typeof value === 'string') return redactText(value);
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactText(value.message),
      ...(value.stack !== undefined && { stack: redactText(value.stack) }),
    };
  }
  if (Array.isArray(value)) return value.map((item) => redact(item, seen));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redact(item, seen)]));
}
