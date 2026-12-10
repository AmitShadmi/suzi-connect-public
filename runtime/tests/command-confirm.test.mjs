import assert from "node:assert/strict";
import test from "node:test";
import { assertConfirmed, confirmationOf } from "../src/policy.js";

test("ordinary work is not held for confirm", () => {
  for (const command of [
    "npm install left-pad",
    "npx eslint .",
    "pip install requests",
    "rm -rf dist",
    "Remove-Item tmp -Recurse",
    "curl https://example.com",
    "git clean -fd",
    "ssh host",
    "Format-Table Name",
    "echo hello",
  ]) {
    assert.equal(confirmationOf(command), null, command);
    assertConfirmed(command, false);
  }
});

test("disk format and shutdown ask for the same call with confirm", () => {
  const cases = [
    ["format C:", /formats or repartitions a disk/],
    ["format-volume -DriveLetter D", /formats or repartitions a disk/],
    ["diskpart", /formats or repartitions a disk/],
    ["mkfs.ext4 /dev/sdb", /formats or repartitions a disk/],
    ["shutdown /s", /turns the computer off or signs out/],
    ["Restart-Computer", /turns the computer off or signs out/],
    ["reboot", /turns the computer off or signs out/],
  ];
  for (const [command, reason] of cases) {
    assert.match(confirmationOf(command), reason);
    assert.throws(() => assertConfirmed(command, false), reason);
    assert.throws(() => assertConfirmed(command, false), /confirm:true/);
    assertConfirmed(command, true);
  }
});
