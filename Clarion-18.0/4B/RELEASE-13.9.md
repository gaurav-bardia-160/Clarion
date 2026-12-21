# Clareon Hybrid 13.9.0 · Local release

Original 781/854 (91.45%) from 767/854 (89.81%). Applicable 774/845 (91.60%) from 760/845 (89.94%). 14/45 sections complete, 31 partial. 52 open, 17 deferred, 4 external. Hybrid unchanged at 37/52 (71.15%).

11 implemented and 3 reverified. Nine supersessions overlap seven met and two deferred rows. Phase 1 and locally achievable work both remain incomplete.

[Acceptance evidence](ACCEPTANCE-EVIDENCE.md) · [Outstanding tests](PRIORITIES.md) · [Regression](REGRESSION.md) · [Recovery](RECOVERY.md) · [External dependencies](EXTERNAL-BLOCKERS.md)

| Measure | 13.8 | 13.9 |
|---|---:|---:|
| Portable bytes | 1,472,382,824 | 1,472,407,912 |
| Isolated idle, MB | 621.06 | 710.99 |
| Isolated peak, MB | 2721.44 | 2811.84 |
| Isolated after second extraction, MB | 617.86 | 699.43 |
| Interpretation, seconds | 16.488 | 15.847 |
| Correct fields | 31/31 | 31/31 |
| Search median, ms | 6.88 | 8.31 |

**Implemented** · 4.26, 7.17, 11.35, 11.38, 22.10, 25.17, 28.10, 28.14, 34.14, 34.15, 34.16

**Reverified** · 15.12, 15.13, 15.16

## Operational recovery and safeguards

New portable restores enter a persistent hold. A separate Manager and Owner can reopen a review workspace after checking staff and recording reconciliation evidence. Financial records, approvals and policies remain historical. The application does not reconstruct live balances, enforce source reconciliation for every archived movement or automatically republish policies. Criteria 38.01 and 38.02 stay open.

Attachment integrity and historical reconciliation from the preview are integrated. New checks cover missing payloads, unmatched invoice revisions, conflicting payment references, repeated reversals, allocation totals and negative movement balances. Old roles are shown for comparison. Credentials must be established afresh. Relationship candidates need new decisions. Selected binary files can return to a paused manual queue. The activation report records the two actors and zero historical financial postings. No automated approval or external action is enabled.

Policy histories reject invalid entries, conflicting supplier aliases and out-of-sequence dates. Invoice threshold selection now respects currency. Employee review highlights changed visible assignments between visits. Supplier review includes delivery, stock and specification comparisons. Gmail scheduling retains pending checks and distinguishes network availability from service confirmation.

## Verification

All 21 release groups and the additional two-session activation test passed. The rule group covers 31 scripts. All 56 Hybrid privacy denials and 28 recovery denials passed. Both browser and protected migrations used 13.8. The connected demo took 15.847 seconds through visible interpretation, including 9.107 seconds in the local evidence stage. The complete presentation was not timed.

The Qwen3.5-2B Q4_K_M model and CPU runtime remain unchanged. Seven cases used source rules and recovered 31/31 expected fields. The ambiguous case used Qwen and returned unknown with zero fields. The connected example used genuine local inference, a privacy-filtered request and an explicitly simulated external reply. Browser egress attempts were zero. These examples do not establish general multilingual understanding, complex reasoning or autonomous action accuracy.

Peak and post-call working sets increased. See [matched idle comparison](MEMORY.md). An early activation attempt failed once and did not recur on three later runs. A separate two-session browser activation passed. See [test history](REGRESSION.md).

## Decision

The release is suitable as a local test and demo checkpoint. I would keep Phase 2 on hold. Full operational recovery, accounting duplicate protection, retention, core workflows, hardware and user qualification still need work. External acceptance requires consented mailbox access, authorised business messaging infrastructure, separate draft permission and an isolated accounting environment. None is essential for the offline demo.

**Open** · 1.01, 1.02, 1.05, 1.06, 8.21, 8.32, 9.02, 9.11, 9.12, 9.29, 10.14, 11.01, 11.39, 12.11, 12.12, 12.24, 14.01, 14.13, 14.30, 15.17, 16.01, 17.16, 17.17, 21.01, 21.10, 21.17, 22.01, 22.12, 22.13, 24.01, 24.19, 25.01, 26.01, 27.10, 31.02, 31.15, 33.19, 34.05, 35.04, 35.05, 35.11, 36.01, 36.06, 36.12, 37.02, 37.10, 37.12, 38.01, 38.02, 39.10, 42.50, 44.29

**Deferred** · 4.03, 4.08, 4.09, 4.11, 4.13, 4.15, 4.23, 4.24, 4.25, 5.12, 7.06, 7.22, 7.23, 32.07, 33.13, 35.06, 35.09

**External** · 8.03, 9.01, 18.17, 31.17

**Superseded** · 2.03, 2.04, 2.09, 4.01, 4.13, 4.15, 24.02, 36.13, 45.03

[External dependencies and verification steps](EXTERNAL-BLOCKERS.md) · [Handover](NEW-CHAT-HANDOVER.md)

Source · <local-workspace>/work/phase139

Executable · <local-workspace>/outputs/13.9/Clareon-Hybrid/Clareon-Hybrid.exe

Archive · <local-workspace>/outputs/13.9/Clareon-13.9-source.zip

Stable fallback · <local-workspace>/outputs/13.8. The verified 13.8 tree and phase138-next preview are preserved.
