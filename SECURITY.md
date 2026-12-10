# Security Policy

## Reporting a vulnerability

If you discover a security issue in SUZI CONNECT, please report it privately.

- Do not open a public issue.
- Use GitHub's private vulnerability reporting for this repository, or contact the repository owner directly.
- Include steps to reproduce, the affected version and the impact.

We will respond as soon as possible and work on a fix.

## Supported versions

Only the latest release and the `main` branch are supported.

## How the code is checked

All tools are open source and run in GitHub Actions:

| Check | Tool | When |
|---|---|---|
| Leaked keys and passwords | gitleaks | weekly and on main |
| Vulnerable files and dependencies | trivy | weekly and on main |
| Known vulnerabilities in npm and Python dependencies | osv-scanner (Google) | every change and weekly |
| Risky JavaScript patterns | eslint-plugin-security | every change |
| Parts list of what ships | CycloneDX SBOM | every change, attached to every release |
| Behaviour, including the command seatbelt | runtime tests on Windows, macOS and Linux | every change |
| Dependency updates | Dependabot | weekly |

## Safety model, honestly

- The address an AI app uses is the key. Anyone who has it can use the computers that hub reaches.
  Each installation makes its own keys; never share one.
- A command filter stops obvious deleting, installing, internet downloads, remote logins and auto-start changes and
  turns each into a Yes/No question for the owner. It is a seatbelt against mistakes, not a sandbox: an allowed
  command runs with the user's full rights.
- File tools only work inside the folders you allow, and refuse key and profile folders.
- Every tool call is written to the hub's audit log.
