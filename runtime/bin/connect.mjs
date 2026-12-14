#!/usr/bin/env node
const modes = { setup: "./setup.mjs", local: "./local.mjs", paired: "./paired.mjs", doctor: "./doctor.mjs", config: "./config.mjs", uninstall: "./uninstall.mjs" };
const [mode] = process.argv.splice(2, 1);
if (mode === "--version" && process.argv.length === 2) {
  const { VERSION } = await import("../src/version.mjs");
  console.log(VERSION);
} else if (Object.hasOwn(modes, mode)) {
  await import(modes[mode]);
} else {
  console.error("Usage: suzi-connect setup [--demo | <project>] [--no-open] | local <project> | paired <hub-config> <device> [...] | config <local|paired> <directory> [devices...] | doctor <local|paired> <directory> [device] | uninstall [--yes] | --version");
  process.exitCode = mode === "--help" ? 0 : 2;
}
