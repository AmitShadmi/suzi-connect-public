# SUZI CONNECT

[![Release](https://img.shields.io/github/v/release/AmitShadmi/suzi-connect-public)](../../releases/latest) [![Checks](https://github.com/AmitShadmi/suzi-connect-public/actions/workflows/supply-chain.yml/badge.svg)](../../actions/workflows/supply-chain.yml) [![License: ISC](https://img.shields.io/badge/license-ISC-blue)](LICENSE)

Give your AI app hands on your own computer. SUZI CONNECT is an open-source MCP server with the same tools as
Desktop Commander: Claude, ChatGPT, Grok and other AI apps can read, write, edit and search your files (text, PDF,
Excel, Word, pictures), make PDFs, run commands and type into programs like Python, inside the folder you choose.

## Install (Claude Desktop, one minute)

1. Download **`suzi-connect-<version>-desktop.mcpb`** from the [latest release](../../releases/latest).
2. In Claude Desktop open **Settings > Extensions > Advanced settings > Install Extension...**, pick the file and click
   **Install**. (Double-clicking the file works only where your computer opens `.mcpb` files with Claude Desktop; on
   Windows it usually asks which app to use, so use the Settings route.)
3. Choose the folder it may work in, for example a projects folder (not your whole drive).
4. In a new chat, ask: *"Use SUZI CONNECT to list the files in my folder."*

That's it. Nothing else to install: Claude Desktop already includes the Node.js it needs, on Windows and macOS.

## Other apps

- **Any app that runs local MCP servers:** see [runtime/DESKTOP-INSTALL.md](runtime/DESKTOP-INSTALL.md).
- **Claude on the web or phone, ChatGPT, Grok:** these need a hosted address. See [docs/CONNECT.md](docs/CONNECT.md).

## What it can do

The same tools, names and inputs as [Desktop Commander](https://github.com/wonderwhy-er/DesktopCommanderMCP), so
anything you already ask Desktop Commander to do works here too.

| Tool | What it does |
|---|---|
| `read_file` | Reads a file by page (or the last lines, like `tail`): text, pictures, PDF, Excel, Word, or a web page |
| `read_multiple_files` | Reads several files at once |
| `write_file`, `edit_block` | Writes or appends; replaces exact text, with a clear difference when it is a near miss; Word and Excel too |
| `write_pdf` | Makes a PDF from markdown (HTML, CSS, SVG), or deletes and inserts pages |
| `list_directory`, `create_directory`, `move_file`, `get_file_info` | Folders, moves, renames, file details |
| `start_search`, `get_more_search_results`, `stop_search`, `list_searches` | Finds files by name or by what is inside them |
| `run_command` | Runs a command (PowerShell on Windows, bash on macOS and Linux) |
| `start_process`, `interact_with_process`, `read_process_output`, `force_terminate`, `list_sessions` | Starts programs and types into them: Python, Node, shells, database consoles |
| `list_processes`, `kill_process` | Running processes, and stopping one |
| `get_config`, `set_config_value` | Settings such as blocked commands and allowed folders |
| `get_usage_stats`, `get_recent_tool_calls` | What ran recently, kept on your computer only |
| `list_devices` | Shows the computer and the folder it may use |

## Safety

- File tools work only inside the folder you choose, and refuse key and profile folders.
- Your AI app asks you before each tool call unless you allow it.
- Formatting a disk or shutting the computer down needs an extra confirmation.
- Commands run with your own user rights, like any terminal: a command can change or delete files anywhere you can.
  Keep your AI app's "ask before each tool call" setting on if you want to approve every command.

Every release is built in the open by GitHub Actions and checked with open-source scanners (trivy, gitleaks,
osv-scanner, eslint-plugin-security). Each release comes with SHA256 checksums and a CycloneDX parts list (SBOM).
See [SECURITY.md](SECURITY.md) to report a problem privately.

## Remove

Disable or remove SUZI CONNECT in your AI app. To also remove its state folders:
`node runtime/bin/connect.mjs uninstall --yes` (from an unpacked copy).

## License

ISC. See [LICENSE](LICENSE).
