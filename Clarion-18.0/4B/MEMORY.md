# Resource evidence · 17.0.0

See [current measurements](PERFORMANCE.md) and [raw lifecycle samples](evidence/lifecycle.log). Earlier observations follow for comparison.

# Clareon Hybrid 14.2.0

Use [current measurements](PERFORMANCE.md) for 14.2. The following earlier observations remain historical.

# Memory and performance · 14.1.0

| Measure | 14.0 | 14.1 |
|---|---:|---:|
| Portable bytes | 1,472,418,152 | 1,472,424,296 |
| Peak working set, MB | 2830.63 | 2812.44 |
| Idle after inference, MB | 715.41 | 684.23 |
| Connected interpretation, seconds | 17.723 | 18.170 |
| Extraction fields | 31/31 | 31/31 |

Lifecycle sampled the launcher, Chromium and the local worker alongside the release run. The total may count shared pages. The worker exited after completion, cancellation, forced failure and launcher shutdown. Search returned exact results across 3,000 orders in 5.40 ms median and 9.98 ms p95. An 8 GB machine and the Windows 10/11 matrix remain unverified.
