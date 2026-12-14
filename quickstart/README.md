# SUZI CONNECT starter

[Download the free starter ZIP](https://github.com/AmitShadmi/suzi-connect-public/releases/download/v0.7.0/Suzi-Connect-Start.zip) and extract it. Open the Windows or Mac launcher. On Linux run `sh "Start Mac or Linux.command"` in the extracted directory.

- **Enter** tries the sample or reuses your most recent local folder.
- **F** chooses a folder. You can also paste its full path.
- **D** creates a fresh sample project.
- **S** connects an existing SSH profile to a prepared Mac or Linux computer.

Pick an app and confirm the connection there. To reach a different computer over SSH, run the following command in the extracted directory on that computer first. Substitute a project you control.

```sh
sh "Start Mac or Linux.command" --prepare-ssh "/absolute/path/to/project"
```

Your existing SSH profile must already connect without a prompt. The starter keeps SSH host verification enabled. To disconnect, remove the entry from your app. Commands run with that account’s permissions and may reach files outside the project.

For troubleshooting, read START HERE.txt in the ZIP.
