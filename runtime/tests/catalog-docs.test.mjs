import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { deviceCatalog } from "../src/device-tools.js";
import { VERSION } from "../src/version.mjs";
import { stateDirectories } from "../bin/uninstall.mjs";

test("the runtime guide names the same tools the server registers", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const table = readme.slice(readme.indexOf("| Operation |"), readme.indexOf("## Troubleshooting"));
  const names = deviceCatalog().map(tool => tool.name).sort();
  const documented = [...table.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map(match => match[1]);
  assert.deepEqual([...new Set(documented)].sort(), names);
});

test("version, registry card, and package.json are the same release", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const server = JSON.parse(readFileSync(new URL("../server.json", import.meta.url), "utf8"));
  assert.equal(VERSION, pkg.version);
  assert.equal(server.version, pkg.version);
  assert.equal(server.name, "io.github.AmitShadmi/suzi-connect-public");
});

test("uninstall lists only the three state directories", () => {
  assert.deepEqual(stateDirectories("C:/Users/demo").map(dir => dir.replaceAll("\\", "/")), [
    "C:/Users/demo/.pc-bridge",
    "C:/Users/demo/.config/pc-bridge",
    "C:/Users/demo/.local/state/pc-bridge",
  ]);
});
