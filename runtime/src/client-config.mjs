import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function clientCommand(mode, directory, devices = []) {
  if (!directory || !path.isAbsolute(directory) || !fs.statSync(directory).isDirectory()) {
    throw new Error("Supply the absolute path of an existing directory.");
  }
  if (mode === "local" ? devices.length !== 0 : mode !== "paired" || !devices.length ||
      devices.some(id => !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id))) {
    throw new Error("Use local <project> or paired <hub-config> <device> [...].");
  }
  const entry = fileURLToPath(new URL("../bin/connect.mjs", import.meta.url));
  const spec = { command: process.execPath, args: [entry, mode, directory, ...devices] };
  if (process.platform === "win32" && process.env.PSModulePath) {
    spec.env = { PSModulePath: process.env.PSModulePath };
  }
  return spec;
}
