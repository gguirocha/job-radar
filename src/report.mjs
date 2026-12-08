// Markdown digest. Every job links to its original posting and names its board,
// as the boards' API terms ask.

import { oneLine } from "./text.mjs";

// Board text is untrusted: no raw HTML, no link/emphasis syntax, no bare auto-links.
// A zero-width space after "://" stops viewers from turning a bare URL into a link.
export const md = (s, max) =>
  oneLine(s, max)
    .replace(/[\\<>[\]()`*_!&#|~]/g, (c) => "\\" + c)
    .replace(/:\/\//g, ":/​/");

// URLs were validated by safeUrl(); only parentheses could still break the Markdown link.
const mdUrl = (u) => String(u).replace(/\(/g, "%28").replace(/\)/g, "%29");

/**
 * Claude's answer is model output partly steered by job text, so it is untrusted too.
 * It stays Markdown, but: no raw HTML, no images, no reference links, and the only
 * links kept are the job URLs we sent. Everything else becomes plain text.
 */
export function sanitizeReview(text, allowedUrls) {
  const allowed = new Set(allowedUrls);
  return String(text ?? "")
    .replace(/(!?)\[([^\]\n]{0,300})\]\(\s*<?([^)\s>]*)>?[^)\n]*\)/g, (m, bang, label, url) =>
      !bang && allowed.has(url) ? `[${label}](${mdUrl(url)})` : `${label} (link removed)`,
    )
    .replace(/^[ \t]*\[[^\]\n]+\]:[^\n]*$/gm, "")
    .replace(/https?:\/\/[^\s)\]>"'`]+/gi, (u) => (allowed.has(u) || allowed.has(u.replace(/%28/g, "(").replace(/%29/g, ")")) ? u : "[link removed]"))
    // "<" is what opens raw HTML; ">" stays so blockquotes (cover letters) still render.
    .replace(/</g, "\\<");
}

const L = {
  en: {
    title: "Job radar",
    summary: (n, c) => `${n} new matching jobs out of ${c} collected.`,
    none: "No new matching job today.",
    top: "Best matches",
    score: "Score",
    why: "Why",
    english: "English",
    years: "Years asked",
    sources: "Sources",
    failed: "failed",
    dropped: "Skipped",
    review: "Claude review",
    reviewNote: "Model output: check every fact before using it. Links other than the job pages were removed.",
    reviewFailed: "Claude review did not run",
    apply: "Apply by hand on the original page. Nothing here was submitted.",
  },
  pt: {
    title: "Radar de vagas",
    summary: (n, c) => `${n} vagas novas que combinam, de ${c} coletadas.`,
    none: "Nenhuma vaga nova que combine hoje.",
    top: "Melhores vagas",
    score: "Nota",
    why: "Por quê",
    english: "Inglês",
    years: "Anos pedidos",
    sources: "Fontes",
    failed: "falhou",
    dropped: "Descartadas",
    review: "Análise do Claude",
    reviewNote: "Texto gerado por IA: confira cada fato antes de usar. Links que não são das vagas foram removidos.",
    reviewFailed: "A análise do Claude não rodou",
    apply: "Candidate-se à mão na página original. Nada aqui foi enviado.",
  },
};

const ENGLISH = {
  en: { strict: "fluent/native", advanced: "advanced", basic: "basic", "not stated": "not stated" },
  pt: { strict: "fluente/nativo", advanced: "avançado", basic: "básico", "not stated": "não informado" },
};

export function renderDigest({ date, ranked, total, report, dropped, review, lang = "pt", top = 15 }) {
  const t = L[lang] ?? L.en;
  const en = ENGLISH[lang] ?? ENGLISH.en;
  const shown = ranked.slice(0, top);
  const out = [`# ${t.title} — ${date}`, "", shown.length ? t.summary(shown.length, total) : t.none, "", `> ${t.apply}`, ""];

  if (shown.length) {
    out.push(`## ${t.top}`, "");
    shown.forEach((j, i) => {
      out.push(`### ${i + 1}. [${md(j.title, 120)}](${mdUrl(j.url)}) — ${md(j.company, 60) || "?"}`);
      out.push(
        `${t.score} **${j.score}** · ${md(j.location, 80) || "?"} · ${t.english}: ${en[j.english]}` +
          (j.years ? ` · ${t.years}: ${j.years}+` : "") +
          ` · ${j.source}`,
      );
      out.push(`<sub>${t.why}: ${j.reasons.map((r) => md(r, 90)).join("; ")}</sub>`, "");
    });
  }

  if (review) {
    out.push(
      review.ok
        ? `## ${t.review}\n\n> ${t.reviewNote}\n\n${sanitizeReview(review.text, shown.map((j) => j.url)).trim()}\n`
        : `> **${t.reviewFailed}:** ${md(review.error, 300)}\n`,
    );
  }

  out.push(`## ${t.sources}`, "");
  for (const r of report) {
    out.push(`- [${r.label}](${r.homepage}): ${r.count}${r.error ? ` — **${t.failed}:** ${md(r.error, 200)}` : ""}`);
  }
  out.push("", `<sub>${t.dropped}: ${Object.entries(dropped).map(([k, v]) => `${k} ${v}`).join(" · ")}</sub>`, "");
  return out.join("\n");
}
