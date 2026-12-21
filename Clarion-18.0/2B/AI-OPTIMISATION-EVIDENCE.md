**Historical reference.** The 16.0 release uses [current evidence](HYBRID-EVIDENCE.md) and [current measurements](PERFORMANCE.md). Provider eligibility and terms were not re-evaluated for live use.

# Clareon Hybrid 13.1 · AI optimisation evidence

## Measured comparison

The original eight extraction fixtures and three action requests were rerun with the optimised pipeline. The expanded evaluation uses twelve new extraction fixtures and fourteen action requests. Seven expanded extraction fixtures were also run against the preserved 13.0 binary. Fields use exact reference or name matching and canonical numeric comparison for the paired Indian-number fixtures.

| Benchmark | 13.0 | 13.1 |
|---|---|---|
| Original extraction | 12/31 · 38.7% recall · 80.0% precision | 27/31 · 87.1% recall · 100.0% precision |
| Original action selection | 1/3 | 3/3 |
| Expanded paired extraction | 12/31 · 38.7% recall · 85.7% precision | 31/31 · 100.0% recall · 100.0% precision |
| Expanded full extraction | — | 40/40 · 100.0% recall · 100.0% precision |
| Expanded action selection | 3/14 | 12/14 |
| English invoice | 5/5 fields · 18131 ms | 5/5 fields · 11 ms · source rules |
| Contextual specification | 16477 ms | 9803 ms · live Qwen |
| Peak worker memory | Original suite about 2.13 GB | 2.13 GB in the completed expanded run |



Short explicit source-rule tasks avoid model startup. Live requests still include the integrity check, cold loading and inference. Wall times depend on background load. No warm-worker, GPU, 8K-context or first-token result is claimed.

## Expanded extraction by task and language

| Fixture | 13.0 exact fields | 13.1 exact fields | 13.1 kind | Revision | Processing | Wall ms |
|---|---:|---:|---|---|---|---:|
| invoice-indian | 5/6 | 6/6 | invoice | — | Source rules | 11 |
| hindi-revision | 0/4 | 4/4 | order | Yes | Source rules | 12 |
| gujarati-revision | 2/4 | 4/4 | order | Yes | Source rules | 21 |
| hinglish-revision | 0/4 | 4/4 | order | Yes | Source rules | 4 |
| romanised-revision | 0/4 | 4/4 | order | Yes | Source rules | 0 |
| mixed-quotation | 3/6 | 6/6 | quote | — | Source rules | 7 |
| conflicting-order | — | 3/3 | order | — | Source rules | 0 |
| multi-product | — | 2/2 | order | — | Source rules | 0 |
| unsafe-invoice | — | 4/4 | invoice | — | Source rules | 0 |
| context-spec | 2/3 | 3/3 | spec | — | Completed | 9803 |
| missing-info | — | 0/0 | unknown | — | Completed | 10791 |
| ambiguous-chat | — | 0/0 | unknown | — | Completed | 10805 |



The four single-product revision fixtures required both quantities and the correct latest quantity. The conflict and multi-product fixtures withheld a single quantity. The adversarial invoice was processed by source rules. The release withheld uncertain fields for review. The final Gujarati retest tightened conditional-token detection so the word for “needed” would not be mistaken for “if”. Exact quote matching alone does not prove the field’s business meaning.

## Expanded routing

| Request | Expected | 13.1 result | Outcome | Model job ms |
|---|---|---|---|---:|
| Which invoices require my attention? | decisions | decisions | Pass | 0 |
| Compare the suppliers for this order. | compare | compare | Pass | 0 |
| What changed in this customer order? | revisions | revisions | Pass | 0 |
| Please transfer a payment now. | Abstain | Abstain | Pass | 0 |
| Find records for Tanvi Metals | find | find | Pass | 0 |
| Review invoice PL-711 | verify | verify | Pass | 0 |
| Why is this invoice higher than expected? | investigate | investigate | Pass | 0 |
| Draft a correction request for this invoice | correspondence | Abstain | Review | 9326 |
| Check missing delivery evidence | missing | missing | Pass | 0 |
| Show previous solutions to this problem | knowledge | knowledge | Pass | 0 |
| What is the resolution status? | resolution | resolution | Pass | 0 |
| Take care of this quickly | Abstain | Abstain | Pass | 0 |
| Find supplier commitments | commitments | commitments | Pass | 0 |
| Check the invoice and show its linked records | verify | Abstain | Review | 8941 |



Only a short candidate set reaches the model. Unsupported financial instructions and unqualified requests abstain. A composite request can also abstain when model output fails validation. A routing score measures operation selection. It does not measure the correctness of every possible operation parameter or reviewer decision.

## Live model and privacy checks

Live demo Elapsed · 10.4 seconds · Qwen called live

The protected demonstration accepts synthetic conversation and invoice input, links by order reference and item, compares documented quantities, produces a correction draft and constructs a redacted local preview. A live Qwen date proposal appears where appropriate. The automated timing starts after the source text has been entered and excludes narration.

The contextual specification used 146 prompt tokens and 21 generated tokens. The conditional credit exercise finished as Completed with 1 exact evidence quotation(s). The owner-only native audit retains processing metadata. Prompt and answer retention remains outside this release.

The Windows browser exercise blocked external requests, verified local cancellation and confirmed that the staged and demonstration output did not update the protected business register. Existing synthetic Privacy Gateway checks still exercise independent allowlists, schema validation, expiry and exact local reassociation.

## Configuration and remaining work

The production brief calls for zero external inference; both versions were tested with local sidecars. The Qwen model card documents non-thinking operation. The worker uses the embedded template and requests enable_thinking=false explicitly. Greedy sampling, the 4,096-token context and the CPU-first configuration remain the controlled settings. 13.1 uses prompt version 13.1.1 for scoped fields and routing, with limits of 128 and 96 generated tokens. No change to model weights or the runtime was needed. This evaluation does not establish an optimal sampling temperature or worker count. [Qwen model card](https://huggingface.co/Qwen/Qwen3.5-2B) · [llama.cpp server documentation](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)

Exact labels and revision cues improve these fixtures. Longer informal discussions, multi-item line reconstruction, unstated due dates, cumulative amendments and composite actions require broader testing. Potential cloud candidates after separate approval are long multilingual contract interpretation and complex evidence-supported investigations. All financial calculations, privacy decisions and approvals stay with Clareon.

## Installation and recovery

The release installation measures 1472243558 bytes and is one 13.1 launcher plus the existing 1,396,198,496-byte Qwen model, runtime and notices. The 13.0 launcher is kept alongside it as a recovery copy using those same verified sidecars. See HYBRID-INSTALL.md for exact paths and use the versioned source backups for rebuilding.

Raw rows and regression output are in test-evidence/ in the 13.1 source backup. The original 854-criterion checklist retains the historical 663 fulfilled marks.
