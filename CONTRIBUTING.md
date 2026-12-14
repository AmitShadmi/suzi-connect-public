# Contributing to suzi-connect

Thank you for your interest in contributing!

## Development Setup

See the main [README.md](README.md) for installation and environment setup.

## Guidelines

- Keep changes focused and well-tested.
- Update CHANGELOG.md for user-facing changes.
- Run the full test suite before submitting:
  - Runtime: `npm ci --prefix runtime --ignore-scripts && npm test --prefix runtime`
  - Python: `ruff check . && pytest`
- Follow existing code style.
- For connector issues, include platform and failing stage.

## Pull Requests

- Open a PR against `main`.
- Describe the change clearly.
- Link related issues if any.

## Desktop release checklist

1. Run the portable ZIP checks and the installed extension checks on Linux, macOS and Windows. Confirm the version, public download URLs and sample prompt in the README.
2. Once the release builds, download its desktop .mcpb and verify the SHA-256 digest against SHA256SUMS. Copy the verified archive byte for byte to `suzi-connect-setup.zip` and attach it to the same release if missing.
3. Download the public setup ZIP, compare its digest with the extension, extract it in a clean folder and run `node bin/connect.mjs setup --demo --no-open`. Confirm the sample file, guide and first read before announcing the release.

Questions? Check START-HERE.md or open an issue.
