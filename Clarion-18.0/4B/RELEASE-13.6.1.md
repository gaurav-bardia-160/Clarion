# Clareon Hybrid 13.6.1 · Local evaluation

Launch <local-workspace>\outputs\Clareon-Hybrid\Clareon-Hybrid.exe

Keep models and runtime beside the executable. Quit any earlier tray instance first. Portable installation totals 1,472,348,008 bytes across 57 files excluding backups and test data. Existing model and runtime copies matched their original SHA-256 values.

## Qwen lifecycle

Memory.log records timestamps, launcher, headless Chrome process group, llama-server working sets in bytes and worker PID. Samples use the initial browser process list and roughly 250 ms sleeps plus collection time. Shared pages can count twice. OS file cache and machine-wide consumption are outside these figures. The first sample follows page load and login. Startup transients were not measured.

| Stage | Launcher MB | Chrome MB | Worker MB | Combined MB |
|---|---:|---:|---:|---:|
| First idle sample | 85.84 | 528.25 | 0 | 614.08 |
| Immediately before request | 86.53 | 544.98 | 0 | 631.50 |
| Highest sampled inference | 90.62 | 538.64 | 2096.28 | 2725.54 |
| After first completion | 91.56 | 538.72 | 0 | 630.28 |
| After second completion | 92.00 | 534.41 | 0 | 626.40 |
| After cancellation | 92.25 | 534.41 | 0 | 626.65 |
| After forced worker failure | 92.19 | 530.61 | 0 | 622.80 |
| After forced launcher exit | 0 | 530.43 | 0 | 530.43 |

Decimal MB. Native worker high-water mark 2,125,520,896 bytes. Two real extractions loaded in 4,855 and 5,061 ms and finished in 19,160 and 20,591 ms. Distinct worker PIDs and zero-worker intervals confirm unloading. One active request at a time, concurrent requests rejected without a second model. No warm standby. Cancellation and forced failure released the worker. Another worker then reached inference before forced launcher termination. Windows job containment closes assigned workers even on launcher loss. A narrow interval remains between process creation and job assignment. No queue batching or 8 GB hardware certification.

## Test record

- final-tests.log covers the 29 rule scripts, native Gmail, boundary checks, 13.6 upgrade, GSTIN UI, governance, privacy and seven roles. The platform test initially read state before the second message finished. recheck.log confirms the corrected wait and recipient provenance. No policy assertion was dropped.
- connected-final.log confirms live Qwen, local preview, approval, simulated provider response and protected history in the connected workflow. Interpretation took 17.103 seconds compared with the reported 16.5 seconds on 13.6. Conditions differed. Zero outbound browser attempts in this test.
- Large import replay preserved 900 rows across four batches and grouped 1,800 findings into 900 cases. Native tests rejected 13 invalid answers and exercised 56 privacy denials. No live provider was enabled.
- browser.log and regression.log record earlier staging runs including OCR, mobile, upgrades, automation, intake, commerce, AI and layout. Initial missing migration argument and missing conversation fixture were corrected. Protected migration from 13.5.1 and platform reruns passed. These staging runs preceded the final directory warning. The first lifecycle.log overlapped another worker and is excluded from measurements.
- The untested areas include live Gmail and WhatsApp, Tally round-trip, multi-machine recovery, independent security review and human time savings. No claim of statutory GST validation, complete specification delivery or commercial readiness.

See SPECIFICATION.md for full counts, outstanding IDs and scope.
