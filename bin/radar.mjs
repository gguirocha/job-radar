#!/usr/bin/env node
// Daily run: collect -> filter/score -> digest -> (optional) Claude review.
// Usage: node bin/radar.mjs --config <path/to/config.json> [--no-review] [--dry-run]
//   --dry-run  writes the digest but does not mark jobs as seen.

import { readFileSync, writeFileSync, mkdirSync, existsSync, realpathSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { collect } from "../src/collect.mjs";
import { rank } from "../src/score.mjs";
import { loadSeen, pruneSeen, saveSeen } from "../src/state.mjs";
import { renderDigest } from "../src/report.mjs";
import { buildPrompt, readCv, runClaude, findClaude } from "../src/review.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function parseArgs(argv) {
  const o = { config: null, review: true, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--config") o.config = argv[++i];
    else if (a === "--no-review") o.review = false;
    else if (a === "--dry-run") o.dryRun = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!o.config) throw new Error("missing --config <file>");
  return o;
}

function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cfgPath = resolve(args.config);
  const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
  const base = dirname(cfgPath);
  const outDir = resolve(base, cfg.outDir ?? ".");
  mkdirSync(outDir, { recursive: true });

  const date = localDate();
  const seenPath = join(outDir, "seen.json");
  const seen = pruneSeen(loadSeen(seenPath));

  const { jobs, report } = await collect(cfg);
  const { ranked, dropped } = rank(jobs, cfg.profile ?? {}, new Set(Object.keys(seen)));
  const top = ranked.slice(0, cfg.digestSize ?? 15);

  let review = null;
  const reviewCfg = cfg.review ?? {};
  if (args.review && reviewCfg.enabled && top.length) {
    const forReview = top.slice(0, reviewCfg.maxJobs ?? 8);
    try {
      const template = readFileSync(join(ROOT, "prompts", "review.md"), "utf8");
      const cv = readCv(resolve(base, reviewCfg.cvPath));
      const prompt = buildPrompt(template, cv, forReview, reviewCfg.language ?? "English");
      review = await runClaude(prompt, { command: findClaude(reviewCfg.command), model: reviewCfg.model ?? "sonnet" });
    } catch (e) {
      review = { ok: false, error: e.message };
    }
  }

  const md = renderDigest({ date, ranked, total: jobs.length, report, dropped, review, lang: cfg.lang ?? "en", top: top.length });
  // A second run on the same day (manual, or a catch-up after a missed start) must not
  // overwrite the first digest: its jobs are already marked as seen.
  let name = date;
  if (existsSync(join(outDir, `${name}.md`))) {
    const now = new Date();
    name = `${date}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`;
  }
  const mdPath = join(outDir, `${name}.md`);
  writeFileSync(mdPath, md);
  writeFileSync(join(outDir, `${name}.json`), JSON.stringify({ date, report, dropped, jobs: top }, null, 1));

  if (!args.dryRun) {
    const now = new Date().toISOString();
    for (const j of top) seen[j.key] = now;
    saveSeen(seenPath, seen);
  }

  const failed = report.filter((r) => r.error).map((r) => r.source);
  console.log(`${date}: ${jobs.length} collected, ${ranked.length} matching, ${top.length} in digest -> ${mdPath}`);
  if (failed.length) console.log(`sources with errors: ${failed.join(", ")}`);
  if (review && !review.ok) console.log(`review skipped: ${review.error}`);
  // Exit 0 even with partial failures: the digest says what failed. Exit 1 only if every source failed.
  process.exitCode = !report.length || report.every((r) => r.error && !r.count) ? 1 : 0;
}

// Real paths, case-insensitive on Windows: junctions, subst drives or a different
// drive-letter case must not turn the scheduled run into a silent no-op.
function isEntryPoint() {
  if (!process.argv[1]) return false;
  try {
    const norm = (p) => (process.platform === "win32" ? realpathSync(p).toLowerCase() : realpathSync(p));
    return norm(process.argv[1]) === norm(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  main().catch((e) => {
    console.error(`job-radar: ${e.message}`);
    process.exitCode = 2;
  });
}
