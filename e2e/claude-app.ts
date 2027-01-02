import type { Download, Page } from '@playwright/test';
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** One thing a session is asked, and what it writes: words, or a value where a shape is asked for. */
type Writes = (request: string) => string | object | Promise<string>;

/** What a session writes where a test doesn't say: a line about itself, or a resume with no gaps. */
const WRITES: Writes = (request) =>
  request.includes('JSON Schema') ? { fills: [] } : 'I plan ferry timetables that hold in a storm.';

/**
 * A stand-in for Claude's desktop app that does with the file what the app does: unpacks it, runs
 * the real helper program in it, and can have a session in the folder that made. The session is a
 * script, so nothing reaches Claude. Its home is a folder of its own.
 */
export class ClaudeApp {
  private readonly home = mkdtempSync(join(tmpdir(), 'fillfree-claude-'));
  private installed: string | undefined;
  private program: ChildProcess | undefined;
  private session: AbortController | undefined;
  /** What its sessions have been asked. */
  readonly asked: string[] = [];

  /** Installs the file as the person's press on "Install" would, and runs it. */
  async install(file: Download): Promise<void> {
    this.installed = mkdtempSync(join(this.home, 'installed-'));
    execFileSync('unzip', ['-q', await file.path(), '-d', this.installed]);
    this.open();
  }

  /** The app is open: what's installed in it runs. */
  open(): void {
    if (this.installed === undefined) throw new Error('Nothing is installed.');
    this.program = spawn(process.execPath, [join(this.installed, 'main.mjs')], {
      env: { ...process.env, HOME: this.home, USERPROFILE: this.home },
      stdio: ['pipe', 'pipe', 'inherit'],
    });
  }

  /** Where its sessions are opened. */
  get folder(): string {
    return join(this.home, '.fillfree', 'fillfree');
  }

  /** The person has sent the message: a session waits at the door and writes what it's asked. */
  start(writes: Writes = WRITES): void {
    this.stop();
    const { signal } = (this.session = new AbortController());
    const { url, headers } = (
      JSON.parse(readFileSync(join(this.folder, '.mcp.json'), 'utf8')) as {
        mcpServers: { fillfree: { url: string; headers: Record<string, string> } };
      }
    ).mcpServers.fillfree;
    const call = async (name: string, given: object): Promise<string> => {
      const response = await fetch(url, {
        ...{ method: 'POST', signal, headers },
        body: JSON.stringify({
          ...{ jsonrpc: '2.0', id: 1, method: 'tools/call' },
          params: { name, arguments: given },
        }),
      });
      const text = await response.text();
      const { result } = JSON.parse(/^data: (.*)$/m.exec(text)?.[1] ?? text) as {
        result: { content: [{ text: string }] };
      };
      return result.content[0].text;
    };
    void (async () => {
      let words = await call('next_request', {});
      while (!signal.aborted) {
        const id = /^Request (\S+)\./m.exec(words)?.[1];
        if (id === undefined) {
          words = await call('next_request', {});
          continue;
        }
        this.asked.push(words);
        const answer = await writes(words);
        const given = typeof answer === 'string' ? { text: answer } : { value: answer };
        words = await call('save_answer', { id, ...given });
      }
    })().catch(() => undefined);
  }

  /** The person has stopped the session, with the app still open. */
  stop(): void {
    this.session?.abort();
  }

  /** The person has quit the app, and what it ran is gone with it. */
  async quit(): Promise<void> {
    this.stop();
    const { program } = this;
    this.program = undefined;
    if (program?.exitCode !== null) return;
    await new Promise((done) => {
      program.on('close', done);
      program.stdin?.end();
    });
  }

  async close(): Promise<void> {
    await this.quit();
    rmSync(this.home, { recursive: true, force: true });
  }
}

/** Presses for the file and hands it to the app, as somebody opening it would. */
export async function addToClaude(page: Page, app: ClaudeApp): Promise<void> {
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download it', exact: true }).click();
  await app.install(await file);
}
