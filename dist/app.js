(() => {
  'use strict';
  const { run } = globalThis.RelayEngine;
  const caseBook = globalThis.RelayCase;
  const business = globalThis.RelayBusiness;
  const automation = globalThis.RelayAutomation;
  const glyphs = {
    clarion: '<path d="M17.64 7.27A7.36 7.36 0 1 0 17.64 16.73" stroke-width="2"/><path d="M8.16 9.44h6.08M8.16 14.56h4.8" stroke-width="1.5"/><path d="M8.16 12h11.52" stroke="#b38a2e" stroke-width="1.5"/>',
    device: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.2"/><path d="m16 16 4 4"/>',
    grid: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1"/><rect x="14" y="14" width="6.5" height="6.5" rx="1"/>',
    invoice: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5"/>',
    quotes: '<path d="M4 20h16M7 16v-5m5 5V5m5 11V8"/><circle cx="7" cy="10" r="1"/><circle cx="12" cy="4" r="1"/><circle cx="17" cy="7" r="1"/>',
    duplicate: '<rect x="7" y="7" width="12" height="13" rx="2"/><path d="M15 4H6a2 2 0 0 0-2 2v10m6-4h6m-6 4h6"/>',
    compatibility: '<path d="m8 12 3 3 5-6M12 22l-7-5V6l7-3 7 3v11z"/>',
    orders: '<path d="M3 5h18v13H3zM3 6l9 7 9-7m-10 14h2"/>',
    listing: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M9 9h6m-6 4h6m-6 4h4"/>',
    packaging: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9v9m8-13.5L12 12 4 7.5m4-2.3 8 4.5"/>',
    play: '<path d="M9 5.5 19 12 9 18.5z"/>',
    check: '<path d="m5 12 4 4L19 6"/>', alert: '<path d="M12 8v5m0 3v.1"/><circle cx="12" cy="12" r="9"/>',
    file: '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
    upload: '<path d="M12 16V4m-4 4 4-4 4 4M4 15v5h16v-5"/>', download: '<path d="M12 4v12m-4-4 4 4 4-4M4 17v3h16v-3"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    history: '<path d="M4 12a8 8 0 1 1 2.3 5.7M4 5v7h7m1-4v5l3 2"/>',
    image: '<rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m4 16 4-4 3 3 4-4 5 5"/>',
    ask: '<path d="M5 5h14v10h-8l-4 4v-4H5z"/><path d="M9 9.5h6M9 12h4"/>',
    message: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01" stroke-width="2.2"/>',
    home: '<path d="M4 11 12 4l8 7M6 9.5V20h12V9.5M10 20v-5h4v5"/>',
    bill: '<path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21zM9 8h6m-6 4h6"/>',
    box: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
    people: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c0-3.2 2.4-5.2 5.5-5.2s5.5 2 5.5 5.2M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17 14.7c2.2.6 3.6 2.4 3.6 4.8"/>',
    tag: '<path d="M4 4h8l8 8-8 8-8-8z"/><circle cx="8.3" cy="8.3" r="1.2"/>',
    todo: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12.3 2.8 2.7L16 9.3"/>',
    folder: '<path d="M3.5 6h6l2 2.5h9V19h-17z"/>',
    settings: '<path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
    moon: '<path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z"/>',
    rupee: '<path d="M7 5h10M7 9h10M8.5 5c3.5 0 5 1.6 5 4s-1.8 4-5 4H7l7 6"/>'
  };
  const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[name] ?? glyphs.file}</svg>`;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const formField = (label, hint, options = {}) => ({ label, hint, ...options });

  const invoiceText = `Supplier: Northstar Components Pvt. Ltd.\nInvoice number: NC-1042\nInvoice date: 2026-11-18\nPurchase order: PO-4821\nSubtotal: ₹25,000\nTax: ₹4,500\nTotal: ₹29,500`;
  const tools = [
    { id: 'invoice', title: 'Read a bill', group: 'Money', desc: 'Pull the details out of a bill and check that it adds up.', why: 'Add a bill and Clarion reads the details and checks that the subtotal, tax and total add up.', action: 'Read this bill',
      fields: [formField('Your bill', 'Paste the text, or import a PDF, photo or text file.', { upload: true, rows: 11 })], sample: [invoiceText] },
    { id: 'quotes', title: 'Compare quotes', group: 'Money', desc: 'See which supplier costs least with delivery included.', why: 'Find the cheapest supplier who can send the full quantity on time, with delivery cost included.', action: 'Compare quotes',
      fields: [formField('Units needed', '', { type: 'number' }), formField('Maximum delivery days', 'Leave blank for any lead time.', { type: 'number' }), formField('Supplier quotes', 'Paste each quote with supplier, stock, unit price (₹), fees (₹) and delivery days.', { upload: true, rows: 10 })],
      sample: ['80', '7', `Supplier,Available,Unit price,Fees,Delivery days\nVoltline Supply,120,325,900,4\nMetro Industrial,60,270,400,4\nBridge Components,120,285,850,10\n\nVendor: Northstar Components\nStock: 100 units\nRate: ₹310\nShipping: ₹500\nLead time: 5 days`] },
    { id: 'duplicate', title: 'Paid before?', group: 'Money', desc: 'Find out if a bill was already paid.', why: 'Compare a new bill with your past payments so that you don’t pay it twice.', action: 'Check past payments',
      fields: [formField('New bill', 'Include the supplier, bill number, date and total.', { upload: true, rows: 7 }), formField('Past payments', 'One line for each payment: supplier, bill number, date, total (₹) and status.', { upload: true, textOnly: true, rows: 6 })],
      sample: [invoiceText, `Supplier,Invoice number,Date,Total,Status\nNorthstar Components,NC/1042,2026-11-18,29500,Paid\nNorthstar Components,NC-1018,2026-11-11,23200,Paid\nVoltline Supply,VL-1042,2026-11-20,28700,Pending`] },
    { id: 'compatibility', title: 'Check a part', group: 'Products', desc: 'See if a supplier’s part is the one you need.', why: 'Compare what you need with what the supplier offers. Clarion converts units, such as mA to A.', action: 'Check this part',
      fields: [formField('What you need', 'One detail on each line. Write “Current: >= 2 A” for a minimum.', { rows: 6 }), formField('What the supplier offers', 'Use the same names, such as Voltage and Current.', { rows: 6, upload: true })],
      sample: [`Voltage: 24 V DC\nCurrent: >= 2 A\nConnector: DC 5.5 × 2.1 mm\nMounting width: <= 75 mm`, `Voltage: 12 V DC\nCurrent: 2500 mA\nConnector: DC 5.5 × 2.1 mm\nMounting width: 7.2 cm`] },
    { id: 'orders', title: 'Read an order', group: 'Products', desc: 'Turn a chat, email or PDF into a clear order.', why: 'Paste a customer’s message and Clarion picks out the buyer, date, items and quantities.', action: 'Read this order',
      fields: [formField('Where did it come from?', '', { options: ['WhatsApp', 'Email', 'PDF', 'Image', 'Other text'] }), formField('The order', 'Paste the chat or email, or import a PDF, photo or text file.', { upload: true, rows: 10 })],
      sample: ['WhatsApp', `Hi Clarion team, please process our order below.\nCustomer: Meridian Works\nPO: PO-4821\nDeliver by: 2026-12-14\n\nPlease send 80 x LAMP-24 and 30 x BRACKET-M.\nCABLE-2M × 25\nThanks, Priya`] },
    { id: 'listing', title: 'Check a listing', group: 'Products', desc: 'Find wrong product claims before customers do.', why: 'Compare an online product listing with the correct product details.', action: 'Check this listing',
      fields: [formField('Correct product details', 'One detail on each line, such as Weight: 650 g.', { rows: 7 }), formField('Your listing', 'Paste the description. Clarion looks for model, voltage, cable length, weight and pack quantity.', { rows: 7, upload: true })],
      sample: [`Model: LAMP-24\nVoltage: 24 V DC\nCable length: 2 m\nWeight: 650 g\nPack quantity: 1`, `Model LAMP-24. This 24 V DC lamp ships with a 150 cm cable, weighs 0.65 kg, and comes in a pack of 2.`] },
    { id: 'packaging', title: 'Check a label', group: 'Products', desc: 'Catch mistakes on a label before it is printed.', why: 'Compare the text on a label or pack with the approved text before printing.', action: 'Check this label',
      fields: [formField('Approved label text', 'One detail on each line.', { rows: 7, upload: true }), formField('Label to check', 'Paste the text, or import a photo or PDF. Check what Clarion read first.', { rows: 7, upload: true })],
      sample: [`Model: LAMP-24\nVoltage: 24 V DC\nPack quantity: 1\nBarcode: 8901234567890\nWarning: Indoor use only`, `Model: LAMP-24\nVoltage: 12 V DC\nPack quantity: 1\nBarcode: 8901234567898\nWarning: Indoor use only`] }
  ];

  const byId = id => tools.find(tool => tool.id === id);
  const guide = ['orders', 'quotes', 'compatibility', 'invoice', 'duplicate', 'listing', 'packaging'].map(byId);
  const samples = Object.fromEntries(tools.map(tool => [tool.id, run(tool.id, tool.sample)]));
  const state = { drafts: {}, results: {}, savedResults: {}, linked: {}, sampleDrafts: new Set(), cases: caseBook.read(), history: [], filter: 'All tools', guide: -1, imports: new Map(), previews: new Map() };
  try { state.history = JSON.parse(localStorage.getItem('relay-recent-v1') ?? '[]').filter(item => byId(item.id)).slice(0, 8); } catch { /* Storage is optional. */ }
  const root = $('#main');

  function route() {
    const id = location.hash.slice(1);
    return byId(id) || Object.hasOwn(business.views, id) || ['automation', 'case', 'sample-case', 'settings', 'people'].includes(id) ? id : 'overview';
  }

  function navigate(id) {
    if (route() === id && location.hash) render();
    else location.hash = id;
  }

  function announce(text) { $('#announcement').textContent = text; }

  function fillIcons() {
    $$('[data-icon]').forEach(element => { if (!element.firstElementChild) element.innerHTML = icon(element.dataset.icon); });
  }

  // The menu: eight sections, each with its pages as tabs. Page ids never change, so links keep working.
  const navigation = [
    { name: 'Home', icon: 'home', pages: [
      ['overview', 'Home', 'home', 'See the money at stake and what needs you today.'],
      ['report', 'Owner report', 'file', 'One page for the owner to print or send on WhatsApp.']
    ] },
    { name: 'Ask Clarion', icon: 'ask', pages: [
      ['ask', 'Ask Clarion', 'ask', 'Ask about money, deliveries, suppliers, prices or GST.']
    ] },
    { name: 'Bills', icon: 'bill', pages: [
      ['verification', 'Check a bill', 'check', 'Match a bill with the order, price, delivery and payments. Approve it or hold it.'],
      ['invoice', 'Read a bill'],
      ['duplicate', 'Paid before?'],
      ['gst', 'GST and Tally', 'rupee', 'Check GST, match GSTR-2B, read e-invoice QR codes and export to Tally.']
    ] },
    { name: 'Orders', icon: 'box', pages: [
      ['desk', 'Track orders', 'orders', 'See what was ordered, received, billed and paid.'],
      ['orders', 'Read an order'],
      ['planning', 'Plan a purchase', 'quotes', 'Split an order between suppliers, test changes and watch prices and profit.']
    ] },
    { name: 'Suppliers', icon: 'people', pages: [
      ['suppliers', 'Supplier scores', 'people', 'Delivery, quality, billing and GST score for each supplier.'],
      ['quotes', 'Compare quotes'],
      ['reminders', 'Supplier messages', 'message', 'Send WhatsApp or email messages in English or Hindi.'],
      ['commitments', 'Promises', 'history', 'Track what suppliers and customers said they would do.']
    ] },
    { name: 'Products', icon: 'tag', pages: [
      ['compatibility', 'Check a part'],
      ['listing', 'Check a listing'],
      ['packaging', 'Check a label']
    ] },
    { name: 'To do', icon: 'todo', pages: [
      ['impact', 'Problems found', 'alert', 'Everything that looks wrong, with the records behind it.'],
      ['actions', 'Tasks', 'todo', 'Give a problem to someone and track it until it is done.'],
      ['my-work', 'My work', 'check', 'One person’s tasks, dates and handovers.'],
      ['recap', 'Day recap', 'history', 'What happened on a day you missed, or in a week.'],
      ['handover', 'Shift handover', 'history', 'Pass open work to the next shift.'],
      ['guides', 'How-to guides', 'file', 'Steps for common problems.']
    ] },
    { name: 'Files', icon: 'folder', pages: [
      ['intake', 'Add files', 'upload', 'Add bills, orders and quotes from files, photos or text.'],
      ['records', 'All records', 'invoice', 'Find any saved order, quote, bill, delivery or payment.'],
      ['automation', 'Auto import', 'folder', 'Read new files from a folder on their own.'],
      ['case', 'Saved checks', 'history', 'Results you saved from the quick checks.']
    ] },
    // Settings sits at the foot of the menu, away from the daily pages.
    { name: 'Settings', icon: 'settings', foot: true, pages: [
      ['settings', 'Account', 'people', 'Your name, email, password and recovery code.'],
      ['people', 'People and roles', 'people', 'Add your staff and choose what each person can do.'],
      ['preferences', 'Preferences', 'settings', 'Light or dark, your GSTIN and the language of supplier messages.'],
      ['privacy', 'Privacy and backup', 'folder', 'Where your data is kept, backups, archive and approval PINs.']
    ] }
  ];
  const pageOf = id => id === 'sample-case' ? 'case' : id;
  const sectionOf = id => navigation.find(section => section.pages.some(([key]) => key === pageOf(id))) ?? navigation[0];
  let navRoute;
  function renderNav(id) {
    if (navRoute === id) return;
    navRoute = id;
    const current = sectionOf(id);
    const page = pageOf(id);
    const menu = $('#navigation');
    const foot = $('#settings-nav');
    const links = sections => sections.map(section => `<a href="#${section.pages[0][0]}" class="nav-link" data-section="${section.name}">${icon(section.icon)}<span>${section.name}</span></a>`).join('');
    if (!menu.firstElementChild) { menu.innerHTML = links(navigation.filter(section => !section.foot)); foot.innerHTML = links(navigation.filter(section => section.foot)); }
    for (const link of [...$$('.nav-link', menu), ...$$('.nav-link', foot)]) {
      const active = link.dataset.section === current.name;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const tabs = $('#section-tabs');
    tabs.hidden = current.pages.length < 2;
    tabs.setAttribute('aria-label', `${current.name} pages`);
    tabs.innerHTML = tabs.hidden ? '' : current.pages.map(([key, title]) => `<a href="#${key}" class="section-tab${key === page ? ' is-active' : ''}" ${key === page ? 'aria-current="page"' : ''}>${title}</a>`).join('');
    showCurrentNavLink();
    $('.section-tab.is-active', tabs)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function showCurrentNavLink() {
    const menu = $('#navigation');
    const active = menu.querySelector('[aria-current="page"]');
    if (!active || !menu.clientHeight) return;
    const frame = menu.getBoundingClientRect(), link = active.getBoundingClientRect();
    if (link.bottom > frame.bottom) menu.scrollTop += link.bottom - frame.bottom;
    else if (link.top < frame.top) menu.scrollTop += link.top - frame.top;
  }

  function overview() {
    const file = state.cases.work;
    const { saved, reviews, completed } = caseBook.totals(file);
    const order = file.entries.orders?.context;
    const queue = [
      ...caseBook.checks.filter(id => file.entries[id]?.status === 'Review' && !file.reviews[id]).map(id => ({ id, title: byId(id).title, detail: file.entries[id].findings.find(item => item.tone === 'warn')?.title ?? file.entries[id].title })),
      ...caseBook.crossChecks(file).filter(item => !item.ok && !file.reviews[item.id])
    ];
    const groups = ['Money', 'Products'].filter(group => state.filter === 'All tools' || state.filter === group);
    const stats = [[saved, 'Checks saved', 'file', 'blue'], [reviews, 'Need a look', 'alert', 'amber'], [completed, 'Done', 'check', 'green']];
    return `
      <section class="overview-header"><div><h1>Your business today</h1><p>Money to protect and the things that need you.</p></div><div class="page-actions" id="home-actions"><a class="button button-dark" href="#intake">${icon('upload')} Add files</a></div></section>
      <nav class="quick-links" aria-label="Common jobs">${[
        ['verification', 'bill', 'Check a bill', 'Before you pay it'], ['quotes', 'quotes', 'Compare quotes', 'Find the best price'],
        ['reminders', 'message', 'Message a supplier', 'WhatsApp or email'], ['gst', 'rupee', 'GST and Tally', 'Match and export']
      ].map(([key, glyph, title, text]) => `<a class="quick-link" href="#${key}"><span class="tile">${icon(glyph)}</span><span><strong>${title}</strong><small>${text}</small></span></a>`).join('')}</nav>
      ${business.renderOverview()}
      ${saved || completed ? `<section class="stats" aria-label="Saved check totals">${renderStats(stats)}</section>
      <div class="dashboard-grid">
        <section class="panel" aria-labelledby="working-title"><div class="panel-heading"><h2 id="working-title">Your saved checks</h2>${badge(saved ? 'In progress' : 'New')}</div><div class="working-content">
          <h3>${escape(order?.customer || (saved ? 'Checks you saved' : 'Start here'))}</h3><p>${escape(order?.order || (saved ? 'Open Saved checks to see the results.' : 'Run a quick check and save the result.'))}</p>
          <div class="case-progress"><strong>${saved} of ${tools.length} checks saved</strong><progress max="${tools.length}" value="${saved}" aria-label="Quick checks saved"></progress></div>
          <a class="button button-outline button-small" href="#${saved ? 'case' : 'orders'}">${saved ? 'Open saved checks' : 'Start with an order'}</a>
        </div></section>
        <section class="panel" aria-labelledby="queue-title"><div class="panel-heading"><h2 id="queue-title">Need a look</h2>${queue.length ? `<span class="queue-count" aria-label="${queue.length} open reviews">${queue.length}</span>` : ''}</div>
          ${queue.length ? `<ul class="review-queue">${queue.slice(0, 3).map(item => `<li><a href="#case" data-queue-item="${item.id}"><span class="tile amber">${icon('alert')}</span><span><strong>${escape(item.title)}</strong><small>${escape(item.detail)}</small></span>${icon('chevron')}</a></li>`).join('')}</ul>${queue.length > 3 ? '<div class="queue-footer"><a class="text-button" href="#case">See all</a></div>' : ''}` : `<div class="queue-empty"><span class="tile green">${icon('check')}</span><div><strong>Nothing to look at</strong><p>Problems from your saved checks show here.</p></div></div>`}
        </section>
      </div>` : ''}
      <section id="tools" class="tool-section" aria-labelledby="tools-title" tabindex="-1">
        <div class="section-heading"><h2 id="tools-title">Quick checks</h2>
          <div class="filters" role="group" aria-label="Filter tools">${['All tools', 'Money', 'Products'].map(label => `<button type="button" class="filter${state.filter === label ? ' active' : ''}" aria-pressed="${state.filter === label}" data-filter="${label}">${label}</button>`).join('')}</div></div>
        <div class="tool-directory">${groups.map(group => `<section class="panel"><div class="panel-heading"><h3>${group === 'Money' ? 'Bills and money' : 'Orders and products'}</h3></div><div class="tool-list">${tools.filter(tool => tool.group === group).map(tool => `<a class="tool-card" href="#${tool.id}"><span class="tile ${tool.group === 'Money' ? 'blue' : 'green'}">${icon(tool.id)}</span><span><strong>${tool.title}</strong><span class="card-desc">${tool.desc}</span></span><span class="card-chevron">${icon('chevron')}</span></a>`).join('')}</div></section>`).join('')}</div>
      </section>
      ${state.history.length ? `<section class="history" aria-labelledby="activity-title"><div class="section-heading"><h2 id="activity-title">Recent checks</h2></div><ul>${state.history.map(item => `<li><a href="#${item.id}"><span class="tile blue">${icon(item.id)}</span><strong>${byId(item.id).title}</strong></a>${badge(item.status)}<time datetime="${escape(item.when)}">${escape(new Date(item.when).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))}</time></li>`).join('')}</ul></section>` : ''}`;
  }

  function renderStats(stats) {
    return stats.map(([value, label, glyph, color]) => `<div class="stat"><span class="tile ${color}">${icon(glyph)}</span><div><strong>${escape(value)}</strong><span>${label}</span></div></div>`).join('');
  }

  function activeCase() { return route() === 'sample-case' ? state.cases.sample : state.cases.work; }

  function seedSampleCase(file) {
    if (Object.keys(file.entries).length) return;
    const order = samples.orders;
    const [sku, quantity] = order.context.items[0];
    const linked = {
      quotes: run('quotes', [String(quantity), ...byId('quotes').sample.slice(1)]),
      duplicate: run('duplicate', [samples.invoice.handoff, byId('duplicate').sample[1]])
    };
    for (const id of caseBook.checks) caseBook.save(file, id, linked[id] ?? samples[id], id === 'quotes' ? { sku } : {});
    caseBook.persist(state.cases);
  }

  function reviewControl(file, id, title) {
    const note = file.reviews[id];
    return note ? `<div class="case-note"><div><strong>Your note</strong><p>${escape(note)}</p></div><button class="text-button" data-reopen="${id}">Open again<span class="sr-only"> for ${escape(title)}</span></button></div>` : `
      <form class="review-form" data-review="${id}"><label for="note-${id}">What did you do?<span class="sr-only"> for ${escape(title)}</span></label><input id="note-${id}" name="note" maxlength="500" required placeholder="What did you verify or decide?"><button class="button button-outline button-small" type="submit">Mark as done</button></form>`;
  }

  function casePage(sample) {
    const file = activeCase();
    if (sample) seedSampleCase(file);
    const { saved, reviews } = caseBook.totals(file);
    const order = file.entries.orders?.context;
    const relations = caseBook.crossChecks(file);
    const stats = [[`${saved}/${caseBook.checks.length}`, 'Checks saved', 'file', 'green'], [reviews, 'Need a look', 'alert', 'amber'], [relations.filter(item => item.ok).length, 'Records that match', 'check', 'blue']];
    return `<section class="tool-header case-header"><span class="tile green">${icon('file')}</span><div><h1>Saved checks</h1><p>Results from your quick checks in one place. Add a note when you have dealt with a problem.</p></div></section>
      <div class="case-topline"><nav class="filters" aria-label="Case selection"><a class="filter${sample ? '' : ' active'}" href="#case" ${sample ? '' : 'aria-current="page"'}>My checks</a><a class="filter${sample ? ' active' : ''}" href="#sample-case" ${sample ? 'aria-current="page"' : ''}>Sample checks</a></nav><div class="page-actions">${sample ? `<button class="button button-outline button-small" data-action="guide">${icon('play')} Take the tour</button>` : ''}${saved ? `<button class="button button-outline button-small" data-action="export-case">${icon('download')} Export report</button>` : ''}</div></div>
      <section class="case-summary"><div><h2>${order?.customer ? escape(order.customer) : 'My checks'}${order?.order ? ` <span>· ${escape(order.order)}</span>` : ''}</h2><p>${sample ? 'Sample order, bill and product checks.' : 'Run any quick check and press Save result.'}</p></div>
        <div class="case-stats">${renderStats(stats)}</div></section>
      <div class="case-body"><section class="panel" aria-labelledby="case-results-title"><div class="panel-heading"><h2 id="case-results-title">Results</h2></div><div class="case-rows">${caseBook.checks.map(id => {
        const tool = byId(id);
        const entry = file.entries[id];
        const status = file.reviews[id] ? 'Reviewed' : entry?.status ?? 'Awaiting check';
        if (!entry) return `<div class="case-row empty-case-row"><span class="tile ${tool.group === 'Money' ? 'green' : 'blue'}">${icon(id)}</span><strong>${tool.title}</strong>${badge(status)}<a class="text-button" href="#${id}">Open tool<span class="sr-only"> for ${tool.title}</span></a></div>`;
        return `<details class="case-row" data-case-row="${id}" ${state.openCaseRow === id || (entry.status === 'Review' && !file.reviews[id] && id === 'duplicate') ? 'open' : ''}><summary><span class="tile ${tool.group === 'Money' ? 'green' : 'blue'}">${icon(id)}</span><strong>${tool.title}</strong>${badge(status)}<span class="case-chevron">${icon('chevron')}</span></summary><div class="case-detail"><p>${escape(entry.summary)}</p>
          <ul class="compact-findings">${entry.findings.map(item => `<li><strong>${escape(item.title)}</strong><span>${escape(item.detail)}</span></li>`).join('')}</ul>${entry.status === 'Review' ? reviewControl(file, id, tool.title) : ''}<a class="text-button" href="#${id}">Open tool<span class="sr-only"> for ${tool.title}</span></a></div></details>`;
      }).join('')}</div></section>
      <section class="panel" aria-labelledby="case-relationships-title"><div class="panel-heading"><h2 id="case-relationships-title">Do the records match each other?</h2></div><div class="case-relationships">${relations.length ? relations.map(item => `<div class="relationship" data-case-row="${item.id}" tabindex="-1"><div><strong>${escape(item.title)}</strong>${badge(item.ok ? 'Match' : file.reviews[item.id] ? 'Reviewed' : 'Review')}</div><p>${escape(item.detail)}</p>${item.ok ? '' : reviewControl(file, item.id, item.title)}</div>`).join('') : '<p>Save linked results to compare purchase order references, requested quantities, and the invoice used in duplicate screening.</p>'}</div></section></div>`;
  }

  function drawField(field, value, index, tool) {
    const fieldId = `field-${index}`;
    const key = `${tool.id}:${index}`;
    const preview = state.previews.get(key);
    const importing = state.imports.has(key);
    const described = field.hint ? ` aria-describedby="hint-${index}"` : '';
    let control;
    if (field.options) control = `<select id="${fieldId}" data-field="${index}"${described}>${field.options.map(item => `<option ${item === value ? 'selected' : ''}>${item}</option>`).join('')}</select>`;
    else if (field.type === 'number') control = `<input type="number" min="0" step="any" id="${fieldId}" data-field="${index}" value="${escape(value)}"${described}>`;
    else control = `<textarea id="${fieldId}" data-field="${index}" rows="${field.rows}"${described} spellcheck="false">${escape(value)}</textarea>`;
    return `<div class="field"><label for="${fieldId}">${field.label}</label>${field.hint ? `<p id="hint-${index}" class="field-hint">${field.hint}</p>` : ''}${control}
      ${field.upload ? `<div class="import-row"><label class="button button-outline button-small upload ${importing ? 'is-disabled' : ''}">${icon('upload')}${importing ? 'Reading file…' : 'Import file'}<input type="file" data-upload="${index}" accept="${field.textOnly ? '.txt,.csv,text/plain,text/csv' : '.txt,.csv,.pdf,.png,.jpg,.jpeg,.webp,text/plain,text/csv,application/pdf,image/png,image/jpeg,image/webp'}" ${importing ? 'disabled' : ''} aria-label="Import ${field.label.toLowerCase()}"></label><span class="upload-info" id="file-info-${index}" role="status">${preview ? escape(preview.name) : field.textOnly ? 'TXT, CSV' : 'TXT, CSV, PDF, image'}</span></div>` : ''}
      ${Number.isFinite(preview?.confidence) ? `<p class="ocr-info${preview.confidence < 75 ? ' low-quality' : ''}">${escape(`${Math.round(preview.confidence)}% OCR reading confidence${preview.scannedPages ? ` · ${preview.scannedPages} scanned page(s)` : ''}. Compare the text with the source before checking.`)}</p>` : ''}
      ${preview?.url ? `<details class="image-preview"><summary>${icon('image')} View imported image</summary><img src="${escape(preview.url)}" alt="Imported ${field.label.toLowerCase()}"></details>` : ''}</div>`;
  }

  function badge(status) {
    const kind = ['Clear', 'Reviewed', 'Match'].includes(status) ? 'green' : status === 'Review' ? 'amber' : 'muted';
    return `<span class="badge ${kind}">${icon(kind === 'green' ? 'check' : 'alert')}${escape({ Clear: 'All good', Review: 'Check this', Reviewed: 'Done', 'Awaiting check': 'Not run yet' }[status] ?? status)}</span>`;
  }

  function resultActions(tool, output) {
    if (output.status === 'Needs input') return '';
    const saved = state.savedResults[tool.id] === output;
    const lineItems = output.context?.items;
    const save = state.sampleDrafts.has(tool.id) ? `<a class="button button-outline button-small" href="#sample-case">See sample checks</a>` : saved ? `<a class="button button-outline button-small" href="#case">${icon('check')} Saved</a>` : `<button class="button button-dark button-small" data-action="save-case">${icon('file')} Save result</button>`;
    return `<div class="result-actions">${save}
      ${!state.sampleDrafts.has(tool.id) ? `<button class="button button-outline button-small" data-action="business-stage">${icon('file')} Add to my records</button>` : ''}
      ${output.data?.rows.length ? `<button class="button button-outline button-small" data-action="export">${icon('download')} Export CSV</button>` : ''}</div>
      ${tool.id === 'invoice' && output.context?.supplier && output.context?.reference ? `<div class="handoff"><div><strong>Was this bill paid before?</strong><small>Compare it with your past payments.</small></div><button class="button button-outline button-small" data-action="handoff-invoice">Check past payments</button></div>` : ''}
      ${tool.id === 'orders' && lineItems?.length ? `<form class="handoff order-handoff" id="order-handoff"><div><label for="handoff-item">Get prices for an item</label><select id="handoff-item" name="sku">${lineItems.map(([sku, quantity]) => `<option value="${escape(sku)}">${escape(sku)} · ${quantity} units</option>`).join('')}</select></div><button class="button button-outline button-small" type="submit">Compare quotes for it</button></form>` : ''}`;
  }

  function report(tool, output) {
    if (!output) return `<div class="empty-result"><span class="tile blue">${icon('file')}</span><h3>No results yet</h3><p>Paste or import on the left, then press the button below them. Not sure? Try a sample.</p></div>`;
    return `<div class="result-body"><div class="result-status">${badge(output.status)}</div><h3>${escape(output.title)}</h3><p class="result-summary">${escape(output.summary)}</p>
      ${output.metrics.length ? `<div class="result-metrics">${output.metrics.map(([label, value]) => `<div><strong>${escape(value)}</strong><small>${escape(label)}</small></div>`).join('')}</div>` : ''}
      ${output.findings.length ? `<ul class="findings">${output.findings.map(({ title, detail, tone }) => `<li class="finding ${tone}"><span>${icon(tone === 'ok' ? 'check' : 'alert')}</span><div><strong>${escape(title)}</strong><p>${escape(detail)}</p></div></li>`).join('')}</ul>` : ''}
      ${output.facts?.length ? `<dl class="result-facts">${output.facts.map(([label, value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>` : ''}
      ${output.data?.rows.length ? `<div class="table-wrap" tabindex="0" aria-label="Scrollable results table"><table><thead><tr>${output.data.columns.map(column => `<th scope="col">${escape(column)}</th>`).join('')}</tr></thead><tbody>${output.data.rows.map(row => `<tr>${row.map(cell => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
      ${output.evidence?.length ? `<details class="source-evidence"><summary>Show where Clarion found this</summary><dl>${output.evidence.map(([label, value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl></details>` : ''}
      ${resultActions(tool, output)}</div>`;
  }

  function guideBar(tool) {
    if (state.guide < 0 || guide[state.guide]?.id !== tool.id) return '';
    return `<section class="guide" aria-label="Walkthrough progress"><div><span class="guide-label">${icon('play')} Quick tour</span><strong>${state.guide + 1} of ${guide.length}</strong></div>
      <progress max="${guide.length}" value="${state.guide + 1}" aria-label="Walkthrough progress"></progress><div class="guide-controls"><button class="button button-outline button-small" data-action="end-guide">Exit</button>${state.guide > 0 ? '<button class="button button-outline button-small" data-action="previous">Back</button>' : ''}<button class="button button-dark button-small" data-action="next">${state.guide === guide.length - 1 ? 'Finish tour' : 'Next check'}</button></div></section>`;
  }

  const blankDraft = tool => tool.fields.map(field => field.options?.[0] ?? '');

  function workbench(tool) {
    const draft = state.drafts[tool.id] ??= blankDraft(tool);
    const linked = state.linked[tool.id];
    return `${guideBar(tool)}<section class="tool-header"><span class="tile ${tool.group === 'Money' ? 'green' : 'blue'}">${icon(tool.id)}</span><div><h1>${tool.title}</h1><p>${tool.why}</p></div></section>
      ${linked?.label ? `<div class="handoff-banner" role="status">${icon('check')}<span>${escape(linked.label)}</span></div>` : ''}
      ${state.sampleDrafts.has(tool.id) ? `<div class="sample-banner"><span>${icon('file')} Sample data</span>${state.guide < 0 ? '<button class="text-button" data-action="clear">Clear the sample</button>' : ''}</div>` : ''}
      <div class="bench"><section class="panel input-panel" aria-labelledby="input-title"><div class="panel-heading"><h2 id="input-title">Your details</h2><div>${state.guide < 0 ? `<button class="button button-outline button-small" data-action="sample">${icon('file')} Try a sample</button><button class="text-button" data-action="clear">Clear</button>` : ''}</div></div>
        <form id="tool-form"><div class="fields">${tool.fields.map((field, i) => drawField(field, draft[i], i, tool)).join('')}</div><div class="form-actions"><button class="button button-dark" type="submit">${icon('check')} ${tool.action}</button></div></form></section>
      <section class="panel result-panel" aria-labelledby="result-title"><div class="panel-heading"><h2 id="result-title">Result</h2></div><div id="result" tabindex="-1" aria-live="polite">${report(tool, state.results[tool.id])}</div></section></div>`;
  }

  function render() {
    const id = route();
    const changedPage = navRoute !== id;
    const focused = root.contains(document.activeElement) ? document.activeElement.id : '';
    const tool = byId(id);
    const isCase = id === 'case' || id === 'sample-case';
    renderNav(id);
    $('#breadcrumb').textContent = sectionOf(id).name;
    root.innerHTML = tool ? workbench(tool) : isCase ? casePage(id === 'sample-case') : id === 'automation' ? automation.render() : id === 'settings' ? globalThis.ClarionAccount.renderAccount() : id === 'people' ? globalThis.ClarionAccount.renderPeople() : Object.hasOwn(business.views, id) ? business.render(id) : overview();
    if (state.completed && id === 'overview') {
      root.insertAdjacentHTML('afterbegin', `<div class="complete-banner" role="status">${icon('check')}<span>Tour finished.</span><a class="button button-outline button-small" href="#sample-case">See sample checks</a><button class="text-button" data-action="dismiss">Dismiss</button></div>`);
    }
    if (id === 'overview') $('#home-actions').prepend(...$$('.attention-panel .page-actions > :not(a)'));
    globalThis.ClarionWords.apply(root);
    globalThis.ClarionAccount.fit(root);
    root.classList.toggle('is-entering', changedPage);
    if (id === 'overview' || id === 'report') countMoney();
    if (changedPage) closeMenu();
    if (!changedPage && focused) document.getElementById(focused)?.focus({ preventScroll: true });
    updateTables();
    fillIcons();
  }

  // Money figures roll from their last value to the new one, so a held bill can be seen moving to Protected.
  const lastMoney = new Map();
  const stillness = window.matchMedia('(prefers-reduced-motion: reduce)');
  function countMoney() {
    for (const cell of $$('.money-cell', root)) {
      const figure = $('strong', cell);
      const text = figure.textContent;
      const label = $('span', cell).textContent;
      const target = /^₹[\d,]+$/.test(text) ? Number(text.replace(/\D/g, '')) : NaN;
      const from = lastMoney.get(label) ?? 0;
      lastMoney.set(label, Number.isFinite(target) ? target : 0);
      if (!Number.isFinite(target) || target === from || stillness.matches || document.hidden) continue;
      if (lastMoney.size && target > from && from >= 0) cell.classList.add('is-rising');
      const start = performance.now();
      const step = now => {
        if (!figure.isConnected) return;
        const part = Math.min(1, (now - start) / 650);
        figure.textContent = part === 1 ? text : `₹${Math.round(from + (target - from) * (1 - (1 - part) ** 3)).toLocaleString('en-IN')}`;
        if (part < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }

  function updateTables() {
    for (const region of $$('.table-wrap', root)) {
      const overflow = region.scrollWidth > region.clientWidth + 1;
      if (overflow) {
        const title = region.closest('section')?.querySelector('h2, h3')?.textContent?.trim();
        region.tabIndex = 0;
        region.setAttribute('role', 'region');
        region.setAttribute('aria-label', title ? `${title} table, scroll horizontally` : 'Scrollable results table');
      } else {
        region.removeAttribute('tabindex');
        region.removeAttribute('role');
        region.removeAttribute('aria-label');
      }
    }
  }

  function updateResult(id, focus = true) {
    const output = run(id, state.drafts[id]);
    state.results[id] = output;
    if (output.status !== 'Needs input' && !state.sampleDrafts.has(id)) {
      state.history = [{ id, status: output.status, when: new Date().toISOString() }, ...state.history.filter(item => item.id !== id)].slice(0, 8);
      try { localStorage.setItem('relay-recent-v1', JSON.stringify(state.history)); } catch { /* Storage is optional. */ }
    }
    const target = $('#result');
    if (target && route() === id) {
      target.innerHTML = report(byId(id), output);
      globalThis.ClarionWords.apply(target);
      if (focus) target.focus({ preventScroll: false });
    }
    return output;
  }

  function prepareSample(tool) {
    tool.fields.forEach((_, index) => resetImport(`${tool.id}:${index}`));
    state.drafts[tool.id] = [...tool.sample];
    state.sampleDrafts.add(tool.id);
    delete state.results[tool.id];
    delete state.linked[tool.id];
  }

  function guideTo(index) {
    if (index >= guide.length) {
      endGuide();
      state.completed = true;
      navigate('overview');
      return;
    }
    isolateGuide();
    state.guide = index;
    state.completed = false;
    const tool = guide[index];
    prepareSample(tool);
    updateResult(tool.id, false);
    navigate(tool.id);
  }

  function isolateGuide() {
    if (state.beforeGuide) return;
    const keys = ['drafts', 'results', 'savedResults', 'linked', 'sampleDrafts', 'imports', 'previews'];
    state.imports.clear();
    state.beforeGuide = Object.fromEntries(keys.map(key => [key, state[key]]));
    Object.assign(state, { drafts: {}, results: {}, savedResults: {}, linked: {}, sampleDrafts: new Set(), imports: new Map(), previews: new Map() });
  }

  function endGuide() {
    if (state.beforeGuide) {
      state.imports.clear();
      state.previews.forEach(item => { if (item.url) URL.revokeObjectURL(item.url); });
      Object.assign(state, state.beforeGuide);
      delete state.beforeGuide;
    }
    state.guide = -1;
  }

  function resetImport(key) {
    const current = state.previews.get(key);
    if (current?.url) URL.revokeObjectURL(current.url);
    state.previews.delete(key);
    state.imports.delete(key);
  }

  let ocrLibrary;
  let pdfLibrary;
  function loadOcr() {
    ocrLibrary ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = './vendor/tesseract.min.js';
      script.onload = () => resolve(globalThis.Tesseract);
      script.onerror = () => { script.remove(); ocrLibrary = undefined; reject(new Error('Image recognition could not load. Paste the label text to continue.')); };
      document.head.append(script);
    });
    return ocrLibrary;
  }

  async function createOcr() {
    const tesseract = await loadOcr();
    const vendor = new URL('./vendor/', location.href);
    return tesseract.createWorker('eng', 1, {
      workerPath: new URL('worker.min.js', vendor).href,
      corePath: new URL('tesseract-core-lstm.wasm.js', vendor).href,
      langPath: vendor.href.replace(/\/$/, ''), workerBlobURL: false
    });
  }

  // Ruled lines around table cells make the reader skip whole rows, so long thin lines are painted out first. Small pictures are enlarged.
  function withoutRules(source, width, height) {
    const longest = Math.max(width, height);
    const scale = longest < 1500 ? Math.min(2.5, 2000 / longest) : Math.min(1, 3600 / longest);
    const canvas = document.createElement('canvas');
    const w = canvas.width = Math.max(1, Math.round(width * scale)), h = canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.fillStyle = '#fff'; context.fillRect(0, 0, w, h);
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, w, h);
    const picture = context.getImageData(0, 0, w, h), pixels = picture.data;
    const light = new Uint8Array(w * h);
    for (let at = 0; at < light.length; at += 1) light[at] = pixels[at * 4] * .3 + pixels[at * 4 + 1] * .59 + pixels[at * 4 + 2] * .11;
    // A pixel is ink when it is clearly darker than the paper around it, so shadows on a photo do not count.
    const cell = 32, across = Math.ceil(w / cell), down = Math.ceil(h / cell), paper = new Uint8Array(across * down);
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const spot = (y / cell | 0) * across + (x / cell | 0); if (light[y * w + x] > paper[spot]) paper[spot] = light[y * w + x]; }
    const ink = new Uint8Array(w * h), rule = new Uint8Array(w * h);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (light[y * w + x] < paper[(y / cell | 0) * across + (x / cell | 0)] - 45) ink[y * w + x] = 1;
    const long = Math.max(50, Math.round(Math.max(w, h) * .028)), thin = Math.max(5, Math.round(Math.max(w, h) * .0034));
    const thickness = (at, step, limit) => { let size = 1; for (let next = at - step; next >= 0 && ink[next] && size <= limit; next -= step) size += 1; for (let next = at + step; next < ink.length && ink[next] && size <= limit; next += step) size += 1; return size; };
    const sweep = (lines, length, start, step, side) => {
      for (let line = 0; line < lines; line += 1) for (let from = 0; from < length;) {
        if (!ink[start(line) + from * step]) { from += 1; continue; }
        let to = from; while (to < length && ink[start(line) + to * step]) to += 1;
        if (to - from >= long) for (let at = from; at < to; at += 1) { const spot = start(line) + at * step; if (thickness(spot, side, thin) <= thin) rule[spot] = 1; }
        from = to;
      }
    };
    sweep(h, w, line => line * w, 1, w);
    sweep(w, h, line => line, w, 1);
    let found = 0;
    for (let y = 1; y < h - 1; y += 1) for (let x = 1; x < w - 1; x += 1) {
      const at = y * w + x;
      if (!rule[at]) continue;
      found += 1;
      const shade = paper[(y / cell | 0) * across + (x / cell | 0)];
      for (const spot of [at, at - 1, at + 1, at - w, at + w]) if (rule[spot] || !ink[spot]) pixels[spot * 4] = pixels[spot * 4 + 1] = pixels[spot * 4 + 2] = shade;
    }
    if (found) context.putImageData(picture, 0, 0);
    return canvas;
  }

  async function recognize(image) {
    const worker = await createOcr();
    try {
      let page = image;
      try { const bitmap = await createImageBitmap(image); page = withoutRules(bitmap, bitmap.width, bitmap.height); bitmap.close(); } catch { /* Read the picture as it is. */ }
      const { data } = await worker.recognize(page);
      return { text: data.text.trim(), confidence: data.confidence };
    } finally {
      await worker.terminate();
    }
  }

  function pdfText(items) {
    const rows = [];
    let row = '';
    let previous;
    for (const item of items) {
      if (!item.transform) continue;
      const [, , , , x, y] = item.transform;
      if (previous && Math.abs(y - previous.y) > Math.max(2, previous.height * .55)) {
        if (row.trim()) rows.push(row.trim());
        row = '';
        previous = undefined;
      }
      if (row && previous && item.str.trim()) {
        const gap = x - previous.end;
        row += gap > Math.max(10, previous.height) ? '\t' : gap > .35 && !/\s$/.test(row) ? ' ' : '';
      }
      row += item.str;
      previous = { y, end: x + item.width, height: item.height };
      if (item.hasEOL) {
        if (row.trim()) rows.push(row.trim());
        row = '';
        previous = undefined;
      }
    }
    if (row.trim()) rows.push(row.trim());
    return rows.join('\n');
  }

  async function readPdf(file) {
    if (location.protocol === 'file:') throw new Error('Open Clarion through a local server or the hosted demo to import PDFs. You can also paste the text.');
    pdfLibrary ??= import('./vendor/pdf.min.mjs').catch(error => { pdfLibrary = undefined; throw error; });
    const pdfjs = await pdfLibrary;
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', location.href).href;
    const load = pdfjs.getDocument({
      data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false,
      standardFontDataUrl: new URL('./vendor/standard_fonts/', location.href).href,
      cMapUrl: new URL('./vendor/cmaps/', location.href).href,
      wasmUrl: new URL('./vendor/wasm/', location.href).href
    });
    let ocr;
    try {
      const pdf = await load.promise;
      if (pdf.numPages > 12) throw new Error('Import up to 12 pages at a time. Split the PDF or paste the relevant text.');
      const output = [];
      const confidence = [];
      for (let i = 1; i <= pdf.numPages; i += 1) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const pageText = pdfText(content.items);
        if (pageText.length >= 12) { output.push(pageText); continue; }
        const regular = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(2, 2000 / Math.max(regular.width, regular.height)) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, viewport }).promise;
        ocr ??= await createOcr();
        const { data } = await ocr.recognize(withoutRules(canvas, canvas.width, canvas.height));
        output.push(data.text.trim());
        confidence.push(data.confidence);
        canvas.width = 0;
        canvas.height = 0;
      }
      return { text: output.join('\n\n'), scannedPages: confidence.length,
        confidence: confidence.length ? confidence.reduce((sum, value) => sum + value, 0) / confidence.length : undefined };
    } finally {
      await Promise.allSettled([load.destroy(), ocr?.terminate()]);
    }
  }

  async function extractDocument(file) {
    if (file.size > 15 * 1024 * 1024) throw new Error('Choose a file smaller than 15 MB.');
    const suffix = file.name.split('.').at(-1).toLowerCase();
    const image = ['png', 'jpg', 'jpeg', 'webp'].includes(suffix);
    const result = ['txt', 'csv', 'tsv'].includes(suffix) ? { text: await file.text() } : suffix === 'pdf' ? await readPdf(file) : image && location.protocol !== 'file:' ? await recognize(file) : { text: '' };
    if (!result.text.trim()) throw new Error(image && location.protocol === 'file:' ? 'Open Clarion through the Windows app to read images. You can also paste the text.' : 'No readable text was found. Try a clearer file or paste the text.');
    return result;
  }

  async function importFile(tool, index, file) {
    const key = `${tool.id}:${index}`;
    resetImport(key);
    const marker = Symbol();
    const draft = state.drafts[tool.id][index];
    state.imports.set(key, marker);
    render();
    const suffix = file.name.split('.').at(-1).toLowerCase();
    const image = ['png', 'jpg', 'jpeg', 'webp'].includes(suffix);
    try {
      const { text, confidence, scannedPages } = await extractDocument(file);
      if (state.imports.get(key) !== marker) return;
      if (state.drafts[tool.id][index] !== draft) throw new Error('The field changed during import. Import again to replace the edited text.');
      state.drafts[tool.id][index] = text.trim();
      if (tool.id === 'orders') state.drafts.orders[0] = image ? 'Image' : suffix === 'pdf' ? 'PDF' : 'Other text';
      state.previews.set(key, { name: file.name, url: image ? URL.createObjectURL(file) : null, confidence, scannedPages });
      delete state.results[tool.id];
      state.imports.delete(key);
      if (route() === tool.id) render();
      announce(`${file.name} imported. Review the extracted text before running the check.`);
    } catch (error) {
      if (state.imports.get(key) !== marker) return;
      state.imports.delete(key);
      if (route() === tool.id) {
        render();
        const info = $(`#file-info-${index}`);
        if (info) info.textContent = error.message || 'Unable to read this file.';
      }
      announce(error.message || 'Unable to read this file.');
    }
  }

  function download(tool) {
    const output = state.results[tool.id];
    if (!output?.data?.rows.length) return;
    if ($('[data-result-stale]')) { announce('Run the check again before exporting.'); return; }
    const { columns, rows } = output.data;
    const allRows = output.facts ? [...output.facts, [], columns, ...rows] : [columns, ...rows];
    exportCsv(`clarion-${tool.id}.csv`, allRows);
  }

  function exportCsv(filename, rows) {
    const csvCell = value => {
      const text = String(value);
      const safe = /^[\s]*[=+\-@]|^[\t\r]/.test(text) && typeof value === 'string' ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const blob = new Blob(['\ufeff', rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('Results exported to CSV.');
  }

  function downloadCase(file) {
    const rows = [['Workflow', 'Result', 'Review', 'Evidence', 'Detail', 'Decision note']];
    for (const id of caseBook.checks) {
      const entry = file.entries[id];
      if (!entry) { rows.push([byId(id).title, 'Awaiting check', '', '', '', '']); continue; }
      for (const finding of entry.findings) rows.push([byId(id).title, entry.status, file.reviews[id] ? 'Reviewed' : '', finding.title, finding.detail, file.reviews[id] ?? '']);
    }
    for (const item of caseBook.crossChecks(file)) rows.push(['Cross-check', item.ok ? 'Match' : 'Review', file.reviews[item.id] ? 'Reviewed' : '', item.title, item.detail, file.reviews[item.id] ?? '']);
    exportCsv('clarion-case-report.csv', rows);
  }

  function saveCase(tool) {
    const output = state.results[tool.id];
    if (!output || output.status === 'Needs input' || state.sampleDrafts.has(tool.id)) return;
    const linked = tool.id === 'quotes' && state.linked.quotes?.sku ? { sku: state.linked.quotes.sku } : {};
    caseBook.save(state.cases.work, tool.id, output, linked);
    const persisted = caseBook.persist(state.cases);
    state.savedResults[tool.id] = output;
    $('#result').innerHTML = report(tool, output);
    $('#result .result-actions a')?.focus();
    announce(persisted ? `${tool.title} saved to the working case.` : `${tool.title} saved for this session. Browser storage is unavailable.`);
  }

  function sendToTool(id, value, linked) {
    const target = byId(id);
    const sample = state.sampleDrafts.has(route());
    if (sample) {
      isolateGuide();
      state.guide = guide.indexOf(target);
      if (!state.drafts[id]) prepareSample(target);
    } else if (state.sampleDrafts.delete(id)) {
      target.fields.forEach((_, index) => resetImport(`${id}:${index}`));
      delete state.drafts[id];
    }
    const draft = state.drafts[id] ?? blankDraft(target);
    resetImport(`${id}:0`);
    draft[0] = value;
    state.drafts[id] = draft;
    state.linked[id] = linked;
    delete state.results[id];
    navigate(id);
    announce(linked.label);
  }

  const narrowLayout = window.matchMedia('(max-width: 735px)');

  function openMenu() {
    if (!narrowLayout.matches) return;
    const sidebar = $('#sidebar');
    document.body.classList.add('menu-open');
    $('#workspace').inert = true;
    $('.skip').inert = true;
    $('#drawer-backdrop').hidden = false;
    sidebar.setAttribute('role', 'dialog');
    sidebar.setAttribute('aria-modal', 'true');
    $('#menu-toggle').setAttribute('aria-expanded', 'true');
    $('#drawer-close').focus();
    showCurrentNavLink();
  }

  function closeMenu(returnFocus = false) {
    const opened = document.body.classList.contains('menu-open');
    if (!opened) return false;
    document.body.classList.remove('menu-open');
    $('#workspace').inert = false;
    $('.skip').inert = false;
    $('#drawer-backdrop').hidden = true;
    $('#sidebar').removeAttribute('role');
    $('#sidebar').removeAttribute('aria-modal');
    $('#menu-toggle').setAttribute('aria-expanded', 'false');
    if (returnFocus && narrowLayout.matches) $('#menu-toggle').focus();
    return true;
  }

  narrowLayout.addEventListener('change', event => { if (!event.matches && closeMenu()) root.focus({ preventScroll: true }); });
  window.addEventListener('resize', updateTables);
  const finder = $('#tool-finder');
  if (/Mac/i.test(navigator.platform)) { $('#find-tool kbd').textContent = '⌘ K'; $('#find-tool').title = 'Search (⌘K)'; }
  const finderQuery = $('#finder-query');
  const workspacePages = navigation.flatMap(({ name, pages }) => pages.filter(([id]) => !byId(id)).map(([id, title, glyph, desc]) =>
    ({ id, title, icon: glyph, desc, group: name })));
  let finderOrigin;
  function renderFinder() {
    const words = finderQuery.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = [...workspacePages, ...tools].filter(tool => words.every(word => `${tool.title} ${tool.desc} ${tool.group}`.toLowerCase().includes(word)));
    const records = words.length ? business.findRecords(finderQuery.value) : [];
    const line = (title, detail, glyph) => `<span class="tile blue">${icon(glyph)}</span><span><strong>${escape(title)}</strong><small>${escape(detail)}</small></span>${icon('chevron')}`;
    const pages = matches.map(tool => `<a class="finder-result" href="#${tool.id}" data-finder-tool="${tool.id}">${line(tool.title, tool.desc, tool.icon ?? tool.id)}</a>`).join('');
    const entries = records.map(record => `<a class="finder-result" href="#records" data-finder-record="${escape(record.id)}">${line(record.title, record.details, 'file')}</a>`).join('');
    const target = $('#finder-results');
    const active = document.activeElement?.dataset;
    target.innerHTML = `${entries ? `<div class="finder-group"><h3>Your records</h3>${entries}</div>` : ''}
      ${pages ? `<div class="finder-group"><h3>Pages</h3>${pages}</div>` : ''}
      ${!pages && !entries ? '<p class="finder-empty">No matching pages or saved records.</p>' : ''}`;
    globalThis.ClarionWords.apply(target);
    if (active?.finderTool || active?.finderRecord) {
      const match = $$('.finder-result', target).find(item => active.finderTool ? item.dataset.finderTool === active.finderTool
        : item.dataset.finderRecord === active.finderRecord);
      (match ?? finderQuery).focus({ preventScroll: true });
    }
  }

  function openFinder() {
    if (finder.open) return;
    closeMenu(true);
    finderOrigin = document.activeElement;
    finderQuery.value = '';
    renderFinder();
    finder.showModal();
    finderQuery.focus();
  }

  finder.addEventListener('close', () => { if (finderOrigin?.isConnected) finderOrigin.focus(); });

  function jumpToReview(id) {
    state.openCaseRow = id;
    state.focusCaseRow = id;
    navigate('case');
  }

  const csvLine = cells => cells.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',');
  const businessData = (name, forced, content) => Array.isArray(content) ? { name, forced, rows: content } : { name, forced, text: content };
  function stageBusiness(tool) {
    const draft = state.drafts[tool.id];
    const output = state.results[tool.id];
    if (!draft || !output) return;
    const name = `${tool.title} result`;
    const values = (...entries) => business.fromTool(entries.filter(item => item.text?.trim() || item.rows?.length));
    switch (tool.id) {
      case 'orders': values(businessData(name, 'order', draft[1])); break;
      case 'invoice': values(businessData(name, 'invoice', draft[0])); break;
      case 'duplicate': values(businessData(name, 'invoice', draft[0]), businessData('Payment ledger', 'payment', draft[1])); break;
      case 'quotes': {
        const context = state.linked.quotes;
        const header = ['Supplier', 'Available quantity', 'Unit price', 'Freight and fees', 'Lead days', 'PO number', 'SKU'];
        const rows = output.data?.rows.map(row => [...row.slice(0, 5), context?.orderId || '', context?.sku || '']) ?? [];
        values(businessData(name, 'quote', [header, ...rows])); break;
      }
      case 'compatibility': values(businessData('Required specification', 'spec', draft[0]), businessData('Offered specification', 'quote', draft[1])); break;
      case 'listing': values(businessData('Approved reference copy', 'spec', draft[0]), businessData(name, 'listing', draft[1])); break;
      case 'packaging': values(businessData('Packaging reference copy', 'spec', draft[0]), businessData(name, 'packaging', draft[1])); break;
    }
  }

  function openLegacy(record, file) {
    const f = record.fields;
    const legacyLabels = { date: 'Date', due: 'Delivery date' };
    const fields = record => Object.entries(record?.fields ?? {}).map(([key, value]) => `${legacyLabels[key] ?? globalThis.RelayImpact.fieldLabels[key]}: ${value}`).join('\n');
    const spec = globalThis.RelayImpact.approvedSpecs(file.records, file.events).get(globalThis.RelayImpact.ref(f.sku));
    const other = id => file.records.filter(item => item.type === id);
    const po = String(f.orderId ?? '');
    let id, draft;
    switch (record.type) {
      case 'order': id = 'orders'; draft = ['Imported record', `${fields(record)}${f.sku && f.quantity ? `\n${f.sku} × ${f.quantity}` : ''}`]; break;
      case 'invoice': id = 'invoice'; draft = [fields(record)]; break;
      case 'payment': {
        id = 'duplicate';
        const identity = globalThis.RelayImpact.ref(f.invoiceId);
        const invoice = other('invoice').find(item => globalThis.RelayImpact.ref(item.fields.invoiceId) === identity && (!f.supplier || globalThis.RelayImpact.supplierKey(item.fields.supplier) === globalThis.RelayImpact.supplierKey(f.supplier)));
        const rows = other('payment').filter(item => globalThis.RelayImpact.currencyOf(item.fields) === 'INR').map(({ fields }) => csvLine([fields.supplier, fields.invoiceId, fields.date, fields.amount, globalThis.RelayImpact.paymentState(fields.status) === 'settled' ? 'Paid' : fields.status]));
        draft = [fields(invoice), ['Supplier,Invoice number,Date,Total,Status', ...rows].join('\n')]; break;
      }
      case 'quote': {
        id = 'quotes';
        const order = other('order').find(item => item.fields.orderId === po && (!f.sku || item.fields.sku === f.sku));
        const scopes = other('quote').filter(item => (po ? item.fields.orderId === po : item.id === record.id) && (!f.sku || item.fields.sku === f.sku) && globalThis.RelayImpact.currencyOf(item.fields) === 'INR');
        draft = [order?.fields.quantity ?? '', '', ['Supplier,Available,Unit price,Fees,Delivery days', ...scopes.map(({ fields }) => csvLine([fields.supplier, fields.available, fields.unitPrice, fields.fees, fields.leadDays]))].join('\n')]; break;
      }
      case 'spec': id = 'compatibility'; draft = [fields(record), '']; break;
      case 'listing': case 'packaging': id = record.type; draft = [fields(spec), fields(record)]; break;
      default: return;
    }
    endGuide();
    const target = byId(id);
    target.fields.forEach((_, index) => resetImport(`${id}:${index}`));
    state.sampleDrafts.delete(id);
    state.drafts[id] = draft;
    delete state.results[id];
    state.linked[id] = { sku: f.sku, orderId: f.orderId, label: `Opened from business records · ${record.label}` };
    navigate(id);
  }

  document.addEventListener('click', event => {
    const automationAction = event.target.closest('[data-automation]');
    if (automationAction) { event.preventDefault(); void automation.click(automationAction); return; }
    const platformAction = event.target.closest('[data-business]');
    if (platformAction) { event.preventDefault(); business.click(platformAction); return; }
    if (event.target.closest('.skip')) { event.preventDefault(); root.focus(); return; }
    if (event.target.closest('#menu-toggle')) { openMenu(); return; }
    if (event.target.closest('#drawer-close, #drawer-backdrop')) { closeMenu(true); return; }
    if (event.target.closest('#find-tool')) { openFinder(); return; }
    if (event.target.closest('#close-finder')) { finder.close(); return; }
    const finderTool = event.target.closest('[data-finder-tool], [data-finder-record]');
    if (finderTool) {
      event.preventDefault();
      finderOrigin = null;
      finder.close();
      endGuide();
      if (finderTool.dataset.finderRecord) business.click({ dataset: { business: 'record', recordId: finderTool.dataset.finderRecord } });
      else {
        if (route() === finderTool.dataset.finderTool) root.focus({ preventScroll: true });
        navigate(finderTool.dataset.finderTool);
      }
      return;
    }
    const queueItem = event.target.closest('[data-queue-item]');
    if (queueItem) { event.preventDefault(); jumpToReview(queueItem.dataset.queueItem); return; }
    const pageLink = event.target.closest('.nav-link, .section-tab, .quick-link, .brand, .tool-card');
    if (pageLink) {
      endGuide();
      state.completed = false;
      if (closeMenu() && pageLink.hash === location.hash) root.focus({ preventScroll: true });
    }
    const filter = event.target.closest('[data-filter]');
    if (filter) {
      state.filter = filter.dataset.filter;
      render();
      $(`[data-filter="${state.filter}"]`)?.focus();
      announce(`${state.filter} selected.`);
      return;
    }
    const action = event.target.closest('[data-action]')?.dataset.action;
    const tool = byId(route());
    const reopened = event.target.closest('[data-reopen]');
    if (reopened) {
      const id = reopened.dataset.reopen;
      delete activeCase().reviews[id];
      caseBook.persist(state.cases);
      state.openCaseRow = id;
      render();
      $(`#note-${id}`)?.focus();
      announce('Review reopened.');
      return;
    }
    switch (action) {
      case 'guide': guideTo(0); break;
      case 'next': guideTo(state.guide + 1); break;
      case 'previous': guideTo(state.guide - 1); break;
      case 'end-guide': endGuide(); navigate('sample-case'); break;
      case 'dismiss': state.completed = false; render(); break;
      case 'sample': prepareSample(tool); render(); $('#field-0')?.focus(); announce('Sample inputs loaded.'); break;
      case 'clear':
        tool.fields.forEach((_, index) => resetImport(`${tool.id}:${index}`));
        state.drafts[tool.id] = blankDraft(tool);
        state.sampleDrafts.delete(tool.id);
        delete state.results[tool.id];
        delete state.linked[tool.id];
        render();
        $('#field-0')?.focus();
        break;
      case 'export': download(tool); break;
      case 'export-case': downloadCase(activeCase()); break;
      case 'save-case': saveCase(tool); break;
      case 'business-stage': stageBusiness(tool); break;
      case 'handoff-invoice': {
        const output = state.results.invoice;
        if (output?.handoff) sendToTool('duplicate', output.handoff, { label: `Bill details copied from Read a bill · ${output.context.reference}` });
        break;
      }
    }
  });

  document.addEventListener('input', event => {
    if (event.target === finderQuery) { renderFinder(); return; }
    if (event.target.matches('input:not([type="file"]):not([type="hidden"]), select, textarea')) {
      event.target.closest('form.business-form')?.setAttribute('data-dirty', '');
    }
    const field = event.target.dataset.field;
    const id = route();
    if (field === undefined || !byId(id)) return;
    state.drafts[id][Number(field)] = event.target.value;
    if (state.results[id]) {
      delete state.results[id];
      $('#result').innerHTML = `<p class="stale" data-result-stale>${icon('alert')} You changed something. Run the check again.</p>`;
    }
  });
  document.addEventListener('change', event => {
    if (automation.change(event.target)) return;
    if (business.onChange(event.target)) return;
    const index = event.target.dataset.upload;
    const file = event.target.files?.[0];
    const tool = byId(route());
    if (index !== undefined && file && tool) void importFile(tool, Number(index), file);
  });
  document.addEventListener('submit', event => {
    if (event.target.dataset.automationForm) { event.preventDefault(); void automation.submit(event.target); return; }
    if (event.target.dataset.businessForm) { event.preventDefault(); business.submit(event.target, event.submitter); return; }
    if (event.target.id === 'finder-form') {
      event.preventDefault();
      const current = finder.contains(document.activeElement) && document.activeElement.closest('.finder-result');
      (current || $('.finder-result', finder))?.click();
      return;
    }
    if (event.target.id === 'order-handoff') {
      event.preventDefault();
      const sku = new FormData(event.target).get('sku');
      const context = state.results.orders?.context;
      const line = context?.items.find(([code]) => code === sku);
      if (line) sendToTool('quotes', String(line[1]), { sku, orderId: context.order, label: `Quantity filled from ${context.order || 'the extracted order'} · ${sku} · ${line[1]} units` });
      return;
    }
    if (event.target.dataset.review) {
      event.preventDefault();
      const id = event.target.dataset.review;
      const input = event.target.elements.note;
      const note = input.value.trim();
      if (!note) { input.value = ''; input.reportValidity(); return; }
      activeCase().reviews[id] = note;
      const persisted = caseBook.persist(state.cases);
      state.openCaseRow = id;
      render();
      $(`[data-reopen="${id}"]`)?.focus();
      announce(persisted ? 'Decision note saved. Review complete.' : 'Review complete for this session. Browser storage is unavailable.');
      return;
    }
    if (event.target.id !== 'tool-form') return;
    event.preventDefault();
    const id = route();
    if ([...state.imports.keys()].some(key => key.startsWith(`${id}:`))) { announce('Wait for the file import to finish before running this check.'); return; }
    updateResult(id);
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); openFinder(); return; }
    if (finder.open && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      const links = $$('.finder-result', finder);
      if (!links.length) return;
      event.preventDefault();
      const index = links.indexOf(document.activeElement);
      const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? links.length - 1 : index - 1;
      (links[next] ?? finderQuery).focus();
      return;
    }
    if (document.body.classList.contains('menu-open') && !finder.open) {
      if (event.key === 'Escape') { event.preventDefault(); closeMenu(true); }
      if (event.key === 'Tab') {
        const links = $$('a[href], summary, button', $('#sidebar')).filter(element => element.getClientRects().length);
        const edge = event.shiftKey ? links[0] : links.at(-1);
        if (document.activeElement === edge) {
          event.preventDefault();
          (event.shiftKey ? links.at(-1) : links[0])?.focus();
        }
      }
    }
  });
  window.addEventListener('hashchange', () => {
    if (state.guide >= 0 && route() !== guide[state.guide]?.id) endGuide();
    render();
    const review = state.focusCaseRow && $(`[data-case-row="${state.focusCaseRow}"]`);
    state.focusCaseRow = undefined;
    if (review) (review.querySelector('summary') ?? review).focus();
    else { root.focus({ preventScroll: true }); window.scrollTo(0, 0); }
  });
  document.addEventListener('dragover', event => { if (event.target.closest('#intake-drop') && event.dataTransfer?.types.includes('Files')) event.preventDefault(); });
  document.addEventListener('drop', event => { if (event.target.closest('#intake-drop') && event.dataTransfer?.files.length) { event.preventDefault(); void business.files(Array.from(event.dataTransfer.files)); } });
  business.connect({ route, navigate, refresh: render, announce, read: extractDocument, export: exportCsv, legacy: openLegacy,
    searchUpdated: () => { if (finder.open && finderQuery.value.trim()) renderFinder(); } });
  void automation.connect({ route, refresh: render, announce, read: extractDocument, review: business.reviewAutomation });
  globalThis.ClarionAccount.onChange(render);
  render();
})();
