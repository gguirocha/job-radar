// Public job-board feeds. Each source turns its raw payload into normalized jobs:
// { source, sourceId, title, company, url, location, type, tags, salary, publishedAt, text, regionChecked }
// `regionChecked: true` means the board itself already filtered by the person's region.

import { decodeEntities, htmlToText, toIso, safeUrl } from "./text.mjs";

const job = (o) => ({
  source: o.source,
  sourceId: String(o.sourceId ?? o.url ?? ""),
  title: decodeEntities(o.title ?? "").trim(),
  company: decodeEntities(o.company ?? "").trim(),
  url: safeUrl(o.url),
  location: decodeEntities(o.location ?? "").trim(),
  type: String(o.type ?? "").trim(),
  tags: (o.tags ?? []).filter((t) => t !== null && t !== undefined).map((t) => String(t).trim()).filter(Boolean),
  salary: o.salary ?? null,
  publishedAt: toIso(o.publishedAt),
  text: htmlToText(o.html ?? ""),
  regionChecked: Boolean(o.regionChecked),
});

const usd = (min, max, currency = "USD", period = "") => {
  const a = Number(min) || 0;
  const b = Number(max) || 0;
  if (!a && !b) return null;
  return { min: a || null, max: b || null, currency: String(currency || "USD").toUpperCase(), period: String(period || "") };
};

// --- RSS (We Work Remotely) -------------------------------------------------
function rssTag(item, tag) {
  const m = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  if (!m) return "";
  return m[1].trim().replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, "$1").trim();
}

export function parseWwr(xml) {
  return String(xml)
    .split(/<item>/i)
    .slice(1)
    .map((item) => {
      const rawTitle = decodeEntities(rssTag(item, "title"));
      const idx = rawTitle.indexOf(": ");
      const region = decodeEntities(rssTag(item, "region"));
      const country = decodeEntities(rssTag(item, "country")).replace(/[^\p{L}\p{N} ,.()-]/gu, "").trim();
      return job({
        source: "wwr",
        sourceId: rssTag(item, "guid"),
        company: idx > 0 ? rawTitle.slice(0, idx) : "",
        title: idx > 0 ? rawTitle.slice(idx + 2) : rawTitle,
        url: decodeEntities(rssTag(item, "guid") || rssTag(item, "link")),
        location: [region, country].filter(Boolean).join(" — "),
        type: rssTag(item, "type"),
        tags: [rssTag(item, "category"), ...rssTag(item, "skills").split(",")],
        publishedAt: rssTag(item, "pubDate"),
        html: decodeEntities(rssTag(item, "description")),
      });
    });
}

export const SOURCES = [
  {
    name: "remotive",
    label: "Remotive",
    homepage: "https://remotive.com",
    format: "json",
    urls: () => ["software-dev", "data", "devops"].map((c) => `https://remotive.com/api/remote-jobs?category=${c}&limit=100`),
    parse: (d) =>
      (d?.jobs ?? []).map((j) =>
        job({
          source: "remotive",
          sourceId: j.id,
          title: j.title,
          company: j.company_name,
          url: j.url,
          location: j.candidate_required_location,
          type: j.job_type,
          tags: j.tags,
          salary: j.salary ? { text: String(j.salary) } : null,
          publishedAt: j.publication_date,
          html: j.description,
        }),
      ),
  },
  {
    name: "remoteok",
    label: "Remote OK",
    homepage: "https://remoteok.com",
    format: "json",
    urls: () => ["https://remoteok.com/api"],
    parse: (d) =>
      (Array.isArray(d) ? d : [])
        .filter((j) => j && j.id && j.position)
        .map((j) =>
          job({
            source: "remoteok",
            sourceId: j.id,
            title: j.position,
            company: j.company,
            url: j.url || j.apply_url,
            location: j.location,
            tags: j.tags,
            salary: usd(j.salary_min, j.salary_max, "USD", "year"),
            publishedAt: j.date || j.epoch,
            html: j.description,
          }),
        ),
  },
  {
    name: "wwr",
    label: "We Work Remotely",
    homepage: "https://weworkremotely.com",
    format: "text",
    urls: () =>
      ["remote-back-end-programming-jobs", "remote-full-stack-programming-jobs", "remote-devops-sysadmin-jobs"].map(
        (c) => `https://weworkremotely.com/categories/${c}.rss`,
      ),
    parse: (xml) => parseWwr(xml),
  },
  {
    name: "himalayas",
    label: "Himalayas",
    homepage: "https://himalayas.app",
    format: "json",
    // Search API filtered by the person's country: everything returned is open to it.
    urls: (cfg) =>
      (cfg.himalayasQueries ?? []).map(
        (q) => `https://himalayas.app/jobs/api/search?q=${encodeURIComponent(q)}&country=${encodeURIComponent(cfg.countryCode ?? "BR")}`,
      ),
    parse: (d) =>
      (d?.jobs ?? []).map((j) =>
        job({
          source: "himalayas",
          sourceId: j.guid || j.applicationLink,
          title: j.title,
          company: j.companyName,
          url: j.applicationLink || j.guid,
          location: (j.locationRestrictions ?? []).join(", ") || "Worldwide",
          type: j.employmentType,
          tags: [...(j.categories ?? []), ...(j.seniority ?? [])],
          salary: usd(j.minSalary, j.maxSalary, j.currency, j.salaryPeriod),
          publishedAt: j.pubDate,
          html: j.description || j.excerpt,
          regionChecked: true,
        }),
      ),
  },
  {
    name: "jobicy",
    label: "Jobicy",
    homepage: "https://jobicy.com",
    format: "json",
    urls: () => ["latam", "brazil", "anywhere"].map((g) => `https://jobicy.com/api/jobs?count=50&geo=${g}`),
    parse: (d) =>
      (d?.jobs ?? []).map((j) =>
        job({
          source: "jobicy",
          sourceId: j.id,
          title: j.jobTitle,
          company: j.companyName,
          url: j.url,
          location: j.jobGeo,
          type: (j.jobType ?? []).join(", "),
          tags: [...(j.jobIndustry ?? []), j.jobLevel],
          salary: usd(j.salaryMin ?? j.annualSalaryMin, j.salaryMax ?? j.annualSalaryMax, j.salaryCurrency, j.salaryPeriod),
          publishedAt: j.pubDate,
          html: j.jobDescription || j.jobExcerpt,
        }),
      ),
  },
  {
    name: "workingnomads",
    label: "Working Nomads",
    homepage: "https://www.workingnomads.com",
    format: "json",
    urls: () => ["https://www.workingnomads.com/api/exposed_jobs/"],
    parse: (d) =>
      (Array.isArray(d) ? d : []).map((j) =>
        job({
          source: "workingnomads",
          sourceId: j.url,
          title: j.title,
          company: j.company_name,
          url: j.url,
          location: j.location,
          tags: [j.category_name, ...String(j.tags ?? "").split(",")],
          publishedAt: j.pub_date,
          html: j.description,
        }),
      ),
  },
];

export const SOURCE_BY_NAME = Object.fromEntries(SOURCES.map((s) => [s.name, s]));
