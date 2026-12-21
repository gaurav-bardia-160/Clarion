# Clarion 17.0.0 · Local measurements

One Windows machine with 23.1 GiB usable RAM. These synthetic tests ran alongside other checks. Times include varying cache and CPU contention. They do not establish minimum hardware, field accuracy or a speed advantage over 16.0.

| Measurement | Result | Evidence |
|---|---|---|
| Portable directory | 58 files, 1,472,965,992 bytes including unchanged runtime and weights. Launcher 8,908,288 bytes | RELEASE-SHA256.txt |
| Launch to records, one migration run | 16.0 took 2,323 ms and the Phase 6 candidate took 889 ms. After 10 s, the candidate launcher used 82,763,776 working-set bytes and 62,140,416 private bytes | [Upgrade](evidence/upgrade.log) |
| Indexed lookup | 50 verified searches on 3,000 orders. Median 7.14 ms and p95 15.01 ms | [Search](evidence/search-load.log) |
| Reviewed file import | 234 ms from automated input to save with retained evidence | [Workflow](evidence/master-ui.log) |
| Tray with browser closed | 600 orders, 9 jobs, 138.7 s. 0.068% of one core, peak working set 91,992,064 bytes | [Background](evidence/background.log) |
| Recovery from scanning interruptions | 36 pause cycles, 72 simultaneous scans, 36 PDF cancellations, four restarts. No duplicate commits | [Replay](evidence/scan-replay.log) |
| Rules plus on-demand Qwen | 8 documents, 31/31 fields, 3/3 action checks, one model call. Document wall times totalled 9,320 ms | [Benchmark](evidence/ai-benchmark.log) |
| Held-out synthetic examples | 12 documents, 40/40 fields, 14/14 action checks, three model calls. Document wall times totalled 25,687 ms | [Held-out](evidence/heldout.log) |
| Local model lifecycle | First and second completed calls took 17.402 and 17.556 s. Cancellation, worker failure and shutdown exercised. Five distinct workers, none in final five samples | [Lifecycle](evidence/lifecycle.log) |
| Competition AI segment | Evidence at 8.082 s. Interpretation at 16.245 s. Peak combined launcher, sampled browser processes and worker 2.61 GiB, worker peak 1.96 GiB in 36 samples | [Demo](evidence/connected-ui.log) |

The benchmark outputs combine deterministic source extraction and Qwen proposals. The demo time starts at Analyse and excludes registration, narration and the six-step offline exercise. Process working sets may include shared pages. The toolbar change and scope of retained results are documented in [regression](REGRESSION.md).
