# Changelog

The runtime version is the `version` field in `runtime/package.json`. Process output reads that field. This file records what a person installing that version actually gets.

## 0.7.0 - 2026-12-14

- Try a sample project or choose an existing folder. A local MCP check verifies device discovery, folder access and command output before generating a private setup guide.
- Added Windows and macOS launchers, a Linux command and separate client instructions for Claude Desktop, ChatGPT, VS Code, Codex CLI and other stdio clients.
- Fixed duplicate repository suffixes in release metadata. Clarified the permissions used by shell commands and the requirements for remote connections.

## 0.6.2 - 2026-12-11

- The hub's one-time link page has an **Add to Claude as Suzi Connect** button. It opens Claude's own Add custom connector window with the name and address filled in, so the connector is named Suzi Connect (Claude cannot rename a connector later). A Copy link button stays for other apps.
- Install guide: Claude steps use that button, and say to name the connector Suzi Connect when adding it by hand.

## 0.6.1 - 2026-12-11

- `interact_with_process` waits for the answer to the input just sent: a prompt left over from before no longer ends the wait early (seen on Windows).

## 0.6.0 - 2026-12-11

- Word like Desktop Commander: `read_file` shows a `.docx` as an outline of paragraphs and tables, or with an offset as its raw XML one tag per line; `edit_block` edits that XML (body, then headers and footers) and packs a valid `.docx` back, changing nothing else.
- Install guide: on Windows, install through Claude Desktop's Settings; double-clicking a `.mcpb` file usually opens Windows' "Open with" window.
- Word reading no longer needs the mammoth library; a small zip library (fflate) does it.

## 0.5.2 - 2026-12-11

- `write_pdf` finds a Playwright browser on any platform (ARM Linux too), so HTML, CSS and non-Latin text render there.

## 0.5.1 - 2026-12-11

- `list_processes` works on macOS (its `ps` has no `--sort`).

## 0.5.0 - 2026-12-11

Everything Desktop Commander does, with the same tool names and inputs.

- Files: `read_file` pages by line (negative offset reads the end), reads PDF, Excel, Word, pictures and web pages; `read_multiple_files`; `write_file` with rewrite and append; `edit_block` with exact counts and a near-miss difference; `create_directory`, `list_directory` with depth, `move_file`, `get_file_info`.
- PDF: `write_pdf` makes PDFs from markdown (HTML, CSS and SVG through Edge or Chrome) and deletes or inserts pages.
- Search: `start_search`, `get_more_search_results`, `stop_search`, `list_searches`, by file name or inside files (Excel too).
- Programs: `interact_with_process` types into Python, Node, shells and database consoles; `list_sessions`, `force_terminate`, `list_processes`, `kill_process`.
- Settings and history: `get_config`, `set_config_value` (blockedCommands, allowedDirectories, line limits), `get_usage_stats`, `get_recent_tool_calls`.
- Short plain-text answers to save tokens. Format libraries load only when needed. No known vulnerabilities in the added libraries.

## 0.4.0 — 2026-12-10

First version prepared for public use (AmitShadmi/suzi-connect-public).

- New `read_image` tool: the AI app can look at pictures and screenshots (png, jpg, gif, webp up to 5 MB) inside the allowed folders.
- Desktop extension: icon, plain description, tool list, homepage, support link and license in the manifest, so Claude Desktop shows what it is before you install.
- Install guide: no separate Node.js install for Claude Desktop; the second install route (Settings > Extensions > Advanced settings > Install Extension...); clearer safety notes.
- Neutral server instructions for any AI app.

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
