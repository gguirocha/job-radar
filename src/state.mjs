// Remembers which jobs were already shown, so each digest only has new ones.

import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";

export function loadSeen(path) {
  if (!existsSync(path)) return {};
  try {
    const data = JSON.parse(readFileSync(path, "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch {
    // A corrupt file must not hide every job forever: start over, keep the bad copy.
    try {
      renameSync(path, `${path}.corrupt-${Date.now()}`);
    } catch {
      /* locked file: it will simply be overwritten on save */
    }
    return {};
  }
}

export function pruneSeen(seen, now = new Date(), keepDays = 90) {
  const limit = now.getTime() - keepDays * 864e5;
  return Object.fromEntries(Object.entries(seen).filter(([, iso]) => Date.parse(iso) >= limit));
}

export function saveSeen(path, seen) {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(seen, null, 1));
  renameSync(tmp, path);
}
