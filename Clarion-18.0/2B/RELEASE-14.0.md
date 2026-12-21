# Clareon Hybrid 14.0.0 · Local release

Original 783/854 (91.69%) from 781/854 (91.45%). Applicable 776/845 (91.83%) from 774/845 (91.60%). 15/45 sections complete, 30 partial. 50 open, 17 deferred, 4 external. Hybrid unchanged at 37/52 (71.15%).

1 implemented and 1 reverified. Nine supersessions overlap seven met and two deferred rows. Phase 1 and locally achievable work both remain incomplete.

[Acceptance evidence](ACCEPTANCE-EVIDENCE.md) · [Outstanding tests](PRIORITIES.md) · [Regression](REGRESSION.md) · [Recovery](RECOVERY.md)

**Implemented** · 34.05

**Reverified** · 12.24

The 13.9.0 native recovery and two-session browser tests passed against the original executable. The reported intermittent failure did not recur and its cause remains unknown. Inspection identified a separate ordering defect. A second owner session could replace a pending request and invalidate a manager signature. 14.0 binds replacement to the original session and the current proposal fingerprint. Tests exercise a stale form, a second owner session, signer logout, roster changes, restart and replay.

New cash journal entries require deterministic amounts, matching currency and exact approved invoice revisions. Native validation checks allocation sums and signs, duplicate references, party consistency and reversal origin. An imported payment cannot reuse an active journal reference or a quarantined historical movement reference. Previously approved history remains readable. Recovery managers see historical movement amounts, statuses and allocation counts before signing. Automatic posting and active historical balance migration remain outside this checkpoint.

Unexpired retained source text is preserved across native saves. Expired active text is pruned on save, protected load and native maintenance. The retained evidence rules do not establish complete deletion across old backups, raw imported files or external copies.

All 22 regression groups passed, including the 31-script rule suite, 56 privacy denials, recovery and two-session browser activation, migration from 13.9, Gmail and provider fixtures, actual local Qwen and model lifecycle tests.

| Measure | 13.9 | 14.0 |
|---|---:|---:|
| Installed bytes | 1,472,407,912 | 1,472,418,152 |
| Peak working set, MB | 2,811.84 isolated | 2830.63 concurrent |
| Post-inference working set, MB | 699.43 isolated | 715.41 concurrent |
| Connected interpretation, seconds | 15.847 | 17.723 |
| Extraction | 31/31 | 31/31 |

Phase 1 remains incomplete. [Remaining requirements](PRIORITIES.md) · [External blockers](EXTERNAL-BLOCKERS.md) · [Benchmark details](MEMORY.md)

Working source · <local-workspace>/work/phase140

Executable · <local-workspace>/outputs/14.0/Clareon-Hybrid/Clareon-Hybrid.exe

Source archive · <local-workspace>/outputs/14.0/Clareon-14.0-source.zip

Verified fallback · <local-workspace>/outputs/13.9

Next Phase 1 batch should qualify recovery reconciliation against approved source documents with independent dispositions for each historical financial movement, then address interrupted operational recovery and cross-device qualification. Criteria 38.01 and 38.02 remain open. Continue broader retention and accounting acceptance afterward.
