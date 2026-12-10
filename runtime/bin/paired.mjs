#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { deviceCatalog } from "../src/device-tools.js";
import { privateDeviceRouting, callDeviceTool } from "../src/private-device-routing.mjs";
import { reconnectingUpstream } from "../src/upstream-session.mjs";
import { VERSION } from "../src/version.mjs";

async function main([dir, ...devices]) {
  if (!dir || !path.isAbsolute(dir) || !devices.length) {
    throw new Error("Usage: node bin/paired.mjs <absolute-hub-config-directory> <granted-device> [...]");
  }
  const routing = privateDeviceRouting(devices.join(","));
  const key = fs.readFileSync(path.join(dir, "client-local.key"), "utf8").trim();
  const { local_port: port } = JSON.parse(fs.readFileSync(path.join(dir, "hub.json"), "utf8"));
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !/^[A-Za-z0-9_-]{20,200}$/.test(key)) {
    throw new Error("Invalid local hub configuration.");
  }
  const url = new URL(`http://127.0.0.1:${port}/mcp/${key}`);
  const upstream = reconnectingUpstream(() => ({
    client: new Client({ name: "suzi-connect-private-client", version: VERSION }),
    transport: new StreamableHTTPClientTransport(url, { requestInit: { redirect: "error" } })
  }));
  const server = new Server({ name: "suzi-connect", version: VERSION }, {
    capabilities: { tools: {} },
    instructions: "SUZI CONNECT (SC) gives you this computer's files and a shell. Call list_devices and keep the selected device for the whole operation, including process follow-ups."
  });
  const catalog = deviceCatalog().map(tool => routing.describe(tool));
  const names = new Set(catalog.map(tool => tool.name));
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: catalog }));
  server.setRequestHandler(CallToolRequestSchema, ({ params }) => {
    if (!names.has(params.name)) return { isError: true, content: [{ type: "text", text: "Unknown device tool." }] };
    return callDeviceTool(routing, upstream, params.name, params.arguments || {});
  });
  server.onclose = () => { void upstream.close(); };
  await server.connect(new StdioServerTransport());
}

main(process.argv.slice(2)).catch(() => {
  console.error("SUZI CONNECT could not start. Supply an absolute hub configuration directory and at least one granted device.");
  process.exitCode = 1;
});
