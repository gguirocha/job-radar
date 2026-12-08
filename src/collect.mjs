// Fetch every enabled source. One failing board never stops the others.

import { SOURCES } from "./sources.mjs";

const UA = "job-radar/0.1 (personal daily job digest; runs once a day)";
const MAX_BYTES = 8 * 1024 * 1024;

async function getText(url, fetchImpl, timeoutMs) {
  const res = await fetchImpl(url, {
    headers: { "User-Agent": UA, Accept: "application/json, application/rss+xml, text/xml;q=0.9, */*;q=0.5" },
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (Number(res.headers.get("content-length")) > MAX_BYTES) throw new Error("response too large");
  // A redirect may only stay on https; the body is parsed as data, never followed further.
  if (res.url && !res.url.startsWith("https://")) throw new Error("redirected off https");
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error("response too large");
  return text;
}

/**
 * @returns {Promise<{ jobs: object[], report: {source:string,label:string,homepage:string,count:number,error?:string}[] }>}
 */
export async function collect(cfg, { fetchImpl = globalThis.fetch, timeoutMs = 30000 } = {}) {
  const enabled = new Set(cfg.sources ?? SOURCES.map((s) => s.name));
  const jobs = [];
  const report = [];
  await Promise.all(
    SOURCES.filter((s) => enabled.has(s.name)).map(async (s) => {
      const entry = { source: s.name, label: s.label, homepage: s.homepage, count: 0 };
      const errors = [];
      for (const url of s.urls(cfg)) {
        try {
          const raw = await getText(url, fetchImpl, timeoutMs);
          const parsed = s.parse(s.format === "json" ? JSON.parse(raw) : raw);
          jobs.push(...parsed);
          entry.count += parsed.length;
        } catch (e) {
          errors.push(`${new URL(url).pathname}${new URL(url).search}: ${e?.name === "TimeoutError" ? "timeout" : e?.message ?? e}`);
        }
      }
      if (errors.length) entry.error = errors.join("; ");
      report.push(entry);
    }),
  );
  report.sort((a, b) => a.source.localeCompare(b.source));
  return { jobs, report };
}
