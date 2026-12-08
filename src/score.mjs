// Region filter + transparent 0-100 score. Every point comes with a reason so the
// digest can show why a job ranked where it did.

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Word-ish match that also works for terms like "c#", "node.js" or "pl/sql".
const termRe = (t) => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(String(t).toLowerCase())}(?=$|[^\\p{L}\\p{N}])`, "u");

export function compileProfile(p) {
  const list = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === "string" && x.trim()) : []);
  return {
    allowRegions: list(p.allowRegions).map((t) => [t, termRe(t)]),
    denyTitleRegions: list(p.denyTitleRegions).map((t) => [t, termRe(t)]),
    excludeTitle: list(p.excludeTitle).map((t) => [t, termRe(t)]),
    strong: list(p.keywords?.strong).map((t) => [t, termRe(t)]),
    medium: list(p.keywords?.medium).map((t) => [t, termRe(t)]),
    preferRegions: list(p.preferRegions).map((t) => [t, termRe(t)]),
    maxYears: Number(p.maxYearsRequired) || 0,
    minScore: Number(p.minScore) || 0,
  };
}

const hit = (pairs, text) => pairs.filter(([, re]) => re.test(text)).map(([t]) => t);

/** Returns { ok, reason } — whether the job is open to the person's region and not excluded by title. */
export function checkEligible(j, cp) {
  const title = j.title.toLowerCase();
  const excluded = hit(cp.excludeTitle, title);
  if (excluded.length) return { ok: false, reason: `title: ${excluded[0]}` };

  // "Senior Engineer (Colombia)" — a country in the title restricts the job even when the board says "anywhere".
  const paren = (title.match(/\(([^)]*)\)/g) ?? []).join(" ");
  if (paren && hit(cp.denyTitleRegions, paren).length && !hit(cp.allowRegions, paren).length) {
    return { ok: false, reason: `title region: ${paren}` };
  }
  if (j.regionChecked) return { ok: true, reason: "board filtered by country" };

  const loc = j.location.toLowerCase();
  if (!loc.trim()) return { ok: true, reason: "location not stated" };
  const preferred = hit(cp.preferRegions, loc);
  if (preferred.length) return { ok: true, reason: `location: ${preferred[0]}` };
  const allowed = hit(cp.allowRegions, loc);
  if (!allowed.length) return { ok: false, reason: `location: ${j.location}` };
  // "Anywhere in USA", "Worldwide (US only)": a broad word narrowed to a region you cannot work from.
  if (RESTRICTED.test(loc) && hit(cp.denyTitleRegions, loc).length) return { ok: false, reason: `location: ${j.location}` };
  return { ok: true, reason: `location: ${allowed[0]}` };
}

const RESTRICTED = /\b(only|anywhere in|based in|must (?:be|reside|live))\b/i;

// English level is judged only in the words around "english", so "fluent in Spanish" does not count.
const EN_STRICT = /\b(native|fluent|fluency|bilingual|c1|c2|excellent|full professional|professional fluency)\b/i;
const EN_MID = /\b(advanced|strong|b2|upper[- ]intermediate|spoken|verbal|presentation)\b/i;
const EN_LOW = /\b(basic|intermediate|b1|a2|is a plus|nice to have|preferred|desirable)\b/i;

export function englishLevel(text) {
  let level = "not stated";
  const rank = { "not stated": 0, basic: 1, advanced: 2, strict: 3 };
  for (const m of String(text).matchAll(/[^.\n;]{0,70}\benglish\b[^.\n;]{0,45}/gi)) {
    const w = m[0];
    const found = EN_STRICT.test(w) ? "strict" : EN_MID.test(w) ? "advanced" : EN_LOW.test(w) ? "basic" : null;
    if (found && rank[found] > rank[level]) level = found;
  }
  return level;
}

// Part-time / contract: the job type and title, or explicit phrases in the text.
const PART_TIME_SHORT = /\b(part[- ]time|contract(?:or)?|freelance|temporary|hourly)\b/i;
const PART_TIME_TEXT = /\b(part[- ]time|freelance|hourly rate|per hour|\/\s?hr\b|\/\s?hour|independent contractor|contractor role|contract role|contract position|b2b contract|flexible hours)\b/i;
const JUNIOR = /\b(intern(?:ship)?|trainee|junior|jr\.?|entry[- ]level|estágio|estagiário)\b/i;
const MANAGER = /\b(manager|director|head of|vp|vice president|chief)\b/i;

// Only years of experience count: "founded 18 years ago" or "20 years of history" do not.
const EXPERIENCE = /\b(experience|exp|professional|hands-on|working|work|building|developing|programming|in (?:a |an )?(?:similar|relevant|software|data|engineering|development|backend|full[- ]stack))\b/;

export function yearsRequired(text) {
  let max = 0;
  for (const m of String(text).matchAll(/\b(\d{1,2})\s*\+?\s*(?:-\s*\d{1,2}\s*)?(?:years?|yrs?)\b([^.\n;]{0,45})/gi)) {
    const after = m[2].toLowerCase();
    if (/^\s*(?:ago|old)\b/.test(after) || !EXPERIENCE.test(after)) continue;
    const n = Number(m[1]);
    if (n > max && n <= 20) max = n;
  }
  return max;
}

export function scoreJob(j, cp) {
  const title = j.title.toLowerCase();
  const body = `${j.tags.join(" ")} ${j.text}`.toLowerCase();
  const reasons = [];
  let score = 30;

  const add = (pts, why) => {
    score += pts;
    reasons.push(`${pts > 0 ? "+" : ""}${pts} ${why}`);
  };

  // Keywords: title counts double, body once; each term counts once.
  const strongTitle = hit(cp.strong, title);
  const strongBody = hit(cp.strong, body).filter((t) => !strongTitle.includes(t));
  const mediumTitle = hit(cp.medium, title);
  const mediumBody = hit(cp.medium, body).filter((t) => !mediumTitle.includes(t));
  const kw = Math.min(45, strongTitle.length * 14 + strongBody.length * 6 + mediumTitle.length * 7 + mediumBody.length * 3);
  if (kw) add(kw, `stack: ${[...strongTitle, ...strongBody, ...mediumTitle, ...mediumBody].slice(0, 8).join(", ")}`);
  else add(-20, "no profile keyword");

  const loc = j.location.toLowerCase();
  if (j.regionChecked || hit(cp.preferRegions, loc).length) add(10, "open to your region");

  if (PART_TIME_SHORT.test(`${j.type} ${title}`) || PART_TIME_TEXT.test(j.text)) add(8, "contract / part-time");
  if (JUNIOR.test(title)) add(5, "junior / intern / trainee");
  if (MANAGER.test(title)) add(-12, "management role");

  if (j.salary?.currency === "USD" && (j.salary.min || j.salary.max)) add(5, "salary in USD stated");
  else if (/\$\s?\d|usd/i.test(`${j.salary?.text ?? ""} ${j.text.slice(0, 4000)}`)) add(3, "pay in USD mentioned");

  const english = englishLevel(j.text);
  if (english === "strict") add(-15, "fluent/native English required");
  else if (english === "advanced") add(-7, "advanced English asked");
  else if (english === "basic") add(3, "basic English is enough");

  const years = yearsRequired(j.text);
  if (cp.maxYears && years > cp.maxYears) add(-10, `${years}+ years asked`);

  return { score: Math.max(0, Math.min(100, Math.round(score))), reasons, english, years };
}

/** Filter, score and rank. `seen` is a Set of keys already shown before. */
export function rank(jobs, profile, seen = new Set()) {
  const cp = compileProfile(profile);
  const byKey = new Map();
  const dropped = { seen: 0, region: 0, title: 0, lowScore: 0, invalid: 0 };
  for (const j of jobs) {
    if (!j.url || !j.title) {
      dropped.invalid++;
      continue;
    }
    const key = jobKey(j);
    if (byKey.has(key)) continue;
    if (seen.has(key)) {
      dropped.seen++;
      continue;
    }
    const el = checkEligible(j, cp);
    if (!el.ok) {
      dropped[el.reason.startsWith("title:") ? "title" : "region"]++;
      continue;
    }
    const s = scoreJob(j, cp);
    if (s.score < cp.minScore) {
      dropped.lowScore++;
      continue;
    }
    byKey.set(key, { ...j, key, eligibility: el.reason, ...s });
  }
  const ranked = [...byKey.values()].sort((a, b) => b.score - a.score || String(b.publishedAt ?? "").localeCompare(String(a.publishedAt ?? "")));
  return { ranked, dropped };
}

// Same job posted on two boards collapses into one: company + title.
export function jobKey(j) {
  const norm = (s) => String(s).toLowerCase().replace(/\(.*?\)/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const company = norm(j.company);
  return company ? `${company}|${norm(j.title)}` : `${j.source}|${j.sourceId}`;
}
