# Six-phase acceptance · 18.0

The historical denominators are fixed. The two new checklists measure the listed work only. A passing regression verifies behaviour, not independent field qualification.

|Phase|Scope|Accepted|Rate|
|---|---|---:|---:|
|1|[Original specification](IMPLEMENTATION-CHECKLIST.md)|822/854|96.25%|
|2|[Hybrid](HYBRID-ACCEPTANCE.md)|41/52|78.85%|
|3|Advanced intelligence checks below|9/10|90.00%|
|4|Financial Intelligence checks below|11/12|91.67%|
|5|[Historical local infrastructure](PHASE5-ACCEPTANCE.md)|40/40|100%|
|6|[Historical local interface](PHASE6-ACCEPTANCE.md)|40/40|100%|

The applicable historical subset is 815/845 (96.45%). 30 of 45 sections are fully met. Nine deferred, eight external and fifteen open original rows remain visible. The Phase 5 and 6 figures retain their original scope and release receipts. See [this release’s regression evidence](REGRESSION.md) for the extensions. No overall weighted percentage is implied.

Each evidence name identifies an evidence/*.log file. Open items identify limits of that evidence.

| ID | Status | Test or qualification | Evidence |
|---|---|---|---|
| AI01 | Pass | Historical revisions explain a possible quantity mismatch | advanced |
| AI02 | Pass | Missing evidence and stale downstream documents stay visible | advanced |
| AI03 | Pass | Multiple bills suppress the single-cause assumption | advanced |
| AI04 | Pass | Review follows its prerequisites | advanced |
| AI05 | Pass | Remove a supplier and rerun feasible sourcing | advanced |
| AI06 | Pass | Complexity, availability, latency and budget affect candidate selection | advanced |
| AI07 | Pass | Multi-product revision and reference checks | rules |
| AI08 | Pass | Multilingual business workflow and action fixtures | heldout |
| AI09 | Pass | Local explanation, exact approved fixture, linked investigation | connected-ui |
| AI10 | Open | Generalisation to unrestricted real conversations and verified supplier decisions | judge |
| FW01 | Pass | Compare six algorithms on disjoint synthetic cohorts | labtests18 |
| FW02 | Pass | Python and JavaScript feature and score parity on nine controls | finance |
| FW03 | Pass | Signed bank matches, conflicts and ambiguous references | finance |
| FW04 | Pass | Aggregate overlapping exposure per currency | finance |
| FW05 | Pass | Overdue supplier balance and changed evidence | finance |
| FW06 | Pass | Incremental screening, statement changes and restart | watch |
| FW07 | Pass | Global and monitor pause, rollback, stale and wrong-role denials | watch |
| FW08 | Pass | Owner provenance and immutable prior findings | watch |
| FW09 | Pass | Browser queue, statement retention and removal across four widths | surface |
| FW10 | Pass | Approval gates and protected cash recovery | hybrid |
| FW11 | Pass | Laboratory controls and history isolated from financial decisions | watch |
| FW12 | Open | Independently validated real-world labelled performance and production model activation | labtests18 |

## Remaining qualification

Phase 1 covers synthetic task timing, accessible names, migration and interrupted recovery here. Employee productivity, onboarding quality, message and accounting interoperability, no-loss recovery, accessibility and hardware reliability require field evidence. Timings cannot establish those broad claims.

Phase 2 retains H14 ambiguous authority, H25 indirect disclosure, H26 standing consent, H32–34 live service, H40 independent rollback detection, H41 complete timing coverage, H44 universal independent approval, H47 live connectors and H51 smaller physical systems. Phase 5 and 6 local acceptance does not close those requirements.
