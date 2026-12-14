#!/usr/bin/env node
// Inspect the local MCP connection and write a private, offline setup page.
// Only the user can register the generated configuration in their AI client.
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { clientCommand } from "../src/client-config.mjs";
import { setupPage } from "../src/setup-page.mjs";
import { VERSION } from "../src/version.mjs";

const cli = fileURLToPath(new URL("connect.mjs", import.meta.url));
const notice = "File tools start in your chosen folder. Commands can use your OS account across the computer.";
const help = "Usage: node bin/connect.mjs setup [--demo | /absolute/project] [--no-open]";

async function choose() {
  if (!process.stdin.isTTY) throw new Error(help);
  const io = createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log("\nSUZI CONNECT  /  " + VERSION + "\n\n" + notice);
    console.log("Keep this installation folder in place. No AI settings will be changed.");
    console.log("Supply an existing folder, or press Enter for a new sample folder in your home.");
    const text = (await io.question("\nProject folder > ")).trim();
    if (!text) return "--demo";
    return text.replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
  } finally { io.close(); }
}

function folder(value) {
  if (value === "--demo") {
    const dir = mkdtempSync(path.join(os.homedir(), "Suzi Demo "));
    writeFileSync(path.join(dir, "welcome.txt"), "The lighthouse is blue.\n", { flag: "wx", mode: 0o600 });
    return dir;
  }
  if (!path.isAbsolute(value) || /[\x00-\x1f]/.test(value))
    throw new Error("Enter the full path of an existing project folder.");
  const root = realpathSync(value);
  if (root === path.parse(root).root || root === realpathSync(os.homedir()) || !statSync(root).isDirectory())
    throw new Error("Choose a specific project folder instead of a file, drive or full home directory.");
  return root;
}

function verify(root) {
  let raw;
  try {
    raw = execFileSync(process.execPath, [cli, "doctor", "local", root],
      { encoding: "utf8", timeout: 35000, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    let stage = "start";
    try { stage = JSON.parse(error.stdout).stage || stage; } catch { /* no diagnostic */ }
    throw new Error("Local check failed at " + stage +
      ". Extract the entire setup ZIP, check Node.js and choose an ordinary project folder. Try --demo.");
  }
  const report = JSON.parse(raw);
  if (report.ok !== true || report.device !== "local" || report.stage !== "complete" ||
      !Number.isInteger(report.toolCount) || report.toolCount < 1 || !report.hostname)
    throw new Error("Incomplete local MCP check. No connection instructions generated.");
  return report;
}

function openGuide(file) {
  const [exe, args] = process.platform === "win32" ? [path.join(process.env.SystemRoot || "C:\\Windows", "explorer.exe"), [file]]
    : process.platform === "darwin" ? ["/usr/bin/open", [file]] : ["xdg-open", [file]];
  execFile(exe, args, { timeout: 7000, windowsHide: true }, error => {
    if (error && process.platform !== "win32") console.log("Open the printed file link in a browser.");
  });
}

async function run(args) {
  if (args.includes("--help")) { console.log(help); return; }
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 18)) throw new Error("Install Node.js 22.18+ from nodejs.org.");
  const position = args.filter(a => a !== "--no-open");
  if (position.length > 1) throw new Error(help);
  const selected = position[0] ?? await choose();
  const root = folder(selected);
  const spec = clientCommand("local", root);
  const report = verify(root);
  const page = setupPage({ root, spec, report, version: VERSION, demo: selected === "--demo" });
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), "suzi-guide-")), "Connect.html");
  writeFileSync(file, page, { flag: "wx", mode: 0o600 });
  console.log("\nLocal check passed. " + report.toolCount + " tools found on " + report.hostname + ".");
  console.log("Project: " + root + "\n" + notice + "\nComplete setup in your AI app. Keep this local guide private.");
  console.log(pathToFileURL(file).href);
  if (!args.includes("--no-open")) openGuide(file);
}
run(process.argv.slice(2)).catch(error => {
  console.error("SUZI CONNECT:", error.message);
  process.exitCode = 1;
});
