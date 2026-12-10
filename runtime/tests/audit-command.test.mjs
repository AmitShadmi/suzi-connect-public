import assert from "node:assert/strict";
import test from "node:test";
import { redactSecrets, shellAuditFields } from "../src/audit-command.js";
import { assertConfirmed, confirmationOf } from "../src/policy.js";

test("ordinary commands are logged in full and do not need confirm", () => {
  const command = "echo hello && npm test";
  assert.equal(redactSecrets(command), command);
  assert.equal(redactSecrets("PATH=/usr/bin echo hi"), "PATH=/usr/bin echo hi");
  assert.equal(redactSecrets("HOME=/home/owner npm test"), "HOME=/home/owner npm test");
  assert.equal(confirmationOf(command), null);
  assertConfirmed(command, false);
  const fields = shellAuditFields("run_command", { command, cwd: "/tmp/work", confirm: false });
  assert.equal(fields.command, command);
  assert.equal(fields.cwd, "/tmp/work");
  assert.equal(fields.confirm, false);
  assert.equal(fields.needed_confirm, undefined);
  assert.equal(fields.self_confirmed, undefined);
  assert.equal(fields.command_chars, command.length);
  assert.match(fields.command_sha256, /^[0-9a-f]{16}$/);
});

test("start_process logs the same command fields as run_command", () => {
  const args = { command: "hostname", cwd: "/home/owner", confirm: false };
  const run = shellAuditFields("run_command", args);
  const start = shellAuditFields("start_process", args);
  assert.deepEqual(start, run);
  assert.equal(start.command, "hostname");
});

test("self-confirm still works and is recorded on confirm-required commands", () => {
  const command = "shutdown /s";
  assert.match(confirmationOf(command), /turns the computer off/);
  assert.throws(() => assertConfirmed(command, false), /confirm:true/);
  assertConfirmed(command, true);
  const denied = shellAuditFields("run_command", { command, confirm: false });
  assert.equal(denied.confirm, false);
  assert.equal(denied.needed_confirm, true);
  assert.equal(denied.self_confirmed, false);
  assert.match(denied.confirm_reason, /turns the computer off/);
  assert.equal(denied.command, command);
  const allowed = shellAuditFields("run_command", { command, confirm: true });
  assert.equal(allowed.confirm, true);
  assert.equal(allowed.needed_confirm, true);
  assert.equal(allowed.self_confirmed, true);
});

test("obvious secrets are redacted in the logged command", () => {
  const tokenValue = "example-secret-value";
  const passwordValue = "example-password-value";
  const cases = [
    [`curl https://api.example.test -H "Authorization: Bearer ${tokenValue}"`, tokenValue],
    [`Authorization: Basic ${tokenValue}`, tokenValue],
    [`FOO_TOKEN=${tokenValue} npm start`, tokenValue],
    [`export API_KEY='${tokenValue}' && make`, tokenValue],
    [`AWS_SECRET_ACCESS_KEY=${passwordValue} aws s3 ls`, passwordValue],
    [`tool --password ${passwordValue} deploy`, passwordValue],
    [`cli --token=${tokenValue}`, tokenValue],
    [`curl -u owner:${passwordValue} https://example.test`, passwordValue],
    [`git clone https://owner:${passwordValue}@example.test/repo.git`, passwordValue],
    [`curl -H "X-Api-Key: ${tokenValue}" https://example.test`, tokenValue],
  ];
  for (const [command, secret] of cases) {
    const redacted = redactSecrets(command);
    assert.equal(redacted.includes(secret), false, command);
    assert.match(redacted, /\[redacted\]/, command);
    const fields = shellAuditFields("run_command", { command, confirm: false });
    assert.equal(fields.command.includes(secret), false, command);
    assert.match(fields.command, /\[redacted\]/, command);
    assert.equal(fields.command_chars, command.length);
  }
});

test("redaction keeps a hash of the original command", () => {
  const command = "FOO_TOKEN=example-secret-value echo hi";
  const a = shellAuditFields("run_command", { command });
  const b = shellAuditFields("run_command", { command });
  assert.equal(a.command_sha256, b.command_sha256);
  assert.equal(a.command.includes("example-secret-value"), false);
  assert.match(a.command, /FOO_TOKEN=\[redacted\]/);
});

test("a long command is truncated but still redacted at both ends", () => {
  const secret = "example-secret-value";
  const command = `LEAD_TOKEN=${secret} ` + "x".repeat(2100) + ` TRAIL_TOKEN=${secret}`;
  const fields = shellAuditFields("run_command", { command });
  assert.ok(fields.command.length <= 2000);
  assert.equal(typeof fields.command_end, "string");
  assert.equal(fields.command.includes(secret), false);
  assert.equal(fields.command_end.includes(secret), false);
  assert.match(fields.command, /LEAD_TOKEN=\[redacted\]/);
  assert.match(fields.command_end, /TRAIL_TOKEN=\[redacted\]/);
  assert.equal(fields.command_chars, command.length);
});
