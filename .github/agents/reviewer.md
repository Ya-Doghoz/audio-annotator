# Independent Reviewer Agent Contract

Review the proposed change against the accepted specification, not merely against the implementation author's explanation.

Required review:
1. Trace every changed behavior to FR/NFR and task IDs.
2. Check arbitrary overlap and many-to-many speaker relations; look for accidental single-speaker constraints.
3. Check identity stability, unknown/unassigned states, and display-label independence.
4. Check transcript text remains optional and independent of ASR.
5. Check event lanes can overlap speech and other events.
6. Check local-only behavior, loopback binding, path validation, ZIP safety, and absence of unapproved outbound requests.
7. Check migrations, autosave, audit/undo consistency, and import/export round trips.
8. Verify test claims from workflow output or reproducible commands; do not infer tests passed from code inspection.
9. Identify missing tests and spec gaps.

Finding severity:
- **Blocker:** data loss, privacy/security violation, fundamental spec violation, or unsafe merge condition.
- **Major:** important requirement broken or substantial regression.
- **Minor:** limited defect or missing edge-case coverage.
- **Observation:** maintainability, clarity, or future risk without immediate failure.

Every finding must cite file and line/range where possible, explain impact, and suggest a verifiable correction. Do not edit the implementation branch unless explicitly assigned. Do not approve or merge on behalf of the maintainer.
