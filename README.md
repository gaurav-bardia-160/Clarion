# Clarion

![Clarion](dist/brand/clarion-icon.png)

## New look, December 2026

The menu has eight sections. Each section shows its pages as tabs at the top. The page addresses did not change.

| Menu | Pages (earlier name) |
|---|---|
| Home | Home (Overview), Owner report |
| Ask Clarion | Ask Clarion |
| Bills | Check a bill (Invoice verification), Read a bill (Invoice extraction), Paid before? (Duplicate payments), GST and Tally (GST and ITC) |
| Orders | Track orders (Order desk), Read an order (Order extraction), Plan a purchase (Scenario planning) |
| Suppliers | Supplier scores (Supplier evidence), Compare quotes (Quote comparison), Supplier messages (Supplier reminders), Promises (Commitments) |
| Products | Check a part (Compatibility check), Check a listing (Listing audit), Check a label (Packaging inspection) |
| To do | Problems found (Business impact), Tasks (Action queue), My work, Day recap, Shift handover, How-to guides (Problem guides) |
| Files | Add files (Universal import), All records (Business records), Auto import (Automation), Saved checks (Case workspace) |
| Settings | Account, People and roles, Preferences, Privacy and backup |

What changed in the code:

- `dist/look.css` holds the colours, dark mode and animations. `dist/theme.js` switches between light and dark.
- `dist/words.js` holds the simpler wording. The rules, saved records and exported files keep the earlier wording.
- `dist/app.js` holds the menu and the Home page. `dist/index.html` holds the logo. `clarion.ico` is the Windows icon.
- No rule or calculation file changed.

To add a page, put its id, name, icon and one-line description in the `navigation` list in `dist/app.js`, under the section where it belongs.

The rest of this file uses the earlier page names.

Clarion is an offline Windows workspace for order extraction, supplier quote comparison, compatibility checks, invoice extraction, duplicate payment detection, listing audits, and packaging inspection. The Order desk connects those seven workflows to each saved order line.

## Run Clarion

1. Download [Clarion-Automation-Offline.exe](Clarion-Automation-Offline.exe?raw=true) and open it. You can also [build it from source](#build-from-source). The app is not code-signed, so Windows may show a SmartScreen warning. Quit any older Relay or Clarion instance from the Windows tray first.
2. In Chrome, open **Automation** and choose a local intake folder. Clarion checks it about every 30 seconds while the tab is open.
3. Enable automatic saving if you want Clarion to save clear new routine records. Financial records, specifications, revisions, and uncertain imports stay in review. Proposed supplier plans require sign-off.

Start in **Overview → Needs attention** for payment risks, missing receipt evidence, recent invoice holds and approvals that need another look, delivery dates, and team follow-ups. Use **Search workspace** or **Ctrl+K** to jump to a page or find a saved invoice, order, supplier, or SKU.

Choose **Order desk → Try a linked example** to review invoice balances, missing evidence, and open findings. Select **PO-6031**, then **Plan suppliers → Find allocation** to see how Clarion compares one supplier with a split across several. The estimate includes quoted stock, minimum lots, validity dates, lead times, approved specifications, and freight.

The **Action queue** collects findings automatically. Assign an owner and deadline, record progress, and export the filtered queue. If the evidence changes after an action is closed, the action returns to the active queue with its history. Record decisions on the linked finding.

Start a **Shift handover** from the Action queue or Order desk. Link open work and leave notes for the incoming employee. The saved brief keeps the original next steps and shows when linked work has changed or cleared. The incoming employee can acknowledge receipt on the shared local workspace.

Managers and heads record the important events of a day in **To do > Day recap**. Anyone who was away opens the day, or the week from Monday to Sunday, and reads the events or a summary, then prints, copies or sends it on WhatsApp. **Summarise with AI** uses the same local model as Promises (see below). Important events are always shown in the words they were recorded. The AI only shortens the others, one at a time. Clarion uses a shortened line only if it adds and moves no words, keeps every number and keeps words such as not, failed or due, and shows the original otherwise. A shortened line can still leave out a detail. Events in Hindi, Hinglish and other scripts stay as written. Without the model, the page lists all events as recorded. Once there are logins, only the owner and managers can record, change or remove an event, and everyone can read the recap. Once approval PINs are in use, recording also needs a PIN. Without either, anyone at the computer can record one. Events are kept on this computer, like all other records.

Use **Problem guides** to look up steps for payment, supplier, order, and quality issues. Open a guide from a finding, or search for a procedure and save team-specific steps and escalation instructions. Confirmed problems come from the review history in that workspace.

The Windows app, PDF and photo recognition, and saved workspace all run locally. Open the same browser profile to access previously saved records. Records are held only in that profile, so use **Settings > Privacy and backup** to save a backup file and to restore one. **Save with a password** encrypts the file; nobody can open it without the password. **Automatic backup** keeps one unencrypted copy per weekday in a folder you choose, while the app is open in Chrome or Edge.

A workspace holds up to 15,000 records. **Settings > Privacy and backup > Space and archive** downloads a full backup and then takes finished records older than a date out of the workspace. **Delete record** on a record's page removes one record and its history.

## Try the approval checkpoint

1. Open **Invoice verification** and choose **Try a linked example**. Invoice IND-831 bills ten closures. Receipt GR-221 records eight accepted units.
2. Review the invoice, approved quote and receipt checks. Record a hold, then choose **Add sample follow-up receipt**. Clarion reruns the checks and makes the verified invoice available for human approval.
3. Enter five units in the quantity simulator. Review the hypothetical effects on receiving, billing and order value. Saved records are unaffected by a simulation.

In working records, use **Order desk → Record delivery** or import a goods receipt through **Universal import**. Review and approve the current price from its quotation record. **Invoice verification** also supports an optional company amount threshold and a separate sign-off. Reviewer names and the decision history live in the local workspace.

If **Invoice verification** identifies a missing receipt for a matched order line, choose **Record delivery for** that item. Clarion brings the order and supplier into the entry form and returns to the invoice after the receipt is saved. Import previews put changed amounts, quantities, and terms first and list equivalent text, date, and unit formats separately.

For invoices with multiple items, import CSV or XLSX with these headings. Repeat the supplier and invoice number on each row. State the original document subtotal, tax, and total once per invoice or repeat the same values. Line subtotals include any separately stated line freight and exclude tax.

```csv
Invoice Number,Supplier,Invoice Date,Currency,Subtotal,Tax,Invoice Total,Line Number,Purchase Order,SKU,Quantity,Line Subtotal,Quote Reference,Line Freight
LAT-104,Lattice Components,2026-12-09,INR,2205,0,2205,1,PO-9747,COL-40,8,1630,LAT-Q1,30
LAT-104,Lattice Components,2026-12-09,INR,,,,2,PO-9747,RNG-18,5,575,LAT-Q2,0
```

In the linked example, select **LAT-104** in **Invoice verification** to see one item matched and one awaiting goods acceptance. Open **Supplier evidence** for Lattice Components to see its approved delivery dates and recorded acceptance. In **Scenario planning**, run an allocation and choose **Test supplier disruption** to price the remaining plan using the same quantity and deadline.

## Read commitments with a local model

Clarion can request structured commitment proposals from [Ollama](https://ollama.com/download/windows) running at `127.0.0.1:11434`. Provision [Qwen2.5 1.5B](https://ollama.com/library/qwen2.5:1.5b) once with `ollama pull qwen2.5:1.5b`, using the local model with cloud features disabled. The model is a separate download. Once provisioned, message extraction can run with internet access disconnected. The manual commitment form and all business checks work without the model.

Open **Commitments**, enter the message and its date, then review the proposals against the quoted evidence. Confirm dates and conditions before tracking a commitment. Clarion stores the source text you choose to save and links later evidence by supplier and order reference. Confirm fulfillment with a supporting record and note.

## Approve bills that lack some evidence

A bill that contradicts the saved records can only be held. When evidence is only missing, or needs a person's judgement (a rent bill, a part payment already made, an item without saved product details), **Approve with a reason** records the approval together with the checks that were open. A manager sign-off above the amount limit is never skipped. Rupee totals rounded to a whole rupee count as correct.

**Settings > Privacy and backup > Approval PINs** is optional. Once one person has a PIN, every approval needs a listed name and that person's PIN. PINs do not lock the computer or hide records.

## How bills are told apart

A bill is identified by supplier, number and financial year (April to March). `INV-12` and `inv 12` are the same number; `INV-1/2` is a different one. Supplier names in Hindi and other scripts are supported. The same amount under a similar number, such as `104` and `INV-104A`, is reported as a possible repeat.

`dist/bill-layout.js` reads boxed and table bills. It fills in amounts only when the taxable value, tax and total agree. Check the bill number after reading a photo: `/` can be read as `I`.

## Grow the business

Choose **Try a linked example** on the Overview to see these tools with sample data.

- **Money at stake** on the Overview totals what Clarion has caught in invoices, quotes and payments, and how much is protected once a finding is confirmed, an invoice is held, or its action is done. It also shows savings from split orders and GST credit at risk. **Owner report** opens from this panel: one printable page with next steps and a short summary to send on WhatsApp.
- **Ask Clarion** answers plain questions such as "Which deliveries are late?" or "Cheapest quote for KIT-31" from saved records, including some Hinglish. Other questions go to the local model when Ollama is running.
- **GST and ITC** has three tabs. **GST checks** validates supplier GSTINs, including the check digit, checks CGST, SGST and IGST against the place of supply and rates against the slabs in force on the invoice date, and matches invoices with a GSTR-2B JSON or CSV file. **E-invoice reader** reads the QR code on a GST e-invoice from a photo, PDF or pasted text and saves it. The QR signature is not verified offline, so every code is marked Not verified; credit notes, debit notes, unreadable dates and totals of zero or less are refused. GSTR-2B credit notes and amended invoices are counted in a warning but not matched. Credit that GSTR-2B marks as not available, reverse charge and tax under the wrong head count as credit at risk. **Tally export** writes purchase vouchers as Tally Prime XML (Alt+O, Import, Transactions) and a purchase register CSV. Cess and TCS go to their own ledgers. Only rupee bills are exported.
- **Supplier evidence** opens with a scorecard: delivery (35%), inspection (25%), billing (25%) and GST filing (15%), with a warning when one supplier takes most of the purchase spend.
- **Scenario planning** ends with price and margin watch: billed prices against quotes, quotes ranked for each item, and the margin on each order.
- **Supplier reminders** drafts messages in English or Hindi for billing gaps, rejected goods, short quotes, late deliveries and GST problems. Edit a draft, then open it in WhatsApp or email.

Your GSTIN, ledger names and the loaded GSTR-2B stay in this browser's local storage. `dist/samples/sample-e-invoice.png` is a sample e-invoice with fictional GSTINs for trying the reader.

## Build from source

Open PowerShell at the repository root on Windows. The build uses the Windows .NET Framework compiler and bundles the application and its vendor assets into one executable.

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

The app is saved as `Clarion-Automation-Offline.exe` at the top of the project folder, where the tests look for it. Pass `-Destination` to save it elsewhere. The repository includes a built copy, so rebuild, test and commit it again after changing the app.

- `Clarion.cs` contains the Windows launcher and local file server.
- `dist/` contains the browser UI, business rules, import logic, automation, and offline vendor assets with their license notices.
- `tests/` contains local rule checks and browser regression tests.

## Test

With Node.js 20 or later, run `npm test` for the local rules and folder scanner checks. On Windows, build the app first with `npm run build`. Then run `npm run test:app` to check the executable, its bundled files and its start-up behaviour. For the browser regressions, install the development dependency with `npm ci` and run `npm run test:browser`. The browser suite uses Chrome and checks the included executable. Set `RELAY_CHROME_PATH` if Chrome is installed outside the default location.

## Logins and roles

The first person to open Clarion can create the owner account or carry on without one. The owner adds managers and staff in **Settings > People and roles** and gives each a first password, which they replace when they sign in. Staff cannot approve bills. Only the owner can delete, archive, restore, back up and change people.

Once there is an account, saved records and business settings are encrypted (AES-256-GCM) with one random key. Each password, and the owner's recovery code, locks a copy of that key (PBKDF2-SHA-256, 600,000 rounds). Without one of them the records cannot be opened, so keep a backup. An unused window locks after 15 minutes; the owner can change this in **Settings > Account**.

Limits: everyone who signs in holds the same key, so roles are enforced by the app and not by the encryption. "Keep me signed in" keeps the key in that browser. While someone is signed in, the key is in that window's session storage. Emails are not checked, and a login does not work on another computer. Backup files and the automatic backup folder are readable unless saved with a password. `tests/security.cjs` tries to break in.
