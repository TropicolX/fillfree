/** One server-sent event. */
export interface SseEvent {
  /** The `event:` field, or "message" when there is none. */
  event: string;
  data: string;
  id?: string;
}

/**
 * Reads a server-sent event stream as the HTML spec defines it
 * (https://html.spec.whatwg.org/multipage/server-sent-events.html#event-stream-interpretation),
 * however its bytes are split across chunks: lines end in CRLF, LF or CR; `data:` lines join with
 * newlines; lines starting with ":" are comments; an event ends at a blank line, and one left
 * unfinished when the stream ends is dropped.
 */
export async function* parseSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  // Streaming mode keeps a multi-byte character whole when a chunk ends inside it.
  const decoder = new TextDecoder();
  let buffer = '';
  let data: string[] = [];
  let event = '';
  let id: string | undefined;

  function* lineEnded(line: string): Generator<SseEvent> {
    if (line === '') {
      if (data.length > 0) yield { event: event || 'message', data: data.join('\n'), id };
      data = [];
      event = '';
      return;
    }
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    const raw = colon === -1 ? '' : line.slice(colon + 1);
    const value = raw.startsWith(' ') ? raw.slice(1) : raw;
    if (field === 'data') data.push(value);
    else if (field === 'event') event = value;
    else if (field === 'id' && !value.includes('\0')) id = value;
  }

  let ended = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        ended = true;
        // The end: every line left is complete, a CR held back included; an unfinished last line
        // is dropped.
        const lines = (buffer + decoder.decode()).split(/\r\n|\r|\n/);
        lines.pop();
        for (const line of lines) yield* lineEnded(line);
        return;
      }
      buffer += decoder.decode(value, { stream: true });
      // A CR at the very end may be the first half of a CRLF split across chunks; wait for more.
      const lines = buffer.split(/\r\n|\r(?!$)|\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) yield* lineEnded(line);
    }
  } finally {
    // A reader that stops early (an end marker, an error, the user's stop) leaves the rest unread.
    // Cancelling the body ends the request, so the model stops writing an answer nobody reads.
    if (ended) reader.releaseLock();
    else void reader.cancel().catch(() => undefined);
  }
}
