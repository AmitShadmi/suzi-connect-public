// Size-capped JSONL logs. When `file` is bigger than `maxBytes` it becomes `file.1`, `file.1` becomes `file.2`,
// and so on up to `keep` old generations; the oldest one is dropped. The fresh file is created owner-only (0600).
// Disk use is therefore at most about maxBytes * (keep + 1) per log.
import fs from "node:fs";

export function rotateIfLarge(file, maxBytes, keep = 1) {
  if (!(maxBytes > 0)) return false;
  let size;
  try { size = fs.statSync(file).size; } catch { return false; }
  if (size <= maxBytes) return false;
  const generations = Math.max(1, Math.floor(Number(keep) || 1));
  for (let i = generations - 1; i >= 1; i--) {
    try { fs.renameSync(`${file}.${i}`, `${file}.${i + 1}`); } catch {}
  }
  fs.renameSync(file, `${file}.1`);
  fs.closeSync(fs.openSync(file, "a", 0o600));
  try { fs.chmodSync(file, 0o600); } catch {}
  return true;
}

// Log writes are fire-and-forget, so a full disk (ENOSPC) or a lost permission (EACCES) used to vanish silently.
// This counts failed writes per log and prints at most one warning a minute to stdout (journald keeps that),
// so the owner can see in /health and in the service log that audit rows are being lost.
export function createWriteErrorTracker({ warn = console.log, now = Date.now, quietMs = 60_000 } = {}) {
  const counts = { audit: 0, events: 0 };
  let last = null, lastWarnAt = -Infinity, suppressed = 0;
  return {
    record(kind, err) {
      counts[kind] = (counts[kind] || 0) + 1;
      const code = (err && (err.code || err.message)) || "unknown";
      last = { log: kind, code: String(code).slice(0, 80), t: new Date(now()).toISOString() };
      if (now() - lastWarnAt < quietMs) { suppressed++; return; }
      const more = suppressed ? ` (${suppressed} more failed writes since the last warning)` : "";
      warn(new Date(now()).toISOString(), `log write failed: ${kind} ${last.code}${more}`);
      lastWarnAt = now(); suppressed = 0;
    },
    snapshot() { return { log_write_errors: { ...counts }, last_log_write_error: last ? { ...last } : null }; },
  };
}
