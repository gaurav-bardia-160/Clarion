# Clarion Hybrid 18.0 — 4B Edition · intelligence

## Established workflows

The document checks recovered 31/31 and 40/40 fields. Action checks passed 3/3 and 14/14. Revision checks passed 16/16 with 25 references. These are integrated results. In the two document sets the rules handled 16 of 20 cases. Qwen ran on ambiguous, context-spec, missing-info, ambiguous-chat. Three calls addressed missing or ambiguous evidence. All 17 action fixtures used source rules. The multi-product cases were deterministic. See [document logs](evidence/ai-benchmark.log), [language logs](evidence/heldout.log) and [business rules](evidence/rules.log).

## Direct local model

The frozen 100-case probe scored **36/100 exact**. Each case requires the correct action, decisive evidence and numeric value or zero sentinel. Action 58.0%, evidence 40.0%, numeric precision 56.76%, recall 35.0%, F1 43.3%. Appropriate clarification 72.0%. Unsupported response proxy 28.0% on cases requiring clarification. Reasoning subset exact 34.29% across 70 cases. Timeouts 0, invalid structures 0, total failed requests 0 of 100.

|Language|Exact %|Action %|Evidence %|Numeric F1 %|Clarify %|
|---|---:|---:|---:|---:|---:|
|English|40.0|65.0|40.0|54.55|60.0|
|Gujarati|35.0|65.0|40.0|33.33|100.0|
|Hindi|40.0|50.0|45.0|66.67|60.0|
|Hinglish|35.0|55.0|40.0|33.33|80.0|
|Roman Gujarati|30.0|55.0|35.0|22.22|60.0|


Twenty scenario families vary the names and amounts across five question languages. Record summaries are in English. Families are correlated. This is a closed-set synthetic test of contextual selection, quantity extraction, arithmetic, refusal and missing evidence. It cannot estimate open-ended reasoning or real-business error rates. Numeric precision counts exact nonzero values over all returned nonzeros. Recall uses expected nonzeros. An answer on a clarification case counts as unsupported if it selects another action or asserts a nonzero value. Some choices are conservative or debatable, particularly where both lines support an exception. No post-run relabelling or prompt tuning.

Frozen SHA-256 `286c19fe4e1ce7b92d3537c4d527650689dfd0f7a3e41cf7b137c38aff0d3e52`. The Python harness sends the same system prompt and one question at a time, withholding the answers. Temperature zero, seed 779, schema constrained, maximum 64 output tokens, single persistent worker. No Clarion routing, calculations, retrieval tools or external responses. See [row results](evidence/judge.json). From extracted source run `python -B tests/judge.py PATH_TO_PORTABLE_FOLDER new-results.json` with no other model running. Use a fresh output file.

Protected workflow tests exercise a separate, simulated provider response. Only the local interpretation uses Qwen. Neither the probe nor demo establishes provider qualification. Review consequential actions manually and rely on local record checks.
