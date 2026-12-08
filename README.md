# job-radar

A local, zero-dependency daily digest of remote jobs that are open to your
region, scored against your profile. It **never applies for you**: you read the
digest and apply by hand on the original page.

```
public boards ──► collect ──► region filter ──► score 0-100 ──► digest.md
 (APIs / RSS)                                     │
                                                  └─► optional: `claude` CLI (no tools)
                                                       fit analysis + cover-letter drafts
```

## Why not an auto-apply bot?
Auto-apply bots log into your account and fire generic applications. LinkedIn's
User Agreement forbids automated activity, accounts get restricted, and mass
applications convert poorly. job-radar does the boring part (finding and
ranking) and leaves the part that matters (a good, honest application) to you.

## Sources
[Remotive](https://remotive.com), [Remote OK](https://remoteok.com),
[We Work Remotely](https://weworkremotely.com), [Himalayas](https://himalayas.app),
[Jobicy](https://jobicy.com) and [Working Nomads](https://www.workingnomads.com),
through their public APIs and RSS feeds. The boards ask for at most a few calls a
day and for credit: run it once a day, and every job in the digest links to its
original page and names its board.

## Quick start
Requires Node 20+.

```bash
cp config.example.json ~/job-radar/config.json   # edit regions, keywords, exclusions
node bin/radar.mjs --config ~/job-radar/config.json --no-review
```

The digest is written next to the config as `YYYY-MM-DD.md` (plus a `.json`).
Jobs already shown are remembered in `seen.json` for 45 days. `--dry-run`
writes the digest without remembering anything.

## How the score works
Every point has a reason printed under the job:

| Signal | Points |
|---|---|
| Profile keywords (title counts double, capped) | up to +45 |
| No profile keyword at all | −20 |
| Open to your preferred region | +10 |
| Contract / part-time / freelance | +8 |
| Junior / intern / trainee | +5 |
| Salary in USD stated / mentioned | +5 / +3 |
| English: basic is enough / advanced / fluent or native | +3 / −7 / −15 |
| More years than `maxYearsRequired` | −10 |
| Management title | −12 |

English level is read only from the words around "English", so "fluent in
Spanish, English is a plus" counts as basic.

## Optional: Claude review
With `review.enabled: true` the top jobs and your CV (`review.cvPath`, Markdown,
text or HTML) are sent to the [Claude Code](https://claude.com/claude-code) CLI
installed on your machine, so it runs on **your own plan, no API key**. The CLI is
started with `--tools ""`, `--strict-mcp-config` and `--no-session-persistence`:
the model has no tools, so text inside a job posting can at most change the words
it writes back. Log in once with `claude` in a terminal. If the review fails (not
logged in, usage limit), the digest is still written and says why.

## Schedule it (Windows)
```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-task.ps1 -Config C:\path\to\config.json -At 08:00
```
It runs for your user while you are logged on, and catches up if the computer
was off. Remove it with `-Remove`. On macOS/Linux use cron.

## Privacy
Your config, CV, digests and `seen.json` stay on your machine and are ignored by
git. Nothing is sent anywhere except the board requests and, if enabled, the
Claude review.

## Tests
```bash
npm test
```

## License
MIT
