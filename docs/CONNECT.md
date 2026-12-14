# Connect your AI app to your own computer

The public download runs on your computer. It includes no shared server, access key or hosted account. Choose the connection your app supports.

| Your app | Connection |
| --- | --- |
| Claude Desktop | [Install the .mcpb](../runtime/DESKTOP-INSTALL.md) and choose a folder. |
| VS Code or Codex CLI | Run [guided setup](../runtime/DESKTOP-INSTALL.md) and choose your app. |
| A desktop app with an `mcpServers` JSON setting | Choose **Other MCP apps** in the guide. Merge the entry with existing settings. |
| ChatGPT on the web | Check the workspace requirements below. |
| A web or mobile app that only accepts an HTTPS address | Check its documentation for authenticated remote MCP support. A local ZIP does not provide a hosted endpoint. |

## ChatGPT on the web

**Check before downloading.** This route requires a ChatGPT workspace that allows custom MCP servers via Tunnel, approval from the workspace administrator where required, and an OpenAI Platform organization that can create and use a Secure MCP Tunnel. If you cannot select a tunnel, use a local client while checking access with your administrator. A desktop extension alone cannot register a ChatGPT app.

1. **Verify the computer.** Extract [the setup ZIP](https://github.com/AmitShadmi/suzi-connect-public/releases/latest). Install [Node.js](https://nodejs.org/en/download) 22.18 or later. Open the launcher or run `node bin/connect.mjs setup --demo`. Select **ChatGPT** in the guide and leave the extracted files in place.
2. **Create your own connection.** Follow the [official tunnel guide](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) to install the client and create a tunnel in [your organization](https://platform.openai.com/settings/organization/tunnels). Keep credentials on your device and use the minimum runtime permissions in the official guide. Never paste secrets into chat, generated guides or support issues.
3. **Configure local stdio.** Use the `sample_mcp_stdio_local` profile template and a unique profile name such as `suzi-local`. Set the MCP command to the executable followed by each argument shown on your guide's ChatGPT tab, in order. Quote paths containing spaces using the client's instructions. For example, on a Mac with these exact paths the command would be `/usr/local/bin/node /Users/alex/Suzi/bin/connect.mjs local /Users/alex/Projects/demo`. Substitute your actual paths.
4. **Check the profile** with `tunnel-client doctor --profile suzi-local --explain`. Once it passes, start `tunnel-client run --profile suzi-local`. Keep the client running and the computer awake.
5. **Connect the workspace.** On ChatGPT web, open **Plugins → + → Add custom MCP server** and select **Tunnel**. Choose the tunnel you created. Restrict access to yourself. Review the tools before enabling them. Anyone granted this connection could run commands with your operating system permissions.
6. **Verify from a fresh chat.** Select SUZI CONNECT and ask it to list devices, then read `welcome.txt` on `local` in the sample folder. Confirm the device is online and the tool result says the lighthouse is blue. For an existing project, ask for its top-level filenames instead.

The setup check covers the local computer. The last step checks the connection through ChatGPT. If only the last step fails, inspect workspace access, the selected tunnel and the running client. Keep approval prompts enabled and only request data you are willing to share with your AI provider.

To disconnect, remove the app from your workspace, stop the tunnel client, then revoke its unused credential. Follow the [desktop guide](../runtime/DESKTOP-INSTALL.md) to remove the local installation.

## Local app references

- [VS Code MCP servers](https://code.visualstudio.com/docs/agent-customization/mcp-servers)
- [Codex MCP registration](https://developers.openai.com/codex/mcp/)
- [Manual configuration and diagnostics](../runtime/README.md)

## Check a download

Get `SHA256SUMS` from the same [release](https://github.com/AmitShadmi/suzi-connect-public/releases) and compare the entire hash with the file you downloaded. Stop if the numbers differ. The setup ZIP and desktop extension contain the same bytes with different filenames. For the setup ZIP, compare against the **.mcpb** entry if the ZIP name is absent.

| System | Calculate the setup ZIP hash |
| --- | --- |
| PowerShell | `Get-FileHash .\suzi-connect-setup.zip -Algorithm SHA256` |
| macOS | `shasum -a 256 suzi-connect-setup.zip` |
| Linux | `sha256sum suzi-connect-setup.zip` |

The release also includes `suzi-connect-portable.zip` for [source installations](../START-HERE.md) and `suzi-connect-sbom.cdx.json` listing software dependencies.
