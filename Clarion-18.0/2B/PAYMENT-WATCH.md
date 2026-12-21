# Financial Intelligence · Payment Watch integration

The supplied payment-watch-v0.2 project remains independent. Its Python modules for synthetic generation, feature extraction, algorithm evaluation and payment risk, the existing logistic artefact and twelve laboratory tests are in payment-watch/. The comparison uses that code. The portable application does not need Python, the upstream SQLite database or a second service. No original business database was copied.

## Division of responsibility

Clarion retains revision-aware invoice, acceptance, cash journal, allocation, policy and independent review checks. Payment Watch adds a seven-feature reference implementation, synthetic comparison, shared payment reference checks and a financial investigation queue. The browser port matches nine Python control rows including same-day payments. There is no common labelled real-world corpus proving a universal winner. Existing deterministic controls remain authoritative.

Finance → Financial Intelligence lists sources, rule type, missing checks, amounts and review history. Connected evidence shares the largest estimate per currency to reduce double counting. This conservative view can understate distinct losses on related records. Party → invoice → movement links show counts and settlement history. The schedule uses explicit supplier terms and approved customer documents, excluding overdue, unconfirmed and undated amounts from the future net. It is a due-date projection, not a cash guarantee. No transfers, collections messages or accounting entries are executed.

For a signed statement comparison paste up to 250 rows of reference, currency and signed decimal amount. Use negative amounts for money out. Exact, ambiguous, absent, amount and currency differences are distinguished. Save for monitoring after confirmation replaces one batch. Forgetting it does not erase prior notes or backups. This is reference matching without a bank connection. A changed finding is reopened. Owners append protected review outcomes. Personal notes are unverified. Neither supplies automatic training labels.

The existing exclusive company scan loads the workspace, checks the revision and day, reuses unchanged invoice-group fingerprints, and recomputes affected groups, cross-party references, recorded statements and journal alerts. A changed revision still requires a grouping pass. The index is in memory and can be rebuilt. Daily deadlines and manual views complement screening. Global and monitor pause apply. A summary count need not equal the expanded queue. See [monitor test](evidence/watch.log) and [browser test](evidence/surface.log).

## Model laboratory

Only the owner can enable the bundled synthetic example score or roll back to rules with a reason and password. Changes increment the settings revision and retain the latest 40 control events. No real-record activation or silent training. Validation-selected Extra Trees had 38 hits and 102 false alerts in testing. No combination cleared the validation rule. The highest observed test F1 cannot be used retrospectively to promote a different classifier.

Synthetic cohorts use 1,800 training, 800 validation and 1,200 held-out rows with 67 test positives. Group identifiers were checked for overlap. Fit on training only, choose thresholds on validation, evaluate once on test. Average precision (AP), false positive and negative rates are fractions. Last column is milliseconds per 1,000 predictions. Full cohort, feature, category, baseline, combined and timing details are in [the machine report](evidence/payment-watch.json).

|Algorithm|Cutoff|Precision|Recall|F1|AP|FPR|FNR|Alerts|FP|FN|Fit s|ms/1k|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| statistical | 1.010 | 0.000 | 0.000 | 0.000 | 0.119 | 0.000 | 1.000 | 0 | 0 | 67 | 0.015 | 6.00 |
| isolation forest | 0.599 | 0.292 | 0.209 | 0.243 | 0.200 | 0.030 | 0.791 | 48 | 34 | 53 | 0.054 | 188.60 |
| local outlier factor | 0.635 | 0.578 | 0.388 | 0.464 | 0.299 | 0.017 | 0.612 | 45 | 19 | 41 | 0.159 | 489.30 |
| random forest | 0.303 | 0.284 | 0.567 | 0.378 | 0.583 | 0.085 | 0.433 | 134 | 96 | 29 | 0.607 | 80.60 |
| extra trees | 0.193 | 0.271 | 0.567 | 0.367 | 0.410 | 0.090 | 0.433 | 140 | 102 | 29 | 0.154 | 67.80 |
| gradient boosting | 0.425 | 0.108 | 0.179 | 0.135 | 0.138 | 0.087 | 0.821 | 111 | 99 | 55 | 0.770 | 14.10 |

Synthetic rules baseline F1 0.233. Evaluation wall time 10.04 s. Peak working set 28.5 MiB. Dataset SHA-256 `57eca55fde2cac52c3978dce729b47e1cc0e21a1677188163f625a00159d2719`. Reproduce in the extracted source with `python -B payment-watch/evaluate.py` and `python -B payment-watch/test_lab.py`. Compare scores and hashes, allowing measurement noise. This shared evaluation is independent of Qwen and does not represent field accuracy.
