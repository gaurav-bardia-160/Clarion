(() => {
  'use strict';
  const core = globalThis.RelayImpact;
  const actions = globalThis.RelayActions;
  const urgentPayments = new Set(['paid-excess', 'pending-excess', 'payment-currency']);
  const paymentPriority = { 'paid-excess': 0, 'payment-currency': 1, 'pending-excess': 2 };
  const finance = new Set([...urgentPayments, 'invoice-history-quantity','invoice-history-subtotal','payment-repeat','peer-price','price-history','freight-history', 'invoice-lines-incomplete', 'invoice-line-total', 'invoice-math', 'invoice-repeat',
    'invoice-value', 'quote-variance', 'excess-billed', 'cumulative-billed', 'unmatched-payment', 'receipt-billing-gap']);
  const sections = ['All', 'Finance', 'Orders and quality', 'Team', 'Intake'];
  const compare = (a, b) => a.rank - b.rank || (a.priority ?? 0) - (b.priority ?? 0) ||
    (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title) || a.key.localeCompare(b.key);

  // Group only on a unique register identity. Shared names or SKUs do not imply a common decision.
  function consolidate(rows, graph, records, tasks) {
    const cases = new Map(), findings = new Map();
    function anchor(issue) {
      const invoices = issue.ids.filter(id=>records.get(id)?.type==='invoice');
      if (invoices.length===1) return 'invoice:'+invoices[0];
      return 'evidence:'+JSON.stringify([...issue.ids].sort());
    }
    for (const issue of graph.issues) {
      if (issue.decision?.status==='Dismissed') continue;
      const key = anchor(issue);
      if (!findings.has(key)) findings.set(key,[]);
      findings.get(key).push({...issue,task:tasks.get(issue.id)});
    }
    for (const row of rows) {
      const key = row.issue ? anchor(row.issue) : row.key;
      if (!cases.has(key)) {
        const issues = findings.get(key) ?? [];
        const root = key.startsWith('invoice:') ? key.slice(8) : issues[0]?.ids[0];
        cases.set(key,{...row,root,issues,related:[],owners:[...new Set(issues.map(x=>x.task?.assignee).filter(Boolean))]});
      } else cases.get(key).related.push(row);
    }
    for (const item of cases.values()) {
      item.unassigned=item.issues.some(issue=>!issue.task?.assignee);
      item.unresolved=item.issues.some(issue=>issue.task?.status==='Done');
      item.urgent=item.rank<=1;
    }
    return [...cases.values()];
  }

  function build(file, { date = actions.today(), assessment } = {}) {
    const graph = assessment ?? core.assess(file.records, file.events, file.decisions, file.reviewHistory);
    const records = new Map(file.records.map(record => [record.id, record]));
    const active = actions.build(file, { date, assessment: graph });
    const known = new Set(active.map(item=>item.id));
    for (const issue of graph.issues) {
      if (!known.has(issue.id) && issue.decision && issue.decision.status!=='Dismissed')
        active.push({id:issue.id,issue});
    }
    const rows = new Map();
    const add = row => {
      const previous = rows.get(row.key);
      if (!previous || compare(row, previous) < 0) rows.set(row.key, row);
    };

    const tasks = new Map(active.map(row => [row.id, row.task]));
    for (const issue of graph.issues) {
      if (!urgentPayments.has(issue.kind) || issue.decision?.status === 'Dismissed') continue;
      const invoice = issue.ids.map(id => records.get(id)).find(record => record?.type === 'invoice');
      if (!invoice) continue;
      const task = tasks.get(issue.id);
      add({ key: `invoice:${invoice.id}`, group: 'Finance', rank: 0, priority: paymentPriority[issue.kind], status: 'Payment review',
        title: issue.title, context: [invoice.label, invoice.fields.supplier, task?.assignee].filter(Boolean).join(' · '),
        detail: issue.action, due: task?.due || date, exposure: issue.exposure, route: 'open-verification', id: invoice.id });
    }

    for (const item of active) {
      const { issue, task } = item;
      if (item.done && item.cleared || issue.decision?.status==='Dismissed') continue;
      if (item.cleared && !task?.assignee) continue;
      const invoice = issue.ids.map(id => records.get(id)).find(record => record?.type === 'invoice');
      if (invoice && urgentPayments.has(issue.kind) && !item.cleared && issue.decision?.status !== 'Dismissed') continue;
      const owners = [task?.assignee, task?.due && `Due ${task.due}`].filter(Boolean);
      const group = finance.has(issue.kind) ? 'Finance' : 'Orders and quality';
      const dueToday = task?.due === date;
      const status = item.done ? 'Task closed, evidence unresolved' : item.changed ? 'Evidence changed' : item.overdue ? 'Overdue' : item.cleared ? 'Source cleared' : dueToday ? 'Due today' : issue.certainty;
      add({ key: `action:${item.id}`, group, issue:item.cleared ? null : issue,
        rank: item.overdue || item.changed ? 1 : !item.cleared && issue.certainty === 'Documented' ? 2 : dueToday ? 3 : 4, status,
        title: issue.title, context: [invoice?.label, ...owners].filter(Boolean).join(' · '),
        detail: item.cleared ? 'The source finding cleared. Check whether the assigned follow-up can be closed.' : issue.action,
        due: task?.due || item.suggestedDue || '', exposure: item.cleared ? null : issue.exposure, route: 'open-action', id: item.id });
    }

    for (const { invoice, lines } of globalThis.RelayFirewall.missingReceipts(file, graph)) {
      const itemNames = [...new Set(lines.map(item => item.row.fields.sku))];
      const label = itemNames.slice(0, 3).join(', ');
      add({ key: `invoice:${invoice.id}`, group: 'Finance', rank: 2, status: 'Evidence needed', due: '',
        title: 'Invoice awaiting a goods receipt', context: [invoice.label, invoice.fields.supplier].filter(Boolean).join(' · '),
        detail: `Confirm acceptance for ${label}${itemNames.length > 3 ? ` and ${itemNames.length - 3} other item(s)` : ''} before approving.`,
        route: 'open-verification', id: invoice.id });
    }

    const reviews = new Map();
    for (const review of (file.invoiceReviews ?? []).slice().reverse()) {
      if (!reviews.has(review.id) && records.get(review.id)?.type === 'invoice') reviews.set(review.id, review);
      if (reviews.size === 30) break;
    }
    for (const review of reviews.values()) {
      const key = `invoice:${review.id}`;
      if (rows.has(key)) continue;
      const report = globalThis.RelayFirewall.evaluate(file, review.id, graph);
      if (report.approval || report.signature === review.signature) continue;
      const ready = report.state === 'Verified';
      const state = review.status === 'Approved' ? 'Approval needs review' : ready ? 'Available for approval' : 'Hold evidence changed';
      add({ key, group: 'Finance', rank: 1, status: state, due: '', title: report.invoice.label,
        context: report.invoice.fields.supplier || '', detail: ready ? 'Current checks passed. Review the latest evidence and record an approval decision.'
          : 'Review the updated evidence and any checks still blocking approval.',
        route: 'open-verification', id: review.id });
    }

    for (const supplier of globalThis.RelaySuppliers.build(file, { date, assessment: graph }).values()) {
      for (const delivery of supplier.deliveries) {
        if (delivery.status !== 'Past due · acceptance unrecorded' && delivery.status !== 'Due today') continue;
        const overdue = delivery.status.startsWith('Past due');
        add({ key: `delivery:${supplier.seller}:${delivery.order.id}`, group: 'Orders and quality', rank: overdue ? 2 : 3,
          status: overdue ? 'Past due · acceptance unrecorded' : 'Delivery due today', due: delivery.planned,
          title: `Check delivery for ${delivery.order.label}`, context: [supplier.name, delivery.order.fields.sku].filter(Boolean).join(' · '),
          detail: `The approved quote gives ${delivery.planned} as the delivery date. Verify the delivery or record the acceptance.`,
          route: 'open-supplier', id: supplier.seller, follow: delivery.quotation.id });
      }
    }

    for (const item of globalThis.ClareonWorkflow?.missing(file,date) ?? []) {
      if (!rows.has(item.key)) add(item);
    }
    const promises = globalThis.RelayCommitments.build(file, date);
    for (const item of promises) {
      if (!item.status.toLowerCase().includes('overdue') && item.status !== 'Evidence changed') continue;
      add({ key: `promise:${item.id}`, group: 'Team', rank: 1, status: item.status, due: item.due, title: item.summary, canWrite:Boolean(item.supplier),
        context: [item.supplier, item.orderId].filter(Boolean).join(' · '), detail: item.status === 'Evidence changed' ?
          'Compare the fulfillment note with the latest supporting record.' : 'Check the original promise and confirm the outcome with supporting records.',
        route: 'open-commitment', id: item.id });
    }
    const pending = (file.handovers ?? []).filter(brief => !brief.acknowledged);
    for (const item of pending) {
      add({ key: `handover:${item.id}`, group: 'Team', rank: 3, status: 'Awaiting receipt', due: '', title: item.title,
        context: item.recipient || 'No recipient assigned', detail: item.items.length ? `${item.items.length} linked follow-up(s).` : 'Read and acknowledge the shift notes.',
        route: 'open-brief', id: item.id });
    }
    const inbox = (file.automation?.inbox ?? []).filter(ticket => ticket.status === 'Open');
    if (inbox.length) add({ key: 'intake-review', group: 'Intake', rank: 3, status: 'Review required', due: '',
      title: `${inbox.length} file${inbox.length === 1 ? '' : 's'} awaiting import review`, detail: 'Confirm extracted fields before adding these records.',
      route: 'automation', id: '' });

    const ordered = [...rows.values()].sort(compare);
    return { rows:ordered, cases:consolidate(ordered,graph,records,tasks), sections };
  }

  globalThis.RelayAttention = Object.freeze({ build });
})();
