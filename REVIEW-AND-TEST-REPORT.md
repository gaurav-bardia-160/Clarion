# Clarion test report

24 December 2026, for the Clarion team. This report joins the first test report (23 December), the handover report (24 December) and the final retest into one.

The final code has the original Ai-Ignite app, all the handover fixes, and the fixes listed below. Every known bug that could be reproduced here is fixed. All rule tests and all 26 browser tests that can run without Windows pass.

Nothing has been tested on Windows. The v3 app still has to be built and practised on the demo laptop before the pitch.

## Which app is which

| Copy | App | What it has |
| --- | --- | --- |
| Main folder | Relay 11 | The older app |
| Clarion app source v3.zip | Clarion v3 | Money at stake, GST and GSTR-2B, Tally export, e-invoice reader, supplier scores, Hindi reminders. Use this one for the demo. |
| Clarion-18.0/2B and 4B | Clarion 18.0 | Local AI and company sign-in. It does not have the v3 screens above. |

## Bugs fixed

Each one was checked again on the final code.

### Money and payments

| Before | Now |
| --- | --- |
| A bill paid twice was missed when the status was Success, Done or Processed | Shown as paid twice |
| The supplier message asked for "-4 extra units" | Adds up all bills and all deliveries |
| Old GST rates were accepted on dates like 20/12/2026 | Flagged |
| No rupee value for a short delivery when the currency was missing or the unit price was uneven | Value shown |
| Paid in full, Payment successful, Paid via NEFT and Paid by cheque only asked for a check | Counted as paid, so a second payment is caught |
| Processing, In process and Awaiting approval only asked for a check | Counted as waiting payments |

### Reading bills and messages

| Before | Now |
| --- | --- |
| The invoice number took in the whole sentence | Only the number is saved, and IND 845 stays whole |
| 3,100/-, 25/12/26 and 25-Dec-2026 were not read | Read correctly |
| The TAX INVOICE heading was read as the tax amount | Ignored |
| CGST 9% and SGST 9% with no amounts gave a tax of Rs 18 | Left blank |
| When only one of CGST and SGST could be read, half the tax was saved | Both are read in more layouts. If one is still unreadable, tax is left blank |
| "GST @ 18% Rs 558" could not be used as an amount | Read as 558 |
| GST was guessed from total minus subtotal, so freight was counted as tax | Never guessed |
| "Total 50 units" was saved as a bill total of 50 | Not read as money |
| A message with two items and two prices saved only the first item | Quantity and subtotal are left for the user to fill |

### Quantities and answers

| Before | Now |
| --- | --- |
| Part units such as 12.5 kg were not supported | Supported, also in supplier messages |
| No warning when no delivery was saved | Warning shown |
| 1,000 g billed and 1 kg received showed a false loss | Asks for a check |
| The 18.0 reader dropped kg and g from quantities | Kept |
| "Cheapest qualified quote" picked a supplier that was not qualified | Answers only when both are stated as qualified |
| Asking for the worst supplier returned the best one | Returns the lowest score |
| Bills dated like 20/12/2026 could not go into the Tally file (v3) | Exported with the right date |

## Final test results

| Test | Result on the final code |
| --- | --- |
| Rule tests | All passed: 13 in Relay 11, 15 in v3, 37 in 18.0 2B and 37 in 18.0 4B |
| Browser tests | All 26 passed. On the first run 24 passed. The other two failed while many tests ran at once, then passed three times in a row when run alone. |
| Other 18.0 tests | 15 passed in each edition |
| Random-input test | 13 of 13 groups passed |
| Demo with bill IND-831, clock set to 23 and 25 December | 8 received, 10 billed. Caught shows Rs 33,174. After the hold, Protected goes from Rs 0 to Rs 620. |
| File checksums in 18.0 | All 711 match in each edition |

## The seven old tests that failed

None of them was a bug in the app.

- results-150, results-160, results-170, ledger-160 and ledger-170 check older releases, but looked in the folder for the newest one. They now look in the right folders and pass. What they check was not changed.
- ledger-142 still fails. It checks release 14.2, and those files are not in the repo. Remove it, or add the old files back.
- surface needs the real Windows app, so it could not run here.

## Corrections to the two reports

- The first report missed the double payment, supplier message and GST date bugs.
- The handover report says 45 of 45 questions were answered correctly. Those answers come from fixed rules matched to the exact test wording. In the first report, the AI itself scored 27 out of 100 (2B) and 37 out of 100 (4B). Do not use 45 of 45 in the pitch.
- The handover report says all 18.0 checksums match. In its GitHub copy, 196 files are missing and 45 do not match in each edition. The final code keeps the original files.

## Still not tested

- Anything on Windows: building the app, company sign-in, updates and the AI inside 18.0. In each 18.0 edition, 17 browser tests and 8 other tests need the Windows app.
- Real Tally import, real GSTR-2B files, live WhatsApp or Gmail, and photos of real bills.

## Known limits

- A bill entered again under a new number is flagged only when the two dates are close, within three days.
- Unclear statuses such as Partially paid still ask for a check.
- A pasted payment message fills in the amount, date and reference. The invoice number, supplier and status have to be typed in.
- The small AI model in v3 counted 7 records when there were 27. Avoid open questions to it on stage.
- Supplier-to-buyer exchange, automatic reordering and barcode scanning are not in this code.

Sources: gaurav-bardia-160/Ai-Ignite at commit dea06cc and Monil-K/clarion-relay-handover at commit 3d0b8fe.
