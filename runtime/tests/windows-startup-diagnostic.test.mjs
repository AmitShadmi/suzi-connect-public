import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("Windows commands can load system modules from a minimal stdio environment", {
  skip: process.platform !== "win32"
}, async () => {
  const client = new Client({ name: "windows-startup-test", version: "1" });
  const entry = fileURLToPath(new URL("../bin/local.mjs", import.meta.url));
  const root = path.resolve(".");
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [entry, root], env: { PSModulePath: "" }
    }));
    const response = await client.callTool({
      name: "run_command",
      arguments: { command: "(Get-Command Get-ChildItem).Name", timeout_ms: 20000 }
    });
    assert.notEqual(response.isError, true, response.content[0].text);
    assert.match(response.content[0].text, /Get-ChildItem/i);
  } finally {
    await client.close();
  }
});
