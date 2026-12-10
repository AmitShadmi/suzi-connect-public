import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rotateIfLarge } from "../src/log-rotate.js";
import { makeHub } from "./helpers.js";

const tmpdir = () => fs.mkdtempSync(path.join(os.tmpdir(), "pcb-rot-"));
const read = (f) => fs.readFileSync(f, "utf8");
const posix = process.platform !== "win32";

test("a small log is left alone", () => {
  const f = path.join(tmpdir(), "events.jsonl");
  fs.writeFileSync(f, "a\n");
  assert.equal(rotateIfLarge(f, 100, 3), false);
  assert.equal(read(f), "a\n");
  assert.equal(fs.existsSync(f + ".1"), false);
});

test("a missing log or a zero limit does nothing", () => {
  const dir = tmpdir();
  assert.equal(rotateIfLarge(path.join(dir, "missing.jsonl"), 10, 2), false);
  const f = path.join(dir, "events.jsonl");
  fs.writeFileSync(f, "x".repeat(50));
  assert.equal(rotateIfLarge(f, 0, 2), false);
  assert.equal(rotateIfLarge(f, undefined, 2), false);
  assert.equal(fs.existsSync(f + ".1"), false);
});

test("a large log shifts generations and drops the oldest", () => {
  const f = path.join(tmpdir(), "events.jsonl");
  fs.writeFileSync(f + ".1", "gen1\n");
  fs.writeFileSync(f + ".2", "gen2\n");
  fs.writeFileSync(f + ".3", "gen3\n");
  fs.writeFileSync(f, "x".repeat(200));
  assert.equal(rotateIfLarge(f, 100, 3), true);
  assert.equal(read(f), "");
  assert.equal(read(f + ".1"), "x".repeat(200));
  assert.equal(read(f + ".2"), "gen1\n");
  assert.equal(read(f + ".3"), "gen2\n");
  assert.equal(fs.existsSync(f + ".4"), false, "never keeps more than `keep` old files");
  if (posix) assert.equal(fs.statSync(f).mode & 0o777, 0o600);
});

test("keep=1 matches the old audit behaviour: one old file, overwritten", () => {
  const f = path.join(tmpdir(), "audit.jsonl");
  fs.writeFileSync(f + ".1", "older\n");
  fs.writeFileSync(f, "y".repeat(30));
  assert.equal(rotateIfLarge(f, 10, 1), true);
  assert.equal(read(f + ".1"), "y".repeat(30));
  assert.equal(fs.existsSync(f + ".2"), false);
  assert.equal(rotateIfLarge(f, 10), false, "the fresh empty file is not rotated again");
});

test("the hub rotates an oversized events.jsonl and audit.jsonl when it starts", async (t) => {
  const dir = tmpdir();
  const events = path.join(dir, "events.jsonl"), audit = path.join(dir, "audit.jsonl");
  fs.writeFileSync(events, "e".repeat(500));
  fs.writeFileSync(events + ".1", "old-events\n");
  fs.writeFileSync(audit, "a".repeat(500));
  const { hub } = await makeHub({}, { audit, events, events_max_bytes: 100, events_keep: 3, audit_max_bytes: 100 });
  t.after(() => hub.close());
  assert.equal(read(events + ".1"), "e".repeat(500));
  assert.equal(read(events + ".2"), "old-events\n");
  assert.equal(read(audit + ".1"), "a".repeat(500));
  assert.ok(fs.statSync(events).size < 100);
  if (posix) assert.equal(fs.statSync(events).mode & 0o777, 0o600);
});

test("the hub leaves small logs alone with the default limits", async (t) => {
  const dir = tmpdir();
  const events = path.join(dir, "events.jsonl"), audit = path.join(dir, "audit.jsonl");
  fs.writeFileSync(events, "{\"event\":\"connected\"}\n");
  const { hub } = await makeHub({}, { audit, events });
  t.after(() => hub.close());
  assert.equal(read(events), "{\"event\":\"connected\"}\n");
  assert.equal(fs.existsSync(events + ".1"), false);
  assert.equal(fs.existsSync(audit + ".1"), false);
});
