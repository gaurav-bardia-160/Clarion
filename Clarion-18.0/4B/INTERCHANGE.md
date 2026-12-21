# Accounting interchange boundary · 14.2.0

Clareon prepares reviewed purchase CSV and reads operator-selected ledger CSV or XLSX for comparison. No vendor application, company connection or automated posting was used.

| Export field | Required comparison |
|---|---|
| Voucher type, Voucher number, Date | Purchase, approved source number and invoice date. Confirm the target date format independently. |
| Supplier, Currency | Exact selected party ledger and currency. Stop if ambiguous. |
| Subtotal, Tax, Invoice total | Reconcile in minor units. Confirm tax treatment and target rounding with the operator. |
| Source, Revision, Approved by, Export reviewer | Keep as trace evidence. Never treat these as vendor authorisation. |

Use a single sheet with one header and up to 250 whole-invoice rows. Map reference, party, currency and gross total to four distinct columns. Choose sale or purchase explicitly. Compare the current approved version, unmatched parties, differences, repeated rows and stale entries. References use compatibility normalisation, trimming and case comparison.

The local fixture tests a repeat, an alternate Unicode spelling, a changed reference, a conflicting column selection, an interrupted attempt and replay after restore. The protected export history prevents silent duplicate preparation. A saved preparation does not prove delivery. Check the external ledger before retrying an interrupted transfer.

Vendor acceptance requires a supported isolated installation and operator-approved test company. Confirm mapping and tax ledgers, take a test-company snapshot, perform a supervised single import, compare balances and voucher count, then exercise an unchanged replay, an amendment, an interruption and a restore replay. Require one reconciled posting per approved identity and retain vendor reports. No live import is authorised by this document.
