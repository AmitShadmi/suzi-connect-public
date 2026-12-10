// Preserve MCP text and receipts for existing clients. Only the trusted wrapper's
// first command header is a process result; file contents and stderr are data.
const header = /^exit (-?\d+|null)( \(stopped: took too long\))?\r?\n--- output ---\r?\n/;

export function withOutcome(result, outcome, fields = {}) {
  return { ...result, structuredContent: { ...result.structuredContent, suzi_outcome: outcome, ...fields } };
}

export function deviceOutcome(name, result) {
  const message = result?.content?.[0]?.text;
  if (typeof message !== 'string') return result;
  if (name === 'run_command') {
    const match = header.exec(message);
    if (match) {
      const code = match[1] === 'null' ? null : Number(match[1]);
      const timedOut = Boolean(match[2]);
      const failed = timedOut || code !== 0 || result.isError === true;
      const outcome = timedOut ? 'command_timed_out' : failed ? 'command_failed' : 'command_completed';
      return withOutcome({ ...result, isError: failed }, outcome, { exit_code: code, timed_out: timedOut });
    }
  }
  if (!result.isError) return result;
  if (/^(?:blocked:|path is outside the allowed folders:|path leads outside the allowed folders through a link:|this folder is protected:)/i.test(message)) {
    return withOutcome(result, 'policy_denied');
  }
  if (/^(?:no device is online|[\w.-]+ is offline \(its agent is not connected\))$/.test(message)) {
    return withOutcome(result, 'device_offline');
  }
  return result;
}
