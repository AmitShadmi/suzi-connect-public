#!/usr/bin/env node
import { clientCommand } from "../src/client-config.mjs";

try {
  const [mode, directory, ...devices] = process.argv.slice(2);
  const spec = clientCommand(mode, directory, devices);
  console.log(JSON.stringify({ mcpServers: { "suzi-connect": spec } }, null, 2));
} catch (error) {
  console.error("SUZI CONNECT:", error.message);
  process.exitCode = 2;
}
