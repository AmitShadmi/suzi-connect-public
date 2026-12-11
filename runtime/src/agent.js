#!/usr/bin/env node
// PC agent: runs on the computer, dials OUT to the hub over TLS, runs the tools the hub asks for.
// Usage: node agent.js [config.json]   (default ~/.pc-bridge/agent.json)
// Config: see examples/agent.example.json. roots are the only folders the file tools may use.
import { WebSocket } from "ws";
import { spawn } from "node:child_process";
import { makeDcTools } from "./dc-tools.js";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertConfirmed, insideRoots, realPath } from "./policy.js";
import { VERSION } from "./version.mjs";

export { VERSION };
const MAX_OUT = 100_000;      // characters of command output sent back
const MAX_READ = 1_000_000;   // bytes per file read (text only)
const MAX_IMAGE = 5_000_000;  // bytes per picture (read_image)
const IMAGE_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp" };
const PROCESS_ACTIVE_LIMIT = 4;
const PROCESS_RETAIN_LIMIT = 20;
const PROCESS_OUTPUT_LIMIT = 120_000;
const PROCESS_READ_LIMIT = 20_000;
const PROCESS_RETAIN_MS = 300_000;
const WIN = process.platform === "win32";
// Full system paths: Windows would otherwise look in the command's folder first, so a planted
// powershell.exe (for example in Downloads) could run instead of the real one.
const SYSTEM32 = path.join(process.env.SystemRoot || "C:\\Windows", "System32");
const POWERSHELL = path.join(SYSTEM32, "WindowsPowerShell", "v1.0", "powershell.exe");
// A minimal MCP environment may omit the module path Windows PowerShell 5.1
// expects at startup. Use the installed PowerShell 7 on these hosts, if available.
// Never search the caller's working directory for a shell.
const programFiles = process.env.ProgramFiles || process.env.PROGRAMFILES;
const pwsh7 = WIN && programFiles && path.isAbsolute(programFiles)
  ? path.join(programFiles, "PowerShell", "7", "pwsh.exe") : null;
const SHELL = WIN && !process.env.PSModulePath && pwsh7 && existsSync(pwsh7) ? pwsh7 : POWERSHELL;
const TASKKILL = path.join(SYSTEM32, "taskkill.exe");

const log = (...a) => console.log(new Date().toISOString(), ...a);
const capped = (s) => (s.length > MAX_OUT ? s.slice(0, MAX_OUT) + `\n[cut: ${s.length - MAX_OUT} more characters]` : s);

// The 21/10/2026 Node.js security release fixed TLS checks and the certificate list the agent relies on.
export function nodePatched(version = process.version) {
  const [maj, min, pat] = String(version).replace(/^v/, "").split(".").map(Number);
  if (maj === 22) return min > 23 || (min === 23 && pat >= 4);
  if (maj === 24) return min > 22 || (min === 22 && pat >= 1);
  if (maj === 26) return min > 12 || (min === 12 && pat >= 1);
  return maj > 26 && maj % 2 === 0;
}

// Only TLS (wss://) to the hub, so nobody on the same Wi-Fi can pose as the hub and send commands.
// Plain ws:// is allowed only to this computer itself (tests, the server's own self-check).
export function hubAllowed(u) {
  let url;
  try { url = new URL(u); } catch { return false; }
  if (url.protocol === "wss:") return true;
  // The Linux VM agent is isolated from TCP: only this specific Unix socket is accepted.
  if (url.protocol === "ws+unix:") return process.platform !== "win32" && !url.hostname
    && url.pathname === "/tmp/bridge/agent.sock:/agent" && !url.search && !url.hash;
  return url.protocol === "ws:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
}

// PowerShell gets the command base64-encoded, so quotes and Hebrew survive, and it answers in UTF-8.
export function windowsArgs(command) {
  const systemCommands = "$env:Path=[Environment]::SystemDirectory+[IO.Path]::PathSeparator+$env:Path;" +
    "if (($env:PATHEXT -split ';') -notcontains '.EXE') {$env:PATHEXT='.EXE;'+$env:PATHEXT};";
  const prelude = systemCommands + "$ProgressPreference='SilentlyContinue';try{[Console]::OutputEncoding=[Text.Encoding]::UTF8}catch{};$OutputEncoding=[Text.Encoding]::UTF8;";
  return ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(prelude + command, "utf16le").toString("base64")];
}

// Windows PowerShell 5.1 needs its built-in module directory when the stdio
// client omits PSModulePath. PowerShell 7 computes its own version-specific defaults.
function spawnCommand(bin, args, cwd, stdin = false) {
  const env = WIN && bin === POWERSHELL && !process.env.PSModulePath
    ? { ...process.env, PSModulePath: path.join(SYSTEM32, "WindowsPowerShell", "v1.0", "Modules") }
    : process.env;
  return spawn(bin, args, { cwd, env, windowsHide: true, detached: !WIN, stdio: [stdin ? "pipe" : "ignore", "pipe", "pipe"] });
}

// Stop the command and everything it started.
function killTree(child) {
  try {
    if (WIN) spawn(TASKKILL, ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }).on("error", () => {});
    else process.kill(-child.pid, "SIGKILL");
  } catch { try { child.kill("SIGKILL"); } catch {} }
}

export function protectedPaths(configDir, extra = []) {
  const home = os.homedir();
  return [configDir, path.join(home, ".ssh"), ...(WIN
    ? [path.join(home, "AppData"), path.join(home, "Documents", "WindowsPowerShell"), path.join(home, "Documents", "PowerShell"),
       path.join(home, "OneDrive", "Documents", "WindowsPowerShell"), path.join(home, "OneDrive", "Documents", "PowerShell")]
    : [path.join(home, ".config", "pc-bridge"), path.join(home, ".bashrc"), path.join(home, ".profile")]), ...extra];
}

export function makeHandlers(cfg) {
  const roots = cfg.roots || [];
  const realRoots = roots.map((r) => realPath(r));
  const deny = (cfg.deny || []).map((d) => realPath(d));
  // A path must be inside an allowed folder both as written and after following links.
  const needRoot = (p) => {
    if (typeof p !== "string" || !p) throw new Error("path is required");
    const plain = path.resolve(roots[0] || ".", p);
    if (!insideRoots(plain, roots)) throw new Error(`path is outside the allowed folders: ${p}`);
    const real = realPath(plain);
    if (!insideRoots(real, realRoots)) throw new Error(`path leads outside the allowed folders through a link: ${p}`);
    if (deny.length && insideRoots(real, deny)) throw new Error(`this folder is protected: choose a project folder outside protected system and credential directories: ${p}`);
    return real;
  };

  // A DC-like long-running command is a bounded session, not arbitrary access to an OS PID.
  // The opaque ID is never derived from a PID, a file path, or a command.
  const sessions = new Map();
  const validateCommand = (command, cwd, timeout_ms, confirm) => {
    if (typeof command !== "string" || !command) throw new Error("command is required");
    const stopWord = dc?.blocked(command);
    if (stopWord) throw new Error(`"${stopWord}" is on this computer's blockedCommands list (get_config shows it; set_config_value changes it)`);
    assertConfirmed(command, confirm);
    const dir = needRoot(cwd || roots[0]);
    const [bin, args] = WIN ? [SHELL, windowsArgs(command)] : ["/bin/bash", ["-lc", command]];
    const limit = Math.min(Math.max(Number(timeout_ms) || 60_000, 1000), 600_000);
    return { dir, bin, args, limit };
  };

  function pruneSessions() {
    for (const [id, s] of sessions) {
      if (s.done && Date.now() - s.completedAt >= PROCESS_RETAIN_MS) sessions.delete(id);
    }
    // Keep the newest completed outputs and NEVER evict a live command.
    const old = [...sessions].filter(([, s]) => s.done);
    while (old.length > PROCESS_RETAIN_LIMIT) sessions.delete(old.shift()[0]);
  }

  function getSession(id) {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) throw new Error("invalid session ID");
    pruneSessions();
    const session = sessions.get(id);
    if (!session) throw new Error("unknown or expired process session");
    return session;
  }

  async function start_process({ command, cwd, timeout_ms = 60_000, confirm = false }) {
    // Validate FIRST: a command that still needs confirm never occupies a session or starts a process.
    const { dir, bin, args, limit } = validateCommand(command, cwd, timeout_ms, confirm);
    pruneSessions();
    if ([...sessions.values()].filter((s) => !s.done).length >= PROCESS_ACTIVE_LIMIT)
      throw new Error("too many running process sessions (maximum four)");
    const child = spawnCommand(bin, args, dir, true);
    const sessionId = randomUUID();
    const session = { child, id: sessionId, command, startedAt: Date.now(), pid: child.pid || null, stdout: "", stderr: "", outCursor: 0, errCursor: 0,
      truncated: { stdout: false, stderr: false }, done: false, completedAt: 0, exit: null, timed_out: false, timer: null };
    sessions.set(sessionId, session);
    function append(stream, fragment) {
      const available = PROCESS_OUTPUT_LIMIT - session[stream].length;
      if (available <= 0) { session.truncated[stream] = true; return; }
      session[stream] += fragment.slice(0, available);
      if (fragment.length > available) session.truncated[stream] = true;
    }
    function finish(code, error) {
      if (session.done) return;
      session.done = true;
      session.completedAt = Date.now();
      session.exit = Number.isInteger(code) ? code : -1;
      if (error) append("stderr", String(error));
      clearTimeout(session.timer);
    }
    child.stdout?.setEncoding("utf8"); child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (v) => append("stdout", v));
    child.stderr?.on("data", (v) => append("stderr", v));
    child.on("error", (e) => finish(-1, e.message));
    child.on("close", (code) => finish(code));
    session.timer = setTimeout(() => { if (!session.done) { session.timed_out = true; killTree(child); } }, limit);
    session.timer.unref?.();
    // Quick commands can finish before this first response; longer commands return immediately.
    await new Promise((resolve) => setTimeout(resolve, 80));
    session.outCursor = session.stdout.length; session.errCursor = session.stderr.length;
    return { session_id: sessionId, pid: session.pid, running: !session.done,
      stdout: session.stdout, stderr: session.stderr, exit: session.done ? session.exit : null,
      timed_out: session.timed_out, truncated: { ...session.truncated } };
  }

  async function read_process_output({ session_id, pid, offset, length }) {
    const s = session_id ? getSession(session_id) : [...sessions.values()].find((x) => x.pid === Number(pid));
    if (!s) throw new Error(`no session ${session_id || `with PID ${pid}`}; list_sessions shows them`);
    if (offset !== undefined) {
      // Desktop Commander style: page through the whole output by line (negative offset = last lines).
      const all = s.stdout.split(/\r?\n/), lim = Math.max(1, Number(length) || 1000);
      const from = Number(offset) < 0 ? Math.max(0, all.length + Number(offset)) : Math.min(Number(offset) || 0, all.length);
      const part = Number(offset) < 0 ? all.slice(from) : all.slice(from, from + lim);
      return { session_id: s.id, pid: s.pid, running: !s.done, exit: s.done ? s.exit : null, stdout: part.join("\n"), stderr: s.stderr.slice(-4000),
        lines: { from, shown: part.length, total: all.length } };
    }
    // First output was already returned by start_process; consume only the NEW text.
    const fromOut = s.outCursor, fromErr = s.errCursor;
    const stdout = s.stdout.slice(fromOut, fromOut + PROCESS_READ_LIMIT);
    const stderr = s.stderr.slice(fromErr, fromErr + PROCESS_READ_LIMIT);
    s.outCursor += stdout.length; s.errCursor += stderr.length;
    return { session_id, pid: s.pid, running: !s.done, stdout, stderr, exit: s.done ? s.exit : null,
      timed_out: s.timed_out, truncated: { ...s.truncated }, unread: { stdout: s.stdout.length - s.outCursor, stderr: s.stderr.length - s.errCursor } };
  }

  async function stop_process({ session_id }) {
    const s = getSession(session_id);
    if (!s.done) killTree(s.child);
    return { session_id, stopping: !s.done, exit: s.done ? s.exit : null };
  }

  function closeSessions() {
    for (const s of sessions.values()) if (!s.done) { clearTimeout(s.timer); killTree(s.child); }
    sessions.clear();
  }

  async function run_command({ command, cwd, timeout_ms = 60_000, confirm = false }) {
    const { dir, bin, args, limit } = validateCommand(command, cwd, timeout_ms, confirm);
    return await new Promise((resolve) => {
      const child = spawnCommand(bin, args, dir);
      let out = "", err = "", timedOut = false;
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (d) => { if (out.length < MAX_OUT * 2) out += d; });
      child.stderr.on("data", (d) => { if (err.length < MAX_OUT * 2) err += d; });
      const t = setTimeout(() => { timedOut = true; killTree(child); }, limit);
      child.on("error", (e) => { clearTimeout(t); resolve({ exit: -1, timed_out: false, stdout: "", stderr: String(e.message) }); });
      child.on("close", (code) => { clearTimeout(t); resolve({ exit: code, timed_out: timedOut, stdout: capped(out), stderr: capped(err) }); });
    });
  }

  async function read_file({ path: p }) {
    const f = needRoot(p);
    const st = await fs.stat(f);
    if (!st.isFile()) throw new Error(`not a file: ${p}`);
    if (st.size > MAX_READ) throw new Error(`file is too big to read here (${st.size} bytes)`);
    const buf = await fs.readFile(f);
    if (buf.includes(0)) throw new Error(`this looks like a binary file, not text: ${p}`);
    return { path: f, size: st.size, content: buf.toString("utf8") };
  }

  // A picture (screenshot, chart, photo) for the AI app to look at. Same folder rules as read_file.
  async function read_image({ path: p }) {
    const f = needRoot(p);
    const mime = IMAGE_TYPES[path.extname(f).toLowerCase()];
    if (!mime) throw new Error(`not a picture this tool can show (png, jpg, gif, webp): ${p}`);
    const st = await fs.stat(f);
    if (!st.isFile()) throw new Error(`not a file: ${p}`);
    if (st.size > MAX_IMAGE) throw new Error(`picture is too big to show here (${st.size} bytes, limit ${MAX_IMAGE})`);
    return { path: f, size: st.size, mime, data: (await fs.readFile(f)).toString("base64") };
  }

  async function write_file({ path: p, content = "", append = false }) {
    if (typeof content !== "string") throw new Error("content must be text");
    const f = needRoot(p);
    await fs.mkdir(path.dirname(f), { recursive: true });
    const fold = (x) => (WIN ? x.toLowerCase() : x);
    if (fold(needRoot(path.dirname(f))) !== fold(path.dirname(f))) throw new Error(`path leads outside the allowed folders through a link: ${p}`);
    await (append ? fs.appendFile(f, content, "utf8") : fs.writeFile(f, content, "utf8"));
    return { path: f, written: Buffer.byteLength(content), append: !!append };
  }

  async function list_dir({ path: p }) {
    const d = needRoot(p || roots[0]);
    const items = await fs.readdir(d, { withFileTypes: true });
    const entries = [];
    for (const e of items.slice(0, 1000)) {
      let size = null;
      if (e.isFile()) { try { size = (await fs.stat(path.join(d, e.name))).size; } catch {} }
      entries.push({ name: e.name, type: e.isDirectory() ? "dir" : e.isFile() ? "file" : e.isSymbolicLink() ? "link" : "other", size });
    }
    return { path: d, count: items.length, entries };
  }

  async function info() {
    return { device: cfg.device, platform: process.platform, hostname: os.hostname(), roots, version: VERSION };
  }

  const dc = makeDcTools({ cfg: { ...cfg, version: VERSION, onRootsChanged: (r) => realRoots.splice(0, realRoots.length, ...r.map((x) => realPath(x))) }, roots, needRoot, sessions, getSession, killTree, read_image });
  const base = { run_command, start_process, read_process_output, stop_process, read_image, list_dir, ...dc.handlers };
  // Every tool call is counted for get_usage_stats / get_recent_tool_calls (kept on this computer only).
  const all = {};
  for (const [name, fn] of Object.entries(base)) {
    all[name] = async (args = {}) => {
      try { const r = await fn(args); dc.record(name, args, true, typeof r === "string" ? r : r?.text ?? r?.stdout ?? ""); return r; }
      catch (e) { dc.record(name, args, false, e?.message); throw e; }
    };
  }
  return { ...all, info, closeSessions };
}

export function startAgent(cfg) {
  const handlers = makeHandlers(cfg);
  const hubs = [].concat(cfg.hubs || cfg.hub || []);
  const bad = hubs.filter((u) => !hubAllowed(u));
  if (!hubs.length || bad.length) {
    throw new Error(`hub address must be wss://, local loopback ws:// or private VM Unix socket. Refused: ${bad.join(", ") || "no address given"}`);
  }
  let idx = 0, misses = 0, delay = 1000, stopped = false, current = null;

  function connect() {
    const url = hubs[idx];
    const ws = new WebSocket(url, {
      headers: { authorization: `Bearer ${cfg.token}`, "x-device": cfg.device },
      handshakeTimeout: 10_000,
      rejectUnauthorized: true,   // explicit: a bad certificate is never accepted, whatever the environment says
      maxPayload: 20_000_000,
    });
    current = ws;
    let opened = false, lastPong = Date.now(), timer = null;
    ws.on("open", () => {
      opened = true; misses = 0; delay = 1000;
      log(`connected to ${url} as ${cfg.device}`);
      timer = setInterval(() => {
        // A sleeping PC or a dropped Wi-Fi leaves a dead socket; notice it and reconnect.
        if (Date.now() - lastPong > 75_000) { log("hub went quiet, reconnecting"); ws.terminate(); return; }
        try { ws.ping(); } catch {}
      }, 25_000);
    });
    ws.on("pong", () => { lastPong = Date.now(); });
    ws.on("ping", () => { lastPong = Date.now(); });
    ws.on("message", async (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (!msg || typeof msg !== "object") return;
      let reply;
      try {
        if (typeof msg.tool !== "string" || !Object.hasOwn(handlers, msg.tool)) throw new Error(`unknown tool: ${String(msg.tool)}`);
        reply = { id: msg.id, ok: true, result: await handlers[msg.tool](msg.args && typeof msg.args === "object" ? msg.args : {}) };
      } catch (e) {
        reply = { id: msg.id, ok: false, error: String(e?.message || e) };
      }
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(reply));
    });
    ws.on("error", (e) => log(`connection error (${url}):`, e.message));
    ws.on("close", () => {
      clearInterval(timer);
      if (stopped) return;
      let wait = 1000;
      if (!opened) {
        // Could not get in: try the next hub address; after a full round, wait longer each time (max 60s).
        idx = (idx + 1) % hubs.length;
        misses++;
        if (misses % hubs.length === 0) { wait = delay; delay = Math.min(delay * 2, 60_000); }
      }
      log(`not connected; next try ${hubs[idx]} in ${wait / 1000}s`);
      setTimeout(connect, wait);
    });
  }

  connect();
  return { stop() { stopped = true; current?.terminate(); handlers.closeSessions(); } };
}

// Only one agent per computer: holding a local port is the lock (freed automatically when the process dies).
function holdLock(port) {
  return new Promise((resolve) => {
    const srv = net.createServer((s) => s.destroy());
    srv.once("error", () => resolve(false));
    srv.listen(port, "127.0.0.1", () => resolve(true));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cfgPath = path.resolve(process.argv[2] || process.env.PC_BRIDGE_AGENT_CONFIG || path.join(os.homedir(), ".pc-bridge", "agent.json"));
  // Exit code 4 = a problem that a restart cannot fix (the restart loop stops and the log says why).
  let cfg;
  try { cfg = JSON.parse(await fs.readFile(cfgPath, "utf8")); } catch { log(`agent.json is missing or not valid JSON (${cfgPath}); contents not shown`); process.exit(4); }
  for (const k of ["device", "token", "roots"]) if (!cfg[k]) { log(`agent.json is missing "${k}"`); process.exit(4); }
  // TLS checks matter only for a hub reached over TLS (every real PC); the server's self-test talks to 127.0.0.1.
  const usesTls = [].concat(cfg.hubs || cfg.hub || []).some((u) => String(u).startsWith("wss://"));
  if (usesTls && !nodePatched()) { log(`Node.js ${process.version} is missing the October 2026 security fixes; update Node.js, the agent will not run on it`); process.exit(4); }
  // Folders the file tools never touch: the agent's own folder (token, log), SSH keys, and places where a file would
  // start running by itself or hold sign-ins (AppData: Startup folder, browser profiles; PowerShell profiles).
  // A seatbelt for the file tools only: run_command still runs with the user's full rights.
  cfg.deny = protectedPaths(path.dirname(cfgPath), cfg.deny);
  if (!(await holdLock(cfg.lock_port || 47190))) { log("another pc-bridge agent is already running here; exiting"); process.exit(3); }
  log(`pc-bridge agent ${VERSION} starting; allowed folders: ${cfg.roots.join(", ")}`);
  const agent = startAgent(cfg);
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { agent.stop(); process.exit(0); });
}
