(() => {
  'use strict';
  // Pages that help an owner grow the business: Ask Clarion, supplier scorecard, price and margin watch, supplier reminders,
  // GST and ITC, e-invoice reader, Tally export and the owner report. Settings stay in this browser.
  const core = globalThis.RelayImpact;
  const gst = globalThis.ClarionGst;
  const insights = globalThis.ClarionInsights;
  const einvoice = globalThis.ClarionEInvoice;
  const tally = globalThis.ClarionTally;
  const ask = globalThis.ClarionAsk;
  const fmt = insights.fmt, day = insights.day;
  const STORE = 'clarion-growth-v1';
  const EXAMPLE_PROFILE = Object.freeze({ gstin: '27AAECS4821F1ZH', businessName: 'Example Trading Co.' });
  // Owner report has no menu entry; it opens from the Overview. Scorecard and price watch live inside Supplier evidence and Scenario planning.
  const VIEWS = Object.freeze({ ask: 'Ask Clarion', reminders: 'Supplier reminders', gst: 'GST and ITC', report: 'Owner report' });
  const GST_TABS = [['checks', 'GST checks'], ['einvoice', 'E-invoice reader'], ['tally', 'Tally export']];

  // Encrypted with the records once there is an account.
  const kept = globalThis.ClarionAccount?.settings ?? { get: name => globalThis.localStorage?.getItem(name), set: (name, value) => globalThis.localStorage.setItem(name, value) };
  function readStore() {
    try {
      const value = JSON.parse(kept.get(STORE) ?? '{}');
      return value && typeof value === 'object' ? value : {};
    } catch { return {}; }
  }
  const stored = readStore();
  const saved = {
    profile: { gstin: '', businessName: '', ...(stored.profile ?? {}) },
    ledgers: { ...tally.DEFAULT_LEDGERS, ...(stored.ledgers ?? {}) },
    language: stored.language === 'hi' ? 'hi' : 'en',
    b2b: Array.isArray(stored.b2b?.rows) ? stored.b2b : null
  };
  function persist() {
    try { kept.set(STORE, JSON.stringify(saved)); return true; } catch { return false; }
  }

  // Used by backup and restore. GSTR-2B rows are left out: download them from the portal again.
  const settings = () => ({ profile: saved.profile, ledgers: saved.ledgers, language: saved.language });
  function restoreSettings(value) {
    saved.profile = { gstin: gst.normalizeGstin(value.profile.gstin), businessName: value.profile.businessName };
    saved.ledgers = Object.fromEntries(Object.keys(tally.DEFAULT_LEDGERS).map(key => [key, value.ledgers[key] || tally.DEFAULT_LEDGERS[key]]));
    saved.language = value.language;
    return persist();
  }

  const view = { mode: null, answer: null, asking: false, question: '', inspection: null, einvoiceError: '', einvoiceBusy: false, b2bError: '',
    open: '', supplier: '', sampleB2b: null, notice: '', tallyNotice: '', gstTab: 'checks' };
  const reconcileCache = new WeakMap();
  const today = () => globalThis.RelayActions?.today?.() ?? new Date().toISOString().slice(0, 10);

  function sync(ctx) {
    if (view.mode === ctx.state.mode) return;
    view.mode = ctx.state.mode;
    Object.assign(view, { answer: null, asking: false, question: '', inspection: null, einvoiceError: '', b2bError: '', open: '', supplier: '', notice: '', tallyNotice: '' });
  }
  const example = ctx => ctx.state.mode === 'example';
  // Until a business name is saved here, the one given with the account is used.
  const profileOf = ctx => example(ctx) ? EXAMPLE_PROFILE : { ...saved.profile, businessName: saved.profile.businessName || globalThis.ClarionAccount?.business?.() || '' };
  const ledgersOf = ctx => example(ctx) ? { ...tally.DEFAULT_LEDGERS, company: EXAMPLE_PROFILE.businessName } : saved.ledgers;
  const b2bOf = ctx => example(ctx) ? (view.sampleB2b ??= { ...gst.parse2b(JSON.stringify(gst.sample2b(today()))), name: 'Example GSTR-2B' }) : saved.b2b;

  function reconciled(ctx, file) {
    const b2b = b2bOf(ctx);
    if (!b2b?.rows?.length) return null;
    const profile = profileOf(ctx);
    const cached = reconcileCache.get(file);
    if (cached && cached.rows === b2b.rows && cached.gstin === profile.gstin) return cached.result;
    const result = gst.reconcile(file.records, b2b.rows, profile);
    reconcileCache.set(file, { rows: b2b.rows, gstin: profile.gstin, result });
    return result;
  }

  // ------------------------------------------------------------------ Shared pieces
  const table = (esc, head, rows, className = '') => `<div class="table-wrap ${className}" tabindex="0"><table><thead><tr>${head.map(cell => `<th scope="col">${esc(cell)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const go = (ui, label, target, primary = false) => ui.button(ui.esc(label), 'g-go', `data-view="${ui.esc(target)}"`, primary);
  const empty = (ui, title, text, link = ['Import business data', 'intake']) => `<div class="business-empty"><h3>${ui.esc(title)}</h3><p>${ui.esc(text)}</p>
    <div class="empty-actions">${go(ui, link[0], link[1])}</div></div>`;
  const pct = value => value === null || value === undefined ? '<span class="cell-none">No data</span>' : `${Math.round(value)}%`;
  const num = (esc, text) => `<span class="num">${esc(text)}</span>`;
  const cell = (esc, text) => /^[+−-]?₹|^\d+(\.\d+)?%$/.test(String(text)) ? num(esc, text) : esc(text);
  const signed = (value, currency) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${fmt(Math.abs(value), currency)}`;

  function moneyCells(ui, m) {
    const { esc } = ui;
    const savingText = m.savings[0] ? `Split ${m.savings[0].order.label} between ${m.savings[0].best.allocations.length} suppliers` : 'No cheaper split found yet';
    const gstText = m.gst ? (m.itcUnclaimed ? `${fmt(m.itcUnclaimed)} more to claim from GSTR-2B` : 'Matched against GSTR-2B') : 'Load GSTR-2B to check';
    const cells = [
      ['Caught', fmt(m.caught, m.currency), m.possible ? `Plus ${fmt(m.possible, m.currency)} possible` : 'Across invoices, quotes and payments', ''],
      ['Protected', fmt(m.protected, m.currency), 'Confirmed, held or resolved', m.protected ? 'is-good' : ''],
      ['Savings found', fmt(m.savingsTotal, m.currency), savingText, ''],
      ['GST credit at risk', m.gst ? fmt(m.itcAtRisk) : 'Not checked', gstText, m.itcAtRisk ? 'is-warn' : '']
    ];
    return `<div class="money-strip">${cells.map(([label, value, note, tone]) => `<div class="money-cell ${tone}"><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(note)}</small></div>`).join('')}</div>`;
  }

  function overview(file, ctx) {
    sync(ctx);
    const { esc } = ctx.ui;
    if (!file) return '';
    const hasRecords = file.records.length > 0;
    const m = hasRecords ? insights.money(file, { gst: reconciled(ctx, file) }) : null;
    return `<section class="panel growth-panel" aria-labelledby="growth-title"><div class="panel-heading"><h2 id="growth-title">Money at stake</h2>
      <div class="page-actions"><a class="button button-outline button-small" href="#report">Owner report</a></div></div>
      ${m ? moneyCells(ctx.ui, m) : '<p class="growth-empty">Import invoices, quotes and receipts to see the money Clarion catches and protects.</p>'}
      <form class="ask-inline" data-business-form="g-ask" role="search" aria-label="Ask Clarion"><label class="sr-only" for="ask-overview">Ask Clarion</label>
        <input id="ask-overview" name="question" maxlength="300" autocomplete="off" placeholder="Ask about money, deliveries, suppliers or GST">
        <button class="button button-dark button-small" type="submit">Ask</button></form>
      ${view.answer && !view.asking ? `<p class="ask-teaser">${esc(view.answer.title)} ${go(ctx.ui, 'See answer', 'ask')}</p>` : ''}</section>`;
  }

  // ------------------------------------------------------------------ Ask Clarion
  function draftCards(ui, drafts, language, prefix) {
    const { esc, badge, button } = ui;
    return drafts.map((draft, index) => {
      const id = `${prefix}-${index}`;
      const text = language === 'hi' ? draft.hi : draft.en;
      return `<article class="draft"><div class="draft-head"><div><h3>${esc(draft.supplier)}</h3><p>${esc(draft.title)}${draft.refs.length ? `, ${esc(draft.refs.join(', '))}` : ''}</p></div>
        ${draft.amount ? badge(fmt(draft.amount.cents, draft.amount.currency), 'amber') : ''}</div>
        <div class="business-form"><label class="sr-only" for="${id}">Message to ${esc(draft.supplier)}</label>
        <textarea id="${id}" class="draft-text" rows="5" lang="${language}" maxlength="2000">${esc(text)}</textarea></div>
        <div class="draft-actions">${button('Copy', 'g-copy', `data-target="${id}"`)}${button('Open WhatsApp', 'g-whatsapp', `data-target="${id}"`, true)}${button('Email', 'g-email', `data-target="${id}" data-subject="${esc(draft.subject)}"`)}</div></article>`;
    }).join('');
  }

  function answerCard(ui, answer) {
    const { esc } = ui;
    if (!answer) return '';
    return `<section class="panel business-panel answer-card" aria-labelledby="answer-title"><div class="business-body">
      <p class="answer-question">${esc(answer.question)}</p><h2 id="answer-title">${esc(answer.title)}</h2>${answer.text ? `<p class="answer-text">${esc(answer.text)}</p>` : ''}
      ${answer.rows?.length ? table(esc, answer.head, answer.rows.map(row => row.map(value => cell(esc, value)))) : ''}
      ${answer.drafts?.length ? `<div class="draft-list compact">${draftCards(ui, answer.drafts, saved.language, 'answer-draft')}</div>` : ''}
      ${answer.note ? `<p class="muted-copy">${esc(answer.note)}</p>` : ''}
      ${answer.suggestions ? `<div class="chips">${answer.suggestions.map(question => `<button type="button" class="chip" data-business="g-ask-suggest" data-question="${esc(question)}">${esc(question)}</button>`).join('')}</div>` : ''}
      ${answer.links?.length ? `<div class="answer-links">${answer.links.map(([label, target], index) => answer.intent === 'reminder' && target === 'reminders'
        ? ui.button(esc(label), 'g-reminders-for', `data-supplier="${esc(answer.supplier ?? '')}"`, index === 0) : go(ui, label, target, index === 0)).join('')}</div>` : ''}
    </div></section>`;
  }

  function askPage(file, ctx) {
    const { ui } = ctx, { esc } = ui;
    return `${ui.headline('Ask Clarion', 'Ask about money, deliveries, suppliers, prices, margins, GST or approvals. Answers are worked out from your saved records.')}
      <section class="panel business-panel"><div class="business-body"><form class="ask-form business-form" data-business-form="g-ask"><label for="ask-question">Your question</label>
        <div class="ask-row"><input id="ask-question" name="question" value="${esc(view.question)}" maxlength="300" autocomplete="off" placeholder="Which deliveries are late?">
        <button class="button button-dark" type="submit">Ask</button></div></form>
        <div class="chips" aria-label="Example questions">${ask.SUGGESTIONS.map(question => `<button type="button" class="chip" data-business="g-ask-suggest" data-question="${esc(question)}">${esc(question)}</button>`).join('')}</div>
        <p class="muted-copy">Works offline. Questions outside these topics go to the local model when Ollama is running on this computer.</p></div></section>
      ${view.asking ? ui.info('Checking the local model…') : ''}${file.records.length ? answerCard(ui, view.answer) : empty(ui, 'No records yet', 'Answers come from your invoices, quotes, receipts and orders. Import some, or try the linked example.')}`;
  }

  async function runAsk(question, ctx) {
    const file = ctx.data();
    view.question = String(question ?? '').trim().slice(0, 300);
    if (!view.question) return;
    const context = { gst: reconciled(ctx, file), profile: profileOf(ctx) };
    view.answer = ask.answer(view.question, file, context);
    if (view.answer?.intent === 'unknown') {
      view.asking = true;
      ctx.navigate('ask');
      const local = await ask.local(view.question, file, context);
      view.asking = false;
      if (local) view.answer = local;
    }
    ctx.navigate('ask');
    ctx.announce(view.answer?.title ?? '');
    setTimeout(() => document.getElementById('answer-title')?.scrollIntoView({ block: 'nearest' }), 40);
  }

  // ------------------------------------------------------------------ Supplier scorecard
  function scorecardSection(file, ctx) {
    const { ui } = ctx, { esc, badge, button } = ui;
    const card = insights.scorecard(file, { gst: reconciled(ctx, file) });
    if (!card.rows.length) return '';
    const tone = { Reliable: 'green', Watch: 'amber', 'Review terms': 'amber', New: 'muted' };
    const rows = card.rows.map(row => {
      const open = view.open === row.key;
      const bar = row.score === null ? '<span class="score-none">Not scored</span>' : `<span class="score"><strong>${row.score}</strong><span class="score-bar" aria-hidden="true"><i style="width:${row.score}%"></i></span></span>`;
      return `<tr class="${open ? 'is-open' : ''}"><th scope="row">${esc(row.name)}</th><td>${bar}</td><td>${badge(row.grade, tone[row.grade])}</td><td>${pct(row.parts.delivery)}</td><td>${pct(row.parts.quality)}</td>
        <td>${pct(row.parts.billing)}</td><td>${pct(row.parts.compliance)}</td><td>${row.spend ? `${esc(fmt(row.spend))}<small class="cell-note">${Math.round(row.share * 100)}% of spend</small>` : '<span class="cell-none">None</span>'}</td>
        <td>${button(open ? 'Hide' : 'Details', 'g-score', `data-supplier="${esc(row.key)}" aria-expanded="${open}"`)}</td></tr>
        ${open ? `<tr class="score-detail"><td colspan="9"><p><strong>${esc(row.advice)}</strong></p>${row.reasons.length ? `<ul class="plain-list">${row.reasons.map(reason => `<li>${esc(reason)}</li>`).join('')}</ul>` : '<p class="muted-copy">No delivery, quality, billing or GST problems recorded.</p>'}
          <div class="draft-actions">${button('Show full evidence', 'open-supplier', `data-supplier="${esc(row.key)}"`)}${button('Draft messages', 'g-reminders-for', `data-supplier="${esc(row.key)}"`)}</div></td></tr>` : ''}`;
    }).join('');
    return `${card.concentration ? ui.info(`${card.concentration.name} takes ${Math.round(card.concentration.share * 100)}% of purchase spend. A second approved supplier for its items would lower the risk.`, 'warn') : ''}
      <section class="panel business-panel" id="supplier-scorecard"><div class="panel-heading"><h2>Supplier scorecard</h2><p class="heading-note">Weights: delivery 35%, quality 25%, billing 25%, GST 15%</p></div>
      <div class="business-body"><div class="table-wrap score-table" tabindex="0"><table><thead><tr><th scope="col">Supplier</th><th scope="col">Score</th><th scope="col">Grade</th><th scope="col">On time</th><th scope="col">Accepted</th>
      <th scope="col">Clean bills</th><th scope="col">GST</th><th scope="col">Spend</th><th scope="col"><span class="sr-only">Details</span></th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="muted-copy">Reliable scores 85 or more, Watch 70 to 84, and Review terms below 70. Parts with no records are left out of the score.</p></div></section>`;
  }

  // ------------------------------------------------------------------ Price and margin watch
  function pricesSection(file, ctx) {
    const { ui } = ctx, { esc, badge } = ui;
    const data = insights.prices(file);
    if (!data.billed.length && !data.spreads.length) return '';
    const plans = insights.savings(file);
    const billedRows = data.billed.filter(row => row.quoted !== null).map(row => [esc(row.invoice.label), esc(row.sku), esc(row.supplier ?? ''), num(esc, fmt(row.quoted, row.currency)), num(esc, fmt(row.subtotal, row.currency)),
      `${num(esc, signed(row.diff, row.currency))} ${row.diff > 0 ? badge(`+${row.pct.toFixed(1)}%`, 'amber') : badge(row.diff < 0 ? `−${Math.abs(row.pct).toFixed(1)}%` : 'Matches', 'green')}`]);
    const spread = data.spreads.map(item => {
      const max = Math.max(...item.quotes.map(row => row.unit));
      const plan = plans.find(entry => core.ref(entry.order.fields.sku) === core.ref(item.sku));
      return `<div class="price-item"><div class="price-item-head"><h3>${esc(item.sku)}</h3><p>${item.quotes.length > 1 ? `${Math.round(item.spread)}% between lowest and highest quote` : 'One quote recorded'}</p></div>
        <ul class="price-bars">${item.quotes.map(row => `<li class="${row === item.low && item.quotes.length > 1 ? 'is-low' : ''}"><span class="price-supplier">${esc(row.supplier)}${row === item.low && item.quotes.length > 1 ? ` ${badge('Lowest', 'green')}` : ''}${row.blocked ? ` ${badge('Spec mismatch', 'amber')}` : ''}</span>
          <span class="price-bar" aria-hidden="true"><i style="width:${max ? Math.max(4, row.unit / max * 100) : 0}%"></i></span><span class="price-value">${esc(fmt(row.unit, row.currency))}${row.fees ? `<small> + ${esc(fmt(row.fees, row.currency))} fees</small>` : ''}</span></li>`).join('')}</ul>
        ${plan ? `<p class="price-plan">For ${esc(plan.order.label)}, buying ${esc(plan.best.allocations.map((row, index) => `${row.units}${index ? '' : ' units'} from ${row.quote.fields.supplier}`).join(' and '))} costs ${esc(fmt(plan.best.cost.cents, plan.currency))}. That saves ${esc(fmt(plan.cents, plan.currency))} against ordering all from ${esc(plan.single.allocations[0].quote.fields.supplier)}.</p>` : ''}</div>`;
    }).join('');
    const marginRows = data.margins.map(row => [esc(`${row.order.label} ${row.order.fields.sku}`), esc(row.order.fields.customer ?? ''), num(esc, fmt(row.sell, row.currency)), num(esc, fmt(row.cost, row.currency)),
      `${num(esc, fmt(row.margin, row.currency))} ${row.pct < 0 ? badge('Loss', 'amber') : row.pct < 20 ? badge(`${Math.round(row.pct)}%`, 'amber') : badge(`${Math.round(row.pct)}%`, 'muted')}`, `<small>${esc(row.basis)}</small>`]);
    return `<h2 class="section-title" id="price-watch">Price and margin watch</h2><section class="panel business-panel"><div class="panel-heading"><h2>Billed against the quote</h2></div><div class="business-body">
      ${billedRows.length ? table(esc, ['Invoice', 'Item', 'Supplier', 'Quoted', 'Billed', 'Difference'], billedRows) : '<p class="muted-copy">No invoice line refers to a saved quote yet.</p>'}
      <p class="muted-copy">Quoted cost includes the quote's stated fees. Billed amounts are before tax.</p></div></section>
      <section class="panel business-panel"><div class="panel-heading"><h2>Quotes by item</h2></div><div class="business-body price-grid">${spread}</div></section>
      <section class="panel business-panel"><div class="panel-heading"><h2>Order margins</h2></div><div class="business-body">
      ${marginRows.length ? table(esc, ['Order', 'Customer', 'Sales value', 'Cost', 'Margin', 'Cost basis'], marginRows) : '<p class="muted-copy">Add a selling price to orders to see margins.</p>'}
      <p class="muted-copy">Lowest margin first. Cost uses billed prices where an invoice exists, otherwise the cheapest quote that covers the order.</p></div></section>`;
  }

  // ------------------------------------------------------------------ Supplier reminders
  function languageChoice() {
    const language = saved.language;
    return `<div class="business-field"><span class="field-label" id="language-label">Language</span><div class="filters" role="group" aria-labelledby="language-label">
        ${[['en', 'English'], ['hi', 'हिंदी']].map(([code, label]) => `<button type="button" class="filter ${language === code ? 'active' : ''}" data-business="g-lang" data-lang="${code}" aria-pressed="${language === code}" lang="${code}">${label}</button>`).join('')}</div></div>`;
  }

  function remindersPage(file, ctx) {
    const { ui } = ctx, { esc, option } = ui;
    const profile = profileOf(ctx);
    const head = ui.headline('Supplier reminders', 'Messages written from your records for anything a supplier needs to fix. Edit the text, then send it on WhatsApp or by email.');
    const drafts = insights.followUps(file, { gst: reconciled(ctx, file), buyerGstin: profile.gstin, sender: profile.businessName });
    if (!drafts.length) return head + empty(ui, 'No reminders needed', 'Drafts appear when a delivery, invoice, quote or GST filing needs a supplier to act.', ['Supplier evidence', 'suppliers']);
    const suppliers = [...new Map(drafts.map(draft => [core.supplierKey(draft.supplier), draft.supplier])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
    const shown = drafts.filter(draft => !view.supplier || core.supplierKey(draft.supplier) === view.supplier);
    const language = saved.language;
    return `${head}<section class="panel business-panel"><div class="business-body reminder-controls">
      <div class="business-form business-field"><label for="g-reminder-supplier">Supplier</label><select id="g-reminder-supplier">${option('', `All suppliers (${drafts.length})`, !view.supplier)}
        ${suppliers.map(([key, name]) => option(key, `${name} (${drafts.filter(draft => core.supplierKey(draft.supplier) === key).length})`, view.supplier === key)).join('')}</select></div>
      ${languageChoice()}
      <p class="muted-copy reminder-sign">${profile.businessName ? `Signed as ${esc(profile.businessName)}${/[.!?]$/.test(profile.businessName) ? '' : '.'}` : 'Add your business name in GST and ITC to sign messages.'}</p></div></section>
      <div class="draft-list">${draftCards(ui, shown, language, 'draft')}</div>`;
  }

  // ------------------------------------------------------------------ GST and ITC
  function gstPage(file, ctx) {
    const { ui } = ctx, { esc } = ui;
    const tab = GST_TABS.some(([id]) => id === view.gstTab) ? view.gstTab : 'checks';
    const head = ui.headline('GST and ITC', 'Check GST on purchase invoices, match GSTR-2B, read e-invoice QR codes and send vouchers to Tally.');
    const tabs = `<div class="filters gst-tabs" role="tablist" aria-label="GST tools">${GST_TABS.map(([id, label]) => `<button type="button" role="tab" class="filter ${tab === id ? 'active' : ''}" aria-selected="${tab === id}" data-business="g-gst-tab" data-tab="${id}">${esc(label)}</button>`).join('')}</div>`;
    const body = { checks: gstChecks, einvoice: einvoiceTab, tally: tallyTab }[tab](file, ctx);
    return `${head}${tabs}${body}`;
  }

  // The same form is on the GST page and in Settings, so there is one place where the details are kept.
  function registration(ctx, profile = profileOf(ctx)) {
    const { esc } = ctx.ui;
    const own = gst.validateGstin(profile.gstin);
    return example(ctx)
      ? `<p class="muted-copy">The example business is ${esc(EXAMPLE_PROFILE.businessName)}, GSTIN ${esc(EXAMPLE_PROFILE.gstin)} (Maharashtra).</p>`
      : `<form class="business-form gst-settings" data-business-form="g-profile"><label for="g-gstin">Your GSTIN<input id="g-gstin" name="gstin" value="${esc(profile.gstin)}" maxlength="20" autocomplete="off" spellcheck="false" placeholder="27ABCDE1234F1Z5"></label>
         <label for="g-business">Business name<input id="g-business" name="businessName" value="${esc(profile.businessName)}" maxlength="80" placeholder="Used to sign supplier messages"></label>
         <button class="button button-dark button-small" type="submit">Save</button></form>
         ${profile.gstin ? `<p class="muted-copy">${own.valid ? `Valid GSTIN, registered in ${esc(own.stateName)}.` : esc(own.reason)}</p>` : ''}`;
  }

  function gstChecks(file, ctx) {
    const { ui } = ctx, { esc, badge, button } = ui;
    const profile = profileOf(ctx);
    const settings = registration(ctx, profile);
    const result = reconciled(ctx, file);
    const b2b = b2bOf(ctx);
    const invoices = file.records.filter(record => record.type === 'invoice');
    const statusBadge = { matched: badge('Matched', 'green'), mismatch: badge('Differs', 'amber'), missing: badge('Missing in 2B', 'amber') };
    const summary = result ? `<div class="stats business-stats" aria-label="GSTR-2B match totals">${[[fmt(result.summary.itcSafe), 'Credit matched'], [fmt(result.summary.itcAtRisk), 'Credit at risk'],
      [fmt(result.summary.itcUnbooked), 'In GSTR-2B, not booked'], [`${result.summary.matched} of ${result.summary.invoices}`, 'Invoices matched']].map(([value, label]) => `<div class="stat"><div><strong>${esc(value)}</strong><span>${esc(label)}</span></div></div>`).join('')}</div>` : '';
    const loader = example(ctx) ? `<p class="muted-copy">Example GSTR-2B for ${esc(b2b.period ? `${b2b.period.slice(0, 2)}/${b2b.period.slice(2)}` : 'this month')} is loaded.</p>`
      : `<div class="gst-loader"><label class="button button-outline button-small file-button" for="g-2b-file">Choose GSTR-2B file<input id="g-2b-file" type="file" accept=".json,.csv,.txt,application/json,text/csv" class="sr-only"></label>
        ${b2b ? button('Remove GSTR-2B', 'g-2b-clear') : ''}<details class="paste-details"><summary>Paste rows instead</summary><form class="business-form" data-business-form="g-2b-paste">
        <label for="g-2b-text">CSV with a header row: GSTIN of supplier, Trade/Legal name, Invoice number, Invoice date, Invoice value, Taxable value, Integrated Tax, Central Tax, State/UT Tax</label>
        <textarea id="g-2b-text" name="text" rows="5" maxlength="400000" spellcheck="false"></textarea><button class="button button-dark button-small" type="submit">Match rows</button></form></details></div>
        <p class="muted-copy">Download GSTR-2B from the GST portal (Returns, GSTR-2B, Download as JSON). The file stays on this computer.${b2b ? ` Loaded: ${esc(b2b.name ?? 'GSTR-2B')}, ${b2b.rows.length} invoices.` : ''}</p>`;
    const matchRows = result ? result.results.map(item => [esc(item.record.label), esc(item.record.fields.supplier ?? ''), num(esc, fmt(item.booksTax)), item.row ? num(esc, fmt(item.portalTax)) : 'Not filed',
      statusBadge[item.status], item.diffs.length ? esc(item.diffs.join(' ')) : item.status === 'missing' ? 'Ask the supplier to file it in GSTR-1.' : '']) : [];
    const extraRows = result ? result.extra.map(item => [esc(item.row.invoiceNo), esc(item.row.tradeName || ''), `<span class="mono">${esc(item.row.gstin)}</span>`, esc(day(item.row.date)), `${num(esc, fmt(item.portalTax))}${item.row.itcAvailable === false ? ' Not available' : item.row.reverseCharge ? ' Reverse charge' : ''}`]) : [];
    const checks = invoices.map(record => {
      const check = gst.invoiceChecks(record, profile);
      const warnings = check.checks.filter(item => item.state === 'warn');
      return `<details class="gst-check"${warnings.length ? ' open' : ''}><summary><span>${esc(record.label)} <small>${esc(record.fields.supplier ?? '')}</small></span>${warnings.length ? badge(`${warnings.length} to fix`, 'amber') : badge('No problems', 'green')}</summary>
        <ul>${check.checks.map(item => `<li class="check-${item.state}"><strong>${esc(item.name)}</strong> ${esc(item.detail)}</li>`).join('')}</ul></details>`;
    }).join('');
    return `${view.b2bError ? ui.info(view.b2bError, 'warn') : ''}${view.notice ? ui.info(view.notice) : ''}
      <section class="panel business-panel"><div class="panel-heading"><h2>Your registration</h2></div><div class="business-body">${settings}</div></section>
      <section class="panel business-panel"><div class="panel-heading"><h2>GSTR-2B match</h2>${result ? go(ui, 'Draft supplier reminders', 'reminders') : ''}</div><div class="business-body">${loader}${summary}
        ${(b2b?.notes ?? []).map(note => ui.info(note, 'warn')).join('')}
        ${matchRows.length ? table(esc, ['Invoice', 'Supplier', 'GST in books', 'GST in 2B', 'Status', 'What to do'], matchRows) : ''}
        ${extraRows.length ? `<h3 class="record-subheading">In GSTR-2B but not in your books</h3><p class="muted-copy">Credit you can claim once the invoice is recorded.</p>${table(esc, ['Invoice', 'Supplier', 'GSTIN', 'Date', 'GST'], extraRows)}` : ''}</div></section>
      <section class="panel business-panel"><div class="panel-heading"><h2>Invoice checks</h2></div><div class="business-body">
        ${invoices.length ? checks : '<p class="muted-copy">No purchase invoices saved yet.</p>'}
        <p class="muted-copy">Rates are checked against the GST slabs in force on the invoice date: 0, 5, 18 and 40% from 22 September 2025, and 0, 5, 12, 18 and 28% before it.</p></div></section>`;
  }

  // ------------------------------------------------------------------ E-invoice reader
  function einvoiceTab(file, ctx) {
    const { ui } = ctx, { esc, badge, button } = ui;
    const head = '<p class="tab-intro">Read the QR code on a GST e-invoice to see the seller, buyer, value and IRN, then add it to your records. Clarion cannot tell a real code from a forged one, so check the IRN on the GST portal.</p>';
    const r = view.inspection;
    const input = `<section class="panel business-panel"><div class="business-body einvoice-inputs">
      <label class="drop-zone" for="g-einvoice-file"><strong>Choose a photo or PDF of the e-invoice</strong><span>The QR code is read on this computer. PNG, JPG, WebP or PDF up to 15 MB.</span>
        <input id="g-einvoice-file" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" class="sr-only"></label>
      <div class="einvoice-side">${button('Read the sample e-invoice', 'g-einvoice-sample')}<a class="business-link" href="./samples/sample-e-invoice.png" target="_blank" rel="noopener">View the sample</a>
      <details class="paste-details"><summary>Paste the QR text instead</summary><form class="business-form" data-business-form="g-einvoice-text"><label for="g-qr-text">QR text</label>
        <textarea id="g-qr-text" name="qr" rows="4" maxlength="6000" spellcheck="false"></textarea><button class="button button-dark button-small" type="submit">Read QR text</button></form></details></div></div></section>`;
    if (view.einvoiceBusy) return `${head}${input}${ui.info('Reading the QR code…')}`;
    if (!r) return `${head}${view.einvoiceError ? ui.info(view.einvoiceError, 'warn') : ''}${input}`;
    const f = r.fields;
    const rows = [['Seller GSTIN', `<span class="mono">${esc(f.supplierGstin || 'Not given')}</span>${r.seller.valid ? ` ${badge(r.seller.stateName, 'muted')}` : ''}`], ['Buyer GSTIN', `<span class="mono">${esc(f.buyerGstin || 'Not given')}</span>`],
      ['Document', esc(`${r.docType} ${f.invoiceId}`)], ['Invoice date', esc(day(f.date))], ['Invoice value', esc(f.total ? fmt(core.amount(f.total)) : 'Not given')], ['Items', esc(r.items ?? 'Not given')],
      ['Main HSN code', esc(f.hsn || 'Not given')], ['IRN', `<span class="mono irn">${esc(f.irn || 'Not given')}</span>`],
      ['IRN date', esc(r.irnDate ? r.irnDate.replace(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}).*$/, (all, date, time) => `${day(date)}, ${time}`) : 'Not given')]];
    const match = r.comparison;
    const action = r.blockers.length ? `${ui.info('This cannot be saved as an invoice. See the reasons above.', 'warn')}` : match
      ? (match.differences.length ? `${ui.info(`Saved invoice ${match.record.label} differs from the e-invoice.`, 'warn')}<ul class="plain-list">${match.differences.map(text => `<li>${esc(text)}</li>`).join('')}</ul>` : `<p class="match-line">${badge('Matches your records', 'green')} Invoice ${esc(match.record.label)} has the same value${match.record.fields.supplierGstin ? ' and GSTIN' : ''}.</p>`)
        + (match.record.fields.irn === f.irn ? '' : `<form class="business-form einvoice-save" data-business-form="g-einvoice-save"><input type="hidden" name="mode" value="merge"><button class="button button-dark button-small" type="submit">Add IRN and GSTIN to ${esc(match.record.label)}</button></form>`)
      : `<form class="business-form einvoice-save" data-business-form="g-einvoice-save"><input type="hidden" name="mode" value="new"><p class="muted-copy">${esc(f.invoiceId)} is not in your records yet.</p>
          <label for="g-einvoice-supplier">Supplier name<input id="g-einvoice-supplier" name="supplier" value="${esc(r.supplier)}" maxlength="150" required></label>
          <div class="einvoice-amounts"><label for="g-einvoice-subtotal">Taxable value<input id="g-einvoice-subtotal" name="subtotal" inputmode="decimal" maxlength="20" placeholder="Optional"></label>
          <label for="g-einvoice-tax">GST amount<input id="g-einvoice-tax" name="tax" inputmode="decimal" maxlength="20" placeholder="Optional"></label></div>
          <p class="muted-copy">The QR code carries the total only. Add the taxable value and GST from the printed invoice to check rates and export to Tally.</p>
          <button class="button button-dark button-small" type="submit">Save as a new invoice</button></form>`;
    return `${head}${view.einvoiceError ? ui.info(view.einvoiceError, 'warn') : ''}${view.notice ? ui.info(view.notice) : ''}${input}
      <section class="panel business-panel" aria-labelledby="einvoice-title"><div class="panel-heading"><h2 id="einvoice-title">${esc(f.invoiceId || 'E-invoice')}${r.supplier ? ` from ${esc(r.supplier)}` : ''} ${badge('Not verified', 'amber')}</h2>${button('Close e-invoice', 'g-einvoice-clear')}</div>
      <div class="business-body einvoice-result"><dl class="field-list">${rows.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${value}</dd></div>`).join('')}</dl>
        <div><ul class="check-list">${r.checks.map(item => `<li class="check-${item.state}">${esc(item.text)}</li>`).join('')}</ul>${action}</div></div></section>`;
  }

  async function readEInvoice(source, ctx) {
    view.einvoiceBusy = true; view.einvoiceError = ''; view.inspection = null; view.notice = '';
    ctx.refresh();
    try {
      const text = typeof source === 'string' ? source : await einvoice.readFile(source);
      view.inspection = einvoice.inspect(einvoice.decode(text), ctx.data().records, profileOf(ctx));
      ctx.announce(`E-invoice ${view.inspection.fields.invoiceId} read.`);
    } catch (error) {
      view.einvoiceError = error.message;
      ctx.announce(error.message);
    } finally {
      view.einvoiceBusy = false;
      ctx.refresh();
    }
  }

  // ------------------------------------------------------------------ Tally export
  function reviewStatus(file, invoice) {
    let report = null;
    try { report = globalThis.RelayFirewall.evaluate(file, invoice.id); } catch { /* Shown as needing review. */ }
    if (report?.approval) return 'Approved';
    const latest = (file.invoiceReviews ?? []).filter(item => item.id === invoice.id).at(-1);
    return latest?.status === 'Held' ? 'Held' : 'Needs review';
  }

  function tallyTab(file, ctx) {
    const { ui } = ctx, { esc, badge } = ui;
    const head = '<p class="tab-intro">Send purchase invoices to Tally Prime as vouchers, or download a purchase register for your accountant.</p>';
    const ledgers = ledgersOf(ctx), profile = profileOf(ctx);
    const invoices = file.records.filter(record => record.type === 'invoice');
    const fields = [['company', 'Company in Tally'], ['purchase', 'Purchase ledger'], ['cgst', 'Input CGST ledger'], ['sgst', 'Input SGST ledger'], ['igst', 'Input IGST ledger'], ['cess', 'Input cess ledger'], ['tcs', 'TCS ledger'], ['roundOff', 'Round off ledger']];
    const settings = `<form class="business-form ledger-form" data-business-form="g-ledgers">${fields.map(([key, label]) => `<label for="g-ledger-${key}">${esc(label)}<input id="g-ledger-${key}" name="${key}" value="${esc(ledgers[key] ?? '')}" maxlength="120" ${example(ctx) ? 'disabled' : ''}></label>`).join('')}
      ${example(ctx) ? '' : '<button class="button button-dark button-small" type="submit">Save ledger names</button>'}</form>`;
    if (!invoices.length) return `${head}<section class="panel business-panel"><div class="panel-heading"><h2>Ledger names</h2></div><div class="business-body">${settings}</div></section>${empty(ui, 'No purchase invoices yet', 'Import invoices to export them to Tally.')}`;
    const tone = { Approved: 'green', Held: 'amber', 'Needs review': 'muted' };
    const rows = invoices.map(invoice => {
      const status = reviewStatus(file, invoice);
      const { lines, problems } = tally.voucherLines(invoice, ledgers, profile);
      const ready = !problems.length;
      const tax = lines.filter(line => !line.party && line.ledger !== (ledgers.purchase || 'Purchase Accounts') && line.ledger !== (ledgers.roundOff || 'Round Off') && line.ledger !== (ledgers.tcs || tally.DEFAULT_LEDGERS.tcs)).reduce((total, line) => total - line.amount, 0);
      return `<tr><td><input type="checkbox" name="invoice" value="${esc(invoice.id)}" id="tally-${esc(invoice.id)}" ${ready && status === 'Approved' ? 'checked' : ''} ${ready ? '' : 'disabled'} aria-label="Export ${esc(invoice.label)}"></td>
        <th scope="row"><label for="tally-${esc(invoice.id)}">${esc(invoice.label)}</label></th><td>${esc(invoice.fields.supplier ?? '')}</td><td>${esc(day(invoice.fields.date))}</td>
        <td>${ready ? num(esc, fmt(-lines.find(line => line.ledger === (ledgers.purchase || 'Purchase Accounts')).amount)) : 'Not set'}</td><td>${ready ? num(esc, fmt(tax)) : 'Not set'}</td><td>${invoice.fields.total ? num(esc, core.money(core.amount(invoice.fields.total), core.currencyOf(invoice.fields))) : 'Not set'}</td>
        <td>${badge(status, tone[status])}</td><td>${ready ? `<small>${esc(lines.filter(line => !line.party).map(line => line.ledger).join(', '))}</small>` : `<small class="problem">${esc(problems.join(' '))}</small>`}</td></tr>`;
    }).join('');
    return `${head}${view.tallyNotice ? ui.info(view.tallyNotice) : ''}
      <section class="panel business-panel"><div class="panel-heading"><h2>Invoices to export</h2></div><div class="business-body">
      <form data-business-form="g-tally" class="tally-form"><div class="table-wrap" tabindex="0"><table><thead><tr><th scope="col"><span class="sr-only">Include</span></th><th scope="col">Invoice</th><th scope="col">Supplier</th><th scope="col">Date</th>
        <th scope="col">Taxable</th><th scope="col">GST</th><th scope="col">Total</th><th scope="col">Review</th><th scope="col">Debited to</th></tr></thead><tbody>${rows}</tbody></table></div>
        <div class="draft-actions"><button class="button button-dark button-small" type="submit" name="format" value="xml">Download Tally XML</button><button class="button button-outline button-small" type="submit" name="format" value="csv">Download purchase register (CSV)</button></div>
        <p class="muted-copy">Only invoices approved in Invoice verification start selected. Tick any other invoice yourself if you want to export it before approval.</p></form></div></section>
      <div class="business-columns"><section class="panel business-panel"><div class="panel-heading"><h2>Ledger names</h2></div><div class="business-body">${settings}</div></section>
      <section class="panel business-panel"><div class="panel-heading"><h2>Import into Tally Prime</h2></div><div class="business-body"><ol class="plain-list steps">
        <li>Create the supplier, purchase and input GST ledgers in Tally if they do not exist. Names must match exactly.</li>
        <li>Open the company and press Alt+O (Import), then choose Transactions.</li>
        <li>Enter the path of the downloaded XML file, keep the backup option on, and import.</li>
        <li>Tally lists any voucher it could not create. Fix the ledger name and import that file again.</li></ol></div></section></div>`;
  }

  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = name;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ------------------------------------------------------------------ Owner report
  function nextSteps(file, ctx, m, card, result) {
    const steps = [];
    const top = m.open.filter(entry => entry.certainty !== 'Possible')[0];
    if (top) steps.push(`${top.issue.title} on ${[...new Set(top.records.map(record => record.label))].slice(0, 3).join(', ')} (${fmt(top.cents, top.currency)}). ${top.issue.action}`);
    const plan = m.savings[0];
    if (plan) steps.push(`Split ${plan.order.label} between ${plan.best.allocations.map(row => `${row.quote.fields.supplier} (${row.units})`).join(' and ')} to save ${fmt(plan.cents, plan.currency)}.`);
    const missing = result?.results.filter(item => item.status === 'missing' && item.booksTax > 0).sort((a, b) => b.booksTax - a.booksTax)[0];
    if (missing) steps.push(`Ask ${missing.record.fields.supplier} to file ${missing.record.label} in GSTR-1. ${fmt(missing.booksTax)} of input tax credit depends on it.`);
    const claimable = (result?.extra ?? []).filter(item => item.row.itcAvailable !== false && !item.row.reverseCharge);
    if (claimable.length) steps.push(`Record ${claimable.map(item => item.row.invoiceNo).join(', ')} from GSTR-2B to claim ${fmt(claimable.reduce((total, item) => total + item.portalTax, 0))} of credit.`);
    const late = [...globalThis.RelaySuppliers.build(file).values()].flatMap(profile => (profile.deliveries ?? []).filter(item => /^past due/i.test(item.status)).map(item => ({ profile, item })))[0];
    if (late) steps.push(`Chase ${late.profile.name} for ${late.item.order.fields.orderId} ${late.item.order.fields.sku}, promised for ${day(late.item.planned)}.`);
    if (card.concentration) steps.push(`Find a second supplier for ${card.concentration.name}'s items. It takes ${Math.round(card.concentration.share * 100)}% of purchase spend.`);
    return steps.slice(0, 5);
  }

  function reportText(file, ctx) {
    const result = reconciled(ctx, file);
    const m = insights.money(file, { gst: result });
    const card = insights.scorecard(file, { gst: result });
    const steps = nextSteps(file, ctx, m, card, result);
    const name = profileOf(ctx).businessName;
    return [`Owner report${name ? `, ${name}` : ''}, ${day(today())}`, '', `At risk: ${fmt(m.atRisk, m.currency)}`, `Protected: ${fmt(m.protected, m.currency)}`, `Savings found: ${fmt(m.savingsTotal, m.currency)}`,
      ...(result ? [`GST credit at risk: ${fmt(m.itcAtRisk)}`] : []), '', 'Next steps', ...steps.map((step, index) => `${index + 1}. ${step}`)].join('\n');
  }

  function reportPage(file, ctx) {
    const { ui } = ctx, { esc, badge, button } = ui;
    if (!file.records.length) return ui.headline('Owner report', 'A one-page summary of money, suppliers, GST and prices.') + empty(ui, 'Nothing to report yet', 'Import invoices, quotes and receipts, or try the linked example.');
    const result = reconciled(ctx, file);
    const m = insights.money(file, { gst: result });
    const card = insights.scorecard(file, { gst: result });
    const prices = insights.prices(file);
    const steps = nextSteps(file, ctx, m, card, result);
    const name = profileOf(ctx).businessName;
    const decisions = m.open.slice(0, 5).map(entry => [esc(entry.issue.title), esc(entry.issue.supplier || 'Internal'), num(esc, fmt(entry.cents, entry.currency)), esc(entry.issue.action)]);
    const suppliers = card.rows.filter(row => row.score !== null).map(row => [esc(row.name), `<span class="num">${row.score}</span> ${badge(row.grade, row.grade === 'Reliable' ? 'green' : 'amber')}`, esc(row.reasons[0] ?? 'No problems recorded'), num(esc, fmt(row.spend))]);
    const over = prices.billed.filter(row => row.diff > 0).slice(0, 3).map(row => [esc(row.invoice.label), esc(row.sku), num(esc, signed(row.diff, row.currency)), num(esc, `+${row.pct.toFixed(1)}%`)]);
    const thin = prices.margins.slice(0, 3).map(row => [esc(`${row.order.label} ${row.order.fields.sku}`), esc(row.order.fields.customer ?? ''), num(esc, `${Math.round(row.pct)}%`), num(esc, fmt(row.margin, row.currency))]);
    return `<div class="report">${ui.headline('Owner report', `${name ? `${esc(name)}, ` : ''}prepared ${esc(day(today()))}`)}
      <div class="report-actions">${button('Print or save as PDF', 'g-print', '', true)}${button('Send summary on WhatsApp', 'g-report-whatsapp')}</div>
      <section class="report-section"><h2>Money</h2>${moneyCells(ui, m)}</section>
      <section class="report-section"><h2>Next steps</h2>${steps.length ? `<ol class="report-steps">${steps.map(step => `<li>${esc(step)}</li>`).join('')}</ol>` : '<p class="muted-copy">Nothing needs action.</p>'}</section>
      <section class="report-section"><h2>Decisions waiting</h2>${decisions.length ? table(esc, ['Finding', 'Supplier', 'Amount', 'Recommended action'], decisions) : '<p class="muted-copy">No open findings with an amount.</p>'}</section>
      <div class="report-columns"><section class="report-section"><h2>Suppliers</h2>${suppliers.length ? table(esc, ['Supplier', 'Score', 'Main point', 'Spend'], suppliers) : '<p class="muted-copy">No supplier has enough history for a score.</p>'}</section>
      <section class="report-section"><h2>GST</h2>${result ? `<p>${esc(`${result.summary.matched} of ${result.summary.invoices} invoices match GSTR-2B. ${fmt(result.summary.itcAtRisk)} of credit is at risk and ${fmt(result.summary.itcUnbooked)} is in GSTR-2B but not in the books.`)}</p>` : '<p class="muted-copy">Load GSTR-2B in GST and ITC to include input tax credit.</p>'}</section></div>
      <div class="report-columns"><section class="report-section"><h2>Billed above quote</h2>${over.length ? table(esc, ['Invoice', 'Item', 'Over by', 'Change'], over) : '<p class="muted-copy">No invoice is above its quote.</p>'}</section>
      <section class="report-section"><h2>Lowest margins</h2>${thin.length ? table(esc, ['Order', 'Customer', 'Margin', 'Amount'], thin) : '<p class="muted-copy">Add selling prices to orders to see margins.</p>'}</section></div>
      <p class="report-foot">Prepared by Clarion from saved records. Amounts are before tax unless marked as GST.</p></div>`;
  }

  // ------------------------------------------------------------------ Events
  function render(id, file, ctx) {
    sync(ctx);
    if (view.page !== id) { view.page = id; Object.assign(view, { notice: '', tallyNotice: '', b2bError: '', einvoiceError: '' }); }
    const pages = { ask: askPage, reminders: remindersPage, gst: gstPage, report: reportPage };
    return pages[id] ? pages[id](file, ctx) : '';
  }

  function settingsSection(ctx) {
    if (view.page !== 'preferences') Object.assign(view, { page: 'preferences', notice: '', b2bError: '' });
    const { info } = ctx.ui;
    return `<section class="panel business-panel" aria-labelledby="business-title"><div class="panel-heading"><h2 id="business-title">Your business</h2></div><div class="business-body">${view.b2bError ? info(view.b2bError, 'warn') : ''}${view.notice ? info(view.notice) : ''}${registration(ctx)}</div></section>
      <section class="panel business-panel" aria-labelledby="messages-title"><div class="panel-heading"><h2 id="messages-title">Supplier messages</h2></div><div class="business-body">${languageChoice()}</div></section>`;
  }

  // Sections shown inside existing pages: the scorecard on Supplier evidence, price watch on Scenario planning.
  function section(name, file, ctx) {
    sync(ctx);
    if (!file) return '';
    if (name === 'settings') return settingsSection(ctx);
    return name === 'scorecard' ? scorecardSection(file, ctx) : name === 'prices' ? pricesSection(file, ctx) : '';
  }

  function textOf(element) {
    return document.getElementById(element.dataset.target)?.value ?? '';
  }

  function click(element, ctx) {
    sync(ctx);
    const action = element.dataset.business;
    switch (action) {
      case 'g-go': ctx.navigate(element.dataset.view); return true;
      case 'g-ask-suggest': void runAsk(element.dataset.question, ctx); return true;
      case 'g-gst-tab': view.gstTab = element.dataset.tab; Object.assign(view, { notice: '', tallyNotice: '', b2bError: '', einvoiceError: '' }); ctx.refresh(); return true;
      case 'g-score': view.open = view.open === element.dataset.supplier ? '' : element.dataset.supplier; ctx.refresh(); return true;
      case 'g-reminders-for': view.supplier = element.dataset.supplier ?? ''; ctx.navigate('reminders'); return true;
      case 'g-lang': saved.language = element.dataset.lang === 'hi' ? 'hi' : 'en'; persist(); ctx.refresh(); return true;
      case 'g-copy': {
        const text = textOf(element);
        const done = () => { ctx.announce('Message copied.'); element.textContent = 'Copied'; setTimeout(() => { if (element.isConnected) element.textContent = 'Copy'; }, 1600); };
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, () => { document.getElementById(element.dataset.target)?.select(); ctx.announce('Press Ctrl+C to copy the selected message.'); });
        else { document.getElementById(element.dataset.target)?.select(); ctx.announce('Press Ctrl+C to copy the selected message.'); }
        return true;
      }
      case 'g-whatsapp': window.open(insights.whatsapp(textOf(element)), '_blank', 'noopener'); return true;
      case 'g-email': window.location.href = insights.email(element.dataset.subject ?? '', textOf(element)); return true;
      case 'g-einvoice-sample': {
        if (location.protocol === 'file:') { void readEInvoice(einvoice.SAMPLE, ctx); return true; }
        view.einvoiceBusy = true; view.einvoiceError = ''; view.inspection = null; ctx.refresh();
        einvoice.readUrl('./samples/sample-e-invoice.png').catch(() => einvoice.SAMPLE).then(text => { view.einvoiceBusy = false; return readEInvoice(text, ctx); });
        return true;
      }
      case 'g-einvoice-clear': Object.assign(view, { inspection: null, einvoiceError: '', notice: '' }); ctx.refresh(); return true;
      case 'g-2b-clear': saved.b2b = null; persist(); view.notice = 'GSTR-2B removed.'; view.b2bError = ''; ctx.refresh(); return true;
      case 'g-print': window.print(); return true;
      case 'g-report-whatsapp': window.open(insights.whatsapp(reportText(ctx.data(), ctx)), '_blank', 'noopener'); return true;
      default: return false;
    }
  }

  async function load2b(text, name, ctx) {
    let parsed;
    try { parsed = gst.parse2b(text); }
    catch { parsed = { errors: ['This file is not laid out like a GSTR-2B download. Download GSTR-2B again from the GST portal, as JSON or Excel saved as CSV.'] }; }
    if (parsed.errors.length) { view.b2bError = parsed.errors.join(' '); view.notice = ''; ctx.refresh(); return; }
    const profile = profileOf(ctx);
    if (parsed.gstin && profile.gstin && parsed.gstin !== gst.normalizeGstin(profile.gstin)) {
      view.b2bError = `This GSTR-2B belongs to ${parsed.gstin}, not your GSTIN ${gst.normalizeGstin(profile.gstin)}.`; ctx.refresh(); return;
    }
    saved.b2b = { rows: parsed.rows, notes: parsed.notes, period: parsed.period, gstin: parsed.gstin, name, loadedAt: new Date().toISOString() };
    if (!persist()) view.b2bError = 'GSTR-2B is matched for this session but is too large to keep in this browser.';
    else view.b2bError = '';
    view.notice = `${parsed.rows.length} invoices loaded from ${name}.`;
    ctx.announce(view.notice);
    ctx.refresh();
  }

  function submit(form, submitter, ctx) {
    sync(ctx);
    const values = Object.fromEntries(submitter ? new FormData(form, submitter) : new FormData(form));
    switch (form.dataset.businessForm) {
      case 'g-ask': void runAsk(values.question, ctx); return true;
      case 'g-profile': {
        if (example(ctx)) return true;
        const gstin = gst.normalizeGstin(values.gstin);
        const check = gst.validateGstin(gstin);
        if (gstin && !check.valid) { view.b2bError = `Not saved. ${check.reason}`; view.notice = ''; ctx.refresh(); return true; }
        saved.profile = { gstin, businessName: String(values.businessName ?? '').trim().slice(0, 80) };
        persist(); view.b2bError = ''; view.notice = 'Registration saved.'; ctx.announce(view.notice); ctx.refresh(); return true;
      }
      case 'g-2b-paste': void load2b(values.text ?? '', 'pasted rows', ctx); return true;
      case 'g-einvoice-text': void readEInvoice(values.qr ?? '', ctx); return true;
      case 'g-einvoice-save': {
        const r = view.inspection;
        if (!r || r.blockers.length) return true;
        const f = r.fields;
        if (values.mode === 'merge' && r.comparison) {
          const existing = r.comparison.record;
          const record = core.makeRecord('invoice', { ...existing.fields, irn: f.irn, supplierGstin: existing.fields.supplierGstin || f.supplierGstin, buyerGstin: existing.fields.buyerGstin || f.buyerGstin, hsn: existing.fields.hsn || f.hsn }, existing.source || 'E-invoice QR');
          record.id = existing.id;
          ctx.commit(current => ctx.memory.save(current, [record], { replace: true }), () => { view.notice = `IRN added to ${existing.label}.`; view.inspection = einvoice.inspect({ data: r.data, raw: r.raw, signed: r.signed, issuer: r.issuer }, ctx.data().records, profileOf(ctx)); });
          return true;
        }
        const supplier = String(values.supplier ?? '').trim().slice(0, 150);
        if (!supplier) { view.einvoiceError = 'Enter the supplier name before saving.'; ctx.refresh(); return true; }
        const subtotal = core.amount(values.subtotal), tax = core.amount(values.tax), total = core.amount(f.total);
        if ((String(values.subtotal ?? '').trim() && subtotal === null) || (String(values.tax ?? '').trim() && tax === null)) { view.einvoiceError = 'Enter the taxable value and GST as amounts, for example 620 and 111.60.'; ctx.refresh(); return true; }
        if (subtotal !== null && tax !== null && total !== null && Math.abs(subtotal + tax - total) > 100) { view.einvoiceError = `Taxable value plus GST is ${fmt(subtotal + tax)}, but the e-invoice total is ${fmt(total)}.`; ctx.refresh(); return true; }
        const extra = { ...(subtotal !== null ? { subtotal: String(subtotal / 100) } : {}), ...(tax !== null ? { tax: String(tax / 100) } : {}),
          ...(subtotal !== null && tax === null && total !== null ? { tax: String((total - subtotal) / 100) } : {}), ...(tax !== null && subtotal === null && total !== null ? { subtotal: String((total - tax) / 100) } : {}) };
        view.einvoiceError = '';
        const record = core.makeRecord('invoice', { ...f, ...extra, supplier }, 'E-invoice QR');
        ctx.commit(current => {
          if (core.recordIndex(current.records).get(record)) throw new Error('This invoice is already saved.');
          return ctx.memory.save(current, [record]);
        }, () => { view.notice = `Invoice ${f.invoiceId} saved for ${supplier}.`; view.inspection = einvoice.inspect({ data: r.data, raw: r.raw, signed: r.signed, issuer: r.issuer }, ctx.data().records, profileOf(ctx)); });
        return true;
      }
      case 'g-ledgers': {
        if (example(ctx)) return true;
        saved.ledgers = Object.fromEntries(Object.keys(tally.DEFAULT_LEDGERS).map(key => [key, String(values[key] ?? '').trim().slice(0, 120) || (key === 'company' ? '' : tally.DEFAULT_LEDGERS[key])]));
        persist(); view.tallyNotice = 'Ledger names saved.'; ctx.announce(view.tallyNotice); ctx.refresh(); return true;
      }
      case 'g-tally': {
        const file = ctx.data();
        const ids = new FormData(form).getAll('invoice');
        const chosen = file.records.filter(record => record.type === 'invoice' && ids.includes(record.id));
        if (!chosen.length) { view.tallyNotice = 'Select at least one invoice to export.'; ctx.refresh(); return true; }
        const stamp = today();
        if (values.format === 'csv') {
          ctx.exportCsv(`clarion-purchase-register-${stamp}.csv`, tally.register(chosen, profileOf(ctx), invoice => reviewStatus(file, invoice)));
          view.tallyNotice = `Purchase register downloaded with ${chosen.length} ${chosen.length === 1 ? 'invoice' : 'invoices'}.`;
        } else {
          const out = tally.exportXml(chosen, ledgersOf(ctx), profileOf(ctx));
          if (out.exported.length) download(`clarion-tally-purchases-${stamp}.xml`, out.text, 'application/xml');
          const unapproved = out.exported.filter(invoice => reviewStatus(file, invoice) !== 'Approved').length;
          view.tallyNotice = `${out.exported.length} ${out.exported.length === 1 ? 'voucher' : 'vouchers'} downloaded.${unapproved ? ` ${unapproved} not approved in Invoice verification yet.` : ''}${out.skipped.length ? ` ${out.skipped.length} skipped: ${out.skipped.map(item => `${item.invoice.label} (${item.problems[0]})`).join('; ')}` : ''}`;
        }
        ctx.announce(view.tallyNotice); ctx.refresh(); return true;
      }
      default: return false;
    }
  }

  function onChange(target, ctx) {
    sync(ctx);
    if (target.id === 'g-reminder-supplier') { view.supplier = target.value; ctx.refresh(); return true; }
    if (target.id === 'g-einvoice-file') { const file = target.files?.[0]; if (file) void readEInvoice(file, ctx); return true; }
    if (target.id === 'g-2b-file') {
      const file = target.files?.[0];
      if (!file) return true;
      if (file.size > 8 * 1024 * 1024) { view.b2bError = 'Choose a GSTR-2B file smaller than 8 MB.'; ctx.refresh(); return true; }
      file.text().then(text => load2b(text, file.name, ctx), () => { view.b2bError = 'The file could not be read.'; ctx.refresh(); });
      return true;
    }
    return false;
  }

  // Who the bills should be made out to, for the approval checks.
  const owner = sample => sample ? EXAMPLE_PROFILE : profileOf({ state: { mode: 'work' } });

  globalThis.ClarionGrowth = Object.freeze({ VIEWS, owner, settings, restoreSettings, render, section, overview, click, submit, onChange, reportText });
})();
