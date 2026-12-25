(() => {
  'use strict';
  // Exports purchase invoices as Tally Prime vouchers (XML import) and as a plain purchase register.
  const core = globalThis.RelayImpact;
  const gst = globalThis.ClarionGst;
  const DEFAULT_LEDGERS = Object.freeze({ company: '', purchase: 'Purchase Accounts', cgst: 'Input CGST', sgst: 'Input SGST', igst: 'Input IGST', cess: 'Input Cess', tcs: 'TCS on Purchases', roundOff: 'Round Off' });
  const xml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const rupees = cents => (cents / 100).toFixed(2);
  const { isoDate } = core;
  const tallyDate = value => String(value ?? '').replace(/-/g, '');

  // Splits an invoice into ledger amounts. Returns { lines, problems } where lines sum to zero (Tally convention:
  // the supplier is credited with a positive amount, purchases and input tax are debited with negative amounts).
  function voucherLines(invoice, ledgers = DEFAULT_LEDGERS, profile = {}) {
    const f = invoice.fields;
    const problems = [];
    const total = core.amount(f.total);
    const cess = core.amount(f.cess) ?? 0, tcs = core.amount(f.tcs) ?? 0;
    if (core.currencyOf(f) !== 'INR') problems.push(`This invoice is in ${core.currencyOf(f) || 'an unclear currency'}. Clarion exports rupee vouchers only, so enter it in Tally with the exchange rate.`);
    const check = gst.invoiceChecks(invoice, profile);
    const parts = check.parts;
    let taxable = core.amount(f.subtotal);
    if (total === null) problems.push('The invoice total is missing.');
    else if (total <= 0) problems.push(total ? 'Credit notes and negative totals cannot be exported as purchases. Enter them in Tally.' : 'The invoice total is zero, so there is nothing to post.');
    if (parts.oneSided) problems.push(`Only ${parts.oneSided} is recorded. Add the other half of the tax first.`);
    // A wrong GSTIN in Tally would put the credit on the wrong account, so it is corrected here first.
    for (const item of gst.approvalChecks(invoice, profile).block) if (item.name !== 'Tax type') problems.push(`${item.detail} ${item.action}`);
    if (!f.supplier) problems.push('The supplier name is missing.');
    if (!isoDate(f.date)) problems.push('The invoice date is missing or cannot be read.');
    if (taxable === null && !parts.split && core.amount(f.tax) === null) problems.push('Add the taxable value and GST first. An e-invoice QR code only carries the total.');
    let cgst = parts.cgst ?? 0, sgst = parts.sgst ?? 0, igst = parts.igst ?? 0;
    if (!parts.split && parts.tax) {
      if (check.supply === 'intra') { cgst = Math.floor(parts.tax / 2); sgst = parts.tax - cgst; }
      else if (check.supply === 'inter') igst = parts.tax;
      else problems.push('Add the GST split or your GSTIN in GST settings so the tax can go to CGST and SGST or to IGST.');
    }
    if (taxable === null && total !== null) taxable = total - cgst - sgst - igst - cess - tcs;
    if (problems.length) return { lines: [], problems, check };
    const debit = taxable + cgst + sgst + igst + cess + tcs;
    const roundOff = total - debit;
    if (Math.abs(roundOff) > 100) return { lines: [], problems: [`Taxable value, GST${cess || tcs ? ', cess and TCS' : ''} add up to ${core.money(debit, 'INR')}, not the total of ${core.money(total, 'INR')}. Correct the invoice first. If the bill has cess or TCS, enter it in its own field.`], check };
    const lines = [{ ledger: f.supplier, amount: total, party: true }];
    lines.push({ ledger: ledgers.purchase || DEFAULT_LEDGERS.purchase, amount: -taxable });
    if (cgst) lines.push({ ledger: ledgers.cgst || DEFAULT_LEDGERS.cgst, amount: -cgst });
    if (sgst) lines.push({ ledger: ledgers.sgst || DEFAULT_LEDGERS.sgst, amount: -sgst });
    if (igst) lines.push({ ledger: ledgers.igst || DEFAULT_LEDGERS.igst, amount: -igst });
    if (cess) lines.push({ ledger: ledgers.cess || DEFAULT_LEDGERS.cess, amount: -cess });
    if (tcs) lines.push({ ledger: ledgers.tcs || DEFAULT_LEDGERS.tcs, amount: -tcs });
    if (roundOff) lines.push({ ledger: ledgers.roundOff || DEFAULT_LEDGERS.roundOff, amount: -roundOff });
    return { lines, problems, check };
  }

  function voucher(invoice, ledgers, profile) {
    const f = invoice.fields;
    const { lines, problems, check } = voucherLines(invoice, ledgers, profile);
    if (problems.length) return { xml: '', problems };
    const entry = line => `      <ALLLEDGERENTRIES.LIST>
       <LEDGERNAME>${xml(line.ledger)}</LEDGERNAME>
       <ISDEEMEDPOSITIVE>${line.amount < 0 ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>${line.party ? '\n       <ISPARTYLEDGER>Yes</ISPARTYLEDGER>' : ''}
       <AMOUNT>${rupees(line.amount)}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>`;
    const narration = [`Supplier invoice ${f.invoiceId}`, f.orderId && `order ${f.orderId}`, f.irn && `IRN ${f.irn}`].filter(Boolean).join(', ');
    return { problems: [], xml: `    <TALLYMESSAGE xmlns:UDF="TallyUDF">
     <VOUCHER VCHTYPE="Purchase" ACTION="Create" OBJVIEW="Accounting Voucher View">
      <DATE>${tallyDate(isoDate(f.date))}</DATE>
      <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
      <VOUCHERNUMBER>${xml(f.invoiceId)}</VOUCHERNUMBER>
      <REFERENCE>${xml(f.invoiceId)}</REFERENCE>
      <REFERENCEDATE>${tallyDate(isoDate(f.date))}</REFERENCEDATE>
      <PARTYLEDGERNAME>${xml(f.supplier)}</PARTYLEDGERNAME>${check.supplier.valid ? `\n      <PARTYGSTIN>${check.supplier.value}</PARTYGSTIN>` : ''}
      <NARRATION>${xml(narration)}</NARRATION>
      <ISINVOICE>No</ISINVOICE>
${lines.map(entry).join('\n')}
     </VOUCHER>
    </TALLYMESSAGE>` };
  }

  function exportXml(invoices, ledgers = DEFAULT_LEDGERS, profile = {}) {
    const results = invoices.map(invoice => ({ invoice, ...voucher(invoice, ledgers, profile) }));
    const ready = results.filter(item => !item.problems.length);
    const company = String(ledgers.company ?? '').trim();
    const text = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
 <HEADER>
  <TALLYREQUEST>Import Data</TALLYREQUEST>
 </HEADER>
 <BODY>
  <IMPORTDATA>
   <REQUESTDESC>
    <REPORTNAME>Vouchers</REPORTNAME>${company ? `
    <STATICVARIABLES>
     <SVCURRENTCOMPANY>${xml(company)}</SVCURRENTCOMPANY>
    </STATICVARIABLES>` : ''}
   </REQUESTDESC>
   <REQUESTDATA>
${ready.map(item => item.xml).join('\n')}
   </REQUESTDATA>
  </IMPORTDATA>
 </BODY>
</ENVELOPE>
`;
    return { text, exported: ready.map(item => item.invoice), skipped: results.filter(item => item.problems.length).map(item => ({ invoice: item.invoice, problems: item.problems })) };
  }

  // A purchase register that any accounting tool or accountant can open.
  function register(invoices, profile = {}, statusOf = () => '') {
    const heading = ['Invoice date', 'Invoice number', 'Supplier', 'Supplier GSTIN', 'Place of supply', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Cess', 'TCS', 'Currency', 'Invoice total', 'HSN', 'IRN', 'Review status'];
    const rows = invoices.map(invoice => {
      const f = invoice.fields;
      const check = gst.invoiceChecks(invoice, profile);
      let { cgst, sgst, igst } = check.parts;
      if (!check.parts.split && check.parts.tax) {
        if (check.supply === 'intra') { cgst = Math.floor(check.parts.tax / 2); sgst = check.parts.tax - cgst; }
        else if (check.supply === 'inter') igst = check.parts.tax;
      }
      const value = cents => cents === null || cents === undefined ? '' : Number(rupees(cents));
      const place = gst.stateOf(f.placeOfSupply) || check.buyer.state;
      return [isoDate(f.date) || (f.date ?? ''), f.invoiceId ?? '', f.supplier ?? '', check.supplier.value, place ? `${place} ${gst.STATES[Number(place)] ?? ''}`.trim() : '',
        value(core.amount(f.subtotal)), value(cgst ?? 0), value(sgst ?? 0), value(igst ?? 0), value(core.amount(f.cess) ?? 0), value(core.amount(f.tcs) ?? 0), core.currencyOf(f) ?? f.currency ?? '', value(core.amount(f.total)), f.hsn ?? '', f.irn ?? '', statusOf(invoice)];
    });
    return [heading, ...rows];
  }

  globalThis.ClarionTally = Object.freeze({ DEFAULT_LEDGERS, voucherLines, voucher, exportXml, register });
})();
