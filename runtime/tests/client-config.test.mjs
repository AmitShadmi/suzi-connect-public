import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { clientCommand } from "../src/client-config.mjs";

test("generated registration starts a client with a project path containing spaces", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "SUZI project "));
  const client = new Client({ name: "config-test", version: "1" });
  try {
    const registration = clientCommand("local", root);
    assert.equal(registration.command, process.execPath);
    assert.ok(path.isAbsolute(registration.args[0]));
    assert.deepEqual(registration.args.slice(1), ["local", root]);
    assert.ok(Object.keys(registration.env || {}).every(key => key === "PSModulePath"));
    await client.connect(new StdioClientTransport(registration));
    assert.equal((await client.listTools()).tools.length, 29);
  } finally {
    await client.close();
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("paired registration preserves the device grant and rejects malformed registrations", () => {
  const root = process.cwd();
  assert.deepEqual(clientCommand("paired", root, ["pc", "laptop"]).args.slice(1), ["paired", root, "pc", "laptop"]);
  for (const args of [["paired", root, []], ["paired", root, ["bad id"]], ["local", root, ["pc"]], ["local", "."], ["unknown", root]]) {
    assert.throws(() => clientCommand(...args));
  }
});
