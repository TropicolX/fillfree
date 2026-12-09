import { afterEach, describe, expect, it } from 'vitest';
import { logger, setLogSink, type LogLevel } from './logger';
import { REDACTED } from './redact';

let restore: (() => void) | undefined;
afterEach(() => restore?.());

describe('logger', () => {
  it('redacts the message and every detail before they reach the sink', () => {
    const lines: [LogLevel, string, unknown[]][] = [];
    restore = setLogSink((level, message, details) => lines.push([level, message, details]));
    const key = 'sk-test-not-a-real-key-000000009';
    logger.error(
      `Gemini rejected ${key}`,
      { url: `https://example.com/?key=${key}` },
      new Error(key),
    );
    expect(JSON.stringify(lines)).not.toContain(key);
    expect(lines[0]?.[0]).toBe('error');
    expect(lines[0]?.[1]).toBe(`Gemini rejected ${REDACTED}`);
  });
});
