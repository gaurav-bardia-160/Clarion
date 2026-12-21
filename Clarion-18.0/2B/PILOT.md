# Matched task protocol · 14.2.0

No independent employee session was conducted. Use a fresh isolated test company or clean browser profile with consent. Keep operational records and real contacts out of the exercise. Assign anonymous participant codes. Record assistance and unsuccessful attempts. Stop before any provider submission, bank instruction or actual posting.

## Preparation

Give participants the same approved synthetic directory, seller, supplier, order for five units at USD 21.50, customer address, place of supply and 10% test tax. Use the fixture in tests/commerce-ui.cjs. Set the reviewer role separately. Use another equivalent order number for a second trial. Alternate trial order across users and record prior experience and accessibility aids. Use each company's existing process as the separate comparison when available.

## Tasks

1. Start at the empty workspace. Select a source, inspect a proposed setup, preview the approval policy, cancel and verify no records or rules changed. Repeat and save only reviewed rows.
2. Start the invoice clock when the order and instruction to bill two units are visible. Stop when the reviewed invoice appears with its approval. Check USD 47.30, number, buyer, SKU, quantity, tax, reviewer and export. Record corrections and help.
3. Start again at the approved invoice with the instruction to bill the three remaining units. Stop at the second approval. Check USD 70.95 and verify the same recipient and rate. A negative control changes the order revision before approval. The stale draft must be refused.
4. Have an owner assign a linked discrepancy. The first employee inspects evidence, records a blocker and hands it over. The second employee signs in after restart, reviews the current version and finishes the permitted steps. Record active work and waiting separately. The first assignee must lose access after reassignment.
5. Repeat the primary actions using only a keyboard and the participant’s screen reader. Note exact spoken labels, order, focus after dismissal, error announcements, reading at 200% zoom and any traps. A helper should record observations without operating controls.

## Recording and analysis

Use PILOT-RESULTS.csv. Count a changed text field once per actual fill, a correction again, and every activation including checkbox, button and keyboard equivalent. Measure monotonic wall seconds and subtract documented waiting only for active time. Record aborts separately and count them in completion rates. Reject an incorrect result as incomplete even if fast. Compare matched successes by participant. Report sample size, failures, median and range for active time, correction count and handoffs. Publish no personal identifiers.

## Script verification

The linked first and remaining invoice sequence in commerce-ui passed. The first editor populated 14 of 21 controls and used four fills. The repeat editor populated 16 of 21 and used one. Both required four activations including explicit tax confirmation. The independent prefill test also checked three remaining units and a carried 10% tax rate. Its place field was deliberately blank. These figures validate the procedure only. The blank CSV contains no participant data.
