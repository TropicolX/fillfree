/**
 * What this program says to the app that runs it: that it's here, and that it has no tools. Claude's
 * app runs it as one of its extensions, for as long as the app is open, and talks to it in MCP over
 * its input and output. Its work is at the door, so an ordinary chat is given nothing of it.
 */
export function answerApp(
  input: NodeJS.ReadableStream,
  output: { write: (text: string) => unknown },
  leave: () => void,
): void {
  const hear = (line: string) => {
    let message: { id?: unknown; method?: unknown; params?: { protocolVersion?: unknown } };
    try {
      message = JSON.parse(line) as typeof message;
    } catch {
      return;
    }
    const { id, method, params } = message;
    if (id === undefined) return;
    const answers: Readonly<Record<string, object>> = {
      initialize: {
        protocolVersion: params?.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'fillfree', version: '1' },
      },
      ping: {},
      'tools/list': { tools: [] },
    };
    const result = typeof method === 'string' ? answers[method] : undefined;
    const answer =
      result === undefined
        ? { error: { code: -32601, message: `No method ${String(method)}` } }
        : { result };
    output.write(`${JSON.stringify({ jsonrpc: '2.0', id, ...answer })}\n`);
  };
  let rest = '';
  input.setEncoding('utf8');
  input.on('data', (part: string) => {
    const lines = (rest + part).split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) if (line.trim() !== '') hear(line);
  });
  input.on('end', leave);
}
