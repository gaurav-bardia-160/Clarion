# Clarion 17.0.0 · Regression report

**39 of 39 groups passed** after targeted follow-up. One comprehensive pass was split across isolated synthetic fixtures. The model tests ran in sequence. Source modules, native executable tests and browser workflows share the same implementation. This is an engineering assessment on one Windows computer.

## What changed during verification

- At 200% zoom the initial header exceeded the viewport by four pixels. The protected account controls also required more space. The final toolbar responds to its available width. The [asset and method comparison](evidence/build-comparison.log) confirms the only embedded change was surface.css. All 1,506 launcher method bodies matched. The [initial failure](evidence/initial-accessibility.log) is preserved.
- [First-run setup](evidence/initial-master-ui.log) now expands Import and setup guide before selecting Device and company setup. [Offline](evidence/initial-offline.log) and [platform](evidence/initial-platform.log) now assert the new Clarion CSV names. Product behaviour and safeguards were retained.
- The initial [recovery request](evidence/initial-vault.log) became stale between preview and submission. The guard rejected it. The cause was not isolated. The unchanged test passed in a fresh workspace including 27 rejection checks. If a real review changes, refresh and reconcile before approving.
- Final-build checks included accessibility, layout, surface, master-ui, offline, platform, vault, lifecycle and connected-ui. Other successful results were retained after verifying the CSS-only difference. The full suite was not repeated. Clean launch and independent audit checks are additional release gates.

## Final evidence

| Group | Elapsed, rounded | Exit | Log |
|---|---:|---:|---|
| accessibility | 5s | 0 | [View](evidence/accessibility.log) |
| activation-ui | 12s | 0 | [View](evidence/activation-ui.log) |
| admin | 15s | 0 | [View](evidence/admin.log) |
| admin-ui | 9s | 0 | [View](evidence/admin-ui.log) |
| ai-benchmark | 11s | 0 | [View](evidence/ai-benchmark.log) |
| ai-ui | 30s | 0 | [View](evidence/ai-ui.log) |
| automation | 39s | 0 | [View](evidence/automation.log) |
| background | 142s | 0 | [View](evidence/background.log) |
| boundary | 5s | 0 | [View](evidence/boundary.log) |
| commerce-ui | 8s | 0 | [View](evidence/commerce-ui.log) |
| company | 19s | 0 | [View](evidence/company.log) |
| connected-ui | 24s | 0 | [View](evidence/connected-ui.log) |
| decision-ui | 7s | 0 | [View](evidence/decision-ui.log) |
| gmail | 2s | 0 | [View](evidence/gmail.log) |
| governance | 5s | 0 | [View](evidence/governance.log) |
| heldout | 27s | 0 | [View](evidence/heldout.log) |
| hybrid | 12s | 0 | [View](evidence/hybrid.log) |
| intake-review | 5s | 0 | [View](evidence/intake-review.log) |
| integrated | 8s | 0 | [View](evidence/integrated.log) |
| layout | 7s | 0 | [View](evidence/layout.log) |
| lifecycle | 72s | 0 | [View](evidence/lifecycle.log) |
| master-ui | 4s | 0 | [View](evidence/master-ui.log) |
| notifications | 0s | 0 | [View](evidence/notifications.log) |
| offline | 24s | 0 | [View](evidence/offline.log) |
| opening | 9s | 0 | [View](evidence/opening.log) |
| phase2-native | 8s | 0 | [View](evidence/phase2-native.log) |
| phase2-ui | 16s | 0 | [View](evidence/phase2-ui.log) |
| platform | 27s | 0 | [View](evidence/platform.log) |
| prefill | 3s | 0 | [View](evidence/prefill.log) |
| protected-timing | 9s | 0 | [View](evidence/protected-timing.log) |
| protected-upgrade | 4s | 0 | [View](evidence/protected-upgrade.log) |
| queue-ai | 35s | 0 | [View](evidence/queue-ai.log) |
| rules | 27s | 0 | [View](evidence/rules.log) |
| scan-replay | 12s | 0 | [View](evidence/scan-replay.log) |
| search-load | 1s | 0 | [View](evidence/search-load.log) |
| surface | 7s | 0 | [View](evidence/surface.log) |
| updates | 112s | 0 | [View](evidence/updates.log) |
| upgrade | 18s | 0 | [View](evidence/upgrade.log) |
| vault | 33s | 0 | [View](evidence/vault.log) |

## Scope

The company fixtures covered seven roles, interrupted registration, credential recovery, expiry, stale writes and reassignment. Safety checks included independent sign-off, invoice contradictions, exact currency handling, policy changes, redaction, revoked access, package validation, restart recovery and rollback. The controlled update test used an isolated byte-identical copy of the bundled model. No live cloud processing or new weights were used. See [measurements](PERFORMANCE.md) and [limitations](EXTERNAL-BLOCKERS.md).

## Reproduction

Use an isolated Windows test workspace, .NET Framework compiler, PowerShell, Node, Chrome and the existing Playwright Core installation. Use synthetic identities and fresh test folders. Never use the operator’s company port. Preserve the verified 16.0 launcher. No model downloads are required.

1. Run npm test, tests/gmail.ps1, tests/boundary.ps1 and node tests/notifications.cjs. The test workbook and conversation archive are included. Set CLAREON_TEST_SHELL to the installed pwsh.exe path for local fixtures.
2. Put a copy of the previous launcher at build/previous-16.0.exe. Run node tests/upgrade.cjs 16.0 with the new full launcher path appended. Pass both full executable paths in order to node tests/protected-upgrade.cjs.
3. Run tests/updates.ps1 with -Model pointing to the supplied model. See SECURE-UPDATES.md. Other groups use node tests/GROUP.cjs with the full release launcher path. For ai-benchmark and lifecycle set CLAREON_AI_TEST_PORT to unused 47xxx ports excluding 47864. Set CLAREON_OPTIMIZED=1 for the benchmark. The heldout group uses ai-benchmark.cjs again with CLAREON_HELDOUT=1.
4. Run model tests sequentially. Use CLAREON_MEMORY=1 for connected-ui. Lifecycle and demo telemetry require Windows process counters. The lifecycle failure case terminates only the fixture launcher’s worker. The launcher must have its adjacent runtime and model.
5. Check node tests/results-170.cjs, node tests/ledger-170.cjs with optional 16.0 source directory, and node tests/hybrid-acceptance.cjs. The last check reproduces the historical 663 and 671 checkpoints. Run AuditWitness.exe test for independent fixture signatures. See archive-verification.txt beside the ZIP for the clean rebuild and method comparisons.

6. Run node tests/launch-170.cjs with full launcher paths for the supplied and clean builds. Use the supplied 16.0 source for the ledger comparison. The competition screenshots are separate from the source ZIP. Archived 16.0 results are under evidence/phase5. The earlier evidence/phase2 directory is unchanged.
