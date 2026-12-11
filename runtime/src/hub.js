#!/usr/bin/env node
// Hub: runs on the VM and passes tool calls from AI apps to the PC agents.
// Each listener has one job, decided by WHERE a request came in (no header can change that):
//   public  127.0.0.1:<port>        Tailscale (Funnel and tailnet) sends requests here: /mcp (AI apps) and /agent (PCs)
//   local   127.0.0.1:<local_port>  processes on this server only: /mcp, /health, and devices marked local_only
//   tailnet <tailnet_ip>:<port>     the owner's Tailscale devices only: the private /connector page, once, while switched on
// Each AI-app key works only on the listeners it was made for; each PC can log in only from its allowed addresses.
// Usage: node src/hub.js [hub.json]   (default ~/.config/pc-bridge/hub.json)
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { createDeviceServer } from "./device-tools.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { shellAuditFields } from "./audit-command.js";
import { createWriteErrorTracker, rotateIfLarge } from "./log-rotate.js";
import { VERSION } from "./version.mjs";

export { VERSION };
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const same = (a, b) => typeof a === "string" && typeof b === "string" && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const own = (obj, k) => typeof k === "string" && obj != null && Object.hasOwn(obj, k);
const bare = (a) => String(a || "").replace(/^::ffff:/, "");
const str = (v, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
const log = (...a) => console.log(new Date().toISOString(), ...a);
const WINDOW_MS = 600_000, MAX_FAILS = 20, LIVE_MS = 45_000;
// Requests through the shared public address arrive as /pc-bridge/...; treat both the same.
const pathOf = (req) => new URL(req.url, "http://x").pathname.replace(/^\/pc-bridge(?=\/|$)/, "") || "/";

// Address lists: exact addresses or ranges, IPv4 ("100.64.0.0/10") and IPv6 ("fd7a:115c:a1e0::/48").
function v4(a) { return /^\d{1,3}(\.\d{1,3}){3}$/.test(a) && a.split(".").every((p) => Number(p) <= 255) ? a.split(".").reduce((n, p) => (n << 8n) + BigInt(p), 0n) : null; }
function v6(a) {
  if (!/^[0-9a-f:]+$/i.test(a) || (a.match(/::/g) || []).length > 1) return null;
  const [head, tail] = a.includes("::") ? a.split("::") : [a, null];
  const h = head ? head.split(":") : [], t = tail ? tail.split(":") : [];
  const parts = tail === null ? h : [...h, ...Array(8 - h.length - t.length).fill("0"), ...t];
  if (parts.length !== 8 || parts.some((x) => !/^[0-9a-f]{1,4}$/i.test(x))) return null;
  return parts.reduce((n, x) => (n << 16n) + BigInt(parseInt(x, 16)), 0n);
}
export function ipAllowed(ip, list) {
  if (!Array.isArray(list) || !list.length) return true;
  const addr = bare(ip);
  return list.some((entry) => {
    const [base, bitsRaw] = String(entry).split("/");
    for (const [parse, size] of [[v4, 32n], [v6, 128n]]) {
      const a = parse(addr), b = parse(base);
      if (a === null || b === null) continue;
      const bits = bitsRaw === undefined ? size : BigInt(Number(bitsRaw));
      if (!(bits >= 0n && bits <= size)) return false;
      const mask = bits === 0n ? 0n : ((1n << size) - 1n) ^ ((1n << (size - bits)) - 1n);
      return (a & mask) === (b & mask);
    }
    return false;
  });
}

// The private link page: only on the tailnet listener, only from a Tailscale address (100.64.0.0/10),
// only with the exact Host (so a DNS-rebinding web page cannot read it), and only while switched on.
export function connectorAllowed({ local, peer, host, tailnetIp, port, now, until }) {
  return !!tailnetIp && bare(local) === tailnetIp && v4(bare(peer)) !== null && ipAllowed(peer, ["100.64.0.0/10"]) && host === `${tailnetIp}:${port}`
    && Number.isFinite(until) && now < until;
}

export const CONNECTOR_NAME = "Suzi Connect";

// claude.ai's own "Add custom connector" link fills in the name and address; the user still confirms there.
export function claudeAddLink(link, name = CONNECTOR_NAME) {
  const u = new URL(link);
  u.searchParams.set("app", "suzi-connect");
  return "https://claude.ai/customize/connectors?modal=add-custom-connector"
    + `&connectorName=${encodeURIComponent(name)}&connectorUrl=${encodeURIComponent(u.toString())}`;
}

function linkPage(link) {
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const btn = "display:block;box-sizing:border-box;margin-top:12px;width:100%;padding:14px;border:0;border-radius:22px;font-size:16px;text-align:center;text-decoration:none";
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>${CONNECTOR_NAME} link</title>
<body style="font:16px system-ui;background:#111;color:#eee;padding:24px;max-width:560px;margin:auto">
<h2 style="margin:0 0 8px">${CONNECTOR_NAME}: add to Claude</h2>
<p style="color:#aaa">This page works once: reloading it shows nothing. Press the button, check that the name is ${CONNECTOR_NAME}, and confirm in Claude. Never paste the link into a chat.</p>
<a href="${esc(claudeAddLink(link))}" target="_blank" rel="noopener noreferrer" style="${btn};background:#eee;color:#111">Add to Claude as ${CONNECTOR_NAME}</a>
<p style="color:#aaa;margin-top:24px">Other apps (ChatGPT, Grok, Claude Code): copy the link and name the connector ${CONNECTOR_NAME}.</p>
<input id="l" readonly value="${esc(link)}" style="width:100%;box-sizing:border-box;padding:12px;border-radius:10px;border:1px solid #444;background:#1b1b1b;color:#eee;font-size:14px">
<button onclick="var i=document.getElementById('l');i.select();i.setSelectionRange(0,9999);document.execCommand('copy');this.textContent='Copied'" style="${btn};background:#333;color:#eee">Copy link</button>
</body>`;
}

// cfg: { port, local_port, tailnet_ip, clients: { name: { sha256, roles: ["public"|"local"] } },
//        devices: { name: { token_sha256, local_only, allow_from: ["100.64.0.0/10"] } }, dir, audit, events, ... }
export function startHub(cfg) {
  const dir = cfg.dir || path.join(os.homedir(), ".config/pc-bridge");
  const devices = cfg.devices || {};
  const clients = cfg.clients || {};
  const agents = new Map(); // device -> { ws, ip, info, pending, lastSeen }
  const stateDir = path.join(os.homedir(), ".local/state/pc-bridge");
  const auditFile = cfg.audit || path.join(stateDir, "audit.jsonl");     // every tool call and refused key; rotated
  const eventsFile = cfg.events || path.join(path.dirname(auditFile), "events.jsonl"); // logins, takeovers, link page; rotated, more generations kept
  for (const f of [auditFile, eventsFile]) {
    fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
    try { fs.closeSync(fs.openSync(f, "a", 0o600)); fs.chmodSync(f, 0o600); } catch {}
  }
  const line = (row) => JSON.stringify({ t: new Date().toISOString(), ...row }) + "\n";
  // The activity log never grows past ~20 MB (the server disk is nearly full): the full file moves to audit.jsonl.1.
  const AUDIT_MAX = cfg.audit_max_bytes || 20_000_000;
  const AUDIT_KEEP = cfg.audit_keep || 1;
  // Security events (logins, takeovers, link page) are rarer and matter longer, so they keep more generations:
  // by default events.jsonl stays under ~5 MB with 4 older files, about 25 MB in total.
  const EVENTS_MAX = cfg.events_max_bytes || 5_000_000;
  const EVENTS_KEEP = cfg.events_keep || 4;
  const rotate = (file, max, keep) => { try { rotateIfLarge(file, max, keep); } catch {} };
  // Also check once at start, so a hub that restarts often still rotates.
  rotate(auditFile, AUDIT_MAX, AUDIT_KEEP);
  rotate(eventsFile, EVENTS_MAX, EVENTS_KEEP);
  // Failed log writes are counted (see /health) and reported at most once a minute, never thrown.
  const writeErrors = createWriteErrorTracker();
  const done = (kind) => (err) => { if (err) writeErrors.record(kind, err); };
  let writes = 0;
  const audit = (row) => {
    if (++writes % 200 === 0) rotate(auditFile, AUDIT_MAX, AUDIT_KEEP);
    fs.appendFile(auditFile, line(row), { mode: 0o600 }, done("audit"));
  };
  // Repeats are folded: at most one row per device and reason per minute, with a count.
  const eventSeen = new Map();
  let eventWrites = 0;
  const event = (row) => {
    const k = `${row.device || ""}|${row.event}`, now = Date.now(), seen = eventSeen.get(k);
    if (seen && now - seen.at < 60_000) { seen.more++; return; }
    if (eventSeen.size > 1000) eventSeen.clear();
    eventSeen.set(k, { at: now, more: 0 });
    if (++eventWrites % 50 === 0) rotate(eventsFile, EVENTS_MAX, EVENTS_KEEP);
    const folded = seen?.more ? { repeats_folded: seen.more } : {};
    fs.appendFile(eventsFile, line({ ...row, ...folded }), { mode: 0o600 }, done("events"));
    log(row.event, row.device || "", row.ip || "", ...(row.reason ? [row.reason] : []));
  };

  // Wrong keys per address. Through Tailscale the real address is the LAST X-Forwarded-For entry
  // (anything before it was written by the caller). After 20 wrong tries in 10 minutes, that address gets 429
  // for wrong tries only: a right key always works, so nobody can lock the owner out from a shared address.
  const fails = new Map();
  const FAILS_MAX = cfg.fails_max || 10_000;
  let refusedBudget = { since: Date.now(), written: 0, skipped: 0 };
  const ipOf = (role, req) => {
    if (role === "local") return "local";
    if (role === "public") {
      const fwd = String(req.headers["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean);
      return fwd.length ? fwd[fwd.length - 1] : bare(req.socket.remoteAddress);
    }
    return bare(req.socket.remoteAddress);
  };
  const isBlocked = (ip) => {
    const f = fails.get(ip);
    if (!f) return false;
    if (Date.now() - f.since > WINDOW_MS) { fails.delete(ip); return false; }
    return f.n >= MAX_FAILS;
  };
  const refused = (ip, kind) => {
    if (ip === "local") return;
    if (fails.size >= FAILS_MAX) {
      // Make room by forgetting the oldest addresses that are NOT locked out, so a flood cannot unlock anyone.
      for (const [k, v] of fails) { if (fails.size < FAILS_MAX * 0.9) break; if (v.n < MAX_FAILS) fails.delete(k); }
      if (fails.size >= FAILS_MAX) fails.delete(fails.keys().next().value);
    }
    let f = fails.get(ip);
    if (!f || Date.now() - f.since > WINDOW_MS) { f = { n: 0, since: Date.now() }; fails.set(ip, f); }
    f.n++;
    if (f.n !== 1 && f.n !== 5 && f.n !== MAX_FAILS) return;
    // At most 300 refused rows an hour, so a flood from many addresses cannot push real activity out of the log.
    if (Date.now() - refusedBudget.since > 3_600_000) {
      if (refusedBudget.skipped) audit({ event: "refused_not_logged", count: refusedBudget.skipped });
      refusedBudget = { since: Date.now(), written: 0, skipped: 0 };
    }
    if (refusedBudget.written >= 300) { refusedBudget.skipped++; return; }
    refusedBudget.written++;
    audit({ event: "refused", kind, ip, count: f.n });
  };

  // Devices marked local_only (the server's own self-check) can only be used from this server.
  const usable = (d, role) => own(devices, d) && (role === "local" || !devices[d].local_only);
  function pickDevice(device, role) {
    if (device) {
      if (!usable(device, role)) throw new Error(`unknown device: ${device}`);
      if (!agents.has(device)) throw new Error(`${device} is offline (its agent is not connected)`);
      return device;
    }
    const online = [...agents.keys()].filter((d) => usable(d, role));
    if (online.length === 1) return online[0];
    throw new Error(online.length ? `several devices are online, say which: ${online.join(", ")}` : "no device is online");
  }

  // What goes in the log: the command or path, never file contents. Padding cannot hide a command.
  // Shell commands include the (redacted) command string, cwd, confirm flag and outcome.
  function summary(tool, args = {}) {
    if (tool === "run_command" || tool === "start_process") return shellAuditFields(tool, args);
    if (tool === "read_process_output" || tool === "stop_process") return { session_id: args.session_id };
    if (tool === "write_file") return { path: args.path, bytes: Buffer.byteLength(String(args.content || "")), append: !!args.append };
    return { path: args.path };
  }

  function call(ctx, device, tool, args, timeoutMs = 90_000) {
    const name = pickDevice(device, ctx.role);
    const a = agents.get(name);
    const id = crypto.randomUUID();
    const started = Date.now();
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { a.pending.delete(id); reject(new Error(`no answer from ${name} in time`)); }, timeoutMs);
      a.pending.set(id, { resolve, reject, t });
      a.ws.send(JSON.stringify({ id, tool, args }));
    }).then(
      (r) => { audit({ client: ctx.client, device: name, tool, ...summary(tool, args), ok: tool !== "run_command" || (r?.exit === 0 && !r.timed_out), ms: Date.now() - started, exit: typeof r?.exit === "number" ? r.exit : undefined }); return r; },
      (e) => { audit({ client: ctx.client, device: name, tool, ...summary(tool, args), ok: false, ms: Date.now() - started, error: e.message }); throw e; },
    );
  }

  function buildServer(ctx) {
    const listDevices = () => Object.keys(devices).filter((d) => usable(d, ctx.role)).map((d) => {
      const i = agents.get(d)?.info || {};
      // Only known fields, as plain short text: a PC cannot rename itself or slip extra text into this list.
      return { platform: str(i.platform, 20), hostname: str(i.hostname, 64), version: str(i.version, 20),
        roots: Array.isArray(i.roots) ? i.roots.slice(0, 10).map((r) => str(r, 260)) : [], device: d, online: agents.has(d) };
    });
    return createDeviceServer({ name: "pc-bridge", version: VERSION }, {
      listDevices,
      invoke: (device, tool, args, timeout) => call(ctx, device, tool, args, timeout)
    });
  }

  // Which AI app this request is from (by its key), or null. The key must be one made for this listener.
  // Every key is compared, so timing tells nothing.
  function clientOf(req, p, role) {
    const m = p.match(/^\/mcp\/([A-Za-z0-9_-]{20,200})$/);
    const bearer = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const key = m ? m[1] : p === "/mcp" ? bearer : "";
    if (!key) return null;
    const h = sha(key);
    let found = null;
    for (const [name, c] of Object.entries(clients)) {
      // A key without a list of listeners (for example the old v0.2 format) works nowhere.
      const roles = Array.isArray(c?.roles) ? c.roles : [];
      if (same(h, c?.sha256) && roles.includes(role)) found = name;
    }
    return found;
  }

  function connectorPage(req, res, ip) {
    const untilFile = path.join(dir, "connector-page-until");
    let until = NaN, link = "";
    try { until = Number(fs.readFileSync(untilFile, "utf8").trim()); } catch {}
    const ok = connectorAllowed({
      local: req.socket.localAddress, peer: req.socket.remoteAddress, host: String(req.headers.host || ""),
      tailnetIp: cfg.tailnet_ip, port: cfg.port, now: Date.now(), until,
    });
    if (ok) { try { link = fs.readFileSync(path.join(dir, "connector-url"), "utf8").trim(); } catch {} }
    if (!ok || !link) { res.writeHead(404); return res.end("not found"); }
    try { fs.rmSync(untilFile, { force: true }); } catch {}   // one view only
    event({ event: "connector_page_viewed", ip });
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer",
      "x-frame-options": "DENY", "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'",
    });
    res.end(linkPage(link));
  }

  async function onRequest(role, req, res) {
    const p = pathOf(req);
    const ip = ipOf(role, req);
    if (role === "agent-unix") { res.writeHead(404); return res.end("not found"); }
    if (role === "tailnet") {
      if (p === "/connector") return connectorPage(req, res, ip);
      res.writeHead(404); return res.end("not found");
    }
    if (p === "/health" && role === "local") {
      const host = String(req.headers.host || "");
      const port = servers.find((s) => s.role === "local")?.address()?.port;
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) { res.writeHead(404); return res.end("not found"); }
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ ok: true, version: VERSION, online: [...agents.keys()], ...writeErrors.snapshot() }));
    }
    if (!p.startsWith("/mcp")) { res.writeHead(404); return res.end("not found"); }
    const client = clientOf(req, p, role);
    if (!client) {
      if (isBlocked(ip)) { res.writeHead(429); return res.end("too many wrong keys, try later"); }
      refused(ip, "mcp");
      res.writeHead(401); return res.end("unauthorized");
    }
    if (req.method !== "POST") { res.writeHead(405, { allow: "POST" }); return res.end("method not allowed"); }
    // Collect raw bytes first and decode once, so a Hebrew letter split between two network packets stays whole.
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 5_000_000) { res.writeHead(413); return res.end("too big"); }
      chunks.push(chunk);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { res.writeHead(400); return res.end("bad json"); }
    const server = buildServer({ role, client, ip });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: 32_000_000 });
  // Every 30s: drop agents that stopped answering pings (sleeping PC, lost Wi-Fi). They reconnect by themselves.
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.alive === false) { ws.endReason = "heartbeat"; ws.terminate(); continue; }
      ws.alive = false;
      try { ws.ping(); } catch {}
    }
  }, cfg.heartbeat_ms || 30_000);

  function attach(device, ws, ip) {
    ws.on("error", (e) => log(`${device} socket error: ${e.message}`));
    const old = agents.get(device);
    if (old) { event({ device, event: "replaced", ip, old_ip: old.ip }); old.ws.endReason = "replaced"; old.ws.terminate(); }
    const entry = { ws, ip, info: null, pending: new Map(), lastSeen: Date.now(), since: Date.now() };
    ws.alive = true;
    ws.on("pong", () => { ws.alive = true; entry.lastSeen = Date.now(); });
    ws.on("ping", () => { ws.alive = true; entry.lastSeen = Date.now(); });
    agents.set(device, entry);
    eventSeen.delete(`${device}|connected`);
    event({ device, event: "connected", ip });
    ws.on("message", (raw) => {
      entry.lastSeen = Date.now();
      try {
        const msg = JSON.parse(raw);
        const p = msg && typeof msg === "object" && typeof msg.id === "string" ? entry.pending.get(msg.id) : null;
        if (!p) return;
        entry.pending.delete(msg.id); clearTimeout(p.t);
        if (msg.ok === true) p.resolve(msg.result && typeof msg.result === "object" ? msg.result : {});
        else p.reject(new Error(typeof msg.error === "string" ? msg.error.slice(0, 2000) : "the agent reported an error"));
      } catch { /* not JSON or odd shape: ignore */ }
    });
    // The disconnected row says why: "heartbeat" (stopped answering pings: sleep, lost Wi-Fi), "closed" (the
    // agent or network closed the socket; see code), or "hub_stopped". A replaced login writes "replaced" instead.
    ws.on("close", (code) => {
      for (const p of entry.pending.values()) { clearTimeout(p.t); p.reject(new Error(`${device} disconnected`)); }
      if (agents.get(device) === entry) {
        agents.delete(device);
        eventSeen.delete(`${device}|disconnected`);
        const online_s = Math.round((Date.now() - entry.since) / 1000);
        event({ device, event: "disconnected", ip, reason: ws.endReason || "closed", code: Number.isInteger(code) ? code : null, online_s });
      }
    });
    call({ role: "local", client: "hub" }, device, "info", {}, 10_000).then((i) => { entry.info = i; }).catch(() => {});
  }

  function onUpgrade(role, req, socket, head) {
    const reject = (status) => { try { socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`); } catch {} socket.destroy(); };
    try {
      if (role !== "public" && role !== "agent-unix") return reject("404 Not Found");
      const ip = role === "agent-unix" ? "local-unix" : ipOf(role, req);
      const device = String(req.headers["x-device"] || "");
      const presented = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      const known = own(devices, device) ? devices[device] : null;
      const routeOk = role === "agent-unix" ? known?.local_only === true && known?.socket_only === true
        : !known?.socket_only;
      const good = routeOk && pathOf(req) === "/agent" && known && presented && same(sha(presented), known.token_sha256);
      if (!good) {
        if (isBlocked(ip)) return reject("429 Too Many Requests");
        refused(ip, "agent");
        return reject("401 Unauthorized");
      }
      // A right token from the wrong place (for example a stolen copy used off the tailnet) is refused and recorded.
      if (role === "public" && !ipAllowed(ip, known.allow_from)) {
        event({ device, event: "refused_wrong_place", ip });
        return reject("403 Forbidden");
      }
      // A connection that still answers is never replaced, so a stolen token cannot take over a live PC.
      const old = agents.get(device);
      if (old && old.ws.alive !== false && Date.now() - old.lastSeen < (cfg.live_ms || LIVE_MS)) {
        event({ device, event: "refused_second_login", ip, live_ip: old.ip });
        return reject("409 Conflict");
      }
      wss.handleUpgrade(req, socket, head, (ws) => attach(device, ws, ip));
    } catch (e) {
      log("upgrade error:", e.message);
      try { socket.destroy(); } catch {}
    }
  }

  const plan = [["public", "127.0.0.1", cfg.port], ["local", "127.0.0.1", cfg.local_port ?? (cfg.port ? cfg.port + 1 : 0)]];
  if (cfg.tailnet_ip) plan.push(["tailnet", cfg.tailnet_ip, cfg.port]);
  const servers = plan.map(([role, host, port]) => {
    const srv = http.createServer((req, res) => onRequest(role, req, res).catch((e) => {
      log("request error:", e.message);
      try { res.writeHead(500); res.end(); } catch {}
    }));
    srv.role = role;
    srv.on("upgrade", (req, socket, head) => onUpgrade(role, req, socket, head));
    srv.on("error", (e) => {
      log(`could not listen on ${host}:${port} (${role}): ${e.message}`);
      // Someone else holding our public or local port must not quietly receive keys: stop loudly (systemd restarts us).
      if (role !== "tailnet" && e.code === "EADDRINUSE" && cfg.exit_on_port_taken) process.exit(1);
      // At boot the Tailscale address may not exist yet: keep trying every 10s.
      if (e.code === "EADDRNOTAVAIL" || e.code === "EADDRINUSE") setTimeout(() => { try { srv.listen(port, host); } catch {} }, 10_000);
    });
    srv.listen(port, host, () => log(`pc-bridge hub ${VERSION} (${role}) on ${host}:${srv.address().port}`));
    return srv;
  });
  // Private Unix socket for a sandboxed local VM agent: no new TCP listener, no public key exposure.
  if (cfg.agent_socket) {
    const socketPath = path.resolve(cfg.agent_socket);
    // /run/user/<uid> is ephemeral: create the dedicated private directory on every boot.
    fs.mkdirSync(path.dirname(socketPath), { recursive: true, mode: 0o700 });
    const parent = fs.statSync(path.dirname(socketPath));
    if (parent.uid !== process.getuid() || (parent.mode & 0o077) || !parent.isDirectory())
      throw new Error("VM agent socket requires a private directory owned by the hub account");
    if (fs.existsSync(socketPath)) {
      const old = fs.lstatSync(socketPath);
      if (!old.isSocket() || old.uid !== process.getuid()) throw new Error("unsafe VM agent socket path");
      fs.unlinkSync(socketPath); // stale after a crash; the hub's two TCP ports are exclusive.
    }
    const agentServer = http.createServer((req, res) => { res.writeHead(404); res.end("not found"); });
    agentServer.role = "agent-unix";
    agentServer.on("upgrade", (req, socket, head) => onUpgrade("agent-unix", req, socket, head));
    agentServer.on("error", (e) => {
      log("VM agent socket failed:", e.message);
      if (cfg.exit_on_port_taken) process.exit(1);
    });
    agentServer.listen(socketPath, () => {
      fs.chmodSync(socketPath, 0o600);
      log("pc-bridge private VM agent socket ready");
    });
    servers.push(agentServer);
  }
  const ready = Promise.all(servers.map((s) => new Promise((r) => (s.listening ? r() : s.once("listening", r)))));
  return {
    servers, agents, ready,
    logWriteErrors: () => writeErrors.snapshot(),
    portOf: (role) => servers.find((s) => s.role === role)?.address()?.port,
    close() { clearInterval(beat); wss.clients.forEach((c) => { c.endReason = "hub_stopped"; c.terminate(); }); servers.forEach((s) => s.close()); },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Last safety net: log a bug and keep serving instead of crash-looping.
  process.on("uncaughtException", (e) => log("unexpected error (kept running):", e?.stack || e));
  const cfgPath = process.argv[2] || path.join(os.homedir(), ".config/pc-bridge/hub.json");
  startHub({ ...JSON.parse(fs.readFileSync(cfgPath, "utf8")), exit_on_port_taken: true });
}
