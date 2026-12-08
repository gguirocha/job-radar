// Optional review step: sends the top jobs + the CV to the local `claude` CLI,
// which runs on the person's own plan (no API key). The CLI gets NO tools, so job
// text can at most change the words it writes back — it cannot read files, run
// commands or open URLs. It also runs from an empty temp folder with no user or
// project settings, hooks, skills or MCP servers loaded, and its answer is
// sanitized again before it reaches the digest (report.mjs: sanitizeReview).

import { spawn } from "node:child_process";
import { existsSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { join, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { htmlToText, truncate, oneLine } from "./text.mjs";

const MODEL_RE = /^[A-Za-z0-9._\[\]-]{1,60}$/;

export function findClaude(cfgCommand, env = process.env, platform = process.platform) {
  if (cfgCommand) return cfgCommand;
  if (platform === "win32") {
    const candidates = [
      env.APPDATA && join(env.APPDATA, "npm", "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe"),
      env.USERPROFILE && join(env.USERPROFILE, ".local", "bin", "claude.exe"),
    ].filter(Boolean);
    // Absolute path only: a bare name could pick up a planted claude.exe from the working folder.
    return candidates.find((p) => existsSync(p)) ?? null;
  }
  return "claude";
}

// Neutralize anything that could close or open our own tags.
const fence = (s) => String(s ?? "").replace(/<\s*\/?\s*(job|profile)\b[^>]*>/gi, "[tag removed]");

export function buildPrompt(template, cvText, jobs, language = "English") {
  const blocks = jobs.map(
    (j, i) =>
      `<job n="${i + 1}">\nTitle: ${oneLine(fence(j.title))}\nCompany: ${oneLine(fence(j.company))}\n` +
      `Location: ${oneLine(fence(j.location))}\nURL: ${j.url}\nSource: ${j.source}\n` +
      `Radar score: ${j.score}\n\n${truncate(fence(j.text), 3500)}\n</job>`,
  );
  return (
    template.replaceAll("{{LANGUAGE}}", language) +
    `\n\n<profile>\n${truncate(fence(cvText), 9000)}\n</profile>\n\n${blocks.join("\n\n")}\n`
  );
}

export function readCv(path) {
  const raw = readFileSync(path, "utf8");
  return /\.html?$/i.test(path) ? htmlToText(raw) : raw;
}

/** Runs the CLI. Resolves { ok: true, text } or { ok: false, error } — never throws. */
export function runClaude(prompt, { command, model = "sonnet", timeoutMs = 15 * 60e3, spawnImpl = spawn } = {}) {
  if (!MODEL_RE.test(model)) return Promise.resolve({ ok: false, error: `invalid model name: ${model}` });
  if (!command) return Promise.resolve({ ok: false, error: "claude CLI not found; set review.command to its full path" });
  if (process.platform === "win32" && !isAbsolute(command) && spawnImpl === spawn) {
    return Promise.resolve({ ok: false, error: "review.command must be an absolute path on Windows" });
  }
  const args = [
    "-p",
    "--tools", "",
    "--strict-mcp-config",
    "--setting-sources", "",
    "--disable-slash-commands",
    "--permission-mode", "plan",
    "--no-session-persistence",
    "--model", model,
    "--output-format", "json",
  ];
  const cwd = mkdtempSync(join(tmpdir(), "job-radar-review-"));
  return new Promise((resolve) => {
    let out = "";
    let err = "";
    let done = false;
    let timer = null;
    const finish = (r) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        try {
          rmSync(cwd, { recursive: true, force: true });
        } catch {
          /* best effort */
        }
        resolve(r);
      }
    };
    let child;
    try {
      child = spawnImpl(command, args, { cwd, shell: false, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    } catch (e) {
      return finish({ ok: false, error: `could not start ${command}: ${e.message}` });
    }
    timer = setTimeout(() => {
      child.kill();
      finish({ ok: false, error: "timed out" });
    }, timeoutMs);
    // Decode as a stream so a multibyte character split across chunks stays intact.
    child.stdout.setEncoding?.("utf8");
    child.stderr.setEncoding?.("utf8");
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => finish({ ok: false, error: `could not start ${command}: ${e.message}` }));
    child.on("close", (code) => {
      try {
        const j = JSON.parse(out);
        if (j.is_error || !j.result) return finish({ ok: false, error: oneLine(j.result || j.terminal_reason || "empty answer", 300) });
        finish({ ok: true, text: String(j.result) });
      } catch {
        finish({ ok: false, error: oneLine(err || out || `exit code ${code}`, 300) });
      }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(prompt);
  });
}
