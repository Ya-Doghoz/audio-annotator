# AI-Assisted Software Development Lifecycle

This repository uses a specification-driven lifecycle with AI agents operating under human maintainer control.

## Lifecycle

1. **Discover** — inspect repository state, user goals, constraints, and existing decisions.
2. **Specify** — write user stories, functional/non-functional requirements, edge cases, and acceptance scenarios. Mark unresolved decisions explicitly.
3. **Plan** — select architecture and dependencies with documented trade-offs; define data contracts, threat/privacy review, migrations, and test strategy.
4. **Decompose** — create ordered tasks with requirement IDs, dependencies, expected files, and verification commands.
5. **Implement** — work on a feature branch in small increments. Keep changes scoped to accepted tasks.
6. **Verify** — run automated tests, static checks, security/dependency checks where available, and manual acceptance scenarios.
7. **Review** — independent reviewer checks spec compliance, correctness, data integrity, privacy, accessibility, and test evidence.
8. **Release** — human maintainer approves merge and release notes. No agent self-merges.

## Required artifacts

Each feature specification should include:
- Problem statement and goals/non-goals
- Personas and user journeys
- Functional requirements with stable IDs
- Non-functional requirements
- Data model and compatibility requirements
- Acceptance scenarios (Given/When/Then)
- Risks, privacy considerations, and unresolved questions

Each implementation proposal should include:
- Architecture and dependency decisions
- Component boundaries and data flow
- Schema/API/export changes
- Migration and rollback strategy
- Test plan
- Task list mapped to requirement IDs

## Agent roles

### Product/spec agent
Clarifies intent, drafts requirements, identifies ambiguity, and maintains traceability. It must not silently decide user-facing behavior.

### Implementation agent
Implements only accepted tasks on a dedicated branch. It reports changed files, commands run, results, limitations, and follow-up risks.

### Independent reviewer
Does not assume implementation correctness. It checks each requirement against code and tests, probes edge cases, and classifies findings as Blocker, Major, Minor, or Observation.

### Maintainer
The user owns final product decisions, approvals, secrets, data permissions, merges, and releases.

## Required pull request report

Every PR must state:
1. Spec and task IDs addressed.
2. Behavior changed and behavior intentionally not changed.
3. Files/schema/export formats changed.
4. Tests run with exact commands and outcomes.
5. Privacy/security implications.
6. Known limitations and deferred tasks.
7. Reviewer checklist and evidence.

## Prohibited practices

- Direct commits to `main`.
- Implementing unapproved requirements based on agent guesses.
- Claiming tests passed without execution evidence.
- Adding telemetry, analytics, remote APIs, cloud sync, or audio upload without explicit approval.
- Committing audio recordings, embeddings, tokens, credentials, or personal data.
- Destructive migrations without backup, migration tests, and rollback plan.
