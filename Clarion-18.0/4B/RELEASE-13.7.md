# Clareon Hybrid 13.7.0 · Phase 1 checkpoint

Original 683/854 → 740/854 (86.65%). Applicable 676/845 → 733/845 (86.75%). Hybrid-specific 37/52 (71.15%), unchanged.

57 newly credited criteria, including 21 with implementation changes and 36 supported by existing functionality and renewed evidence. 13/45 sections fully met, 32 partial. 93 open, 17 deferred and 4 external. Phase 1 remains incomplete.

[Individual changes](ACCEPTANCE-EVIDENCE.md) · [Priorities and acceptance tests](PRIORITIES.md) · [Regression results](REGRESSION.md)

## Portable release

<local-workspace>\outputs\13.7\Clareon-Hybrid\Clareon-Hybrid.exe

Source archive <local-workspace>\outputs\13.7\Clareon-13.7-source.zip

Development tree <local-workspace>\work\phase1. The earlier work/active and 13.6.1 portable folder remain unchanged. Exit the prior tray instance before launching the new copy. Use Company sign-in for protected records. Personal mode remains separate and unprotected. Executables in checkpoints are intermediate recovery builds and need the existing runtime and model for AI.

## Changes since 13.6.1

- Encrypted native writes are read back and checked before replacement. Invalid thresholds, conflicting review settings, malformed evidence and bundled exceptions are rejected. The previous committed store is retained by atomic replacement. Corruption does not trigger automatic fallback to potentially stale credentials.
- Protected export actions recheck live owner permissions and revision, and record an audit event. A prepared purchase CSV may still be recorded if the download subsequently fails. Reconcile the audit before retrying. These checks cannot prevent manual copying of information already visible.
- Recovery previews show a SHA-256 fingerprint and counts. Expired text is omitted. Imported exceptions are history and need fresh review. Portable workspace backups exclude native identities, AI logs, security audits and linked source folders. They do not provide complete machine recovery.
- The inbox reviews all candidates in a displayed ticket. Search supports email:, message: and source:. Current credit notes link to the matching investigation without closing it. A purchaser can document an absent reply and later record the actual response. Changed terms, removed discounts and policy differences remain traceable.
- Dated assistant requests resolve the latest order or yesterday’s supplier quotations through the existing review step. A tie requires selection. Gmail skips known IDs, preserves checkpoint state on write failure and refuses to overwrite a different package. A failed write may leave an uncommitted temporary file. No live connector tests ran.

## Measurements

| Measure | 13.6.1 | 13.7 |
|---|---:|---:|
| Portable bytes | 1,472,348,008 | 1,472,357,736 |
| Connected interpretation | 17.103 s | 15.847 s |
| Before inference | 631.50 MB | 638.14 MB |
| After second inference | 626.40 MB | 633.98 MB |
| Sampled peak | 2,725.54 MB | 2,754.93 MB |

The installation grew by 9,728 bytes. The connected run was 1.256 seconds faster. Single samples are not a performance guarantee. See MEMORY.md. No new model, external inference, automatic financial action or live send was enabled.

## Remaining work

Phase 1 remains open. Locally achievable work includes further native validation, recovery of the entire company, source isolation, broader draft and timeline coverage, retention and background job controls. See PRIORITIES.md for every ID and dependency. The four external marks require authorised Gmail, WhatsApp Business, external draft permissions and an isolated TallyPrime setup. Physical device qualification and human workflow timings are separate open tests. Do not begin Phase 2.

## Rebuild and test locally

Extract the source ZIP into a fresh directory. On Windows use Windows PowerShell 5.1 with the installed .NET Framework 4.x compiler, System.Web.Extensions and the other framework assemblies listed in build.ps1. No npm install is required for compilation. Run from the extracted root.

    powershell.exe -NoProfile -File .\build.ps1 -Destination .\Clareon-Hybrid.exe

Keep the existing sibling models and runtime folders plus AI-DEPENDENCIES.json from the portable directory with the new launcher. No model weights are contained in the source ZIP. Use the preserved model only. The original 13.6.1 release is one level above this release directory.

For tests use Node 24, Chrome and the existing playwright-core module. Set NODE_PATH to the existing relay-qa/node_modules folder alongside github-ai-ignite. Run npm test, then powershell.exe -NoProfile -File tests/business-fixture.ps1, tests/gmail.ps1 and tests/boundary.ps1 individually. For native and browser tests use node tests/NAME.cjs FULL_PATH_TO_TEST_EXE. Layout uses serve.cjs. Copy the previous launcher into build/previous-13.6.1.exe for upgrade.cjs 13.6.1 NEW_EXE. protected-upgrade.cjs takes OLD_EXE NEW_EXE. Set an unused 47xxx CLAREON_AI_TEST_PORT other than 47864 for lifecycle and AI benchmark. Set CLAREON_OPTIMIZED=1 for the extraction comparison. Use disposable copies only. Lifecycle deliberately terminates its own worker and launcher. No real workspaces or live accounts are required.