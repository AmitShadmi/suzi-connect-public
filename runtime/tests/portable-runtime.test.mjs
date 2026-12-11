import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { makeHub, mcp, rnd } from "./helpers.js";

async function connect(t, launcher, args) {
  const file = fileURLToPath(new URL("../bin/" + launcher, import.meta.url));
  const client = new Client({ name: "portable-test", version: "1" });
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [file, ...args] }));
  return client;
}

test("local stdio works from another cwd with the same tool list as Desktop Commander plus device selection", async t => {
  const root = await fs.mkdtemp(path.join(process.cwd(), ".suzi-test-project-"));
  let client;
  try {
    client = await connect(t, "local.mjs", [root]);
    const catalog = await client.listTools();
    assert.equal(catalog.tools.length, 29);
    const call = async (name, args) => {
      try {
        return await client.callTool({ name, arguments: args });
      } catch (error) {
        throw new Error(`MCP request failed during ${name} ${args.command || ""}: ${error.message}`, { cause: error });
      }
    };
    const rows = JSON.parse((await call("list_devices", {})).content[0].text);
    assert.deepEqual(rows.map(row => [row.device, row.online]), [["local", true]]);
    const write = await call("write_file", { path: "sample.txt", content: "שלום" });
    assert.notEqual(write.isError, true, write.content[0].text);
    assert.equal((await call("read_file", { path: "sample.txt" })).content[0].text, "שלום");
    assert.equal(await fs.readFile(path.join(root, "sample.txt"), "utf8"), "שלום");
    assert.equal((await call("read_file", { path: "../sample.txt" })).isError, true);
    // read_image (0.4.0): a real 1x1 PNG comes back as an image; text files and paths outside are refused.
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
    await fs.writeFile(path.join(root, "shot.png"), png);
    const pic = await call("read_image", { path: "shot.png" });
    assert.equal(pic.content[0].type, "image");
    assert.equal(pic.content[0].mimeType, "image/png");
    assert.deepEqual(Buffer.from(pic.content[0].data, "base64"), png);
    assert.equal((await call("read_image", { path: "sample.txt" })).isError, true);
    assert.equal((await call("read_image", { path: "../shot.png" })).isError, true);
    assert.equal((await call("list_dir", { device: "other" })).isError, true);
    assert.match((await call("run_command", { command: "echo suzi-ok", timeout_ms: 20000 })).content[0].text, /exit 0[\s\S]*suzi-ok/);
    const host = await call("run_command", { command: "hostname", timeout_ms: 20000 });
    assert.notEqual(host.isError, true, host.content[0].text);
    assert.ok(host.content[0].text.toLowerCase().includes(rows[0].hostname.toLowerCase()));
    const failed = await call("run_command", { command: "exit 7", timeout_ms: 20000 });
    assert.equal(failed.isError, true);
    assert.match(failed.content[0].text, /^exit 7/);
    assert.equal(failed.structuredContent.suzi_outcome, "command_failed");
    assert.equal(failed.structuredContent.exit_code, 7);
    const refused = await call("read_file", { path: "../sample.txt" });
    assert.equal(refused.structuredContent.suzi_outcome, "policy_denied");
    const start = JSON.parse((await call("start_process", { command: "echo process-ok" })).content[0].text);
    let result = start;
    let output = start.stdout;
    const deadline = Date.now() + 60000;
    while (result.running && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 50));
      result = JSON.parse((await call("read_process_output", { session_id: start.session_id })).content[0].text);
      output += result.stdout;
    }
    assert.equal(result.exit, 0);
    assert.match(output, /process-ok/);
  } finally {
    await client?.close();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

test("paired discovery survives a hub outage and preserves the device grant", async t => {
  const { hub, loc, key, tmp } = await makeHub({ allowed: { secret: rnd() }, hidden: { secret: rnd() } });
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  t.after(() => hub.close());
  await fs.writeFile(path.join(tmp, "client-local.key"), key, { mode: 0o600 });
  await fs.writeFile(path.join(tmp, "hub.json"), JSON.stringify({ local_port: loc }));
  const client = await connect(t, "paired.mjs", [tmp, "allowed"]);
  const direct = await mcp(loc, key);
  const { tools: hubTools } = await direct.listTools();
  await direct.close();
  const catalog = await client.listTools();
  assert.deepEqual(catalog.tools.map(t => t.name).sort(), hubTools.map(t => t.name).sort());
  for (const tool of catalog.tools.filter(tool => tool.name !== "list_devices")) {
    assert.deepEqual(tool.inputSchema.properties.device.enum, ["allowed"]);
    const original = hubTools.find(item => item.name === tool.name);
    for (const [field, schema] of Object.entries(original.inputSchema.properties)) {
      if (field !== "device") assert.deepEqual(tool.inputSchema.properties[field], schema);
    }
  }
  const devices = await client.callTool({ name: "list_devices", arguments: {} });
  assert.deepEqual(JSON.parse(devices.content[0].text).map(row => row.device), ["allowed"]);
  hub.close();
  const cold = await connect(t, "paired.mjs", [tmp, "allowed"]);
  assert.deepEqual(await cold.listTools(), catalog);
  const result = await cold.callTool({ name: "list_devices", arguments: {} });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /not ready/);
});
