import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { startHub } from "../src/hub.js";

export const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const rnd = () => crypto.randomBytes(24).toString("base64url");
export const txt = (r) => r.content[0].text;

export async function waitFor(fn, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleep(50); }
  return false;
}

// A hub on random ports with one AI-app key ("app") and the given devices ({ name: { secret, local_only } }).
export async function makeHub(devices = {}, extra = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pcb-"));
  const key = rnd();
  const devCfg = Object.fromEntries(Object.entries(devices).map(([n, d]) => [n, { token_sha256: sha(d.secret), ...(d.local_only ? { local_only: true } : {}) }]));
  const cfg = { port: 0, local_port: 0, clients: { app: { sha256: sha(key), roles: ["public", "local"] } }, devices: devCfg, dir: tmp, audit: path.join(tmp, "audit.jsonl"), ...extra };
  const hub = startHub(cfg);
  await hub.ready;
  return { hub, key, tmp, cfg, pub: hub.portOf("public"), loc: hub.portOf("local") };
}

export async function mcp(port, key) {
  const c = new Client({ name: "test", version: "1" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp/${key}`)));
  return c;
}

// Raw POST to the MCP endpoint; returns the HTTP status.
export function post(port, key, headers = {}) {
  return fetch(`http://127.0.0.1:${port}/mcp/${key}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  }).then(async (r) => { await r.text(); return r.status; });
}
