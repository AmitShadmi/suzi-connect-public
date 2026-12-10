"""Build and verify the portable SUZI CONNECT ZIP against committed source."""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = "suzi-connect-portable.zip"
MANIFEST = "manifest.json"
REQUIRED = (
    "START-HERE.md",
    "runtime/README.md",
    "runtime/package.json",
    "runtime/package-lock.json",
    "runtime/server.json",
    "runtime/bin/connect.mjs",
)
CODE_DIRS = {"runtime/bin", "runtime/src", "runtime/tests"}


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def revision(ref):
    value = git("rev-parse", "--verify", "--end-of-options", f"{ref}^{{commit}}")
    return value.decode().strip()


def package_files(commit):
    files = []
    for entry in git("ls-tree", "-r", "-z", commit).decode().split("\0"):
        if not entry:
            continue
        metadata, name = entry.split("\t", 1)
        parent, _, basename = name.rpartition("/")
        is_runtime_code = parent in CODE_DIRS and basename.endswith((".js", ".mjs"))
        if name in REQUIRED or is_runtime_code:
            if metadata.split()[0] not in {"100644", "100755"} or "\\" in name:
                raise ValueError(f"Expected a regular portable file at {name}")
            files.append(name)
    missing = set(REQUIRED) - set(files)
    if missing:
        names = ", ".join(sorted(missing))
        raise ValueError(f"Required files missing from {commit}: {names}")
    return files


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def check_payload(archive, commit, destination=None):
    expected = set(package_files(commit))
    with zipfile.ZipFile(archive) as bundle:
        names = [entry.filename for entry in bundle.infolist() if not entry.is_dir()]
        if len(names) != len(set(names)):
            raise ValueError("ZIP contains duplicate file entries")
        missing, extra = expected - set(names), set(names) - expected
        if missing or extra:
            raise ValueError(
                f"ZIP file list differs. Missing: {sorted(missing)}. "
                f"Extra: {sorted(extra)}"
            )
        for name in sorted(expected):
            payload = bundle.read(name)
            if payload != git("cat-file", "blob", f"{commit}:{name}"):
                raise ValueError(f"ZIP file differs from {commit}: {name}")
            if destination is not None:
                target = destination / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(payload)


def build(commit, output):
    files = package_files(commit)
    output.mkdir(parents=True, exist_ok=False)
    archive = (output / ARCHIVE).resolve()
    git("archive", "--format=zip", "-0", "--output", str(archive), commit, "--", *files)
    check_payload(archive, commit)
    manifest = {
        "source_commit": commit,
        "artifact": ARCHIVE,
        "sha256": sha256(archive),
    }
    if os.environ.get("GITHUB_ACTIONS") == "true":
        server = os.environ["GITHUB_SERVER_URL"]
        repository = os.environ["GITHUB_REPOSITORY"]
        run = os.environ["GITHUB_RUN_ID"]
        attempt = os.environ["GITHUB_RUN_ATTEMPT"]
        run_url = f"{server}/{repository}/actions/runs/{run}"
        manifest["build_run"] = f"{run_url}/attempts/{attempt}"
    manifest_text = json.dumps(manifest, indent=2) + "\n"
    (output / MANIFEST).write_text(manifest_text, encoding="utf-8")
    print(json.dumps(manifest))


def check_install(workspace):
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    node = shutil.which("node")
    if not npm or not node:
        raise ValueError("Install Node.js and npm before checking the package")
    runtime = workspace / "runtime"
    project = workspace / "test project"
    project.mkdir()
    subprocess.run(
        [npm, "ci", "--ignore-scripts", "--no-audit", "--no-fund"],
        cwd=runtime,
        check=True,
    )
    subprocess.run([npm, "test"], cwd=runtime, check=True)
    cli = runtime / "bin" / "connect.mjs"
    config_command = [node, str(cli), "config", "local", str(project)]
    config = json.loads(subprocess.check_output(config_command, cwd=project))
    spec = config["mcpServers"]["suzi-connect"]
    registered_cli = Path(spec["args"][0]).resolve()
    if not Path(spec["command"]).is_file() or registered_cli != cli.resolve():
        raise ValueError("Client configuration does not point to the extracted CLI")
    doctor_command = [node, str(cli), "doctor", "local", str(project)]
    subprocess.run(doctor_command, cwd=project, check=True)


def verify(commit, directory):
    archive = directory / ARCHIVE
    manifest = json.loads((directory / MANIFEST).read_text(encoding="utf-8"))
    actual = (commit, ARCHIVE, sha256(archive))
    declared = (manifest["source_commit"], manifest["artifact"], manifest["sha256"])
    if declared != actual:
        raise ValueError("ZIP checksum, filename or commit differs from its manifest")
    with tempfile.TemporaryDirectory(prefix="suzi clean install ", dir=ROOT) as temp:
        workspace = Path(temp)
        check_payload(archive, commit, workspace)
        check_install(workspace)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=("build", "verify", "compare"))
    parser.add_argument(
        "path", type=Path, help="Artifact directory or existing ZIP for compare"
    )
    parser.add_argument(
        "--ref", default="HEAD", help="Committed source revision in this checkout"
    )
    args = parser.parse_args()
    try:
        commit = revision(args.ref)
        if args.operation == "build":
            build(commit, args.path)
        elif args.operation == "verify":
            verify(commit, args.path)
        else:
            evidence = {"source_commit": commit, "sha256": sha256(args.path)}
            print(json.dumps(evidence), flush=True)
            check_payload(args.path, commit)
            print("ZIP payload matches the selected commit")
    except (
        ValueError,
        KeyError,
        OSError,
        subprocess.CalledProcessError,
        zipfile.BadZipFile,
    ) as error:
        parser.exit(1, f"Portable release check failed: {error}\n")


if __name__ == "__main__":
    main()
