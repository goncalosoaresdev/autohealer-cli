# Security Policy

## Reporting a Vulnerability

Please report security vulnerabilities through GitHub Security Advisories for this repository. Do not open a public issue for security-sensitive reports.

Include:

- affected version or commit
- impact and reproduction steps
- relevant configuration details
- whether credentials, generated patches, logs, or issue content are involved

## Scope

Security-sensitive areas include:

- token handling and log redaction
- release signature verification and update installation
- git clone, worktree, commit, and push behavior
- execution of configured validation commands
- agent prompt construction and prompt-injection paths through issue or PR content
- local files under `~/.autohealer/`, including credentials, state, worktrees, and logs

## Supported Versions

Security fixes target the latest released version. If you build from source, test against the current `main` branch before reporting version-specific behavior.

## Notes

Autohealer runs locally installed agent CLIs and configured validation commands against repositories you choose. Treat workflow config, issue content, and repository content as security-sensitive inputs.
