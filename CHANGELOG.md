# Changelog

The runtime version is the `version` field in `runtime/package.json`. Process output reads that field. This file records what a person installing that version actually gets.

## Unreleased

- Hub `disconnected` rows in `events.jsonl` now say why a device dropped: `reason` is `heartbeat` (stopped answering pings: sleep, lost Wi-Fi), `closed` (the agent or network closed the socket) or `hub_stopped`, plus the WebSocket close `code`, the device `ip` and `online_s` (seconds connected). Additive fields only; a replaced login still writes its `replaced` row.
- Hub log writes that fail (full disk, lost permission) are no longer silently dropped: they are counted per log, reported at most once a minute in the service log, and shown on the local `/health` endpoint as `log_write_errors` and `last_log_write_error`.
- Hub `events.jsonl` (logins, takeovers, link-page views) is now size-capped instead of growing forever: past `events_max_bytes` (default 5 MB) it rotates to `events.jsonl.1` … `.N`, keeping `events_keep` (default 4) older files, about 25 MB in total. `audit.jsonl` keeps its old limits (20 MB, one old file; now tunable with `audit_keep`). Both logs are also checked when the hub starts, so a hub that restarts often still rotates.
- `.gitignore` now ignores keys, certificates, SSH identities and live runtime files (`agent.json`, `hub.json`, `client-local.key`, `audit.jsonl`, `events.jsonl`) so a copy inside the checkout cannot be committed by accident. Templates in `runtime/examples/` are still tracked.
- Hub audit log for `run_command` and `start_process` records the (secret-redacted) command string, cwd, client, confirm flag, duration and exit code. Full-auto self-confirm is unchanged; the audit log is the compensating control (owner request, 2026-12-06).

## 0.3.0-preview.1 — 2026-12-04

Preview of the Node runtime.

- Local stdio launcher, paired launcher, doctor, and client config generator.
- Eight device tools: list devices and directories, read, write, run a command, and start, poll, or stop a background process.
- Runtime tests and a doctor check run on Windows, macOS, and Linux.

The Python package at the repository root is a separate stub and is still version 0.1.0. It is not this runtime. The preview is installed from the repository or from the preview ZIP. The npm package is marked private and is not published.
