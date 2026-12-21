> Historical Phase 5 assessment. Original logs are in evidence/phase5. Original archive receipt remains with 16.0.

# Phase 5 acceptance · Clareon Hybrid 16.0.0

**40/40 local checks passed (100%).** This release groups the requested outcomes into 40 equally weighted checks and maps them to the numbered sections of the brief. Sections 18, 19 and 21 are execution and scope conditions. Results combine source review, synthetic automation and release verification. Links identify representative evidence. The archive receipt sits beside the ZIP so that it can record the final archive hash independently.

The local scope ends at preparation of support files, a disabled live provider and signed package installation from disk. Live activation, outside verification, physical qualification, payment infrastructure and future redesign receive no credit in this local count. See [external dependencies](EXTERNAL-BLOCKERS.md). Historical denominators remain separate.

| ID | Brief | Result | Acceptance check | Evidence |
|---|---|---|---|---|
| P01 | 1 | Pass | Register one owner and company in the native encrypted workspace. Reject malformed IDs, short passphrases and duplicate registration. | [admin](evidence/phase5/admin.log) · [company](evidence/phase5/company.log) |
| P02 | 1 | Pass | Cancel before saving, resume saved progress and handle interrupted first writes without silently replacing an incomplete vault. | [admin](evidence/phase5/admin.log) · [admin-ui](evidence/phase5/admin-ui.log) |
| P03 | 1 | Pass | Collect business name, type, industry, currency, setup language, guidance and performance preferences without tax or customer details. | [admin](evidence/phase5/admin.log) · [admin-ui](evidence/phase5/admin-ui.log) |
| P04 | 1,9 | Pass | Guide optional staff, policies, sources and first record. Keep labelled demonstration data separate through reset and return. | [admin-ui](evidence/phase5/admin-ui.log) · [company](evidence/phase5/company.log) · [governance](evidence/phase5/governance.log) |
| P05 | 2 | Pass | Authenticate, change a passphrase, sign out and check lockout on sign-in and credential confirmation. | [admin](evidence/phase5/admin.log) · [company](evidence/phase5/company.log) |
| P06 | 2 | Pass | Enforce idle and absolute expiry, revoke one user’s sessions and reject stale sessions after restart. | [boundary](evidence/phase5/boundary.log) · [admin](evidence/phase5/admin.log) · [protected-upgrade](evidence/phase5/protected-upgrade.log) |
| P07 | 2 | Pass | Issue one-use personal codes, replace credentials and reject invalid or replayed codes. | [admin](evidence/phase5/admin.log) |
| P08 | 2,4 | Pass | Limit owner-assisted resets to non-privileged employees and require a personal password for protected reviews. | [admin](evidence/phase5/admin.log) · [governance](evidence/phase5/governance.log) · [hybrid](evidence/phase5/hybrid.log) |
| P09 | 3 | Pass | Show profile and workspace controls, restrict access and retain prior profile changes with stale-write protection. | [admin](evidence/phase5/admin.log) · [admin-ui](evidence/phase5/admin-ui.log) |
| P10 | 3 | Pass | Preserve financial decisions and policy rules under independent review and exact revision checks. | [governance](evidence/phase5/governance.log) · [hybrid](evidence/phase5/hybrid.log) · [opening](evidence/phase5/opening.log) |
| P11 | 3 | Pass | Expose company access history, source controls, status, retention and recovery from Company. | [company](evidence/phase5/company.log) · [admin-ui](evidence/phase5/admin-ui.log) · [vault](evidence/phase5/vault.log) |
| P12 | 4 | Pass | Create, search and edit employees, inspect permissions and control roles or active status across seven roles. | [admin](evidence/phase5/admin.log) · [company](evidence/phase5/company.log) · [admin-ui](evidence/phase5/admin-ui.log) |
| P13 | 4 | Pass | Block administrator privilege escalation and revoke sessions after role or status changes. | [admin](evidence/phase5/admin.log) · [company](evidence/phase5/company.log) |
| P14 | 4 | Pass | Assign, advance and reassign tasks with current evidence and an authorised recipient. | [admin](evidence/phase5/admin.log) · [company](evidence/phase5/company.log) |
| P15 | 4 | Pass | Transfer pending work and disable departing staff while retaining prior task steps and source records. | [admin](evidence/phase5/admin.log) |
| P16 | 5 | Pass | Navigate the requested settings categories using the existing workspace, role checks and protected store. | [admin-ui](evidence/phase5/admin-ui.log) · [company](evidence/phase5/company.log) |
| P17 | 5 | Pass | Validate values, retain defaults and persist settings across restart. Limit new currency defaults to new thresholds. | [admin](evidence/phase5/admin.log) · [admin-ui](evidence/phase5/admin-ui.log) · [rules](evidence/phase5/rules.log) |
| P18 | 6 | Pass | Show model, runtime and resource status, check integrity and retain owner-controlled inference and on-demand unloading. | [admin-ui](evidence/phase5/admin-ui.log) · [lifecycle](evidence/phase5/lifecycle.log) · [ai-ui](evidence/phase5/ai-ui.log) |
| P19 | 6 | Pass | Expose provider rehearsals, policy, usage limits and emergency stop. Keep live provider access locked. | [hybrid](evidence/phase5/hybrid.log) · [boundary](evidence/phase5/boundary.log) · [phase2-native](evidence/phase5/phase2-native.log) |
| P20 | 6 | Pass | Keep background inference opt-in, cancellation, queue controls and protected transparency history. | [queue-ai](evidence/phase5/queue-ai.log) · [ai-ui](evidence/phase5/ai-ui.log) · [protected-timing](evidence/phase5/protected-timing.log) |
| P21 | 7 | Pass | Display unset or configured support, four request types, sensitive-term guard, preview and explicitly reviewed file save. | [notifications](evidence/phase5/notifications.log) · [admin-ui](evidence/phase5/admin-ui.log) |
| P22 | 8 | Pass | Provide 23 searchable local Help topics including connector boundaries, FAQ and troubleshooting. | [notifications](evidence/phase5/notifications.log) · [admin-ui](evidence/phase5/admin-ui.log) |
| P23 | 9 | Pass | Link relevant help to settings, imports, recommendation review and financial evidence without mandatory walkthroughs. | [admin-ui](evidence/phase5/admin-ui.log) · [intake-review](evidence/phase5/intake-review.log) · [connected-ui](evidence/phase5/connected-ui.log) |
| P24 | 10 | Pass | Detect installed version, validate exact source, target and platform and separate application and model channels. | [updates](evidence/phase5/updates.log) |
| P25 | 10 | Pass | Require independent publisher pin, current owner credentials, signed manifest and matching payload. | [updates](evidence/phase5/updates.log) · [admin](evidence/phase5/admin.log) |
| P26 | 10 | Pass | Reject unexpected entries, traversal, altered packages, unsigned manifests, bad keys and unauthorised downgrades. | [updates](evidence/phase5/updates.log) |
| P27 | 10 | Pass | Stage, revalidate, back up, install and check the installed file. Retain a protected status and history. | [updates](evidence/phase5/updates.log) |
| P28 | 10 | Pass | Restore on failure, recover interruption and roll back while preserving account, policy, financial and AI data. | [updates](evidence/phase5/updates.log) |
| P29 | 11 | Pass | Display local server, model, integration, queue, errors, backup, disk and resource information with recovery guidance. | [admin](evidence/phase5/admin.log) · [admin-ui](evidence/phase5/admin-ui.log) · [background](evidence/phase5/background.log) |
| P30 | 11 | Pass | Filter diagnostic output to health fields and require human review before saving a report. | [admin](evidence/phase5/admin.log) · [admin-ui](evidence/phase5/admin-ui.log) |
| P31 | 12 | Pass | Group ten local notification types and support preferences, dismissal, restoration and changed-state alerts. | [notifications](evidence/phase5/notifications.log) · [admin](evidence/phase5/admin.log) |
| P32 | 13 | Pass | Inspect location, usage and free space. Validate company directory migration and rollback. | [boundary](evidence/phase5/boundary.log) · [admin-ui](evidence/phase5/admin-ui.log) |
| P33 | 13 | Pass | Retain protected export, preview, signed recovery, separate activation and quarantined history. | [vault](evidence/phase5/vault.log) · [activation-ui](evidence/phase5/activation-ui.log) · [opening](evidence/phase5/opening.log) |
| P34 | 13 | Pass | Clean only expired evidence and enforce retention, export and financial controls. | [boundary](evidence/phase5/boundary.log) · [admin](evidence/phase5/admin.log) · [company](evidence/phase5/company.log) · [hybrid](evidence/phase5/hybrid.log) |
| P35 | 14,15 | Pass | Show product, tagline, edition, architecture, versions, acknowledgements, privacy and support. Keep Offline future-only. | [admin-ui](evidence/phase5/admin-ui.log) · [upgrade](evidence/phase5/upgrade.log) · [platform](evidence/phase5/platform.log) |
| P36 | 16 | Pass | Support narrow-screen setup, help, login, account access, reviewed drafts and company settings without redesign. | [admin-ui](evidence/phase5/admin-ui.log) · [company](evidence/phase5/company.log) · [layout](evidence/phase5/layout.log) · [accessibility](evidence/phase5/accessibility.log) |
| P37 | 17 | Pass | Exercise malicious inputs, access failures, financial safeguards and offline privacy paths on synthetic data. | [admin](evidence/phase5/admin.log) · [hybrid](evidence/phase5/hybrid.log) · [boundary](evidence/phase5/boundary.log) · [updates](evidence/phase5/updates.log) |
| P38 | 18,19 | Pass | Retain source and prior results, existing program and dependency files. Keep cloud and remote release checks off. | [admin-ui](evidence/phase5/admin-ui.log) · [protected-upgrade](evidence/phase5/protected-upgrade.log) |
| P39 | 20 | Pass | Verify both upgrade paths, startup, the comprehensive local regression set and measured AI behaviour. | [upgrade](evidence/phase5/upgrade.log) · [protected-upgrade](evidence/phase5/protected-upgrade.log) · [integrated](evidence/phase5/integrated.log) · [lifecycle](evidence/phase5/lifecycle.log) · [connected-ui](evidence/phase5/connected-ui.log) |
| P40 | 20,21 | Pass | Verify the source archive, rebuild the managed programs and reconcile release hashes and handover. | [Independent verification](archive-verification.txt) |

## Interpretation

Review Admin.cs, Company.cs and dist/administration.js for identity and company permissions. Updates.cs and UpdateConsole.cs hold the package checks, encrypted journal and offline installation. The companion acts on the current vault only. The isolated update test calls the same implementation with test-only failure injection. Its app packages are minimal fixture assemblies. No signed production package or live distribution service was used.

The health report is field-limited. Human-authored support text is separate and requires manual review. Language selection applies to setup guidance. The CPU preference limits newly started model jobs. Currency changes affect new sales limits only. Notification preferences control the local Company summary and never waive financial review.
