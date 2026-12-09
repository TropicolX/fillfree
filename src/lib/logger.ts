import { redact, redactText } from './redact';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type LogSink = (level: LogLevel, message: string, details: unknown[]) => void;

/* eslint-disable no-console -- the logger is the one place allowed to reach the console. */
const consoleSink: LogSink = (level, message, details) => {
  console[level](`[fillfree] ${message}`, ...details);
};
/* eslint-enable no-console */

let sink: LogSink = consoleSink;

/** Routes log lines somewhere else, for tests. Returns a function that restores the console. */
export function setLogSink(next: LogSink): () => void {
  sink = next;
  return () => {
    sink = consoleSink;
  };
}

function write(level: LogLevel, message: string, details: unknown[]): void {
  sink(
    level,
    redactText(message),
    details.map((detail) => redact(detail)),
  );
}

/**
 * The only logger in product code (lint bans `console`). Everything passes through `redact`, so a key
 * or token inside an error, a URL or a provider reply never reaches a log.
 */
export const logger = {
  debug: (message: string, ...details: unknown[]) => {
    write('debug', message, details);
  },
  info: (message: string, ...details: unknown[]) => {
    write('info', message, details);
  },
  warn: (message: string, ...details: unknown[]) => {
    write('warn', message, details);
  },
  error: (message: string, ...details: unknown[]) => {
    write('error', message, details);
  },
};
