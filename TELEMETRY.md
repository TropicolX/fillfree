# Anonymous daily totals

Once a day, fillfree sends me counts of what it did: how far people get through setup, how many
forms it fills on each kind of application site, how many fields it fills and leaves, and which
errors people see. Every install's counts are added up at
[totals.fillfree.app](https://totals.fillfree.app), where anyone can see them, so any number I give
about fillfree can be checked there. They show me which sites fillfree fills well and where it
fails.

A report holds counts and nothing else: never your name or email, anything you typed, a job title, a
company, a page's address, or an ID. This page lists every field a report has and every name it can
count, and a test in this repo fails if fillfree could send anything not listed here.

## When they're sent

- About once an hour, fillfree checks for counts from the days before today, and sends them as one
  report. Today's wait for tomorrow, as they're still being counted. With nothing counted, nothing
  is sent.
- A report that can't get through is sent with the next one. One the endpoint refuses is dropped,
  as it would be refused again.
- In Chrome and Edge they're on from install. Settings, "Anonymous totals", turns them off, and
  turning them off deletes what's counted and not sent yet.
- In Firefox they're Firefox's own permission for "technical and interaction data". Firefox's
  install dialog shows it ticked, and you can untick it there; fillfree sends only while it's
  allowed. Settings' switch asks Firefox for it and removes it, and Firefox's add-ons manager
  changes it too. Removing it deletes what's counted and not sent yet.
- Settings lists every report this browser sent in the last 30 days, each field as it went.
  Reports older than that are deleted.

Only fillfree's release builds send, the ones in the browsers' stores. A build you make yourself sends nowhere, unless you
give it an address to send to as you build it (`WXT_TOTALS_ADDRESS`), as this repo's end-to-end
test does. Build with `WXT_TOTALS_OFF=true` and Chrome's and Edge's totals start off until the
person turns them on, as Firefox's are when its permission is unticked. Nothing else changes.

## The report

A report is a JSON object with exactly these fields:

| Field | What it is |
| --- | --- |
| `version` | fillfree's version, as `0.1.0`. |
| `browser` | The browser fillfree was built for: `chrome`, `edge` or `firefox`. |
| `os` | The operating system's family, as the browser names it: `mac`, `win`, `linux`, `cros`, `android`, `openbsd` or `fuchsia`. |
| `counts` | Each name below that was counted since the last report, with how many times, as a whole number of 1 or more. |

An example, from a computer where fillfree filled two forms on Greenhouse and one on Workday, and
showed one error:

```json
{
  "version": "0.1.0",
  "browser": "chrome",
  "os": "mac",
  "counts": {
    "fills started: Greenhouse": 2,
    "fills finished: Greenhouse": 2,
    "fields filled: Greenhouse": 31,
    "fields left: Greenhouse": 2,
    "fills started: Workday": 1,
    "fields filled: Workday": 18,
    "fields left: Workday": 5,
    "error E303 on Workday": 1,
    "applications sent": 2
  }
}
```

## The names counted

| Name | Counted |
| --- | --- |
| `applications sent` | When an application is first marked as sent. |
| `interviews` | When an interview first goes on an application. |
| `offers` | When an application is first marked with an offer. |
| `setup reached: <step>` | The first time a step of setup shows on this browser, and never again there. |
| `setup finished: <step>` | The first time a step of setup is finished on this browser. |
| `resume read` | The first time setup reads a resume. |
| `resume not read` | The first time setup can't read one. |
| `resume skipped` | The first time setup's resume step is skipped. |
| `AI connected: <kind>` | The first time a kind of AI is connected on this browser. |
| `fills started: <site>` | Each time fillfree starts filling an application form. |
| `fills finished: <site>` | Each time a fill gets to the end of the form. |
| `fields filled: <site>` | The fields each fill filled. |
| `fields left: <site>` | The fields each fill left for you. |
| `error <code>` | Each time an error is shown, by its code. |
| `error <code> on <site>` | Each time an error is shown on an application site's page. |

Fills on setup's practice form aren't counted.

`<step>` is one of setup's steps:

- `welcome`, `resume`, `ai`, `profile`, `answers`, `pin`, `practice`, `practice-done`, `set`

`<kind>` is one of the kinds of AI:

- `chatgpt`, `desktop`, `gemini`, `chrome-ai`, `ollama`, `lm-studio`, `local`, `openai`, `anthropic`,
  `openrouter`, `compatible`

`<site>` is one of the application sites:

- `Workday`, `Greenhouse`, `Lever`, `Ashby`, `LinkedIn`, `another site`

`<code>` is one of fillfree's error codes, the code you see with an error. Its hundred says where
the cause is: E1 and E7 fillfree's own data on your device, E2 your AI, E3 the page and the fill,
E4 files, E5 the browser and the device, E6 job boards and other sites. Each code's cause is in
`src/errors/errors.ts` and `src/errors/ai.ts`.

```text
E101 E102 E103 E104 E105 E106 E107 E108 E109 E110 E111 E112 E113 E114 E115 E116 E117 E118 E119
E120 E121 E122 E123 E124 E125 E126 E127 E128 E129 E130 E131 E132 E133 E134 E135 E136 E137 E138
E139 E140 E141 E142 E143 E144 E145 E146 E147 E148 E149 E150 E151 E152 E153 E154 E155 E156 E157
E158 E159 E160 E161 E162 E163 E164 E165 E166 E167 E168 E169 E170 E171 E172 E173 E174 E175 E176
E177 E178 E179 E180 E181 E182 E183 E184 E185 E186 E187 E188 E189 E190 E191 E192 E193 E194 E195
E196 E197 E198 E199
E201 E202 E203 E204 E205 E206 E207 E208 E209 E210 E211 E212 E213 E214 E215 E216 E217 E218 E219
E220 E221 E222 E223 E224 E225 E226 E227 E228 E229 E230 E231 E232 E233 E234 E235 E236 E237
E301 E302 E303 E304 E305 E306 E307 E308 E309 E310 E311 E312 E313 E314 E315 E316 E317 E318 E319
E401 E402 E403 E404 E405 E406 E407 E408 E409 E410 E411
E501 E502 E503 E504 E505 E506 E507 E508 E509 E510 E511
E601 E602 E603 E604 E605 E606 E607 E608 E609 E610 E611 E612
E700 E701 E702 E703 E704 E705 E706 E707 E708 E709 E710 E711 E712 E713 E714 E715 E716 E717 E718 E719 E720 E721
```

## Where they go

Reports go to `https://totals.fillfree.app/report`, a small Cloudflare Worker whose code is in
`worker/` in this repo. It's the only server of fillfree's that anything is sent to: the job
board's files at `https://jobs.fillfree.app`, and its companies' logos at
`https://logos.fillfree.app`, are only downloaded.

- It adds each report's counts to that day's totals, by the Worker's own day in UTC, and adds one
  each under `reports`, `version: <version>` (`version: other` for one that isn't released),
  `browser: <browser>` and `os: <os>`. It keeps the totals and nothing else: no report, no address
  and no ID.
- It refuses a report that isn't exactly this shape, or that adds more under a name than one
  install could in about a week (`worker/src/names.ts`), and a refused report adds nothing. A name
  it doesn't know is dropped. Cloudflare also limits how often one address can send.
- It stores and logs no IP address, and its logs in Cloudflare are off. Cloudflare sees your
  address to deliver the request, as it would for any website it serves.
- The running totals are public at [totals.fillfree.app](https://totals.fillfree.app), as a page
  and as [JSON](https://totals.fillfree.app/totals.json), marked as reported by installs.
