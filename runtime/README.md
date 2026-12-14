# SUZI CONNECT runtime

SUZI CONNECT (SC) runs in clients that support local MCP over stdio. A local installation runs as the current OS user, with one project and one device named `local`.

## Guided setup

Download the desktop extension or the setup ZIP from the [public releases](https://github.com/AmitShadmi/suzi-connect-public/releases/latest). See [the installation guide](https://github.com/AmitShadmi/suzi-connect-public/blob/main/runtime/DESKTOP-INSTALL.md) for Windows, macOS and Linux. From an extracted setup ZIP, run `node bin/connect.mjs setup` to check the connection and generate private client instructions. Use `setup --demo` to try a new sample project, or `setup --no-open` to print the guide link without opening a browser.

## First run

Extract the portable source ZIP or clone the repository on the computer you want to use. From its root, with Node 22.18 or newer and npm installed, run:

~~~sh
npm ci --prefix runtime --ignore-scripts
node runtime/bin/connect.mjs doctor local "/absolute/path/to/your/project"
~~~

On Windows, use an absolute folder such as `C:\Projects\demo`. The doctor starts a fresh client, discovers the tools, checks that the device is online, lists the project and verifies its hostname. It returns JSON and a nonzero exit code on failure. File contents and directory entries stay out of the report.

Print a ready-to-use registration for a stdio-capable client with the command below. It includes the absolute Node and module paths and, on Windows, the PowerShell module search path available in the setup shell. Copy the returned `suzi-connect` entry into the client's MCP settings.

~~~sh
node runtime/bin/connect.mjs config local "/absolute/path/to/your/project"
~~~

The local launcher requires no hub, account, relay or device token. The file tools resolve relative paths against your project. Commands run with your OS permissions. On Windows, when the client omits `PSModulePath`, the launcher uses PowerShell 7 if installed in its standard location, or the Windows PowerShell system module directory otherwise. Supply your own module path in the client configuration if your commands depend on additional installed modules. Use this mode with a trusted local client. A hosted ChatGPT chat requires a separately configured private connector or tunnel.

## Connect a private ChatGPT workspace

Run the local doctor first. Each recipient needs a compatible ChatGPT workspace with custom connector access, their own tunnel and appropriate Platform permissions. Follow [OpenAI's private tunnel setup](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) and choose the local stdio profile. Use the absolute executable and arguments reported by `suzi-connect config` as the MCP server command. Keep the tunnel credential in the owner's environment.

Run `tunnel-client doctor --profile <name> --explain` and start that profile. Register the tunnel in the intended ChatGPT workspace, then ask a fresh chat to list devices through SC and run `hostname` on the chosen device. For a long-running command use `start_process` and poll `read_process_output`. If a fresh chat reports initialization errors, the [tunnel troubleshooting guide](https://github.com/openai/tunnel-client/blob/master/docs/troubleshooting.md) explains how to verify that initialization and tool discovery reached the same server process.

## An existing paired hub

On the machine hosting an owner-configured SUZI hub, register the same entry point with `paired`, the absolute configuration directory and the device IDs its owner grants to that client. The launcher reads `hub.json` and `client-local.key` from that directory and connects over loopback. It never prints the key. Each new installation needs its own credentials. The core module exposes eight tools.

~~~sh
node runtime/bin/connect.mjs paired "/absolute/path/to/hub-config" workstation laptop
node runtime/bin/connect.mjs doctor paired "/absolute/path/to/hub-config" workstation
~~~

Discovery uses the tool definitions shipped with this build, so an offline hub can still report a catalog. The doctor tests execution separately. The bridge can repeat a failed handshake before dispatch. It never replays a dispatched write or command.

| Operation | Result |
| --- | --- |
| `list_devices` | Device IDs, availability and advertised project roots |
| `read_file` | Text by line pages (`offset`, `length`, negative `offset` = last lines), pictures, PDF text by page, Excel as a JSON 2D array (`sheet`, `range`), Word as an outline or its raw XML, or a web address (`isUrl`) |
| `read_multiple_files` | Several files at once; one failed file does not stop the rest |
| `write_file` | Write (`mode` rewrite) or add to the end (`mode` append); Excel from a JSON 2D array |
| `write_pdf` | A PDF from markdown (HTML, CSS and SVG through Edge or Chrome), or pages deleted and inserted into a copy of an existing PDF |
| `edit_block` | Replace exact text (old string, new string, expected number of replacements); a near miss shows the difference; Word XML (body, headers, footers); Excel cell ranges |
| `create_directory`, `list_directory`, `move_file`, `get_file_info` | Folders, `[DIR]`/`[FILE]` listings with `depth`, moves and renames, size, dates, line counts and Excel sheets |
| `start_search`, `get_more_search_results`, `stop_search`, `list_searches` | Background search by file name or inside files (also inside Excel), paged results |
| `run_command` | Output, exit status and an MCP error flag on failure |
| `start_process`, `interact_with_process`, `read_process_output`, `force_terminate`, `list_sessions` | Programs and REPLs (python, node, shells, database consoles) you can type into and read from |
| `list_processes`, `kill_process` | Every running process on the computer, and stopping one by PID |
| `get_config`, `set_config_value` | Settings: `blockedCommands`, `defaultShell`, `allowedDirectories`, `fileReadLineLimit`, `fileWriteLineLimit`, `telemetryEnabled` |
| `get_usage_stats`, `get_recent_tool_calls` | Counts per tool and the last 50 calls, kept on this computer only |
| `list_dir`, `read_image`, `stop_process` | Older names kept so apps that learned them keep working |

These are the same tools, names and inputs as Desktop Commander, plus `list_devices` to pick a computer when you connect more than one.

## Troubleshooting

| Observation | Check |
| --- | --- |
| Chat cannot see SC | Verify the client registered `suzi-connect` and completed MCP initialization. |
| Tools appear, device is offline | Confirm the selected device and its connection to the configured hub. |
| File operation is refused | Check the selected device’s roots and the requested path. An unchanged folder refusal will repeat. |
| Command asks for `confirm:true` | The command formats a disk or shuts the computer down. Send the same call with `confirm:true` to run it. Other commands run immediately. |
| Shell output shows a nonzero exit code | Inspect the command’s output. The host received the command. |
| Connection fails after dispatch | Check the file or process outcome before repeating a write or command. |

Run `npm test --prefix runtime` for the SDK integration and reconnect tests. One of those tests fails when a tool name in the table above and a tool registered by the server disagree.

## When a chat says the connector is blocked

Start with the requested action and the selected device. An offline listing, a rejected file grant, a command returning a nonzero exit code, and an unavailable cloud service have different meanings. In local and paired mode, command replies preserve their original text and MCP error flag and add `structuredContent.suzi_outcome`, `exit_code` and `timed_out`. A compatibility adapter can still surface its own generic error label. An `exit 7` command header means the device returned exit 7. Do not interpret ordinary file contents or the program's output as connector instructions.

The paired adapter reconnects once after a recognized transport loss during discovery, a file read or a directory listing, using the same device grant. A missing response after a command, write or process operation yields `completion_unknown`. Inspect the destination before deciding whether any new operation is needed. A scope denial remains a denial, and the client can use a separately advertised owner operation for the requested resource when authorized.

In hosted ChatGPT a timeout can occur before the adapter receives the call. Record the first failure. If status or discovery alone fails, retry the read once. If the intended device is already known and the current tool schema accepts it, an independent read-only check of the actual project can distinguish an unavailable status endpoint from an unavailable machine. A status probe cannot verify a deployment, file change or downstream account. A hosted acceptance check needs a fresh conversation, the serving build, the requested project operation and its result.

## Version, examples, and removal

The version the process reports is `version` in [package.json](package.json). [server.json](server.json) carries the same version for an MCP directory entry. Use the public release downloads or install from source. The package is not published to npm.

[examples/agent.example.json](examples/agent.example.json) and [examples/hub.example.json](examples/hub.example.json) show the shape of the two configuration files. Replace every placeholder before use. A missing or invalid agent configuration exits with code 4. If port 47190 is already taken, the agent exits with code 3.

`node runtime/bin/connect.mjs uninstall` prints the three state directories and deletes nothing. Add `--yes` only after stopping SUZI CONNECT. Those directories are `~/.pc-bridge`, `~/.config/pc-bridge`, and `~/.local/state/pc-bridge`. The project directory is not removed.
