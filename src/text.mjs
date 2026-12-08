// Small text helpers shared by every source. No dependencies.

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(s) {
  return String(s ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const MAX_HTML = 40000; // job descriptions are far shorter; bounds regex work on hostile input

// HTML -> plain text. Good enough for job descriptions; never used to render HTML.
export function htmlToText(html) {
  const s = String(html ?? "")
    .slice(0, MAX_HTML)
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<li\b[^<>]*>/gi, "- ")
    // Only "<" followed by a letter, "/" or "!" starts a tag, so "pay < 50k" survives.
    .replace(/<[/!]?[a-z][^<>]*>|<!--[^<>]*-->/gi, " ")
    .replace(/<[/!]?[a-z][^<>]*$/i, " "); // a tag cut off at the end of a truncated description
  return decodeEntities(decodeEntities(s))
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function truncate(s, max) {
  const t = String(s ?? "");
  return t.length <= max ? t : t.slice(0, max).trimEnd() + "…";
}

// One line, no control characters: safe to drop into a Markdown table or heading.
export function oneLine(s, max = 200) {
  return truncate(String(s ?? "").replace(/[\u0000-\u001f\u007f|]+/g, " ").replace(/\s+/g, " ").trim(), max);
}

export function toIso(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  const d = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// Only http(s) links survive; anything else becomes null.
export function safeUrl(u) {
  try {
    const url = new URL(String(u ?? "").trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
