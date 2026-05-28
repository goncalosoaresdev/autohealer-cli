# ADR-004: Builder race and review loop

**Status:** Accepted

## Decisions

1. **Default builder strategy: `race`** — parallel builders; first validated winner aborts others.
2. **Cost mode: `sequential`** — one builder at a time; stop after first validated winner.
3. **Patch selection tie-break:** smallest git diff, then completion order.
4. **Review:** all reviewer instances must approve; up to `max_review_cycles` (default 3) with builder revisions on `needs_changes`.
5. **Fallback agents:** retry alternate **type** on operational builder/reviewer failure only — not on validation or review rejection.

## Rationale

Race minimizes latency when multiple agent types/instances configured. Sequential reduces API cost on constrained hosts. Review loop improves PR quality without auto-merge.

## References

- `src/agents/builder-race.ts`
- `src/review/review-cycle.ts`
- [../specs/agents-and-review.md](../specs/agents-and-review.md)
