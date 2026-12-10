#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { makeHandlers, protectedPaths, VERSION } from "../src/agent.js";
import { createDeviceServer } from "../src/device-tools.js";

async function main([root]) {
  if (process.argv.length !== 3 || !root || !path.isAbsolute(root) || !fs.statSync(root).isDirectory()) {
    throw new Error("Usage: node bin/local.mjs <absolute-project-directory>");
  }
  const device = "local";
  const handlers = makeHandlers({
    device,
    roots: [fs.realpathSync(root)],
    deny: protectedPaths(path.join(os.homedir(), ".pc-bridge"))
  });
  const server = createDeviceServer({ name: "suzi-connect", version: VERSION }, {
    listDevices: async () => [{ ...await handlers.info(), online: true }],
    invoke: (target, tool, args) => {
      if (target !== undefined && target !== device) throw new Error("Select the local device from list_devices.");
      return handlers[tool](args);
    }
  }, "SUZI CONNECT (SC) gives you this computer's files and a shell. This stdio installation serves the local device. Relative file paths start in the configured project directory.");
  server.server.onclose = () => handlers.closeSessions();
  await server.connect(new StdioServerTransport());
}

main(process.argv.slice(2)).catch(error => {
  console.error("SUZI CONNECT:", error.message);
  process.exitCode = 1;
});
