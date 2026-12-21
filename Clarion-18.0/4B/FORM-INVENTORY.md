# Clarion 17.0.0

The 26-route sample exposed 128 form instances. The [accessibility run](evidence/accessibility.log) found zero unnamed controls in the inspected roles. The historical workflow review follows.

# Forms and workflow review · 14.2.0
The browser inventory covers the linked example on every primary navigation route. Conditional actions and protected screens are indexed from the source below. Individual form instances can repeat for separate records. The scanner records field names and control states without values.
## Decisions by workflow
| Workflow | Reuse | Require a decision | Verification |
|---|---|---|---|
| Setup and intake | Source settings, known columns, proposed record set, open jobs | File access, sender, scope, conflicts and save | integrated, intake-review, platform |
| Assignment and completion | Assigned records, role, current evidence, last visit | Named person, progress, exception reason and independent approval | company, governance |
| Documents | Current order, directory, product, seller, terms, allocation and matching tax history | Resolve conflicting terms, missing details, verified tax and named reviewer | commerce-ui, master, phase1 |
| Supplier and delivery | Eligible quotes, quantities, promised delivery, current receipt and plan | Select supplier, evidence and new delivery commitment | sourcing-actions, phase1, decisions |
| Cash and vouchers | Approved document version, currency, party, outstanding amount, payment reference | Actual bank evidence, allocation, ledger mapping and independent sign-off | ledger, verification, hybrid |
| Corrections | Affected documents, unchanged source copies, approval history and linked tasks | Revised amount, date, reversal or replacement and reason | master-ui, phase1 |
| Communications | Current counterpart, evidence and local message wording | Recipient review, purpose, authorisation and external reference | letters, commerce-ui |
| Procedures and investigations | Selected issue, signed policy version, scoped facts and change history | Reviewer, disposition, consent, next action and expiry | knowledge, governance, phase1 |
| Personal tools and cases | Explicit transfer from selected records, retained local work | Missing facts and exception decisions, never inferred from sample records | offline, platform |
| Search, assistant and evaluation | Current scope, revisions and redacted facts | Query, optional evidence consent and labels | decision-ui, hybrid, phase1 |
| Privacy, company access and recovery | Current role, version and masked preview | Credentials, destination, separate signatures and restore confirmation | company, vault, opening |
| Automation | Source cursor, fingerprint, prior filters and saved permissions | Grant, pause, retry and proposed-plan decision | automation, integrated, adapters |

Blank fields indicate either missing evidence or an explicit decision. The review eliminated repeated price, address, quantity and reference entry where the current revision can supply them. The paired invoice script requires four fills then one. The reviewer and tax confirmation remain separate on both passes. A blank input alone is not a defect.
## Rendered inventory
25 routes, 99 forms. The field notation gives name, type, required state and initial value state. Anonymous IDs use route and ordinal. The underlying JSON is in the release evidence folder.

### overview

Actions · mode, show-start, commands-open, brief-mode, brief-scope, open-action, attention-filter, desk-issue, letter-new, write-report, open-guide, trace, open-verification, open-supplier, delivery-follow, attention-more, All tools, Finance, Operations

- finder-form — No named visible fields

### intake

Actions · mode, Analyse text, Review matching messages, Review transcript

- paste — text / textarea / required / blank
- messages — channel / select-one / optional / prefilled, conversation / textarea / required / blank, sender / text / required / blank, first / number / required / prefilled, last / number / optional / blank, label / text / optional / blank, subject / text / optional / blank, number / text / optional / blank, account / text / optional / blank, category / select-one / optional / prefilled, mediaTypes / select-one / optional / blank
- voice — reference / text / required / blank, thread / text / optional / blank, sender / text / optional / blank, transcript / textarea / required / blank, verified / checkbox / required / prefilled
- finder-form — No named visible fields

### my-work

Actions · mode, View work, work-filter, open-action, open-brief

- work-person — person / select-one / optional / prefilled
- finder-form — No named visible fields

### desk

Actions · mode, letter-new, offer-new, sale-new, trace, desk-planning, open-action, open-handover, desk-export, receipt-form, desk-issue

- finder-form — No named visible fields

### verification

Actions · mode, sample-receipt, Record hold, open-verification, Test quantity change, Save policy draft

- verify-invoice — author / text / required / blank, note / text / required / blank
- simulate-order — quantity / number / required / prefilled
- draft-invoice-policy — amount / text / required / blank, currency / select-one / optional / prefilled, effective / date / required / blank, manager / text / required / blank, author / text / required / blank
- finder-form — No named visible fields

### suppliers

Actions · mode

- finder-form — No named visible fields

### planning

Actions · mode, open-supplier, allocation-select, Find allocation, Compare scenarios

- allocation — quantity / number / required / prefilled, start / date / required / prefilled, limit / select-one / optional / prefilled, quotes / checkbox / optional / prefilled, quotes / checkbox / optional / prefilled
- scenario — quantity / number / required / prefilled, start / date / required / prefilled, quote / select-one / optional / prefilled, alternative / select-one / optional / prefilled
- finder-form — No named visible fields

### impact

Actions · mode, report, issue-filter, Record investigation, knowledge-new, open-action, open-guide, letter-new, Save decision

- impact-1 — stage / select-one / optional / prefilled, until / date / optional / blank, note / text / required / blank, author / text / required / blank
- decision — status / select-one / optional / prefilled, author / text / required / blank, note / text / required / blank
- impact-3 — stage / select-one / optional / prefilled, until / date / optional / blank, note / text / required / blank, author / text / required / blank
- decision — status / select-one / optional / prefilled, author / text / required / blank, note / text / required / blank
- impact-5 — stage / select-one / optional / prefilled, until / date / optional / blank, note / text / required / blank, author / text / required / blank
- decision — status / select-one / optional / prefilled, author / text / required / blank, note / text / required / blank
- impact-7 — stage / select-one / optional / prefilled, until / date / optional / blank, note / text / required / blank, author / text / required / blank
- decision — status / select-one / optional / prefilled, author / text / required / blank, note / text / required / blank
- impact-9 — stage / select-one / optional / prefilled, until / date / optional / blank, note / text / required / blank, author / text / required / blank
- decision — status / select-one / optional / prefilled, author / text / required / blank, note / text / required / blank
- impact-11 — stage / select-one / optional / prefilled, until / date / optional / blank, note / text / required / blank, author / text / required / blank
- decision — status / select-one / optional / prefilled, author / text / required / blank, note / text / required / blank
- impact-13 — stage / select-one / optional / prefilled, until / date / optional / blank, note / text / required / blank, author / text / required / blank
- decision — status / select-one / optional / prefilled, author / text / required / blank, note / text / required / blank
- impact-15 — stage / select-one / optional / prefilled, until / date / optional / blank, note / text / required / blank, author / text / required / blank
- decision — status / select-one / optional / prefilled, author / text / required / blank, note / text / required / blank
- impact-17 — stage / select-one / optional / prefilled, until / date / optional / blank, note / text / required / blank, author / text / required / blank
- decision — status / select-one / optional / prefilled, author / text / required / blank, note / text / required / blank
- impact-19 — stage / select-one / optional / prefilled, until / date / optional / blank, note / text / required / blank, author / text / required / blank
- decision — status / select-one / optional / prefilled, author / text / required / blank, note / text / required / blank
- impact-21 — stage / select-one / optional / prefilled, until / date / optional / blank, note / text / required / blank, author / text / required / blank
- decision — status / select-one / optional / prefilled, author / text / required / blank, note / text / required / blank
- finder-form — No named visible fields

### actions

Actions · mode, export-actions, action-filter, desk-issue, open-handover, open-guide, Save action

- action — assignee / text / optional / blank, due / date / optional / prefilled, status / select-one / optional / prefilled, note / text / optional / blank
- action — assignee / text / optional / prefilled, due / date / optional / prefilled, status / select-one / optional / prefilled, note / text / optional / blank
- action — assignee / text / optional / blank, due / date / optional / prefilled, status / select-one / optional / prefilled, note / text / optional / blank
- action — assignee / text / optional / blank, due / date / optional / prefilled, status / select-one / optional / prefilled, note / text / optional / blank
- action — assignee / text / optional / blank, due / date / optional / prefilled, status / select-one / optional / prefilled, note / text / optional / blank
- action — assignee / text / optional / blank, due / date / optional / prefilled, status / select-one / optional / prefilled, note / text / optional / blank
- action — assignee / text / optional / blank, due / date / optional / prefilled, status / select-one / optional / prefilled, note / text / optional / blank
- action — assignee / text / optional / blank, due / date / optional / prefilled, status / select-one / optional / prefilled, note / text / optional / blank
- action — assignee / text / optional / blank, due / date / optional / prefilled, status / select-one / optional / prefilled, note / text / optional / blank
- action — assignee / text / optional / blank, due / date / optional / prefilled, status / select-one / optional / prefilled, note / text / optional / blank
- action — assignee / text / optional / blank, due / date / optional / prefilled, status / select-one / optional / prefilled, note / text / optional / blank
- finder-form — No named visible fields

### commitments

Actions · mode, Record manually

- commitment-source — source / textarea / required / blank, messageDate / date / optional / blank, method / submit / optional / prefilled
- finder-form — No named visible fields

### handover

Actions · mode, Save handover, open-action, handover-export, Acknowledge receipt

- handover-save — title / text / required / blank, author / text / required / blank, recipient / text / optional / blank, notes / textarea / optional / blank, issueId / checkbox / optional / prefilled, issueId / checkbox / optional / prefilled, issueId / checkbox / optional / prefilled, issueId / checkbox / optional / prefilled, issueId / checkbox / optional / prefilled, issueId / checkbox / optional / prefilled, issueId / checkbox / optional / prefilled, issueId / checkbox / optional / prefilled, issueId / checkbox / optional / prefilled, issueId / checkbox / optional / prefilled, issueId / checkbox / optional / prefilled
- handover-ack — author / text / required / blank, note / text / optional / blank
- finder-form — No named visible fields

### guides

Actions · mode, Submit for approval, Search, Save team guide

- knowledge — kind / select-one / optional / prefilled, source / select-one / optional / prefilled, scope / select-one / optional / prefilled, issue / select-one / optional / blank, start / date / required / prefilled, end / date / optional / blank, title / text / required / blank, body / textarea / required / blank, proof / text / required / blank, author / text / required / blank
- guide-search — topic / select-one / optional / blank, query / text / optional / blank
- guide-save — title / text / required / prefilled, author / text / required / blank, steps / textarea / required / prefilled, escalate / text / optional / prefilled
- guide-save — title / text / required / prefilled, author / text / required / blank, steps / textarea / required / prefilled, escalate / text / optional / prefilled
- guide-save — title / text / required / prefilled, author / text / required / blank, steps / textarea / required / prefilled, escalate / text / optional / prefilled
- guide-save — title / text / required / prefilled, author / text / required / blank, steps / textarea / required / prefilled, escalate / text / optional / prefilled
- guide-save — title / text / required / prefilled, author / text / required / blank, steps / textarea / required / prefilled, escalate / text / optional / prefilled
- guide-save — title / text / required / prefilled, author / text / required / blank, steps / textarea / required / prefilled, escalate / text / optional / prefilled
- guide-save — title / text / required / prefilled, author / text / required / blank, steps / textarea / required / prefilled, escalate / text / optional / prefilled
- guide-save — title / text / required / prefilled, author / text / required / blank, steps / textarea / required / prefilled, escalate / text / optional / prefilled
- finder-form — No named visible fields

### documents

Actions · mode, Save document defaults, Compare ledger, Save wording, Draft sales invoice, Draft customer quotation, Prepare message

- doc-settings — name / text / optional / blank, address / text / optional / blank, tax / text / optional / blank, terms / text / optional / blank, layout / select-one / optional / prefilled, footer / text / optional / blank, SI / text / optional / prefilled, CQ / text / optional / prefilled, PO / text / optional / prefilled, CN / text / optional / prefilled, DN / text / optional / prefilled
- ledger — direction / select-one / required / blank
- message-style — intro / textarea / optional / blank, closing / textarea / optional / blank
- prepare-sale — source / select-one / required / prefilled, method / submit / optional / prefilled
- prepare-letter — source / select-one / required / prefilled
- finder-form — No named visible fields

### transactions

Actions · mode, sale-new, offer-new, letter-new, inspect-record, Record advance, Record relationship, desk-issue

- advance — amount / text / required / blank, reference / text / required / blank, author / text / required / blank
- relationship — other / select-one / required / blank, status / select-one / optional / prefilled, author / text / required / blank, note / text / required / blank
- finder-form — No named visible fields

### records

Actions · mode, Preview directory, Save checked entries, Test against saved history, Activate operating rules, new-record, Filter

- directory — kind / select-one / optional / blank, sheet / file / required / blank, method / submit / optional / prefilled, author / text / required / blank, method / submit / optional / prefilled
- operating-rules — confirm / checkbox / optional / prefilled, blocked / textarea / optional / blank, supplierReview / checkbox / optional / prefilled, authorised / textarea / optional / blank, priceLock / checkbox / optional / prefilled, acknowledge / checkbox / optional / prefilled, billingEvidence / select-one / optional / prefilled, maxPurchase / number / optional / blank, terms / checkbox / optional / prefilled, delivery / checkbox / optional / prefilled, plans / checkbox / optional / prefilled, quotes / checkbox / optional / prefilled, units / number / optional / blank, grace / number / required / prefilled, trade / checkbox / optional / prefilled, limit / text / optional / blank, currency / select-one / optional / prefilled, reviewStart / date / optional / blank, reviewEnd / date / optional / blank, quality / checkbox / optional / prefilled, adjustments / checkbox / optional / prefilled, outgoing / checkbox / optional / prefilled, manager / text / optional / blank, substitute / text / optional / blank, author / text / required / blank, note / text / required / blank, method / submit / optional / prefilled
- record-search — type / select-one / optional / blank, query / text / optional / blank, customer / text / optional / blank, supplier / text / optional / blank, date / date / optional / blank, status / text / optional / blank, source / text / optional / blank
- finder-form — No named visible fields

### automation

Actions · switch, folder, sample

- finder-form — No named visible fields

### privacy

Actions · mode, Run local transport test, Save rules and prepare preview

- business-form edit-form — mode / select-one / optional / prefilled
- privacy — purpose / select-one / optional / prefilled, references / checkbox / optional / prefilled, quantity / checkbox / optional / prefilled, accepted / checkbox / optional / prefilled, rejected / checkbox / optional / prefilled, difference / checkbox / optional / prefilled
- finder-form — No named visible fields

### case

Actions · 

- finder-form — No named visible fields

### invoice

Actions · sample, clear, Extract and validate

- tool-form — No named visible fields
- finder-form — No named visible fields

### quotes

Actions · sample, clear, Compare quotes

- tool-form — No named visible fields
- finder-form — No named visible fields

### duplicate

Actions · sample, clear, Check for duplicates

- tool-form — No named visible fields
- finder-form — No named visible fields

### compatibility

Actions · sample, clear, Check compatibility

- tool-form — No named visible fields
- finder-form — No named visible fields

### orders

Actions · sample, clear, Extract order

- tool-form — No named visible fields
- finder-form — No named visible fields

### listing

Actions · sample, clear, Audit listing

- tool-form — No named visible fields
- finder-form — No named visible fields

### packaging

Actions · sample, clear, Inspect packaging

- tool-form — No named visible fields
- finder-form — No named visible fields

## Conditional, company and action routes

The source index lists form declarations, conditionally generated commands, action attributes and switch branches. Dynamically computed IDs resolve through their dispatch function. Source line numbers identify the exact implementation, including helper templates reused by several screens.

### dist/accounting.js

- form template · 93, 101
- ledger · 101
- purchase-export · 93

### dist/ai-workspace.js

- demo · 158
- extract · 209
- form template · 140, 143, 158, 209
- lines · 143
- route · 140

### dist/anomaly.js

- clear-evaluation · 137
- form template · 132
- risk-review · 132

### dist/app.js

- business-stage · 254, 824
- clear · 284, 285, 812
- compatibility · 709
- dismiss · 306, 810
- duplicate · 702
- end-guide · 274, 809
- export · 255, 821
- export-case · 213, 822
- form template · 202, 257, 286
- guide · 213, 806
- handoff-invoice · 256, 825
- invoice · 701, 725
- listing · 710, 740
- next · 274, 807
- order · 724
- order-handoff · 257
- orders · 700
- packaging · 711, 740
- payment · 726
- previous · 274, 808
- quote · 733
- quotes · 703
- sample · 285, 811
- save-case · 252, 823
- spec · 739
- tool-form · 286

### dist/automation-policy.js

- listing · 44
- order · 28
- packaging · 47
- quote · 34

### dist/automation.js

- ${action} · 15
- ${escape(plan.id)} · 471
- cancel · 436, 482
- discard-plan · 415, 487
- dismiss · 465, 518
- folder · 444, 483
- form template · 471
- plan-review · 471
- reload-plan · 415, 488
- review · 465, 513
- sample · 447, 486
- scan · 444, 485
- switch · 441, 479
- watch · 444, 484

### dist/briefing.js

- brief-mode · 49
- brief-scope · 65
- open-action · 60, 62
- open-commitment · 53, 59
- view-document · 58

### dist/business.js

- ${action} · 36
- ${esc(issue.id)} · 144
- ${esc(order.id)} · 421
- ${esc(record.id)} · 381
- ${esc(record?.id)} · 378
- ${esc(row.id)} · 194
- acknowledge · 1483
- action · 194, 1756
- action-filter · 169, 1086
- advance · 1472
- alias · 1505
- all-actions · 168, 1138
- allocation · 462, 1766
- allocation-disruption · 487, 1779
- allocation-select · 466, 1157
- approve-proof · 1741
- approve-quote · 1634
- approve-spec · 381, 1743
- attention-filter · 629, 1041, 1044
- attention-more · 634, 1047
- backup · 1456
- brief-mode · 950
- brief-scope · 951
- business-selection · 1612
- cash · 1550
- cash-decision · 1550
- cash-review · 952
- check-reply · 1481
- clear-evaluation · 902
- clear-inbox · 258, 285, 1181
- close-record · 377, 1261
- collection · 1556
- command · 528, 540, 1452
- commands-assign · 534, 918
- commands-close · 532, 916
- commands-open · 525, 916
- commitment-pick · 1069
- commitment-save · 1620
- commitment-source · 1619
- commitment-update · 1628
- confirm-import · 292, 843, 1220, 1223
- confirm-order · 1515
- convert-offer · 1007
- decision · 144, 1751
- delivery-follow · 613, 1015
- delivery-plan · 1479
- desk-export · 397, 1161
- desk-issue · 192, 408, 592, 1072
- desk-planning · 397, 1070
- directory · 1508
- dismiss-effect · 115, 1180
- doc-cancel · 1487
- doc-replace · 996
- doc-settings · 1485
- document · 1498
- document-approve · 1559
- document-close · 1028
- document-copy · 1029
- document-edit · 1029
- document-export · 1029
- document-print · 1029
- draft-invoice-policy · 1656
- edit-record · 377, 1260
- export-actions · 168, 1139
- export-allocation · 461, 1147
- form template · 144, 194, 268, 274, 304, 337, 360, 378, 381, 421, 449, 462, 487, 528, 540
- guide-save · 1711
- guide-search · 1709
- handover-ack · 1701
- handover-all · 1123
- handover-export · 1129
- handover-save · 1692
- inbox-finance · 960
- inbox-group · 976
- inbox-review · 987
- inspect-record · 995
- issue-filter · 133, 1174
- keep-review · 290, 1201
- knowledge · 1544
- knowledge-edit · 915
- knowledge-new · 912
- knowledge-review · 1544
- ledger · 1468
- letter-new · 142, 397, 594, 1021
- manager-review · 1651
- mapping · 304, 1578
- match-fields · 334, 1182
- message-log · 1491
- message-style · 1489
- messages · 1618
- mode · 47, 617, 618, 1031
- new-record · 359, 1259
- note-new · 1009
- offer-new · 397, 1006
- open-action · 142, 397, 593, 1079
- open-brief · 1088
- open-commitment · 1053
- open-desk · 377, 1058
- open-guide · 49, 1134
- open-handover · 193, 397, 1115
- open-supplier · 385, 447, 1060
- open-verification · 377, 403, 598, 1059
- operating-rules · 255, 1517
- paste · 268, 1688
- prepare-letter · 1497
- prepare-sale · 1471
- privacy · 1572
- privacy-decision · 1567
- promiseLetter · 611, 1009
- publish-invoice-policy · 1660
- purchase-export · 1460
- purchase-new · 1005
- queue-drafts · 289, 1207
- receipt-cancel · 431, 1108
- receipt-form · 417, 1094
- receipt-from-invoice · 1096
- receive-short · 609, 1090
- reconcile · 1472
- record · 46, 417, 1056
- record-delivery · 421, 1672
- record-edit · 378, 1721
- record-search · 360, 1720
- relationship · 1457
- reload-record · 89, 1057
- remind · 612, 1015
- report · 132, 1175
- resolution · 1548
- restore-backup · 954
- returned · 1472
- reuse-buyer · 1022
- rfq · 1493
- risk-review · 1449
- run-legacy · 377, 1262
- sale-new · 397, 1008
- sample-receipt · 1061
- scenario · 449, 1792
- search-result · 937
- show-back · 934
- show-next · 934
- show-start · 618, 925
- show-stop · 933
- simulate-order · 1644
- stage-edit · 337, 831, 841, 1716
- statement · 1009
- toggle-row · 338, 1195
- trace · 377, 397, 534, 597, 994
- verify-invoice · 1639
- view-document · 953
- voice · 274, 1603
- work-filter · 1087
- work-person · 1665
- write-ack · 906
- write-approval · 906
- write-credit · 906
- write-package · 906
- write-renew · 906
- write-report · 594, 906
- write-revision · 906

### dist/cloud-preview.js

- form template · 49

### dist/commitments.js

- ${esc(row.id)} · 119
- commitment-pick · 101
- commitment-save · 102
- commitment-source · 94
- commitment-update · 119
- form template · 94, 102, 119
- promiseLetter · 116

### dist/company.js

- ${id} · 10
- ${op} · 12
- activation-apply · 123
- activation-request · 124
- activation-sign · 123
- ai-setting · 132
- bookmark · 193
- cancel · 153
- cash-sign · 183
- create · 171
- find · 194
- form template · 12
- govern-apply · 162
- govern-reject · 163
- govern-sign · 162
- home · 84, 233
- hybrid-policy · 136
- hybrid-stop · 139
- logout · 44, 233
- observe · 225
- password · 197
- pause · 145
- queue-job · 24
- read · 24, 152
- refresh · 44
- refresh-jobs · 23
- restore-sign · 180
- resume · 145
- retry · 152
- reviewed · 152
- role · 170
- scan · 145
- task-step · 210
- vault-apply · 62
- vault-export · 68
- vault-history · 69, 120
- vault-reject · 63
- vault-sign · 62
- vault-stage · 67
- watch · 144
- workspace · 140

### dist/directory.js

- alias · 101
- directory · 87
- form template · 87, 101

### dist/document-view.js

- collection · 187
- confirm-order · 209
- convert-offer · 205
- doc-cancel · 127
- doc-replace · 125
- doc-settings · 113
- document · 37, 49
- document-approve · 220
- document-close · 35, 48
- document-copy · 219
- document-edit · 217
- document-export · 219
- document-print · 219
- form template · 37, 49, 113, 127, 145, 158, 175, 180, 181, 187, 209, 220
- message-style · 175
- open-commitment · 215
- prepare-letter · 181
- prepare-sale · 180
- reconcile · 145
- remind · 216
- returned · 158
- reuse-buyer · 43
- sale-new · 218
- statement · 206
- view-document · 143

### dist/inbox.js

- inbox-finance · 85
- inbox-group · 83
- inbox-review · 85

### dist/knowledge.js

- form template · 83, 102
- knowledge · 83
- knowledge-edit · 105
- knowledge-review · 102

### dist/ledger.js

- cash · 109
- cash-decision · 120
- form template · 109, 120
- view-document · 107

### dist/letters.js

- form template · 113, 127
- message-log · 127
- rfq · 113
- view-document · 117
- write-approval · 121
- write-credit · 122

### dist/master.js

- acknowledge · 107
- check-reply · 102
- form template · 102, 107
- view-document · 185

### dist/messages.js

- business-selection · 145
- form template · 145, 155
- messages · 155

### dist/my-work.js

- form template · 89
- open-action · 67
- open-brief · 76
- work-filter · 95
- work-person · 89

### dist/operations.js

- form template · 216, 238
- privacy · 238
- privacy-decision · 216

### dist/problem-guides.js

- form template · 185, 222
- guide-save · 185
- guide-search · 222

### dist/quality.js

- approve-proof · 47
- form template · 47

### dist/recovery.js

- backup · 100
- form template · 100
- restore-backup · 107, 113, 118

### dist/resolution.js

- form template · 58, 78
- knowledge-new · 65
- resolution · 58, 78
- view-document · 56

### dist/shift-board.js

- ${esc(brief.id)} · 49
- form template · 16, 49
- handover-ack · 49
- handover-all · 20
- handover-export · 47
- handover-save · 16
- open-action · 45

### dist/showcase.js

- show-back · 88
- show-next · 89
- show-start · 89
- show-stop · 68, 86

### dist/suppliers.js

- delivery-follow · 171
- desk-issue · 175
- open-commitment · 143
- view-document · 141

### dist/transactions.js

- advance · 249
- delivery-plan · 242
- desk-issue · 301
- document-edit · 287
- form template · 242, 249, 295
- inspect-record · 282
- letter-new · 282
- offer-new · 280
- open-commitment · 218
- open-verification · 282
- purchase-new · 256, 281
- relationship · 295
- sale-new · 278
- view-document · 219, 229, 288, 290
- write-ack · 283
- write-package · 284
- write-renew · 285
- write-revision · 279

### dist/verification.js

- ${esc(draft.id)} · 31
- ${esc(id)} · 98, 101
- ${esc(record.id)} · 12
- ${esc(report.invoice.id)} · 129
- approve-quote · 12
- draft-invoice-policy · 33
- form template · 12, 31, 33, 98, 101, 129
- letter-new · 95
- manager-review · 98
- open-verification · 108
- publish-invoice-policy · 31
- purchase-new · 9
- receipt-from-invoice · 96
- sample-receipt · 85
- simulate-order · 129
- verify-invoice · 101

### dist/workflow.js

- form template · 453
- operating-rules · 453
