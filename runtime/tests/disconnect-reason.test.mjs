import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { WebSocket } from "ws";
import { makeHub, rnd, waitFor } from "./helpers.js";

const rows = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const disconnects = (tmp) => rows(path.join(tmp, "events.jsonl")).filter((r) => r.event === "disconnected");

function login(pub, secret, opts = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${pub}/agent`, { headers: { "x-device": "pc", authorization: `Bearer ${secret}` }, ...opts });
  return new Promise((res, rej) => { ws.once("open", () => res(ws)); ws.once("error", rej); });
}

test("an agent that stops answering pings is logged as disconnected with reason heartbeat", async (t) => {
  const secret = rnd();
  const { hub, pub, tmp } = await makeHub({ pc: { secret } }, { heartbeat_ms: 100 });
  t.after(() => hub.close());
  // autoPong: false makes the client ignore the hub's pings, like a sleeping PC.
  const ws = await login(pub, secret, { autoPong: false });
  t.after(() => ws.terminate());
  assert.ok(await waitFor(() => disconnects(tmp).length === 1), "a disconnected row is written");
  const [row] = disconnects(tmp);
  assert.equal(row.device, "pc");
  assert.equal(row.reason, "heartbeat");
  assert.equal(row.code, 1006);
  assert.equal(typeof row.ip, "string");
  assert.ok(Number.isInteger(row.online_s) && row.online_s >= 0);
  assert.equal(hub.agents.has("pc"), false);
});

test("an agent that closes its socket is logged with reason closed and its close code", async (t) => {
  const secret = rnd();
  const { hub, pub, tmp } = await makeHub({ pc: { secret } });
  t.after(() => hub.close());
  const ws = await login(pub, secret);
  assert.ok(await waitFor(() => hub.agents.has("pc")));
  ws.close(1000, "bye");
  assert.ok(await waitFor(() => disconnects(tmp).length === 1), "a disconnected row is written");
  const [row] = disconnects(tmp);
  assert.equal(row.reason, "closed");
  assert.equal(row.code, 1000);
});

test("a hub that shuts down logs its agents as hub_stopped", async (t) => {
  const secret = rnd();
  const { hub, pub, tmp } = await makeHub({ pc: { secret } });
  const ws = await login(pub, secret);
  t.after(() => ws.terminate());
  assert.ok(await waitFor(() => hub.agents.has("pc")));
  hub.close();
  assert.ok(await waitFor(() => disconnects(tmp).length === 1), "a disconnected row is written");
  assert.equal(disconnects(tmp)[0].reason, "hub_stopped");
});
