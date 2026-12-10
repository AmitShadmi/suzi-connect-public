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

Questions? Check START-HERE.md or open an issue.
