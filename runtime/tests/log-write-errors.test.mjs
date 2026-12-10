import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { WebSocket } from "ws";
import { createWriteErrorTracker } from "../src/log-rotate.js";
import { makeHub, post, rnd, waitFor } from "./helpers.js";

const tmpdir = () => fs.mkdtempSync(path.join(os.tmpdir(), "pcb-lwe-"));
const health = (loc) => fetch(`http://127.0.0.1:${loc}/health`).then((r) => r.json());

test("the tracker counts every failure but warns at most once a minute", () => {
  let t = 1_000_000;
  const warnings = [];
  const tr = createWriteErrorTracker({ warn: (...a) => warnings.push(a.join(" ")), now: () => t });
  assert.deepEqual(tr.snapshot(), { log_write_errors: { audit: 0, events: 0 }, last_log_write_error: null });
  const enospc = Object.assign(new Error("no space"), { code: "ENOSPC" });
  tr.record("audit", enospc);
  tr.record("audit", enospc);
  tr.record("events", Object.assign(new Error("denied"), { code: "EACCES" }));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /log write failed: audit ENOSPC/);
  t += 61_000;
  tr.record("audit", enospc);
  assert.equal(warnings.length, 2);
  assert.match(warnings[1], /2 more failed writes since the last warning/);
  const s = tr.snapshot();
  assert.deepEqual(s.log_write_errors, { audit: 3, events: 1 });
  assert.equal(s.last_log_write_error.log, "audit");
  assert.equal(s.last_log_write_error.code, "ENOSPC");
  s.log_write_errors.audit = 99;
  assert.equal(tr.snapshot().log_write_errors.audit, 3, "snapshot is a copy");
});

test("a healthy hub reports zero log write errors in /health", async (t) => {
  const { hub, loc } = await makeHub();
  t.after(() => hub.close());
  const h = await health(loc);
  assert.equal(h.ok, true);
  assert.deepEqual(h.log_write_errors, { audit: 0, events: 0 });
  assert.equal(h.last_log_write_error, null);
});

test("failed audit and event writes are counted and shown in /health, and the hub keeps working", async (t) => {
  // A directory where the log file should be makes every append fail on every OS (EISDIR / EPERM),
  // which also works when the tests run as root (a read-only file would not).
  const dir = tmpdir();
  const audit = path.join(dir, "audit.jsonl"), events = path.join(dir, "events.jsonl");
  fs.mkdirSync(audit); fs.mkdirSync(events);
  const secret = rnd();
  const { hub, pub, loc } = await makeHub({ pc: { secret } }, { audit, events });
  t.after(() => hub.close());

  // A wrong AI-app key writes a "refused" audit row.
  assert.equal(await post(pub, "wrong-key"), 401);
  // A device login writes a "connected" event row.
  const ws = new WebSocket(`ws://127.0.0.1:${pub}/agent`, { headers: { "x-device": "pc", authorization: `Bearer ${secret}` } });
  t.after(() => ws.terminate());
  await new Promise((res, rej) => { ws.once("open", res); ws.once("error", rej); });

  assert.ok(await waitFor(() => { const e = hub.logWriteErrors().log_write_errors; return e.audit >= 1 && e.events >= 1; }));
  const h = await health(loc);
  assert.equal(h.ok, true);
  assert.deepEqual(h.online, ["pc"]);
  assert.ok(h.log_write_errors.audit >= 1);
  assert.ok(h.log_write_errors.events >= 1);
  assert.ok(["audit", "events"].includes(h.last_log_write_error.log));
  assert.equal(typeof h.last_log_write_error.code, "string");
  assert.ok(!Number.isNaN(Date.parse(h.last_log_write_error.t)));
});
