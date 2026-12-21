**Historical reference.** The 16.0 release uses [current evidence](HYBRID-EVIDENCE.md) and [current measurements](PERFORMANCE.md). Provider eligibility and terms were not re-evaluated for live use.

# Connected intelligence • Clareon Hybrid 13.5.1

14 December 2026 • Local Windows evaluation • Synthetic data only

The primary outcome is a protected workflow from a documented order revision through financial comparison, an owner-approved **simulation**, local Qwen interpretation and an inspectable history. No external model was called. The prototype does not authorise production disclosure or payments.

## Original acceptance evidence

The frozen 12.13 assessment is 663/854 = 77.634660…%, displayed as 77.63%. The current engineering reassessment is 671/854 = 78.571428…%, displayed as 78.57%. The original 854 remain, including unmet commercial objectives. These are scope counts. The historical tables are preserved in [acceptance evidence](ACCEPTANCE-EVIDENCE.md). The [separate Hybrid rubric](HYBRID-ACCEPTANCE.md) scores 37/52 = 71.153846…%. Run node tests/hybrid-acceptance.cjs.

| Original criterion | Evidence supporting the new mark at prototype scope |
|---|---|
| 7.05 | 13.0–13.1 introduced constrained language interpretation, including genuine contextual specification extraction. |
| 7.21 | The router can choose a small local model. The protected pilot uses Qwen3.5-2B Q4_K_M. |
| 19.24 | A model suggestion must pass the permitted operation, selection and argument contracts. A person runs the reviewed operation. |
| 5.10 | The native gate verifies permitted disclosure for review-v1. All genuine provider disclosures are denied. |
| 7.10 | The read-only planner selects trace, invoice verification, relevant knowledge, policy and revision steps with explicit limits. |
| 7.15 | LocalAi.cs and the versioned native provider interface isolate local and future external processing. Live verification remains open. |
| 30.12 | Investigations retrieve approved effective knowledge associated with the selected record and primary finding. |
| 37.15 | Untrusted source handling, constrained tools and adversarial response rejection provide the preparatory injection controls. |

No credit was added for semantic matching, genuine live calls, universal security, cross-machine recovery or commercial features. Earlier tests and methodology remain in [13.1 evidence](AI-OPTIMISATION-EVIDENCE.md) and [13.0 evidence](HYBRID-EVIDENCE.md).

## Before and after

| Fixed synthetic comparison | 13.1 | 13.5.1 |
|---|---:|---:|
| Original extraction recall | 27/31 | 27/31 (87.1%) |
| Original returned-field precision | 27/27 | 27/27 |
| Original actions | 3/3 | 3/3 |
| Expanded extraction | 40/40 | 40/40, 40 returned |
| Single-product revision pairs | 4/4 | 4/4 |
| Expanded actions | 12/14 | 14/14 |
| English invoice, five fields via rules | 11 ms | 9 ms |
| Contextual specification, live Qwen | 9.803 s | 8.212 s |
| Earlier live demo after text entry | 10.4 s | 8.3 s |
| New two-call workflow through interpretation | — | 19.936 s |

Corrections take priority over invoice drafting when the user requests a correction letter. A composite invoice check and link request now plans verification plus trace. All 14 expanded action fixtures used source rules. This measures operation choice in the combined system. It does not measure Qwen-only accuracy. The standalone extraction harness scores extracted fields even on injection fixtures. The protected UI can instead stop for manual review. A single timing per case is sensitive to OS caching and background work. There is no established general speed improvement.

### Separate cases

- The connected fixture file is separate from development examples. Its results are engineering regression evidence after inspection. No external blind evaluation was performed. Three unfamiliar invoices returned 14 correct fields from 15 expected, with no incorrect returned fields. Ten new action cases matched their expected routes.
- Eight multilingual conversations produced 16/16 expected per-SKU end states, including one cancellation and unchanged quantities in ambiguous cases. All 25 emitted line excerpts matched the source at their recorded offsets. All four examples marked ambiguous or conditional requested review. The long case has 150 intervening messages. Explicit SKU references are needed. Substitution, ambiguous speakers and conditional commitments remain review tasks. Exact span matching does not prove semantic correctness.
- The investigation fixture checks a four-record quantity conflict and a USD 14 quote-rate difference, two missing-evidence variants, a permission-change denial and cancellation. The four record references resolved. The checked missing-evidence variants produced zero unsupported financial estimates. This is a narrow check. A general unsupported-claim rate has not been measured. The planner uses at most eight operations and a five-second cooperative deadline between steps. A synchronous tool cannot be stopped mid-call.
- New rules are in tests/connected.cjs, connected-heldout.cjs and anomaly.cjs. Original and expanded extraction use tests/ai-benchmark.cjs with CLAREON_OPTIMIZED=1 and the held-out run additionally sets CLAREON_HELDOUT=1. Run in a dedicated synthetic test port. Raw results are in test-evidence in the archive.

## Statistical screening

The local model uses a third-nearest-neighbour distance in log invoice totals. It needs at least 20 observations from earlier dates in the exact supplier, SKU and currency cohort. It uses at most the latest 48 strictly earlier observations. The threshold is the larger of log(1.18) and 1.5 times a leave-one-out 95th-percentile distance. Same-day records are not training examples for each other. Nearest neighbours avoid installing a separate Isolation Forest library and allow a short, inspectable reference list.

The seeded evaluation has five groups of 140 synthetic invoices. Each uses 40 warm-up and 100 later scored observations. Of 30 injected changes the model flagged 22 and missed 8. Of 470 other observations 5 were flagged and 465 were clear. This gives 73.33% sensitivity, 1.06% false positives and 27/500 = 5.4% review burden. A test removing the later rows preserved earlier scores. The data cannot establish real-world effectiveness. Dates represent document dates, not verified first-seen timestamps. Order sizes, corrections and seasonality can trigger a signal. No fraud inference, financial hold or payment is produced.

## Windows and resource evidence

- The final launcher is 8,556,032 bytes. The active installation is 1,472,309,608 bytes across 57 files. Including the two recovery launchers, the physical portable directory is 1,489,274,728 bytes. The model is unchanged at 1,396,198,496 bytes. Its SHA-256 matched the pinned value.
- During the connected UI run, 35 samples covered the launcher, seven dedicated headless Chromium processes identified at the start and its separate llama-server worker. Peak summed working set was **2,783,551,488 bytes**. Worker peak sampled in that run was 2,100,363,264 bytes. The maximum worker-reported peak across extraction runs was 2,125,602,816 bytes.
- The same monitor recorded whole-system physical memory in use at 11,249,000,448 bytes initially and 14,149,242,880 bytes at peak, with 24,841,998,336 usable. Other processes contribute to the system figure. The app sum may double-count shared pages and miss short peaks or newer Chrome processes. Sampling used 300 ms pauses plus Windows query time. No 8 GB or 16 GB machine qualification was performed.
- In the 13.1 upgrade test the new records screen appeared in 706 ms. After ten idle seconds the launcher used 80,740,352 bytes working set and 61,648,896 private bytes. The two pilot workflows use separate cold workers. There is no warm-worker cache.
- npm test passed 26 rule suites. All seven earlier Windows browser suites passed, plus separate layout, upgrade, protected migration, local AI, connected UI, native boundary and gateway tests. Gmail fixture selection passed without a live account. The protected 13.1 company retained its exact data and AI opt-in through upgrade and two opens. Prior sessions expired. Default disclosure was Strict Local. This does not test every older vault shape.

## Privacy and transparency

The native integration test passed 56 expected denials including wrong role, unsafe input shape, revision changes, modified proof, replay, unauthorised snapshot access, unsigned movements and altered migration. A separate C# fixture rejected 13 malicious or malformed responses and checked elapsed expiry, interruption, unavailable profiles, daily, monthly and token limits, nonzero cost, retention and integrity. Native tests use synthetic records and a fixture URI. Browser routing recorded no attempted external request during the connected test. No actual Internet traffic or billing was exercised by the adapter.

The owner inspected the exact approved body, simulated answer, rechecked evidence and Qwen interpretation on a 390-pixel viewport. Search and category filtering located the approved body byte-for-string. Native tests inspected encrypted snapshots, deletion and restart. History retains the restricted answer and excluded categories, not raw private source data. Individual local calls keep metadata. Independent financial sign-off applies to protected cash journals and historical migration only. Manager and Accounting accounts are locally administered. Different sessions and passphrases do not prove two different people.

See [the native architecture and remaining verification](CLOUD-TRANSPORT.md). Direct live transport, automatic provider switching, full independent privilege management, a general extraction queue and live Gmail or WhatsApp synchronisation remain unavailable.
