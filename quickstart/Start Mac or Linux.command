#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if command -v node >/dev/null 2>&1 && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||a===22&&b>=18?0:1)' 2>/dev/null; then
  exec node ./connect.mjs "$@"
fi
case "$(uname -s):$(uname -m)" in
  Darwin:arm64) os=darwin-arm64; digest=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14 ;;
  Darwin:x86_64) os=darwin-x64; digest=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272 ;;
  Linux:arm64|Linux:aarch64) os=linux-arm64; digest=b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8 ;;
  Linux:x86_64) os=linux-x64; digest=dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937 ;;
  *) echo "Install Node.js 22.18 or later for this system from nodejs.org and try again."; exit 1 ;;
esac
base="$HOME/.suzi-connect"
name="node-v24.24.0-$os"
mkdir -p "$base"
if [ ! -x "$base/$name/bin/node" ]; then
  echo "SUZI CONNECT needs Node.js. Downloading a verified user-only copy from nodejs.org."
  temp=$(mktemp -d "$base/download.XXXXXXXX")
  archive="$temp/node.tar.gz"
  curl -fSL --max-time 240 --proto '=https' --proto-redir '=https' -o "$archive" "https://nodejs.org/dist/v24.24.0/$name.tar.gz"
  if command -v sha256sum >/dev/null; then
    got=$(sha256sum < "$archive")
  else
    got=$(shasum -a 256 < "$archive")
  fi
  if [ "${got%% *}" != "$digest" ]; then echo "Node checksum failed. Stopping."; exit 1; fi
  tar -xzf "$archive" -C "$temp" "$name/bin/node" "$name/LICENSE"
  if [ ! -e "$base/$name" ]; then mv "$temp/$name" "$base/$name"; fi
  rm -f "$archive"
  rmdir "$temp" 2>/dev/null || true
fi
exec "$base/$name/bin/node" ./connect.mjs "$@"
