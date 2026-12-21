# Clareon Hybrid 14.2.0 · Local Phase 1 release

19 December 2026

Original 820/854 (96.02%), previously 788/854 (92.27%). Applicable 813/845 (96.21%), previously 781/845 (92.43%). 29/45 sections fully met. Hybrid remains 37/52 (71.15%).

32 newly met. 15 open, 15 deferred and 4 external. All three outstanding categories score zero.

**Implemented** · 8.32, 9.12, 9.29, 11.01, 11.39, 12.11, 12.12, 14.01, 14.13, 14.30, 15.17, 16.01, 17.17, 21.10, 21.17, 22.01, 22.12, 22.13, 24.01, 24.19, 26.01, 27.10, 33.19, 36.01, 36.06, 36.12, 37.02, 37.10, 37.12

**Existing capability reverified** · 10.14, 25.01, 35.11

**Open** · 1.01, 1.02, 1.05, 1.06, 8.21, 21.01, 31.02, 31.15, 35.04, 35.05, 38.01, 38.02, 39.10, 42.50, 44.29

**External** · 8.03, 9.01, 18.17, 31.17

**Deferred** · 4.03, 4.08, 4.09, 4.11, 4.13, 4.15, 4.23, 4.24, 4.25, 5.12, 7.22, 7.23, 32.07, 33.13, 35.09

**Historical supersessions** · 2.03, 2.04, 2.09, 4.01, 4.13, 4.15, 24.02, 36.13, 45.03

Seven superseded requirements were previously met. Two remain deferred. The historical and applicable denominators remain unchanged.

## Delivered behaviour

- Universal import combines protected desktop jobs, reviewed files and selected messages. Setup previews record mappings, conflicts and policy before confirmation. Global and source pauses preserve restart and retry boundaries.
- Invoice drafts preserve the basis for customer, product, price, terms and tax. A changed order reopens linked work. Approval checks quantities, current references, independent prerequisites and explicit tax confirmation. The transaction view separates ambiguous parties and shows preparation, decisions, partial invoices and reversals.
- Employee tasks expose permitted evidence, prerequisites, handoffs and progress. Supplier planning links split quotations, exclusions, delivery and follow-up. Local evaluation uses consented time-bounded labels. No new model was introduced.
- The protected storage selector uses a same-profile move with rollback. Recovery can reserve eligible opening amounts after two distinct approvals without posting historical cash. Support for unsupported financial history remains read-only.
- Desktop pause, opt-in source retention, encrypted staging, role checks, accounting replay guards and backup verification remain local. The original Qwen3.5-2B model and runtime accompany the program. The only approved edition profiles are Hybrid and Offline.

[Detailed implementation and tests by ID](ACCEPTANCE-EVIDENCE.md) · [Exact original ledger](IMPLEMENTATION-CHECKLIST.md) · [Regression and observed exceptions](REGRESSION.md) · [Performance](PERFORMANCE.md) · [Recovery boundaries](RECOVERY.md)

## Evidence limits

The opening-position test recovered 1,960 minor units with zero live historical postings. A company scan once omitted a malformed spreadsheet from the immediate result. Three independent reruns and a 36-cycle stress test then passed. No cause was established. Confirm the pending queue and rescan before relying on an expected import. The stress trace and failed attempt are both retained. No independent human usability, separate-device, vendor or production acceptance is inferred.

## Representative company and employee pilot · 1.01, 1.02, 1.05, 1.06, 21.01, 42.50, 44.29

Synthetic setup, mixed import, handoffs, revised invoices, recovery, search, mobile-width review and measured first versus repeat entry are implemented. Run the matched tasks in PILOT.md with consenting unfamiliar users and representative records. Capture actual elapsed time, corrections, setup friction, employee handoffs and independent assessment. Automated timings establish no human productivity claim.

## Gmail permission and scheduled delivery · 8.03, 8.21

Local cadence, threaded MIME, attachment permission, refresh failure, reconnect and restart fixtures pass. A registered read-only desktop OAuth client, consenting mailbox and authorised network test are needed to witness scheduled delivery, provider token expiry and revocation.

## Official WhatsApp Business delivery · 9.01

Replay the signed fixture locally with node tests/signed-business.cjs. A verified account, authorised number, credentials and approved webhook infrastructure are required for provider-side messages, retry and revocation. No public listener is deployed.

## Provider draft creation · 18.17

The local scoped draft contract checks the current recipient, revision, replay, permission expiry and revocation. Verify draft creation and cancellation only in a consenting provider account with a supported draft scope. No send is authorised.

## Vendor-side accounting interchange · 31.02, 31.15, 31.17

The local file workflow compares purchase references, party, amount and currency, checks mapping collisions and rejects repeated or amended exports, including replay after restore. An isolated supported accounting installation, test company, approved ledger mapping and operator are needed for a real import, interruption and duplicate-prevention test. See INTERCHANGE.md.

## Independent recovery device · 38.01, 38.02

Encrypted archive, clean isolated destinations, intact audit, replacement credentials, independent sign-off, opening positions, tamper, rollback, replay, restart and both 14.1 upgrade paths ran on this host. Verify restore on a different physical computer with a separate Windows identity and compare reports and balances against the source. No physical device result is claimed.

## Screen-reader use · 39.10

Chrome’s accessibility tree, keyboard entry, modal return, route zoom and narrow layouts were checked. Verify actual spoken labels, reading order, correction messages and focus announcements with a screen-reader user in the workflows in PILOT.md.

## Explicitly excluded qualification · 35.04, 35.05

Windows 10 and Windows 11 compatibility qualification and physical 8 GB testing are excluded by instruction. Neither host counters nor headless browser tests qualify those targets.

## Deferred work

- Phase 2 cloud capability and explicit future authority cover 4.08, 4.09, 4.11, 5.12 and 7.23.
- Postponed model work covers 4.03 and 7.22. No model or runtime download is authorised.
- Standalone Cloud has been discontinued. Preserve 4.13 and 4.15 for historical accounting only.
- Later commercial infrastructure covers 4.23, 4.24 and 4.25.
- Spoken input 32.07, unattended AI 33.13 and optional GPU acceleration 35.09 remain deferred pending explicit scope and approval.

## Distribution and verification

Clareon-Hybrid contains the standalone executable and its working runtime. Clareon-14.2-source.zip contains the development source. The release also contains evidence logs, archive-verification.txt, source and runtime manifests, and SHA256.txt. The build comparison checks extracted file bytes, embedded browser assets and managed method bodies. Compiler-generated executable identity and timestamps can vary. The comparison is not a claim of identical executable hashes.

The preceding 14.1 release remains in the 17 December workspace. No later phase was started. No publication, external account, live cloud request, provider submission, vendor posting, new model or new networking service was enabled.
