export const autohealerConfigTemplate = `version: 1

defaults:
  github_token: \${GITHUB_TOKEN}
  sentry_token: \${SENTRY_TOKEN}
  max_review_cycles: 3
  agent_timeout_seconds: 1800
  validation_timeout_seconds: 600

agents:
  builder:
    # Providers: codex, claude, cursor (agent), opencode, gemini, copilot
    # Claude uses headless claude --bare -p
    type: codex
    fallback: claude
    goal: fix_issue
    instances: 1

  reviewer:
    type: codex
    fallback: claude
    goal: review_patch
    instances: 1

workflows:
  backend:
    issue:
      provider: sentry
      org: my-org
      project: backend-api
      # watch:
      #   interval_seconds: 300
      #   query: is:unresolved lastSeen:-1h
      #   limit: 10
      #   in_progress_stale_minutes: 720

    repo:
      provider: github
      name: my-org/backend-api
      branch: main

    agents:
      - builder
      - reviewer

    validation:
      commands:
        - npm test

    cleanup_after_success: true

    notify:
      discord:
        webhook_url: \${DISCORD_WEBHOOK_URL}
`;

export const globalEnvTemplate = `# Autohealer secrets (global)
# Stored at ~/.autohealer/.env — used from any project directory.
# Optional per-project overrides: ./.env in your repo
# Shell exports override both files.

# AUTOHEALER_API_URL=http://localhost:3000
# AUTOHEALER_DEV_MODE=1
# AUTOHEALER_SKIP_AUTH=1

GITHUB_TOKEN=
BITBUCKET_TOKEN=
BITBUCKET_USERNAME=
JIRA_EMAIL=
JIRA_TOKEN=
SENTRY_TOKEN=
DISCORD_BOT_TOKEN=
DISCORD_WEBHOOK_URL=
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
TEAMS_WEBHOOK_URL=
`;

export const projectEnvExampleTemplate = `# Optional Autohealer overrides for this repository.
# Default secrets live in ~/.autohealer/.env (run: autohealer config env init).
# Values in this file override the global file. Shell exports override both.
#
# GITHUB_TOKEN=
# SENTRY_TOKEN=
# DISCORD_WEBHOOK_URL=
# TEAMS_WEBHOOK_URL=
`;

export const envExampleTemplate = globalEnvTemplate;
