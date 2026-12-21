# Clarion Hybrid 18.0 — 4B Edition · CPU measurements

Windows x64, 16 logical processors. llama.cpp b13171, 4,096 tokens, one slot, reasoning off, no GPU layers, six threads for the isolated probe. The application limits threads by task and owner preference. GPU utilisation was not sampled. Storage for the complete application is 3,108,903,114 bytes including 3,032,091,584 model bytes.

|Measurement|Observed|
|---|---:|
|Launcher ready, first vault run|485 ms|
|Model ready including health polling|20671 ms|
|First response including load, excluding idle sample|27502 ms|
|Warm request median|4605 ms|
|All requests median / nearest-rank p95|4609 / 5193 ms|
|Worker idle / peak / post-response resident MiB|4734.6 / 4893.4 / 4869.6|
|Worker idle / active CPU as machine share|0.000% / 36.67%|
|Harness worker termination|604 ms|
|Competition through interpretation|33.683 s|
|Sampled demo application peak including browser|5512.5 MiB|
|Background test, 600 orders, browser closed|137.8 s, 0.113% of one core, 88.0 MiB peak|

[Financial monitor](evidence/watch.log) · Owner-only controls, restart, pause, rollback, stale requests, immutable review and incremental monitor passed. 7 denied. First and changed scan ms 17 3

[Search](evidence/search-load.log) · 3000 orders 50 verified searches median and p95 ms 9.73 14.96

The direct probe includes local HTTP and parsing. Windows can delay initial health polling. Startup, demonstration and CPU timings are snapshots under normal host load, with other verification activity possible. Post-response memory is measured before stopping the persistent probe worker. The actual application launches one worker per job. Its five recorded workers were absent in the final five samples. The demo excludes human setup and narration. No physical 8 or 16 GB qualification.

## Application lifecycle

```text
1797863737506 first
1797863774012 first Completed 9322 36330 5138046976
1797863776321 second
1797863812838 second Completed 9235 36347 5138026496
1797863815153 cancel
1797863825071 cancel Cancelled 9118 9852 4988432384
1797863827382 failure
1797863838145 failure Inference failed. Review manually or check the local runtime. 9033 10649 4991467520
1797863840458 shutdown
```
