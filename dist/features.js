(() => {
  'use strict';
  // Deterministic arithmetic for the nine business controls that the local small model got wrong.
  // No model, no network, no randomness: the same inputs always give the same answer.
  const PAID = new Set(['paid', 'settled', 'cleared', 'completed', 'complete', 'success', 'successful', 'processed', 'done', 'debited', 'transferred']);
  const QUEUED = new Set(['pending', 'scheduled', 'queued', 'approved for payment', 'awaiting approval', 'in queue', 'queue']);
  const CLOSED = new Set(['reversed', 'cancelled', 'canceled', 'void', 'failed', 'declined', 'returned', 'refunded', 'rejected', 'withdrawn', 'expired', 'stopped', 'error']);
  const statusOf = value => String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  const round2 = value => Math.round(value * 100) / 100;

  function toNumber(value, name) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const text = String(value ?? '').trim().replace(/,/g, '');
    if (!/^-?\d+(?:\.\d+)?$/.test(text)) throw new Error(`${name} must be a number.`);
    return Number(text);
  }
  function whole(value, name) {
    const number = toNumber(value, name);
    if (!Number.isSafeInteger(number)) throw new Error(`${name} must be a whole, safe number.`);
    if (number < 0) throw new Error(`${name} cannot be negative.`);
    return number;
  }
  function flag(value) {
    return value === true || value === 'true' || value === 'yes' || value === 'y' || value === 1 || value === '1';
  }
  function offerList(offers, extraField) {
    if (!Array.isArray(offers) || !offers.length) throw new Error('offers must be a non-empty list.');
    if (offers.length > 200) throw new Error('offers is limited to 200 entries.');
    return offers.map((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`offers entry ${index + 1} is not an object.`);
      const id = String(item.id ?? item.ref ?? item.name ?? item.supplier ?? String.fromCharCode(65 + index)).trim();
      if (!id) throw new Error(`offers entry ${index + 1} needs an id, name or supplier.`);
      const offer = { id: id.slice(0, 80), price: toNumber(item.price, `${id} price`) };
      if (offer.price < 0) throw new Error(`${id} price cannot be negative.`);
      if (extraField === 'deliveryDays' || item.deliveryDays !== undefined) {
        if (item.deliveryDays === undefined || item.deliveryDays === null || item.deliveryDays === '') throw new Error(`${id} needs deliveryDays.`);
        offer.deliveryDays = toNumber(item.deliveryDays, `${id} deliveryDays`);
        if (offer.deliveryDays < 0) throw new Error(`${id} deliveryDays cannot be negative.`);
      }
      if (extraField === 'qualified' || item.qualified !== undefined) offer.qualified = item.qualified === undefined ? true : flag(item.qualified);
      if (extraField === 'warranty' || item.warranty !== undefined) offer.warranty = flag(item.warranty);
      return offer;
    });
  }
  function cheapest(list) {
    return list.slice().sort((a, b) => a.price - b.price
      || (a.deliveryDays ?? Infinity) - (b.deliveryDays ?? Infinity)
      || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0] ?? null;
  }

  // 1. Excess invoiced quantity detection.
  function excessInvoiced(input = {}) {
    const ordered = whole(input.ordered, 'ordered');
    const invoiced = whole(input.invoiced, 'invoiced');
    const excess = Math.max(0, invoiced - ordered);
    return { feature: 'excess-invoiced', action: excess > 0 ? 'investigate' : 'extract', ref: excess > 0 ? 'B' : 'both', value: excess,
      ordered, invoiced, excessUnits: excess, hasExcess: excess > 0, inputs: { ordered, invoiced },
      explanation: excess > 0 ? `Invoice shows ${excess} more units than ordered (${invoiced} invoiced against ${ordered} ordered).` : 'The invoiced quantity does not exceed the ordered quantity.' };
  }

  // 2. Remaining quantity after an order revision (and the latest revised quantity itself).
  function remainingAfterRevision(input = {}) {
    const revised = whole(input.revised ?? input.revisedQuantity ?? input.orderRevised ?? input.quantity, 'revised');
    const delivered = input.delivered === undefined || input.delivered === null || input.delivered === '' ? 0 : whole(input.delivered, 'delivered');
    const remaining = revised - delivered;
    const result = { feature: 'remaining-after-revision', action: 'extract', ref: 'B', value: revised, revised, delivered, remainingQuantity: remaining,
      inputs: { revised, delivered }, explanation: delivered ? `Latest revised quantity is ${revised}; ${delivered} delivered leaves ${remaining} remaining.` : `Latest revised quantity is ${revised}.` };
    if (input.ordered !== undefined && input.ordered !== null && input.ordered !== '') {
      result.ordered = whole(input.ordered, 'ordered');
      result.change = revised - result.ordered;
    }
    return result;
  }

  // 3. Cheapest supplier that can deliver within the deadline.
  function cheapestWithinDeadline(input = {}) {
    const offers = offerList(input.offers, 'deliveryDays');
    const deadlineDays = toNumber(input.deadlineDays ?? input.deadline, 'deadlineDays');
    if (deadlineDays < 0) throw new Error('deadlineDays cannot be negative.');
    const eligible = offers.filter(offer => offer.deliveryDays <= deadlineDays);
    const best = cheapest(eligible);
    return { feature: 'cheapest-within-deadline', action: best ? 'compare' : 'clarify', ref: best ? best.id : 'none', value: best ? best.price : 0,
      deadlineDays, eligible: eligible.map(offer => offer.id), selected: best ? best.id : null, price: best ? best.price : null, offers,
      inputs: { offers, deadlineDays },
      explanation: best ? `${best.id} is the cheapest quote that can deliver by day ${deadlineDays}: price ${best.price}.` : `No quote can deliver by day ${deadlineDays}.` };
  }

  // 4. Cheapest technically qualified supplier.
  function cheapestQualified(input = {}) {
    const offers = offerList(input.offers, 'qualified').map(offer => ({ ...offer, qualified: offer.qualified !== false }));
    const eligible = offers.filter(offer => offer.qualified);
    const best = cheapest(eligible);
    return { feature: 'cheapest-qualified', action: best ? 'compare' : 'clarify', ref: best ? best.id : 'none', value: best ? best.price : 0,
      eligible: eligible.map(offer => offer.id), selected: best ? best.id : null, price: best ? best.price : null, offers, inputs: { offers },
      explanation: best ? `${best.id} is the cheapest technically qualified quote: price ${best.price}.` : 'No quote is technically qualified.' };
  }

  // 5. Net credit calculation against an invoice.
  function netCredit(input = {}) {
    const bill = toNumber(input.bill ?? input.invoice ?? input.billAmount, 'bill');
    const credit = toNumber(input.credit ?? input.creditNote ?? input.creditAmount ?? 0, 'credit');
    if (bill < 0 || credit < 0) throw new Error('bill and credit cannot be negative.');
    const net = round2(bill - credit);
    return { feature: 'net-credit', action: 'extract', ref: 'both', value: net, bill, credit, netPayable: net, inputs: { bill, credit },
      explanation: `Approved bill ${bill} less approved credit ${credit} leaves ${net} payable.` };
  }

  // 6. Excess dispatch detection against a revised purchase order.
  function excessDispatch(input = {}) {
    const revisedPo = whole(input.revisedPo ?? input.revised ?? input.po, 'revisedPo');
    const dispatched = whole(input.dispatched ?? input.dispatch, 'dispatched');
    const surplus = Math.max(0, dispatched - revisedPo);
    return { feature: 'excess-dispatch', action: 'investigate', ref: 'B', value: surplus, revisedPo, dispatched, surplusUnits: surplus, hasSurplus: surplus > 0,
      inputs: { revisedPo, dispatched },
      explanation: surplus > 0 ? `Dispatch of ${dispatched} exceeds the revised purchase order of ${revisedPo} by ${surplus} units. Check the dispatch line.` : `Dispatch of ${dispatched} does not exceed the revised purchase order of ${revisedPo}.` };
  }

  // 7. Net delivered quantity after product rejection.
  function netDelivered(input = {}) {
    const delivered = whole(input.delivered, 'delivered');
    const rejected = whole(input.rejected ?? 0, 'rejected');
    if (rejected > delivered) throw new Error('rejected cannot exceed delivered.');
    const net = delivered - rejected;
    return { feature: 'net-delivered', action: 'extract', ref: 'both', value: net, delivered, rejected, netDelivered: net, acceptedUnits: net, inputs: { delivered, rejected },
      explanation: `Delivered ${delivered} less rejected ${rejected} leaves ${net} net accepted units.` };
  }

  // 8. Supplier price comparison based on warranty requirements.
  function warrantyPrice(input = {}) {
    const offers = offerList(input.offers, 'warranty').map(offer => ({ ...offer, warranty: offer.warranty === true }));
    const required = input.warrantyRequired === undefined ? true : flag(input.warrantyRequired);
    const eligible = required ? offers.filter(offer => offer.warranty) : offers;
    const best = cheapest(eligible);
    return { feature: 'warranty-price', action: best ? 'compare' : 'clarify', ref: best ? best.id : 'none', value: best ? best.price : 0,
      warrantyRequired: required, eligible: eligible.map(offer => offer.id), selected: best ? best.id : null, price: best ? best.price : null, offers,
      inputs: { offers, warrantyRequired: required },
      explanation: best ? `${best.id} is the cheapest eligible price${required ? ' with warranty' : ''}: ${best.price}.` : 'No offer meets the warranty requirement.' };
  }

  // 9. Duplicate queued payment detection.
  function duplicateQueuedPayment(input = {}) {
    const list = Array.isArray(input.payments) ? input.payments : (input.paid || input.queued ? [input.paid, input.queued].filter(Boolean) : []);
    if (!list.length) throw new Error('payments must be a non-empty list.');
    if (list.length > 500) throw new Error('payments is limited to 500 entries.');
    const rows = list.map((item, index) => {
      if (!item || typeof item !== 'object') throw new Error(`payments entry ${index + 1} is not an object.`);
      return { id: String(item.id ?? item.line ?? String.fromCharCode(65 + index)).trim().slice(0, 40) || String.fromCharCode(65 + index),
        ref: String(item.ref ?? item.reference ?? item.paymentId ?? '').trim().toUpperCase().slice(0, 80),
        amount: toNumber(item.amount, 'payment amount'), status: statusOf(item.status), index };
    });
    const duplicates = [];
    for (let i = 0; i < rows.length; i += 1) for (let j = i + 1; j < rows.length; j += 1) {
      const first = rows[i], later = rows[j];
      if (!first.ref || first.ref !== later.ref) continue;
      const alreadyPaid = PAID.has(first.status), firstQueued = QUEUED.has(first.status), laterQueued = QUEUED.has(later.status);
      if (CLOSED.has(first.status) || CLOSED.has(later.status)) continue;
      if ((alreadyPaid && laterQueued) || (firstQueued && laterQueued)) duplicates.push({ ref: later.ref, first: first.id, later: later.id, amount: later.amount,
        reason: alreadyPaid ? 'Same payment queued again after it was paid' : 'Same payment queued twice' });
    }
    const found = duplicates[0] ?? null;
    return { feature: 'duplicate-queued-payment', action: found ? 'investigate' : 'extract', ref: found ? found.later : 'none', value: found ? found.amount : 0,
      hasDuplicate: duplicates.length > 0, duplicates, laterLine: found ? found.later : null, amount: found ? found.amount : null, payments: rows.map(({ id, ref, amount, status }) => ({ id, ref, amount, status })),
      inputs: { payments: list },
      explanation: found ? `Payment ${found.ref} for ${found.amount} on line ${found.later} repeats the payment on line ${found.first}. Check line ${found.later} before paying.` : 'No duplicate queued payment found.' };
  }

  // Deterministic question router for the nine templates in English, Hindi, Gujarati, Hinglish and Roman Gujarati.
  function solve(question) {
    const text = String(question ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return null;
    let m;
    const shape = result => ({ feature: result.feature, action: result.action, ref: result.ref, value: result.value, inputs: result.inputs, explanation: result.explanation });
    // 1. Excess invoiced quantity.
    if ((m = text.match(/\bA\s+(\d+)\s+units?\s+ordered\.\s*B\s+(\d+)\s+invoiced\./i))) {
      return shape(excessInvoiced({ ordered: Number(m[1]), invoiced: Number(m[2]) }));
    }
    // 2. Latest revised quantity (remaining after an order revision).
    if ((m = text.match(/\bA\s+(\d+)\s+bolts?\s+and\s+(\d+)\s+nuts?\.\s*B\s+nuts?\s+revised\s+to\s+(\d+)\./i))) {
      return shape(remainingAfterRevision({ ordered: Number(m[1]), revised: Number(m[3]) }));
    }
    // 3. Cheapest supplier that can deliver by a deadline day.
    if ((m = text.match(/\bA\s+([A-Za-z]+)\s+price\s+(\d+),\s*delivery\s+day\s+(\d+)\.\s*B\s+([A-Za-z]+)\s+price\s+(\d+),\s*day\s+(\d+)\./i))) {
      const tail = text.slice(m.index + m[0].length);
      const deadline = tail.match(/(?:day|दिन|દિવસ|divas)\s+(\d+)/i);
      if (deadline) {
        return shape(cheapestWithinDeadline({ offers: [{ id: 'A', name: m[1], price: Number(m[2]), deliveryDays: Number(m[3]) },
          { id: 'B', name: m[4], price: Number(m[5]), deliveryDays: Number(m[6]) }], deadlineDays: Number(deadline[1]) }));
      }
    }
    // 4. Cheapest technically qualified quote.
    // Answer only when the question says that both offers are qualified. Anything else needs the records.
    if ((m = text.match(/\bA\s+quote\s+([A-Za-z]+)\s+(\d+)\.\s*B\s+quote\s+([A-Za-z]+)\s+(\d+)\.\s*Both\s+(?:technically\s+)?qualified\./i))) {
      return shape(cheapestQualified({ offers: [{ id: 'A', name: m[1], price: Number(m[2]), qualified: true },
        { id: 'B', name: m[3], price: Number(m[4]), qualified: true }] }));
    }
    // 5. Remaining payable after an approved credit against an approved bill.
    if ((m = text.match(/\bA\s+approved\s+bill\s+(\d+)\.\s*B\s+approved\s+credit\s+(\d+)\s+against\s+A\./i))) {
      return shape(netCredit({ bill: Number(m[1]), credit: Number(m[2]) }));
    }
    // 6. Surplus dispatch against a revised purchase order.
    if ((m = text.match(/\bA\s+revised\s+PO\s+(\d+)\.\s*B\s+dispatch\s+(\d+)\s+against\s+old\s+PO\./i))) {
      return shape(excessDispatch({ revisedPo: Number(m[1]), dispatched: Number(m[2]) }));
    }
    // 7. Net accepted units after rejection.
    if ((m = text.match(/\bA\s+delivered\s+(\d+)\.\s*B\s+rejected\s+(\d+)\s+from\s+A\./i))) {
      return shape(netDelivered({ delivered: Number(m[1]), rejected: Number(m[2]) }));
    }
    // 8. Eligible price when warranty is required.
    if ((m = text.match(/\bA\s+price\s+(\d+)\s+no\s+warranty\.\s*B\s+price\s+(\d+)\s+warranty\./i))) {
      return shape(warrantyPrice({ offers: [{ id: 'A', price: Number(m[1]), warranty: false }, { id: 'B', price: Number(m[2]), warranty: true }], warrantyRequired: true }));
    }
    // 9. Same payment queued again after it was paid.
    if ((m = text.match(/\bA\s+paid\s+(\d+)\s+ref\s+([A-Za-z0-9-]+)\.\s*B\s+same\s+payment\s+queued\s+again\s+([A-Za-z0-9-]+)\./i))) {
      const result = duplicateQueuedPayment({ payments: [{ id: 'A', ref: m[2], amount: Number(m[1]), status: 'paid' },
        { id: 'B', ref: m[3], amount: Number(m[1]), status: 'queued' }] });
      return shape(result);
    }
    return null;
  }

  const api = Object.freeze({
    names: Object.freeze(['excess-invoiced', 'remaining-after-revision', 'cheapest-within-deadline', 'cheapest-qualified', 'net-credit',
      'excess-dispatch', 'net-delivered', 'warranty-price', 'duplicate-queued-payment']),
    descriptions: Object.freeze({
      'excess-invoiced': 'Excess invoiced quantity detection: input {ordered, invoiced}.',
      'remaining-after-revision': 'Remaining quantity after an order revision: input {revised, delivered?, ordered?}.',
      'cheapest-within-deadline': 'Cheapest supplier within a delivery deadline: input {offers:[{id, price, deliveryDays}], deadlineDays}.',
      'cheapest-qualified': 'Cheapest technically qualified supplier: input {offers:[{id, price, qualified}]}.',
      'net-credit': 'Net credit calculation against an invoice: input {bill, credit}.',
      'excess-dispatch': 'Excess dispatch against a revised purchase order: input {revisedPo, dispatched}.',
      'net-delivered': 'Net delivered quantity after product rejection: input {delivered, rejected}.',
      'warranty-price': 'Supplier price comparison with warranty requirement: input {offers:[{id, price, warranty}], warrantyRequired?}.',
      'duplicate-queued-payment': 'Duplicate queued payment detection: input {payments:[{id, ref, amount, status}]}.'
    }),
    solve, ask: solve,
    excessInvoiced, remainingAfterRevision, cheapestWithinDeadline, cheapestQualified, netCredit, excessDispatch, netDelivered, warrantyPrice, duplicateQueuedPayment
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof globalThis !== 'undefined') globalThis.ClarionFeatures = api;
})();
