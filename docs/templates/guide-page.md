# <Extending or operating area>

Step-by-step guide for implementers. This is not a backlog task; use it when extending an implemented system.

## Before you start

- Read `<spec-link>`.
- Inspect `<code-path>`.
- Confirm whether the change is implemented behavior, deferred work, or an accepted decision.

## Steps

### 1. Update types and schema

List the type/schema files to edit and the expected shape.

### 2. Add implementation

List folders/files to create or update.

### 3. Register or wire the feature

Show the registry, command, or service wiring point.

### 4. Test

| Test file | Cases |
|-----------|-------|
| `<path>` | `<cases>` |

### 5. Update docs

- Update `docs/specs/` for shipped behavior.
- Add deferred follow-ups to `docs/tasks/roadmap.md`.
- Update public docs if the change is user-facing.

## Verification

```bash
<command>
<command>
```
