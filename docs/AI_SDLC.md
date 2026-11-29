# AI-Assisted Software Development Lifecycle

This repository uses a lightweight, specification-driven lifecycle. The process keeps implementation aligned with product intent without becoming a sequence of approval gates.

## Operating model
The maintainer supplies product goals and important constraints. The engineering workflow owns routine discovery, specification detail, architecture choices, task decomposition, implementation, testing, review, and iteration.

Do not ask for confirmation for every spec, plan, task, dependency choice, or small implementation decision. Make the safest reasonable choice, document material assumptions, and continue.

Pause and ask the maintainer only when:
- product direction or core user-facing behavior would materially change;
- money, paid services, or subscriptions are involved;
- private audio or annotation data would leave the local machine;
- an action could irreversibly destroy or overwrite user data;
- a security/privacy trade-off cannot be resolved conservatively;
- required information is genuinely unavailable and cannot be inferred safely.

## Lifecycle
1. Discover repository state, user goals, constraints, and existing decisions.
2. Specify concise, versioned requirements and acceptance scenarios; resolve ordinary ambiguity from product principles.
3. Plan pragmatic architecture and dependencies; document lasting decisions in ADRs.
4. Decompose work into ordered, testable tasks mapped to requirements.
5. Implement on a feature branch and continue through safe tasks without waiting for maintainer approval.
6. Verify with tests, static checks, security/dependency checks, and acceptance scenarios.
7. Review meaningful changes independently where available; repair findings and rerun checks. Never invent reviewer participation or test evidence.
8. Integrate verified work when permissions and branch protections permit. Never bypass required checks.
9. Iterate to the next useful slice; report concise progress and escalate only decisions requiring maintainer input.

## Required artifacts
Feature specs capture problem, goals, non-goals, user journeys, requirements, data invariants, acceptance scenarios, and privacy/security implications.
Plans capture architecture, dependencies, component boundaries, data flow, schema/API/export changes, migrations, rollback, and tests.
These are living documents. Update them alongside implementation; no separate approval ceremony is required before code begins.

## Agent roles
- Product/spec contributor: maintains requirements and resolves routine details from established principles.
- Implementation contributor: implements on a branch, adds tests/docs, runs checks, repairs failures, and reports evidence.
- Independent reviewer: checks correctness, data integrity, privacy, accessibility, and test evidence without becoming a bottleneck for trivial changes.
- Maintainer: sets direction and supplies permissions/data when needed; routine engineering execution is delegated.

## PR report
Substantive PRs state requirement/task IDs, behavior changed/deferred, files/schema/contracts changed, exact tests and results, privacy/security impact, limitations, and review evidence where available.

## Non-negotiable safeguards
- No direct commits to main.
- No unapproved audio upload, telemetry, analytics, cloud sync, or remote APIs.
- Never commit recordings, personal transcripts, voice references, embeddings, tokens, credentials, or secrets.
- Never claim tests or reviews that did not happen.
- Destructive migrations require backup, migration tests, and rollback.
- Imported files, project paths, and archives are untrusted input.
