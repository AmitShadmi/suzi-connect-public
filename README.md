# SUZI CONNECT

Use your AI app to search files, read a spreadsheet or run a program on your computer. Choose a project and try a read-only request first. Local setup needs no SUZI account or hosted server.

[**Download setup ZIP**](https://github.com/AmitShadmi/suzi-connect-public/releases/download/v0.7.0/suzi-connect-setup.zip) · [**Download Claude Desktop extension**](https://github.com/AmitShadmi/suzi-connect-public/releases/download/v0.7.0/suzi-connect-0.7.0-desktop.mcpb) · [All releases and checksums](https://github.com/AmitShadmi/suzi-connect-public/releases)

## Choose your app

| App | Get started |
| --- | --- |
| **Claude Desktop** on Windows or Mac | Download the **.mcpb** above. In Settings go to Desktop app → Extensions → Manage → Advanced settings → Install Extension. Pick the file, select a project folder and enable SUZI CONNECT. |
| **VS Code, Codex CLI or another local MCP app** | Download the **setup ZIP**. Follow the three steps below to generate settings for your computer. |
| **ChatGPT on the web** | Check [workspace and tunnel requirements](docs/CONNECT.md#chatgpt-on-the-web) before downloading the setup ZIP. You need your own supported workspace and a separate private connection. |

## Start with a sample project

1. Install [Node.js](https://nodejs.org/en/download) 22.18 or later for the setup ZIP. Extract the **entire ZIP** into a folder you can leave in place. All JavaScript dependencies are included.
2. On **Windows**, open `Start Windows.cmd`. On **macOS**, open `Start Mac.command`. On **Linux**, run `node bin/connect.mjs setup` from the extracted folder.
3. Press **Enter** for a new sample project, or paste the full path of a project folder. SUZI checks the connection, then opens a private guide for your AI app. Follow its instructions in the app.

**Check the connection in a new chat.** For the sample project, ask the question below. Look for a SUZI tool call that reads the file and returns **blue**.

> Use SUZI CONNECT to read welcome.txt in the selected folder. What color is the lighthouse? Leave all files unchanged.

Already picked your own folder in Claude Desktop or another app? Try this instead.

> Use SUZI CONNECT to list the top level of my selected folder. Leave all files unchanged.

## What can I ask it to do?

- “Find the PDF with the warranty terms and tell me which page mentions the expiry date.”
- “Read the spreadsheet and summarize spending by category.”
- “Run my project’s tests. Explain the first failure before changing any code.”

See the [tool list and examples](runtime/README.md), [installation help](runtime/DESKTOP-INSTALL.md) or [source setup](START-HERE.md).

## Access and privacy

The file tools use the project folder. **Commands run with your operating system account and can reach files outside it.** Keep tool approval prompts on where available. Use only apps and workspaces you trust. Data returned by tools can be sent to your AI provider. The sample folder helps you try the app with sample data. It does not isolate commands from the computer.

To disconnect, disable or remove SUZI CONNECT in the AI app and stop any tunnel you started. Keep the generated guide private because it contains local paths. Each release includes SHA-256 checksums and a software bill of materials.

[Get help](https://github.com/AmitShadmi/suzi-connect-public/issues) · [Report a security issue privately](SECURITY.md) · [Contribute](CONTRIBUTING.md) · [ISC license](LICENSE)
