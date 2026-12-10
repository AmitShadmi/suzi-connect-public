#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function stateDirectories(home) {
  return [
    path.join(home, ".pc-bridge"),
    path.join(home, ".config", "pc-bridge"),
    path.join(home, ".local", "state", "pc-bridge"),
  ];
}

function run() {
  const yes = process.argv.includes("--yes");
  const targets = stateDirectories(os.homedir());
  console.log("SUZI CONNECT keeps state in these directories:");
  for (const target of targets) {
    console.log(`${fs.existsSync(target) ? "present" : "absent "}  ${target}`);
  }
  console.log("The project folder and any paired hub on another computer are left in place.");
  if (!yes) {
    console.log("Nothing was deleted. Stop SUZI CONNECT, then re-run with --yes to remove the directories above.");
    return;
  }
  for (const target of targets) fs.rmSync(target, { recursive: true, force: true });
  console.log("Removed the directories that were present.");
}

const invoked = path.basename(process.argv[1] || "");
if (invoked === "uninstall.mjs" || invoked === "connect.mjs") run();
