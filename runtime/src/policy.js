// Path rules shared by the hub and the PC agent.
// Access is the key, TLS, and the allowed folders. Ordinary shell commands run.
// Formatting a disk or turning the computer off needs confirm:true on that call.
// The AI app may send confirm:true after asking its user. A hub records every call
// (command, cwd, client, confirm flag, outcome) in its audit log.
import fs from "node:fs";
import path from "node:path";

// True when `p` is one of the allowed folders or inside one (string check only, no disk access).
export function insideRoots(p, roots, platform = process.platform) {
  const P = platform === "win32" ? path.win32 : path.posix;
  const norm = (x) => {
    const r = P.resolve(String(x));
    return platform === "win32" ? r.toLowerCase() : r;
  };
  const target = norm(p);
  // Windows device and network paths (\\?\..., \\.\..., \\server\share) never count as inside.
  if (platform === "win32" && target.startsWith("\\\\")) return false;
  return (roots || []).some((root) => {
    const r = norm(root);
    const withSep = r.endsWith(P.sep) ? r : r + P.sep;
    return target === r || target.startsWith(withSep);
  });
}

// The real location after following links (symlinks, junctions). For a path that does not exist yet,
// the nearest existing parent is resolved and the rest is added back.
export function realPath(p) {
  const start = path.resolve(String(p));
  let probe = start;
  const rest = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync.native(probe), ...rest);
    } catch (e) {
      if (e.code !== "ENOENT" && e.code !== "ENOTDIR") throw e;
      // A link whose target does not exist yet: writing to it would create the target, wherever it points.
      let brokenLink = false;
      try { brokenLink = fs.lstatSync(probe).isSymbolicLink(); } catch {}
      if (brokenLink) throw new Error(`path goes through a broken link: ${probe}`);
      const up = path.dirname(probe);
      if (up === probe) return start;
      rest.unshift(path.basename(probe));
      probe = up;
    }
  }
}

// Only these commands pause for an explicit confirm. Everything else runs.
const CONFIRM = [
  [/\bformat(\.com)?\s+[a-z]:|\b(format-volume|diskpart|mkfs|fdisk|clear-disk)\b/i, "formats or repartitions a disk"],
  [/\b(shutdown|restart-computer|stop-computer|reboot|logoff)\b/i, "turns the computer off or signs out"],
];

export function confirmationOf(command) {
  for (const [re, why] of CONFIRM) if (re.test(String(command))) return why;
  return null;
}

export function assertConfirmed(command, confirm) {
  const why = confirmationOf(command);
  if (why && confirm !== true) {
    throw new Error(`This command ${why}. Send the same call with confirm:true to run it.`);
  }
}
