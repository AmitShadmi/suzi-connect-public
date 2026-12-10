#!/usr/bin/env node
import { clientCommand } from "../src/client-config.mjs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { VERSION } from "../src/version.mjs";

const [mode, directory, target] = process.argv.slice(2);
const valid = (mode === "local" && !target || mode === "paired" && target) && directory && process.argv.length <= 5;
if (!valid) {
  console.error("Usage: node bin/doctor.mjs local <absolute-project-directory> | paired <absolute-hub-config-directory> <device>");
  process.exitCode = 2;
} else {
  const device = target || "local";
  const client = new Client({ name: "suzi-connect-doctor", version: VERSION });
  const report = { ok: false, mode, device, stage: "initialize" };
  const call = async (name, args) => {
    report.stage = name;
    const result = await client.callTool({ name, arguments: args });
    const text = result.content?.[0]?.text;
    if (result.isError || typeof text !== "string") throw new Error(text || "Missing tool result");
    return text;
  };
  try {
    const spec = clientCommand(mode, directory, target ? [target] : []);
    await client.connect(new StdioClientTransport(spec));
    report.stage = "tools/list";
    const { tools } = await client.listTools();
    report.toolCount = tools.length;
    const rows = JSON.parse(await call("list_devices", {}));
    const row = rows.find(item => item.device === device);
    if (!row?.online) throw new Error(row ? "Device is offline." : "Device is not paired in this grant.");
    const listing = JSON.parse(await call("list_dir", { device }));
    if (!Array.isArray(listing.entries)) throw new Error("Invalid directory response.");
    const output = await call("run_command", { device, command: "hostname" });
    const hostname = output.match(/^exit 0\r?\n--- output ---\r?\n([^\r\n]+)/)?.[1]?.trim();
    if (!hostname || hostname.toLowerCase() !== row.hostname.toLowerCase()) throw new Error("Command did not confirm the device hostname.");
    Object.assign(report, { ok: true, stage: "complete", platform: row.platform, hostname });
  } catch (error) {
    report.error = error.message.replace(/\/mcp\/[A-Za-z0-9_-]{20,}/g, "/mcp/[redacted]");
    process.exitCode = 1;
  } finally {
    await client.close();
    console.log(JSON.stringify(report));
  }
}
