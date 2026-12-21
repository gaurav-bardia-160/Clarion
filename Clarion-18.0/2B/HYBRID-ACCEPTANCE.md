> Historical specification ledger retained for 18.0. See [current scope and gaps](PHASES-18.0.md).

# Hybrid acceptance · 17.0.0

See [Clarion Phase 6](PHASE6-ACCEPTANCE.md) for the interface, identity and release checks. Original wording and inherited marks remain unchanged.

**41 of 52 passed • 78.85%**. The Phase 2 rubric and all statuses are retained. The 16.0 tests exercised the newer company settings, native provider controls, approval boundaries, recovery, synthetic adapters and local Qwen behaviour. New administration is covered in the [separate checklist](PHASE5-ACCEPTANCE.md). H40 and H44 remain open. Publisher authentication does not establish audit custody or independent approval of all administration.

| ID | Area | Status | Acceptance test | Evidence or gap |
|---|---|---|---|---|
| H01 | Recovery and scope | Pass | 13.1 launcher and ZIP preserved with original checksums | protected-upgrade and release hashes |
| H02 | Recovery and scope | Pass | Rebuild from a verified source-only archive | release verification |
| H03 | Recovery and scope | Pass | Hybrid focus, branding and reserved logo retained | brand.js and platform |
| H04 | Recovery and scope | Pass | Same CPU model and runtime, no new dependencies | AI-DEPENDENCIES and worker checksum |
| H05 | Recovery and scope | Pass | Protected workspace survives restart and upgrade | protected-upgrade |
| H06 | Intelligence | Pass | Existing OCR works without network | offline |
| H07 | Intelligence | Pass | Labelled invoice fields backed by source evidence | intelligence and original |
| H08 | Intelligence | Pass | Live contextual Qwen extraction from staged text | ai-ui and heldout |
| H09 | Intelligence | Pass | At least 90% expanded route selection on the 14 regression questions | heldout |
| H10 | Intelligence | Pass | Bounded permission-checked investigation with stop and deadline checks | connected and connected-ui |
| H11 | Intelligence | Pass | Current approved knowledge retrieved with evidence | knowledge and connected |
| H12 | Intelligence | Pass | Unambiguous SKU-specific quantities with line provenance | connected |
| H13 | Intelligence | Pass | Abstention on conditional and ambiguous revisions | connected |
| H14 | Intelligence | Open | Automatically resolve substitutions and multi-speaker authority | Speaker-filtered substitutions retain original offsets. Independently verifying who controls a pasted speaker label still needs a person or authenticated channel. |
| H15 | Intelligence | Pass | Semantic similarity retrieval beyond lexical and scoped matching | phase2.cjs. Business concept matching across languages and disjoint terms plus corpus expansion, revision filters and private-field exclusion. |
| H16 | Intelligence | Pass | Complete ordered-to-customer delivery proof | phase2-native and phase2-ui. Customer receipts bind order, party and revision. Signed partial receipts accumulate independently of supplier stock. |
| H17 | Intelligence | Pass | Adaptive routing from measured historic errors and confidence calibration | phase2.cjs and phase2-native. Smoothed per-task owner error history gates ambiguous suggestions. No training or permission changes. |
| H18 | Privacy | Pass | Native session checks independent of model output | gateway |
| H19 | Privacy | Pass | Strict Local default and four saved owner modes | gateway and protected-upgrade |
| H20 | Privacy | Pass | Purpose-bound reconstruction, per-request aliases and categorical minimisation | gateway |
| H21 | Privacy | Pass | Block nested submissions, unapproved destinations and user prompts | gateway and boundary |
| H22 | Privacy | Pass | Approve exact request bound to policy, provider and source revisions | gateway |
| H23 | Privacy | Pass | Expiry, withdrawal, replay and restart invalidate approval | gateway and boundary |
| H24 | Privacy | Pass | Emergency stop prevents new rehearsals and invalidates pending ones | gateway |
| H25 | Privacy | Open | Independent assessment of indirect leakage in real business corpora | Synthetic checks only. Requires an independent assessor and permission for a real corpus. |
| H26 | Privacy | Open | Persistent preapproval for independently proven safe cases | Persistent exception limited to the bundled synthetic case. No independently approved real disclosure category. |
| H27 | Transport | Pass | Provider interface with a versioned request and response contract | Provider.cs and boundary |
| H28 | Transport | Pass | Offline rehearsal clearly distinguished from inference | connected-ui |
| H29 | Transport | Pass | Reject unsafe answer content and unknown references | boundary |
| H30 | Transport | Pass | Local recheck and genuine Qwen interpretation after simulation | connected-ui |
| H31 | Transport | Pass | Daily, monthly and token reservation limits on the rehearsal | boundary |
| H32 | Transport | Open | Legitimate live provider verification | No provider authority, credential or live test. |
| H33 | Transport | Open | Live provider health, switching, redirect, 429 and cancellation integration | Two local profiles, endpoint checks, HTTP error fixtures, deadline, cancellation and revocation verified offline. Live health and failover untested. |
| H34 | Transport | Open | Actual cloud token reconciliation and cost accounting | Synthetic reservation and reconciliation arithmetic verified. No provider statements, price authority or billing. |
| H35 | Transport | Pass | Verified free-tier and eligibility research with documented uncertainties | CLOUD-PROVIDER-EVALUATION |
| H36 | History | Pass | Owner-only encrypted history with exact rehearsal bytes and response | gateway and connected-ui |
| H37 | History | Pass | Search and filter by activity type | connected-ui |
| H38 | History | Pass | Retention, individual deletion and protected snapshot inspection | boundary and gateway |
| H39 | History | Pass | Detect in-vault event modification | boundary |
| H40 | History | Open | Rollback-resistant independently signed audit trail | Offline witness utility verifies signed checkpoints against an external pin and head. No independent custodian or continuous signed capture in this run. |
| H41 | History | Open | All assistant, OCR and business-tool decisions logged with full timing | Protected decision, OCR, tool, queue and model timing added. Protected timing checks passed for two OCR modes, tools, search and assistant decisions. UI reporting is best effort. Complete capture across personal workspaces, crashes and every tool path remains unproven. |
| H42 | Operations | Pass | Independent signed-in cash review and stale-signature denial | gateway |
| H43 | Operations | Pass | Controlled migration of historical cash into empty company | gateway |
| H44 | Operations | Open | Independent authenticated approvals for every policy and document change | Manager signature and owner confirmation for protected documents, customer receipts and business policies. Owner privacy administration, personal workflows and typed attestations remain outside universal two-person control. |
| H45 | Operations | Pass | Tray folder intake, pause, deduplication and retry states | company and CompanyJobs.cs |
| H46 | Operations | Pass | Unattended Qwen extraction queue with resource limits | queue-ai. Signed-out local extraction with opt-in, deduplication, one worker, cancellation, retry caps and restart. |
| H47 | Operations | Open | Live incremental Gmail and WhatsApp connectors | Retained synthetic signed Business and Gmail intake tests. Requires authorised live accounts and connector access. |
| H48 | Operations | Pass | Time-ordered local anomaly model with measured review burden | anomaly |
| H49 | Operations | Pass | Competition example through correction, review and transparency within three minutes | connected-ui after entry |
| H50 | Operations | Pass | Portable footprint under 2 GB and measured application memory | connected-ui and release manifest |
| H51 | Operations | Open | Verified performance on physical 8 GB and 16 GB office systems | Physical systems and OS qualification excluded by request. |
| H52 | Operations | Pass | Full existing seven-suite Windows regression | offline through company |

Run node tests/hybrid-acceptance.cjs for the historical 663 and 671 checkpoints and the current Hybrid count. Run node tests/ledger-160.cjs for the current original and applicable counts.
