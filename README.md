# SUZI CONNECT

Give your AI app safe hands on your own computer. SUZI CONNECT is an open-source MCP server: Claude, ChatGPT, Grok
and other AI apps can list your folders, read and write files, and run commands on your machine, inside the folder
you choose.

## Install (Claude Desktop, one minute)

1. Download **`suzi-connect-<version>-desktop.mcpb`** from the [latest release](../../releases/latest).
2. Double-click it (or open it from Claude Desktop, Settings, Extensions) and choose the folder it may work in.
3. In a new chat, ask: *"Use SUZI CONNECT to list the files in my folder."*

That's it. You need Claude Desktop with a recent Node.js (22.18 or newer) on Windows, macOS or Linux.

## Other apps

- **Any app that runs local MCP servers:** see [runtime/DESKTOP-INSTALL.md](runtime/DESKTOP-INSTALL.md).
- **Claude on the web or phone, ChatGPT, Grok:** these need a hosted address. See [docs/CONNECT.md](docs/CONNECT.md).

## What it can do

| Tool | What it does |
|---|---|
| `list_devices` | Shows the computer and the folder it may use |
| `list_dir`, `read_file`, `write_file` | Files inside the folder you chose |
| `run_command` | Runs a command (PowerShell on Windows, bash on macOS and Linux) |
| `start_process`, `read_process_output`, `stop_process` | Long-running commands |

## Safety

- File tools work only inside the folder you choose, and refuse key and profile folders.
- Your AI app asks you before each tool call unless you allow it.
- Formatting a disk or shutting the computer down needs an extra confirmation.
- Commands run with your own user rights, like any terminal. Choose a working folder, not your whole drive.

Every release is built in the open by GitHub Actions and checked with open-source scanners (trivy, gitleaks,
osv-scanner, eslint-plugin-security). Each release comes with SHA256 checksums and a CycloneDX parts list (SBOM).
See [SECURITY.md](SECURITY.md) to report a problem privately.

## Remove

Disable or remove SUZI CONNECT in your AI app. To also remove its state folders:
`node runtime/bin/connect.mjs uninstall --yes` (from an unpacked copy).

## License

ISC. See [LICENSE](LICENSE).
