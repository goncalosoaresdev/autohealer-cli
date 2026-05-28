# ADR-003: Provider registry pattern

**Status:** Accepted

## Decision

Extend issue sources, git/PR hosts, and notification channels via **registry + definition interfaces**, not switch statements in command files.

## Registries

| Domain | Registry file | Interface |
|--------|---------------|-----------|
| Issues | `src/providers/registry.ts` | `IssueProviderDefinition` |
| Repos | `src/repositories/registry.ts` | `RepoProviderDefinition` |
| Notifications | `src/notifications/registry.ts` | `NotificationChannelDefinition` |

## Rationale

- Commands stay orchestration-only (`execute-workflow-run.ts`, `watch.ts`).
- New providers ship as cohesive folders with tests.
- Normalized `Issue` model prevents provider leakage.

## Rules

1. Commands call `issue-service.ts`, `repo-service.ts`, notification helpers — never `if (provider === 'jira')` in commands.
2. Provider-specific reference parsing lives in each definition's `parseReference()`.
3. Doctor checks optional per definition.

## References

- [../specs/architecture.md](../specs/architecture.md)
- [../guides/extending-providers.md](../guides/extending-providers.md)
