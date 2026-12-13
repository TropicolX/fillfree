# fillfree's totals Worker

The one server fillfree has: a Cloudflare Worker that takes an install's anonymous report and adds it to the day's totals in a D1 database. It keeps nothing else. No report and no IP address is stored, it reads no request header but the body's type, and it logs nothing.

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

Every answer carries `Access-Control-Allow-Origin: *`, as the extension's pages send without a host permission.

## Checks

The Worker is a package of its own, so the extension's install doesn't carry the Workers runtime. From this folder:

```sh
pnpm install
pnpm typecheck
pnpm test        # in the Workers runtime, over a local D1 database
```

The extension's unit tests check that every name it counts is one `src/names.ts` takes.
