# ADR-006: TypeScript + SQLite state

**Status:** Accepted

## Decisions

- **Language:** TypeScript on Node.js 20+ (ESM).
- **CLI framework:** Commander.
- **Config validation:** Zod + YAML.
- **Run deduplication state:** SQLite via better-sqlite3 (WAL mode), not JSON files or external DB.

## Rationale

Maintainer familiarity, single-binary deployment story with native SQLite for reliable concurrent claims in watch mode.

## Non-decision

Cloud sync of run state is out of scope for v1.

## References

- `package.json`
- `src/state/run-store.ts`
