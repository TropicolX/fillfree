# fillfree's totals Worker

The one server fillfree has, the [job board's files](#the-job-boards-files) aside: a Cloudflare Worker that takes an install's anonymous report, adds it to the day's totals in a D1 database, and serves the running totals for anyone to read. It keeps nothing else. No report and no IP address is stored, it reads no request header but the body's type, and it logs nothing.

## A report

`POST /report` with a JSON body:

```json
{
  "version": "0.1.0",
  "browser": "chrome",
  "os": "mac",
  "counts": { "fills started: Greenhouse": 2, "fields filled: Greenhouse": 30, "error E301": 1 }
}
```

- `browser` is `chrome`, `edge` or `firefox`. `os` is one of the families `runtime.getPlatformInfo()` gives.
- `counts` names come from a closed list in `src/names.ts`. A name not on it is dropped and the rest are kept.
- Each name has a cap on what one report can add. A report past a cap, with a field missing or extra, or with a count that isn't a whole number, is refused with a 400 and adds nothing.
- An accepted report adds its counts to the day's totals, in UTC, with one each under `reports`, `version: <version>`, `browser: <browser>` and `os: <os>`. It's answered with a 204. A version that isn't in the list of releases in `src/names.ts` is counted as `version: other`, so every name stays from a fixed set.

## The totals

`GET /totals.json` answers with the running totals, for anyone to read:

```json
{
  "as": "reported by installs",
  "total": { "reports": 4, "fills started: Lever": 10 },
  "days": { "2026-12-13": { "reports": 1, "fills started: Lever": 3 } }
}
```

`total` is everything added since the first report. `days` has each of the last 30 days, in UTC, that had a report. The answer is kept in the edge's cache for five minutes, keyed by the address without its query, so reading the totals rarely reaches the database. `HEAD` gives the headers alone.

## The daily fold

At five past midnight in UTC, a cron trigger folds every day before today into running totals, one row per name (`src/fold.ts`). A day's totals stop changing when it ends, as a report is added to the day it arrives. `total` is then the running totals plus the days not yet folded, usually just today, read in the same transaction as the 30 days. So a read takes the names and the last 30 days' rows, however long the totals have been kept, instead of every row since the first report. The fold reads its own marker, the last day folded, inside the transaction that moves it, so a run that repeats or overlaps adds each day once, and the days a missed run left go in with the next.

Every answer carries `Access-Control-Allow-Origin: *`, as the extension's pages send without a host permission and the totals are for anyone.

## The page

`GET /` serves the same totals as a page: what was counted since the first report, each of the last 30 days, and the counts by site, setup step, error code, browser, system and version. It says the numbers are as installs reported them. The page is drawn whole by the Worker, runs no script, and follows the system's light or dark mode. It uses the extension's design tokens (`src/ui/tokens.css` and `src/ui/base.css`, read as text) and its two typefaces, Bricolage Grotesque and Inter under the SIL Open Font License 1.1, which the Worker serves at `/fonts/display.woff2` and `/fonts/text.woff2`. Like the JSON, the page is kept in the edge's cache for five minutes.

## Checks

The Worker is a package of its own, so the extension's install doesn't carry the Workers runtime. From this folder:

```sh
pnpm install
pnpm typecheck
pnpm test        # in the Workers runtime, over a local D1 database
```

The extension's unit tests check that every name it counts is one `src/names.ts` takes.

To see the page, run the Worker locally over a local database. Wrangler needs Node.js 22.19 or later:

```sh
pnpm exec wrangler d1 migrations apply fillfree-totals --local
pnpm exec wrangler dev --local   # then open http://localhost:8787/
```

The local database and cache are kept in `.wrangler/`, which git ignores.

## Deploying

The Worker runs at `totals.fillfree.app`, a custom domain on the fillfree.app zone, with its `workers.dev` and preview addresses off so every request comes through the zone. Its logs are off. With a Cloudflare API token for the account in `CLOUDFLARE_API_TOKEN`:

```sh
pnpm exec wrangler d1 migrations apply fillfree-totals --remote   # a new migration, before the code that needs it
pnpm exec wrangler deploy
```

The fold's cron trigger is in `wrangler.jsonc`, so `wrangler deploy` sets it. The zone has a rate-limiting rule on `POST /report`, set in Cloudflare rather than here.

## The job board's files

A second Worker, set up in `jobs/wrangler.jsonc`, serves the job board's files at `jobs.fillfree.app`. It has no code, only the files as they were written, so nothing in it could keep or log who asks for one.

`pnpm jobs:files <folder>` writes them in the folder's `files/`, from what `pnpm jobs:collect <folder>` found. To see them served, and to put them up, from this folder:

```sh
pnpm exec wrangler dev --local --config jobs/wrangler.jsonc --assets <folder>/files
pnpm exec wrangler deploy --config jobs/wrangler.jsonc --assets <folder>/files
```

A deploy takes down every file that isn't in the folder, so it has to be the whole of `files/`.

The Jobs workflow does all of this every four hours, and puts main's files up where the repository has two secrets: `CLOUDFLARE_API_TOKEN`, made from Cloudflare's "Edit Cloudflare Workers" template, and `CLOUDFLARE_ACCOUNT_ID`. `pnpm jobs:check <folder>` reads the files as the extension will first, so ones it can't read are never put up.

## The companies' logos

A third Worker, set up in `logos/wrangler.jsonc`, serves the logos of the companies with jobs on the board at `logos.fillfree.app`. It has no code either. It's apart from the jobs' files because a deploy puts up a whole folder, and each has a run of its own.

`pnpm jobs:logos <folder>` looks for the logos, from the `files/` that the job board's run left in that folder, and keeps them in `logos/found/`, with the icons it has learnt are only a site builder's in `logos/stock.json`. `pnpm jobs:logo-packs <folder>` writes them as `logos/files/`, which is put up as the others are, from this folder:

```sh
pnpm exec wrangler deploy --config logos/wrangler.jsonc --assets <folder>/logos/files
```

The Logos workflow does all of this once a day, with the same two secrets.
