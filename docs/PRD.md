# PRD — job-radar

## Problem
Finding remote jobs that accept candidates from Brazil/LATAM, pay in USD and fit a
specific stack means checking several boards every day. Auto-apply bots exist, but
they break LinkedIn's terms, put the account at risk and send low-quality generic
applications.

## Goal
A local, zero-dependency radar that runs once a day, collects jobs from public
board APIs/RSS, filters and scores them against a profile, and writes a short
digest. The person reviews it and applies by hand. **Nothing is ever submitted
automatically.**

## Scope
- Sources: Remotive, Remote OK, We Work Remotely (RSS), Himalayas, Jobicy,
  Working Nomads. Max 1 run/day (all boards ask for ≤ 4 calls/day).
- Filter: location must be open to the configured region (Brazil, LATAM,
  Americas, worldwide); excluded title words drop the job.
- Score 0–100 with transparent rules (keywords, part-time/contract, USD salary,
  English requirement penalty). Free, no LLM needed.
- Optional review step: the top N jobs go to the `claude` CLI (the person's own
  plan, no API key) for a fit analysis and a cover-letter draft. Runs with **no
  tools** (`--tools ""`), so job text cannot make it act: it only returns text.
- Output: Markdown digest + JSON in a local folder; already-seen jobs are skipped.
- Every job keeps its original URL and source name (board terms require credit).

## Out of scope
- Logging into any site, scraping LinkedIn, filling or submitting forms.
- Storing the CV or the profile in the repository.

## Acceptance
- `npm test` green offline (fixtures).
- One real run produces a digest with source links and no duplicates on rerun.
- If a source fails, the others still run and the digest names the failure.
- If the Claude step fails (no login, quota), the digest is still written.
