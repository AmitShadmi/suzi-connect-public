# Install SUZI CONNECT on your computer

Get the **suzi-connect-desktop-verified** artifact from a successful **Desktop installation** run in the private repository's Actions tab. Extract GitHub's outer ZIP. The artifact contains a desktop extension and its SHA-256 checksum. Keep the version you currently use when testing an update.

## Desktop extension

In a trusted desktop client that supports MCP Bundles, open the `.mcpb` file in its extension installer and select an existing project folder. Claude Desktop includes the Node.js runtime it needs; other clients need Node.js 22.18 or later. Each installation uses the current user's computer. Choose a working directory such as Documents or Projects. Windows AppData, credential directories and other protected folders refuse file operations. The file tools start in the selected folder. Shell commands run with the current user's OS permissions. To disconnect, disable or remove SUZI CONNECT in that client.

## Other local clients and ChatGPT

The same `.mcpb` file is a ZIP. Copy it with a `.zip` extension and extract it into a permanent folder. With Node.js 22.18 or later, run these commands from that folder, replacing the project with an existing absolute path. On Windows use a path such as `C:\Projects\demo`. The archive contains the runtime dependencies.

```sh
node bin/connect.mjs --version
node bin/connect.mjs doctor local "/absolute/path/to/project"
node bin/connect.mjs config local "/absolute/path/to/project"
```

The doctor verifies discovery, online status, project listing and hostname. Use the generated registration in a stdio-capable client. For ChatGPT on the web, use the executable and arguments with your own authorized [private MCP tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels). Then select the connector in a fresh chat and ask it to list devices and read a known file in your selected project. Each person uses their own workspace, tunnel and project. To remove a manual installation, remove its client registration first.

## Phones

This package runs on desktop operating systems. OpenAI currently documents custom MCP connections for ChatGPT on the web. The native iOS and Android apps and a background device agent for either phone OS have no acceptance test for this distribution. [ChatGPT custom MCP support](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)

## Build and verify

From the source repository run `python runtime/build_desktop_bundle.py dist` with Python 3.11+, Node and npm. The builder installs the locked production dependencies in a new temporary directory. GitHub Actions extracts the same archive on Windows, macOS and Linux and exercises the installed command through MCP. The job tests a project path with spaces, discovery, a file read, a nonzero program exit and a policy denial.
