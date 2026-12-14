# Install SUZI CONNECT

Download a file from the [public releases](https://github.com/AmitShadmi/suzi-connect-public/releases/latest). Each installation uses the computer and operating system account of the person running it.

## Claude Desktop on Windows and macOS

1. Download the file ending in `-desktop.mcpb`. Leave it intact.
2. In Claude Desktop open **Settings → Desktop app**. Select **Manage** beside Extensions, then **Advanced settings → Install Extension**. If Settings already has an Extensions section, start there.
3. Select the file, review its permissions, choose an existing project folder and enable the extension. Claude Desktop supplies the runtime.
4. Open a new chat and ask “Use SUZI CONNECT to list the files in the selected folder without changing anything.” Compare the result with your file manager.

If the install option is missing, check whether your organization permits custom extensions. Windows may ask which program opens an MCPB. Use the installer inside Claude Desktop.

## Guided setup for other apps

Install [Node.js](https://nodejs.org/en/download) 22.18 or later. Download `suzi-connect-setup.zip` from the same release. If the ZIP is missing, save a copy of the same release’s desktop .mcpb file with a .zip extension. The files are identical. Extract all files into a permanent location, then open the launcher for your computer.

| Operating system | Start setup |
| --- | --- |
| Windows | Open `Start Windows.cmd` in the extracted folder. |
| macOS | Open `Start Mac.command` in the extracted folder. |
| Linux | In a terminal in the extracted folder run `node bin/connect.mjs setup`. |

If the launcher cannot open, check your operating system's security notice and the release checksum. The terminal command works on all three systems where your policy permits it. Keep system protections enabled.

Press **Enter** to create a sample folder in your home directory. To work on a real project, enter its full path, such as `C:\Projects\Demo` or `/Users/alex/Projects/demo`. Select a specific project, keeping credential folders and your entire home directory out of scope.

SUZI starts a local MCP client, discovers the tools, lists the folder and checks the computer name. On success, open the private guide at the printed file link if it did not open automatically. Choose an app and follow the instructions. The guide contains local paths. Keep it private. Setup leaves existing app settings untouched.

For a terminal-only session run `node bin/connect.mjs setup --demo --no-open`. The guide lives on the computer where you run the command. For [ChatGPT and remote clients](https://github.com/AmitShadmi/suzi-connect-public/blob/main/docs/CONNECT.md) you also need an authorized remote connection.

## Verify in the app

Start a fresh chat. For the sample project, ask “Use SUZI CONNECT to read welcome.txt. What color is the lighthouse? Leave the files unchanged.” Verify a tool ran and returned **blue**. For your own project, ask the app to list the top level and check the names against your folder.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Node cannot be found | Install Node.js and reopen your terminal. Check `node --version`. |
| Modules are missing | Extract the full setup ZIP. The portable source ZIP needs an [npm install from the lockfile](https://github.com/AmitShadmi/suzi-connect-public/blob/main/START-HERE.md). |
| Local check fails | Try `node bin/connect.mjs setup --demo`. If it works, check the original folder exists and your user can read it. |
| Local check passes, but the chat cannot see SUZI | Finish registration in your app. Reopen the app, enable SUZI and ask it to list devices. A local installation should report `local` online. |
| The computer is offline | Wake it and check the app or tunnel process. Changing folder permissions will not reconnect a sleeping computer. |
| Access denied | Check the exact file and project folder, your account permissions and any app policy. |
| You moved the installation | Run setup from the new location and replace the saved configuration for SUZI only. |

## Permissions and removal

File tools use the chosen project. Shell commands use your account's permissions across the computer. Review tool calls and keep the connection private. Data your app requests can reach its AI provider. Never include credentials, generated configuration, private paths or unedited logs in [public issues](https://github.com/AmitShadmi/suzi-connect-public/issues).

Disable or remove SUZI CONNECT in the app, stop any tunnel you started and revoke unused tunnel credentials. You can then remove the extracted folder and private guide. The demo folder is separate. Check its contents before removing it.
