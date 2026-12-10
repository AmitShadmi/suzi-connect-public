// Structured audit fields for shell commands. Redacts obvious secrets so the
// hub audit log does not leak credentials. Does not change how commands run.
import crypto from "node:crypto";
import { confirmationOf } from "./policy.js";

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const COMMAND_MAX = 2000;
const COMMAND_END = 200;
const PLACEHOLDER = "[redacted]";

// Variable names that look like credentials: FOO_TOKEN=..., API_KEY=..., etc.
const ENV_ASSIGN =
  /\b([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:'[^']*'|"[^"]*"|[^\s;|&]+)/g;
const SENSITIVE_NAME =
  /TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|API[_-]?KEY|ACCESS[_-]?KEY|AUTH(?:ORIZATION)?|CREDENTIALS?|PRIVATE[_-]?KEY|BEARER/i;

export function redactSecrets(command) {
  let s = String(command);
  s = s.replace(ENV_ASSIGN, (full, name) => (
    SENSITIVE_NAME.test(name) ? `${name}=${PLACEHOLDER}` : full
  ));
  s = s.replace(
    /(Authorization\s*:\s*)(?:Bearer\s+\S+|Basic\s+\S+|Token\s+\S+|\S+)/gi,
    `$1${PLACEHOLDER}`,
  );
  s = s.replace(
    /((?:X-)?(?:Api-?Key|Auth-?Token|Access-?Token|Access-?Key)\s*:\s*)\S+/gi,
    `$1${PLACEHOLDER}`,
  );
  s = s.replace(
    /(--(?:token|password|passwd|secret|api-?key|access-token|access-key|auth(?:orization)?|client-secret|session-token))\s*(=|\s+)\s*(?:'[^']*'|"[^"]*"|\S+)/gi,
    `$1$2${PLACEHOLDER}`,
  );
  s = s.replace(
    /(-u|--user)\s+([^:\s]+):(?:"[^"]*"|'[^']*'|\S+)/gi,
    `$1 $2:${PLACEHOLDER}`,
  );
  s = s.replace(/(https?:\/\/[^/\s:@]+:)[^/\s@]+@/gi, `$1${PLACEHOLDER}@`);
  s = s.replace(/\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]+/g, `$1_${PLACEHOLDER}`);
  s = s.replace(/\bgithub_pat_[A-Za-z0-9_]+/g, `github_pat_${PLACEHOLDER}`);
  return s;
}

// Fields written to audit.jsonl for run_command and start_process.
// Hash and length are of the original command; the logged text is redacted.
export function shellAuditFields(tool, args = {}) {
  const raw = String(args.command || "");
  const redacted = redactSecrets(raw);
  const needed = confirmationOf(raw);
  const confirm = args.confirm === true;
  const fields = {
    command: redacted.slice(0, COMMAND_MAX),
    command_chars: raw.length,
    command_sha256: sha(raw).slice(0, 16),
    cwd: args.cwd,
    confirm,
  };
  if (redacted.length > COMMAND_MAX) fields.command_end = redacted.slice(-COMMAND_END);
  if (needed) {
    fields.needed_confirm = true;
    fields.confirm_reason = needed;
    fields.self_confirmed = confirm;
  }
  return fields;
}
