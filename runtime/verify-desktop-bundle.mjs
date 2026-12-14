import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(process.argv[2]);
const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
const version = execFileSync(process.execPath, [path.join(root, "bin/connect.mjs"), "--version"],
  { encoding: "utf8", cwd: root }).trim();
assert.equal(version, manifest.version);
const bundled = createRequire(path.join(root, "package.json"));
const load = (name) => import(pathToFileURL(bundled.resolve(name)).href);
const { Client } = await load("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport, getDefaultEnvironment } = await load("@modelcontextprotocol/sdk/client/stdio.js");
const project = await mkdtemp(path.join(path.dirname(root), "suzi project "));
const testHome = path.join(project, "test home");
const protectedFolder = path.join(testHome, ".ssh");
await mkdir(protectedFolder, { recursive: true });
const client = new Client({ name: "suzi-install-check", version: "1" });
try {
  assert.equal(manifest.user_config.project.required, true);
  assert.equal(manifest.user_config.project.type, "directory");
  assert.ok(manifest.homepage.endsWith("/suzi-connect-public"));
  for (const file of ["Start Windows.cmd", "Start Mac.command", "START HERE.txt"]) {
    const launcher = await readFile(path.join(root, file), "utf8");
    assert.match(launcher, /connect\.mjs"? setup/);
  }
  const wizard = execFileSync(process.execPath,
    [path.join(root, "bin/connect.mjs"), "setup", "--demo", "--no-open"],
    { cwd: root, encoding: "utf8", timeout: 60000, env: { ...process.env,
      HOME: testHome, USERPROFILE: testHome, TMPDIR: testHome, TEMP: testHome, TMP: testHome } });
  assert.match(wizard, /Local check passed/);
  const guide = wizard.split(/\r?\n/).find(line => line.startsWith("file:"));
  assert.match(await readFile(new URL(guide), "utf8"), /welcome\.txt/);
  const config = manifest.server.mcp_config;
  assert.equal(config.command, "node");
  const args = config.args.map(arg => arg.replace("${__dirname}", () => root)
    .replace("${user_config.project}", () => project));
  assert.equal(path.resolve(args[0]), path.join(root, manifest.server.entry_point));
  await writeFile(path.join(project, "example.txt"), "first project");
  await client.connect(new StdioClientTransport({
    command: process.execPath, args, cwd: project,
    env: { ...getDefaultEnvironment(), HOME: testHome, USERPROFILE: testHome }
  }));
  const { tools } = await client.listTools();
  for (const name of ["list_devices", "read_file", "run_command"]) {
    assert.ok(tools.some(tool => tool.name === name), name);
  }
  const call = (name, args = {}) => client.callTool({ name, arguments: args });
  const devices = await call("list_devices");
  assert.deepEqual(JSON.parse(devices.content[0].text).map(d => [d.device, d.online]), [["local", true]]);
  const read = await call("read_file", { device: "local", path: "example.txt" });
  assert.equal(read.content[0].text, "first project");
  const failed = await call("run_command", { device: "local", command: "exit 7", timeout_ms: 20000 });
  assert.equal(failed.isError, true);
  assert.equal(failed.structuredContent?.suzi_outcome, "command_failed");
  assert.equal(failed.structuredContent?.exit_code, 7);
  const protectedRead = await call("list_dir", { device: "local", path: protectedFolder });
  assert.equal(protectedRead.isError, true);
  assert.equal(protectedRead.structuredContent?.suzi_outcome, "policy_denied");
  assert.match(protectedRead.content[0].text, /choose a project folder/i);
  const denied = await call("read_file", { device: "local", path: "../outside.txt" });
  assert.equal(denied.isError, true);
  assert.equal(denied.structuredContent?.suzi_outcome, "policy_denied");
  console.log("Installed bundle passed discovery, project read, command failure and policy denial.");
} finally {
  await client.close();
  await rm(project, { recursive: true, force: true, maxRetries: 5 });
}
