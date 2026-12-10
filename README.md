# SUZI CONNECT

[![Release](https://img.shields.io/github/v/release/AmitShadmi/suzi-connect-public)](../../releases/latest) [![Checks](https://github.com/AmitShadmi/suzi-connect-public/actions/workflows/supply-chain.yml/badge.svg)](../../actions/workflows/supply-chain.yml) [![License: ISC](https://img.shields.io/badge/license-ISC-blue)](LICENSE)

Give your AI app safe hands on your own computer. SUZI CONNECT is an open-source MCP server: Claude, ChatGPT, Grok
and other AI apps can list your folders, read and write files, and run commands on your machine, inside the folder
you choose.

## Install (Claude Desktop, one minute)

1. Download **`suzi-connect-<version>-desktop.mcpb`** from the [latest release](../../releases/latest).
2. Double-click it. If nothing opens: in Claude Desktop go to **Settings > Extensions > Advanced settings >
   Install Extension...** and pick the file.
3. Choose the folder it may work in, for example a projects folder (not your whole drive).
4. In a new chat, ask: *"Use SUZI CONNECT to list the files in my folder."*

That's it. Nothing else to install: Claude Desktop already includes the Node.js it needs, on Windows and macOS.

## Other apps

- **Any app that runs local MCP servers:** see [runtime/DESKTOP-INSTALL.md](runtime/DESKTOP-INSTALL.md).
- **Claude on the web or phone, ChatGPT, Grok:** these need a hosted address. See [docs/CONNECT.md](docs/CONNECT.md).

## What it can do

| Tool | What it does |
|---|---|
| `list_devices` | Shows the computer and the folder it may use |
| `list_dir`, `read_file`, `write_file` | Files inside the folder you chose |
| `read_image` | Look at a picture or screenshot (png, jpg, gif, webp) |
| `run_command` | Runs a command (PowerShell on Windows, bash on macOS and Linux) |
| `start_process`, `read_process_output`, `stop_process` | Long-running commands |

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
