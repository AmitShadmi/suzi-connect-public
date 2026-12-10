# SUZI CONNECT portable preview

For a new desktop installation, use the [desktop bundle and installation guide](runtime/DESKTOP-INSTALL.md). It includes the runtime dependencies and a project-folder picker for compatible clients. The source installation is documented below.

Unzip this folder on the computer you want to use. The local edition needs Node.js 22.18 or newer and npm. Each person uses their own project directory and computer account.

From the extracted folder:

~~~sh
npm ci --prefix runtime --ignore-scripts
node runtime/bin/connect.mjs doctor local "/absolute/path/to/project"
node runtime/bin/connect.mjs config local "/absolute/path/to/project"
~~~

On Windows, use an existing path such as `C:\Projects\demo`. The [setup guide](runtime/README.md) shows how to register the module in a desktop MCP client.

To see the state directories without deleting them, and to remove them after you stop the processes:

~~~sh
node runtime/bin/connect.mjs uninstall
node runtime/bin/connect.mjs uninstall --yes
~~~
