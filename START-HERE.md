# SUZI CONNECT from source

For the guided installer, choose **suzi-connect-setup.zip** or the Claude Desktop **.mcpb** on the [public releases page](https://github.com/AmitShadmi/suzi-connect-public/releases/latest). See the [desktop guide](https://github.com/AmitShadmi/suzi-connect-public/blob/main/runtime/DESKTOP-INSTALL.md).

The repository and `suzi-connect-portable.zip` contain source. With Node.js 22.18 or later and npm installed, extract the entire archive, open a terminal at the folder containing `runtime` and run these commands.

~~~sh
npm ci --prefix runtime --ignore-scripts
node runtime/bin/connect.mjs setup --demo
~~~

The check runs locally. Select your app in the generated guide and follow its instructions. For an existing project, run `node runtime/bin/connect.mjs setup` and enter its full path. Keep the installation folder in place. File tools start in the project and commands run with your OS account permissions across the computer.

See [runtime options](runtime/README.md) for manual configuration. For ChatGPT, check [remote connection requirements](https://github.com/AmitShadmi/suzi-connect-public/blob/main/docs/CONNECT.md).

Disable the server in the AI app before removing the installation. Run `node runtime/bin/connect.mjs uninstall` to preview local state directories. Review them for shared configuration before choosing whether to remove state.
