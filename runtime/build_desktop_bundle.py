"""Build the local SUZI desktop extension from a clean lockfile install."""

import argparse
import hashlib
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

RUNTIME = Path(__file__).resolve().parent


def catalog_tools(where):
    """The tool list shown in the app, read from the same definitions the server
    registers (needs its packages installed)."""
    node = shutil.which("node")
    if not node:
        raise SystemExit("node is needed to read the tool list")
    script = (
        "import('./src/device-tools.js').then(m => "
        "console.log(JSON.stringify(m.deviceCatalog().map(t => "
        "({ name: t.name, description: t.description.split(/(?<=[.:])\\s/)[0].slice(0,"
        " 160) })))))"
    )
    out = subprocess.run(
        [node, "--input-type=module", "-e", script],
        cwd=where,
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(out.stdout)


def build(destination):
    destination.mkdir(parents=True, exist_ok=True)
    package = json.loads((RUNTIME / "package.json").read_text(encoding="utf-8"))
    manifest = {
        "manifest_version": "0.3",
        "name": "suzi-connect",
        "display_name": "SUZI CONNECT",
        "version": package["version"],
        "description": (
            "Desktop Commander's tools, open source: files, search, editing, PDF, "
            "Excel, Word, programs and commands on your computer."
        ),
        "long_description": (
            "SUZI CONNECT lets Claude work on your own computer with the same tools as"
            " Desktop Commander: read files "
            "by page (text, pictures, PDF, Excel, Word, web pages), write and edit "
            "them, make PDFs, search by name or "
            "content, run commands, and type into programs such as Python or a "
            "database console. File tools stay in the "
            "folder you choose and refuse key and profile folders. Commands run with "
            "your own user rights, like a "
            "terminal; formatting a disk or shutting the computer down needs an extra "
            "confirmation. Open source (ISC)."
        ),
        "author": {
            "name": "SUZI CONNECT contributors",
            "url": "https://github.com/AmitShadmi/suzi-connect-public-public",
        },
        "homepage": "https://github.com/AmitShadmi/suzi-connect-public-public",
        "repository": {
            "type": "git",
            "url": "https://github.com/AmitShadmi/suzi-connect-public-public",
        },
        "support": "https://github.com/AmitShadmi/suzi-connect-public-public/issues",
        "license": "ISC",
        "icon": "icon.png",
        "keywords": [
            "files",
            "shell",
            "terminal",
            "search",
            "pdf",
            "excel",
            "desktop-commander",
        ],
        "server": {
            "type": "node",
            "entry_point": "bin/connect.mjs",
            "mcp_config": {
                "command": "node",
                "args": [
                    "${__dirname}/bin/connect.mjs",
                    "local",
                    "${user_config.project}",
                ],
            },
        },
        "user_config": {
            "project": {
                "title": "Project folder",
                "description": "File tools start here. Commands run as your user.",
                "type": "directory",
                "required": True,
            }
        },
        "compatibility": {
            "platforms": ["linux", "win32", "darwin"],
            "runtimes": {"node": package["engines"]["node"]},
        },
    }
    npm = shutil.which("npm")
    if npm is None:
        raise SystemExit("Building the bundle requires npm and Node.js.")
    with tempfile.TemporaryDirectory() as scratch:
        stage = Path(scratch) / "extension"
        stage.mkdir()
        for name in ("package.json", "package-lock.json", "DESKTOP-INSTALL.md"):
            shutil.copyfile(RUNTIME / name, stage / name)
        shutil.copyfile(RUNTIME.parent / "LICENSE", stage / "LICENSE")
        shutil.copyfile(RUNTIME / "icon.png", stage / "icon.png")
        # Stage only the runtime modules. Owner integrations, credentials and worktrees
        # are separate from the local distribution.
        for folder in ("bin", "src"):
            (stage / folder).mkdir()
            for module in sorted((RUNTIME / folder).iterdir()):
                if module.is_file() and module.suffix in (".mjs", ".js"):
                    if module.is_symlink():
                        raise ValueError(f"Unexpected runtime link: {module.name}")
                    shutil.copyfile(module, stage / folder / module.name)
        subprocess.run(
            [
                npm,
                "ci",
                "--omit=dev",
                "--ignore-scripts",
                "--no-bin-links",
                "--no-audit",
                "--no-fund",
            ],
            cwd=stage,
            check=True,
        )
        manifest["tools"] = catalog_tools(stage)
        (stage / "manifest.json").write_bytes(
            (json.dumps(manifest, indent=2) + "\n").encode("utf-8")
        )
        name = f"suzi-connect-{package['version']}-desktop.mcpb"
        # Write and replace on the same filesystem. Stable metadata makes the
        # same inputs reproducible and avoids leaking the builder's paths.
        with tempfile.TemporaryDirectory(dir=destination) as output:
            bundle = Path(output) / name
            with ZipFile(bundle, "w", compression=ZIP_DEFLATED) as archive:
                for item in sorted(stage.rglob("*")):
                    if item.is_symlink():
                        raise ValueError(f"Nonportable link: {item.relative_to(stage)}")
                    if not item.is_file():
                        continue
                    if item == stage / "node_modules/.package-lock.json":
                        continue
                    # Source maps and type declarations are not
                    # run; leaving them out keeps the download
                    # small.
                    if item.name.endswith((".map", ".d.ts", ".d.mts", ".d.cts")):
                        continue
                    info = ZipInfo(item.relative_to(stage).as_posix())
                    info.create_system = 3
                    info.external_attr = 0o100644 << 16
                    archive.writestr(
                        info, item.read_bytes(), compress_type=ZIP_DEFLATED
                    )
            digest = hashlib.sha256(bundle.read_bytes()).hexdigest()
            sums = Path(output) / "SHA256SUMS"
            sums.write_bytes(f"{digest}  {name}\n".encode("ascii"))
            bundle.replace(destination / name)
            sums.replace(destination / "SHA256SUMS")
    print(f"{digest}  {name}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="bundle output directory")
    build(parser.parse_args().destination.resolve())
