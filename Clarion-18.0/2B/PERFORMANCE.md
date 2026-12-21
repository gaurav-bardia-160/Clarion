# Clarion Hybrid 18.0 — 2B Edition · CPU measurements

Windows x64, 16 logical processors. llama.cpp b13171, 4,096 tokens, one slot, reasoning off, no GPU layers, six threads for the isolated probe. The application limits threads by task and owner preference. GPU utilisation was not sampled. Storage for the complete application is 1,473,010,037 bytes including 1,396,198,496 model bytes.

|Measurement|Observed|
|---|---:|
|Launcher ready, first vault run|487 ms|
|Model ready including health polling|20662 ms|
|First response including load, excluding idle sample|23382 ms|
|Warm request median|2227 ms|
|All requests median / nearest-rank p95|2232 / 2539 ms|
|Worker idle / peak / post-response resident MiB|1929.7 / 2022.6 / 1999.8|
|Worker idle / active CPU as machine share|0.000% / 36.38%|
|Harness worker termination|356 ms|
|Competition through interpretation|16.142 s|
|Sampled demo application peak including browser|2654.2 MiB|
|Background test, 600 orders, browser closed|138.3 s, 0.113% of one core, 88.3 MiB peak|

[Financial monitor](evidence/watch.log) · Owner-only controls, restart, pause, rollback, stale requests, immutable review and incremental monitor passed. 7 denied. First and changed scan ms 10 2

[Search](evidence/search-load.log) · 3000 orders 50 verified searches median and p95 ms 7.64 11.10

The direct probe includes local HTTP and parsing. Windows can delay initial health polling. Startup, demonstration and CPU timings are snapshots under normal host load, with other verification activity possible. Post-response memory is measured before stopping the persistent probe worker. The actual application launches one worker per job. Its five recorded workers were absent in the final five samples. The demo excludes human setup and narration. No physical 8 or 16 GB qualification.

## Application lifecycle

```text
1797862305605 first
1797862321948 first Completed 4953 16169 2125299712
1797862324249 second
1797862340411 second Completed 4633 15975 2125041664
1797862342712 cancel
1797862347956 cancel Cancelled 4693 5031 2043072512
1797862350259 failure
1797862356137 failure Inference failed. Review manually or check the local runtime. 4666 5674 2043940864
1797862358452 shutdown
```
