# Connect SUZI CONNECT to an AI app

SUZI CONNECT gives an AI app safe hands on your own computers: list devices, read and write files in folders you
allow, and run commands. Risky commands (deleting, installing, downloading from the internet) are stopped and become
one Yes/No question for you; after your Yes, that exact command runs once.

There are two ways to use it. Pick one.

| | Hosted hub (one web address) | Desktop extension (one computer) |
|---|---|---|
| Works in | Claude (web, desktop, phone), ChatGPT, Grok, Claude Code, any app that takes a remote MCP server | Claude Desktop and other apps that run local MCP servers |
| Reaches | Every computer you pair with your hub | The computer it is installed on |
| Needs | A small server you own (a free cloud VM is enough) reachable over HTTPS on port 443 | Node.js 22.18+ |
| Setup | [Hosted hub](#hosted-hub) | [Desktop extension](#desktop-extension) |

## Hosted hub

Your hub prints one private address per app. Treat it like a password: anyone who has it can use your computers.
Never paste it into a chat, a ticket or a screenshot. Each person runs their own hub with their own keys; never share yours.

### Claude (claude.ai, desktop and phone apps)
1. Open your hub's one-time link page and press **Add to Claude as Suzi Connect**. Claude opens its own
   **Add custom connector** window with the name and address filled in; check the name says **Suzi Connect** and confirm.
   Claude cannot rename a connector later, so the name has to be right when you add it.
2. No link page? In Claude: Plugins (or Settings, Connectors), **Add**, **Add custom connector**, paste your hub
   address, and name it **Suzi Connect** if Claude asks for a name. Sign-in method: **No sign-in** if the key is in
   the address, or **OAuth** if your hub uses sign-in.
3. Open a **new chat**. Claude reads a connector's tool list when a chat starts, so new tools appear in new chats.

### Grok (grok.com)
1. Go to **grok.com/connectors**, choose **New Connector**, then **Custom**.
2. Paste your hub address and finish the sign-in if your hub asks for one. Custom connectors need a paid Grok plan.
3. For the xAI API, pass the same address as a remote MCP tool (`mcp(server_url=...)` in the xAI SDK).

### ChatGPT
1. In ChatGPT settings, open the connectors (apps) section and create a custom connector with your hub address.
   Custom MCP connectors depend on your plan and workspace settings.
2. Start a fresh chat, ask it to list your devices, then run `hostname` on one of them.

### Claude Code and other MCP clients
```sh
claude mcp add --transport http suzi-connect "https://YOUR-HUB/mcp/YOUR-KEY"
```
Any client that supports the Streamable HTTP transport works with the same address.

### Check it works
In a new chat: "List my devices with SUZI CONNECT, then run `hostname` on <device>". You should see your device
online and its real hostname. Then try something risky on a test file, for example deleting it: the command must
be stopped and must not run until you say Yes.

## Desktop extension

1. Download `suzi-connect-<version>-desktop.mcpb` and `SHA256SUMS` from the latest
   [release](https://github.com/AmitShadmi/suzi-connect-public-public/releases). Check the file: `sha256sum -c SHA256SUMS`
   (PowerShell: `Get-FileHash .\suzi-connect-*.mcpb`).
2. Open the `.mcpb` file with your desktop app's extension installer and choose a project folder.
3. Full details, other clients and removal: [runtime/DESKTOP-INSTALL.md](../runtime/DESKTOP-INSTALL.md).

## What is in each release
- `suzi-connect-portable.zip`: the runtime as source, for any computer with Node.js.
- `suzi-connect-<version>-desktop.mcpb`: the desktop extension with its dependencies.
- `suzi-connect-sbom.cdx.json`: the parts list (CycloneDX) of every package the runtime ships.
- `SHA256SUMS`: checksums for all of the above.

Every change is checked by open-source scanners before it ships: trivy and gitleaks (weekly and on main),
osv-scanner, eslint-plugin-security and the SBOM build (every change), plus the runtime tests on Windows, macOS and
Linux. See [SECURITY.md](../SECURITY.md).
