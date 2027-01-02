# The helper program

A small program that passes questions from fillfree, in your browser, to a Claude session on the same computer, and the answers back. Claude’s desktop app runs it as one of its extensions, with the Node it has of its own. It uses nothing but Node’s own modules.

fillfree doesn’t use it yet.

## What it does

- It opens a door on `127.0.0.1`, this computer’s own address, which nothing outside it can reach.
- It writes a folder, `.fillfree` in your home folder, for Claude to be opened in. A session there can use two tools: one waits for the next question, the other saves its answer.
- It keeps a question until it’s answered, stopped, or has failed twice.

## Who’s let in

- fillfree, from its own address in your browser and with a key made for it. A web page, another extension and anything without the key get nothing.
- Claude’s sessions in that folder, with a key of their own.

Another program on the computer can have the door’s place, so the door shows it knows the key before it’s told a key or a question.

A session in the folder can’t read or write files, run commands or open websites: `folder.ts` has the rules, and `program.test.ts` tries them.

## What it keeps

Who may ask, with which key, and the folder’s own files. No question and no answer is ever written to a file or a log.

## The files

| File | What’s in it |
| --- | --- |
| `hub.ts` | The questions: their order, tries and answers, and how Claude stands |
| `door.ts` | The door: who’s let in, and what fillfree can ask |
| `proof.ts` | How it shows that |
| `session.ts` | What a Claude session is told, over MCP |
| `folder.ts` | The folder Claude is opened in, and its rules |
| `kept.ts` | Who may ask, as kept on disk |
| `app.ts` | What Claude’s app is told: that the program has no tools for other chats |
| `shape.ts` | Whether an answer fits the shape asked for |

## In a build

`wxt.config.ts` ships the program in the extension as one file, `helper.json`, which nothing there runs. `src/ai/desktop/` makes the file a person adds to Claude from it, with a key for their browser. A release leaves it out, unless it’s built with `WXT_HELPER=true`.

## Testing it

`pnpm exec vitest run --project "node*" helper` runs its tests, which start the real program in a folder of their own. GitHub runs them on Windows too.
