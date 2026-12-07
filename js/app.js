/* RepairRelay desk. State stays in localStorage. No messages leave the browser. */
(function () {
  'use strict';

  var D = window.RepairRelayData;
  var main = document.getElementById('main');
  if (!D || !main) {
    if (main) main.textContent = 'The desk scripts did not load.';
    return;
  }

  var SLOTS = ['08:00–10:00', '10:00–12:00', '12:00–14:00', '14:00–16:00', '16:00–18:00'];
  var EXAMPLES = {
    leak: {
      source: 'text',
      propertyId: 'prop-hawthorne',
      unitId: 'haw-3c',
      subject: 'Sewage coming up in the bathtub',
      body: 'Sewage is overflowing from the bathtub onto the bathroom floor. The smell is strong and it is still rising. We shut the bathroom door.',
      photoNote: 'Water over the rim of the tub'
    },
    heat: {
      source: 'email',
      propertyId: 'prop-maple',
      unitId: 'map-b',
      subject: 'No heat this morning',
      body: 'There is no heat and the furnace is out. The thermostat is set to 68 and the apartment is cold. It worked yesterday afternoon.',
      photoNote: ''
    },
    ants: {
      source: 'photo',
      propertyId: 'prop-cedar',
      unitId: 'ced-8',
      subject: 'Ants in the pantry',
      body: 'Ants in the pantry along the bottom shelf. A thin trail, no other pests. Started yesterday.',
      photoNote: 'Trail along the pantry baseboard'
    }
  };

  var timers = [];
  var toastTimer = 0;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var db = load();
  var ui = freshUi();
  save();

  if (!location.hash) {
    var narrowStart = window.matchMedia('(max-width: 900px)').matches;
    history.replaceState(null, '', narrowStart ? '#inbox' : '#inbox/WO-1042');
  }
  ui.forceList = window.matchMedia('(max-width: 900px)').matches && !route().id;

  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);
  document.addEventListener('input', onInput);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && ui.modal) {
      ui.modal = null;
      render();
    }
  });
  window.addEventListener('hashchange', function () {
    var current = route();
    var narrow = window.matchMedia('(max-width: 900px)').matches;
    if ((current.view === 'inbox' || current.view === 'messages') && current.id) ui.forceList = false;
    else if (narrow) ui.forceList = true;
    render();
  });
  document.getElementById('reset-data').addEventListener('click', resetDesk);

  render();

  function freshUi() {
    return {
      search: '',
      urgency: 'all',
      status: 'all',
      trade: 'all',
      messageFilter: 'all',
      modal: null,
      form: {},
      formErrors: {},
      vendorForm: emptyVendor(),
      vendorErrors: [],
      checked: {},
      readingId: null,
      flashId: null,
      forceList: false,
      focusId: null,
      scrollTarget: null
    };
  }

  function emptyVendor() {
    return { name: '', phone: '', email: '', rateLabel: '', notes: '', trades: [], areas: [] };
  }

  function load() {
    try {
      var raw = localStorage.getItem(D.STORAGE_KEY);
      if (!raw) return D.seed();
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.requests) || !Array.isArray(parsed.vendors) || !Array.isArray(parsed.properties)) {
        return D.seed();
      }
      return parsed;
    } catch (error) {
      return D.seed();
    }
  }

  function save() {
    try {
      localStorage.setItem(D.STORAGE_KEY, JSON.stringify(db));
    } catch (error) {
      toast('This browser blocked local storage. Changes may disappear on refresh.');
    }
  }

  function later(fn, ms) {
    var id = setTimeout(fn, ms);
    timers.push(id);
    return id;
  }

  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function money(amount) {
    return Number(amount || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  }

  function when(iso) {
    var then = new Date(iso).getTime();
    if (isNaN(then)) return '';
    var mins = Math.round((Date.now() - then) / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return mins + ' min ago';
    var hours = Math.round(mins / 60);
    if (hours < 24) return hours === 1 ? '1 hr ago' : hours + ' hr ago';
    var days = Math.round(hours / 24);
    if (days < 14) return days === 1 ? '1 day ago' : days + ' days ago';
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function route() {
    var hash = (location.hash || '#inbox').replace(/^#/, '');
    var parts = hash.split('/').filter(Boolean);
    var view = parts[0] || 'inbox';
    var known = { inbox: 1, board: 1, vendors: 1, properties: 1, messages: 1, costs: 1 };
    if (!known[view]) view = 'inbox';
    return { view: view, id: parts[1] ? decodeURIComponent(parts[1]) : '' };
  }

  function propertyById(id) {
    return db.properties.filter(function (item) { return item.id === id; })[0] || null;
  }

  function unitOf(req) {
    var property = propertyById(req.propertyId);
    if (!property) return { id: '', label: '—', tenant: { name: 'Unknown', phone: '', email: '' } };
    return property.units.filter(function (unit) { return unit.id === req.unitId; })[0] || property.units[0];
  }

  function people(req) {
    var unit = unitOf(req);
    return {
      name: req.tenantName || unit.tenant.name,
      phone: req.contact || unit.tenant.phone,
      email: req.tenantEmail || unit.tenant.email
    };
  }

  function vendorById(id) {
    return db.vendors.filter(function (item) { return item.id === id; })[0] || null;
  }

  function requestById(id) {
    return db.requests.filter(function (item) { return item.id === id; })[0] || null;
  }

  function messageById(id) {
    return db.messages.filter(function (item) { return item.id === id; })[0] || null;
  }

  function contextFor(req) {
    var property = propertyById(req.propertyId);
    var unit = unitOf(req);
    var person = people(req);
    return {
      request: req,
      property: property,
      unit: { label: unit.label, tenant: person },
      vendor: vendorById(req.vendorId),
      owner: db.owner
    };
  }

  function toast(message) {
    var node = document.getElementById('toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { node.classList.remove('is-on'); }, 3600);
  }

  function say(message) {
    var node = document.getElementById('live');
    if (node) node.textContent = message;
  }

  function sorted(list) {
    var rank = { emergency: 0, urgent: 1, routine: 2 };
    return list.slice().sort(function (a, b) {
      var done = (a.status === 'completed' ? 1 : 0) - (b.status === 'completed' ? 1 : 0);
      if (done) return done;
      var urgency = (a.urgency ? rank[a.urgency] : -1) - (b.urgency ? rank[b.urgency] : -1);
      if (urgency) return urgency;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  }

  function matches(req) {
    if (ui.urgency === 'none' && req.urgency) return false;
    if (ui.urgency !== 'all' && ui.urgency !== 'none' && req.urgency !== ui.urgency) return false;
    if (ui.status !== 'all' && req.status !== ui.status) return false;
    var query = ui.search.trim().toLowerCase();
    if (!query) return true;
    var person = people(req);
    var property = propertyById(req.propertyId);
    var blob = [req.id, req.subject, req.body, req.photoNote, person.name, property ? property.name : '', property ? property.address : ''].join(' ').toLowerCase();
    return blob.indexOf(query) !== -1;
  }

  function spend(propertyId, unitId) {
    var sums = { estimated: 0, invoiced: 0, paid: 0 };
    db.requests.forEach(function (req) {
      if (req.propertyId !== propertyId) return;
      if (unitId && req.unitId !== unitId) return;
      (req.costs || []).forEach(function (cost) {
        if (sums[cost.status] != null) sums[cost.status] += Number(cost.amount) || 0;
      });
    });
    sums.total = sums.estimated + sums.invoiced + sums.paid;
    return sums;
  }

  function pill(kind, label) {
    return '<span class="pill pill-' + esc(kind) + '">' + esc(label) + '</span>';
  }

  function chip(action, value, current, label) {
    var on = current === value;
    return '<button type="button" class="chip' + (on ? ' is-on' : '') + '" data-action="' + action + '" data-value="' + esc(value) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(label) + '</button>';
  }

  function updateChrome(view) {
    var openCount = db.requests.filter(function (req) {
      return req.status === 'new' || req.status === 'triaged';
    }).length;
    var draftCount = db.messages.filter(function (msg) { return msg.status === 'draft'; }).length;
    document.getElementById('count-inbox').textContent = String(openCount);
    document.getElementById('count-drafts').textContent = String(draftCount);
    document.getElementById('side-owner').textContent = db.owner.name;
    document.getElementById('side-company').textContent = db.owner.company + ' · fictional';
    document.querySelectorAll('[data-nav]').forEach(function (link) {
      var on = link.getAttribute('data-nav') === view;
      link.classList.toggle('is-current', on);
      if (on) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    var titles = { inbox: 'Inbox', board: 'Board', vendors: 'Vendors', properties: 'Properties', messages: 'Messages', costs: 'Costs' };
    document.title = (titles[view] || 'Desk') + ' · RepairRelay';
  }

  function captureFocus() {
    var active = document.activeElement;
    if (!active || !active.id) return null;
    if (active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA' && active.tagName !== 'SELECT') return null;
    var list = document.querySelector('.list-scroll');
    var detail = document.querySelector('.detail-scroll');
    return {
      id: active.id,
      start: typeof active.selectionStart === 'number' ? active.selectionStart : null,
      end: typeof active.selectionEnd === 'number' ? active.selectionEnd : null,
      listTop: list ? list.scrollTop : 0,
      detailTop: detail ? detail.scrollTop : 0
    };
  }

  function restoreFocus(snap) {
    if (!snap) return;
    var node = document.getElementById(snap.id);
    if (node) {
      node.focus();
      if (snap.start != null && node.setSelectionRange) {
        try { node.setSelectionRange(snap.start, snap.end); } catch (error) { /* date inputs */ }
      }
    }
    var list = document.querySelector('.list-scroll');
    var detail = document.querySelector('.detail-scroll');
    if (list) list.scrollTop = snap.listTop;
    if (detail && !ui.scrollTarget) detail.scrollTop = snap.detailTop;
  }

  function render() {
    var snap = ui.focusId ? null : captureFocus();
    var current = route();
    main.innerHTML = mainHtml(current);
    document.getElementById('modal-root').innerHTML = modalHtml();
    updateChrome(current.view);
    if (ui.focusId) {
      var focus = document.getElementById(ui.focusId);
      ui.focusId = null;
      if (focus) focus.focus();
    } else {
      restoreFocus(snap);
    }
    if (ui.scrollTarget) {
      var target = document.getElementById(ui.scrollTarget);
      ui.scrollTarget = null;
      if (target) target.scrollIntoView({ block: 'start' });
    }
  }

  function mainHtml(current) {
    if (current.view === 'board') return viewBoard();
    if (current.view === 'vendors') return viewVendors();
    if (current.view === 'properties') return viewProperties();
    if (current.view === 'messages') return viewMessages(current);
    if (current.view === 'costs') return viewCosts();
    return viewInbox(current);
  }

  function viewShell(title, lede, body, bodyClass) {
    return '<section class="view"><header class="view-head"><div><h1>' + esc(title) + '</h1><p class="lede-sm">' + esc(lede) + '</p></div></header><div class="view-body' + (bodyClass ? ' ' + bodyClass : '') + '">' + body + '</div></section>';
  }

  function viewInbox(current) {
    var visible = sorted(db.requests.filter(matches));
    var selected = requestById(current.id) || requestById('WO-1042') || visible[0] || db.requests[0] || null;
    var list = visible.map(function (req) { return requestLink(req, selected && req.id === selected.id); }).join('');
    if (!list) list = '<p class="empty">No requests match this filter.</p>';
    var filters = [
      chip('filter-urgency', 'all', ui.urgency, 'All'),
      chip('filter-urgency', 'none', ui.urgency, 'Needs triage'),
      chip('filter-urgency', 'emergency', ui.urgency, 'Emergency'),
      chip('filter-urgency', 'urgent', ui.urgency, 'Urgent'),
      chip('filter-urgency', 'routine', ui.urgency, 'Routine')
    ].join('');
    var statuses = ['all', 'new', 'triaged', 'dispatched', 'scheduled', 'completed'].map(function (status) {
      var label = status === 'all' ? 'Any status' : D.statusLabel(status);
      return chip('filter-status', status, ui.status, label);
    }).join('');
    var paneClass = ui.forceList ? 'is-list' : 'is-detail';
    var body = '<div class="inbox ' + paneClass + '"><section class="pane list-pane"><div class="pane-head"><div class="chips">' + filters + '</div><div class="chips" style="margin-top:6px">' + statuses + '</div><label class="sr-only" for="inbox-search">Search requests</label><input class="search" id="inbox-search" type="search" placeholder="Search tenant, unit, or words" value="' + esc(ui.search) + '"></div><div class="list-scroll">' + list + '</div></section><section class="pane detail-pane"><div class="detail-scroll">' + (selected ? detailHtml(selected) : '<p class="empty">Create a request to open the desk.</p>') + '</div></section></div>';
    var countLabel = visible.length + (visible.length === 1 ? ' request' : ' requests') + ' in view. Fictional sample portfolio.';
    return viewShell('Inbox', countLabel, body, 'is-split');
  }

  function requestLink(req, active) {
    var person = people(req);
    var property = propertyById(req.propertyId);
    var unit = unitOf(req);
    var tone = req.urgency || 'wait';
    var badge = ui.readingId === req.id
      ? '<span class="reading">Reading…</span>'
      : pill(req.urgency || 'wait', req.urgency ? D.urgencyLabel(req.urgency) : 'Needs triage');
    return '<a class="req ' + esc(tone) + (active ? ' is-active' : '') + '" href="#inbox/' + esc(req.id) + '"' + (active ? ' aria-current="page"' : '') + '><div class="req-top">' + badge + '<span class="meta">' + esc(when(req.createdAt)) + '</span></div><strong>' + esc(req.subject) + '</strong><div class="meta">' + esc(person.name) + ' · ' + esc(property ? property.name : '') + ' ' + esc(unit.label) + ' · ' + esc(D.sourceLabel(req.source)) + ' · ' + esc(D.statusLabel(req.status)) + '</div></a>';
  }

  function detailHtml(req) {
    var person = people(req);
    var property = propertyById(req.propertyId);
    var unit = unitOf(req);
    var flash = ui.flashId === req.id ? ' is-flash' : '';
    var where = property ? property.name + ' · Unit ' + unit.label + ' · ' + property.city + ', ' + property.region : '';
    var tradePill = req.category ? pill('trade', D.categoryLabel(req.category)) : '';
    var photo = req.photoNote ? '<figure class="photo-note"><div class="photo-art" aria-hidden="true"><span>Photo note</span></div><figcaption>' + esc(req.photoNote) + '</figcaption></figure>' : '';
    return '<article class="detail-head' + flash + '"><button type="button" class="btn btn-ghost back-btn" data-action="back-list">All requests</button><div class="row-between"><div class="chips">' + pill(req.status, D.statusLabel(req.status)) + (req.urgency ? pill(req.urgency, D.urgencyLabel(req.urgency)) : pill('wait', 'Not triaged')) + tradePill + '</div><span class="meta">' + esc(req.id) + '</span></div><h2>' + esc(req.subject) + '</h2><p class="meta">' + esc(person.name) + ' · ' + esc(person.phone) + ' · ' + esc(where) + ' · ' + esc(D.sourceLabel(req.source)) + ' · ' + esc(when(req.createdAt)) + '</p></article><div class="detail-grid"><section class="block"><p class="kicker">Tenant</p><h3>What came in</h3><p class="tenant-body">' + esc(req.body) + '</p>' + photo + '</section>' + triageBlock(req) + '</div>' + nextStep(req) + accessBlock(req) + composer(req) + costBlock(req) + timeline(req);
  }

  function triageBlock(req) {
    if (ui.readingId === req.id) {
      return '<section class="block triage" aria-live="polite"><p class="kicker">Triage</p><h3>Reading the request</h3><p>Keyword rules are running in this browser.</p><div class="bar"><span style="width:45%"></span></div></section>';
    }
    if (!req.suggestion) {
      return '<section class="block triage"><p class="kicker">Triage</p><h3>Not classified yet</h3><p>Run the rules to mark urgency, trade, follow-up questions, and a vendor. You can override the result before any draft is written.</p><button type="button" class="btn btn-primary" data-action="run-triage" data-id="' + esc(req.id) + '">Triage this request</button></section>';
    }
    var emergency = req.urgency === 'emergency';
    var confidenceCopy = {
      high: 'Strong keyword match.',
      medium: 'Partial keyword match. Confirm before you dispatch.',
      low: 'Weak match. Reclassify if the trade is wrong.'
    };
    var suggested = req.suggestion;
    var changed = suggested.urgency !== req.urgency || suggested.category !== req.category;
    var headline = D.urgencyLabel(req.urgency) + ' · ' + D.categoryLabel(req.category);
    var sentence = suggested.sentence || '';
    if (!sentence && suggested.summary) {
      var marker = ' issue. ';
      var at = suggested.summary.indexOf(marker);
      sentence = at === -1 ? suggested.summary : suggested.summary.slice(at + marker.length);
    }
    var rationale = (suggested.rationale || []).map(function (line) { return '<li>' + esc(line) + '</li>'; }).join('');
    var urgencyButtons = ['emergency', 'urgent', 'routine'].map(function (level) {
      var on = req.urgency === level ? ' is-' + level : '';
      return '<button type="button" class="' + on + '" data-action="set-urgency" data-id="' + esc(req.id) + '" data-value="' + level + '" aria-pressed="' + (req.urgency === level ? 'true' : 'false') + '">' + esc(D.urgencyLabel(level)) + '</button>';
    }).join('');
    var categories = Object.keys(D.CATEGORIES).map(function (key) {
      return '<option value="' + key + '"' + (req.category === key ? ' selected' : '') + '>' + esc(D.CATEGORIES[key]) + '</option>';
    }).join('');
    var questions = (req.questions || []).map(function (question) {
      var value = req.answers && req.answers[question.id] ? req.answers[question.id] : '';
      return '<label class="q"><span>' + esc(question.text) + '</span><input id="ans-' + esc(req.id) + '-' + esc(question.id) + '" data-bind="answer" data-request="' + esc(req.id) + '" data-qid="' + esc(question.id) + '" value="' + esc(value) + '" placeholder="Tenant answer, if you have it"></label>';
    }).join('');
    var vendor = vendorById(req.vendorId);
    var suggestedVendor = suggestedVendorFor(req);
    var vendorOptions = db.vendors.map(function (item) {
      return '<option value="' + esc(item.id) + '"' + (req.vendorId === item.id ? ' selected' : '') + '>' + esc(item.name) + '</option>';
    }).join('');
    var vendorLine = vendor
      ? esc(vendor.name) + ' · ' + esc((vendor.trades || []).map(D.categoryLabel).join(', ')) + ' · ' + esc((vendor.areas || []).join(', ')) + (vendor.rating ? ' · ' + esc(vendor.rating.toFixed(1)) : ' · New') + ' · ' + esc(vendor.rateLabel)
      : 'No vendor selected.';
    return '<section class="block triage' + (emergency ? ' is-emergency' : '') + '" aria-label="Triage"><p class="kicker">Triage · rule match ' + esc(suggested.confidence) + '</p><h3>' + esc(headline) + '</h3><p>' + esc(sentence) + '</p><p class="fine">Simulated with keyword rules in this browser. Nothing is sent. ' + esc(confidenceCopy[suggested.confidence] || '') + '</p>' + (emergency ? '<p class="callout">Treat this as an active emergency. Confirm the tenant is safe before you dispatch.</p>' : '') + (changed ? '<p class="fine">Desk suggested ' + esc(D.urgencyLabel(suggested.urgency)) + ' · ' + esc(D.categoryLabel(suggested.category)) + '. You changed the classification.</p>' : '') + '<ul class="rationale">' + rationale + '</ul><p class="kicker">Urgency</p><div class="seg" role="group" aria-label="Urgency">' + urgencyButtons + '</div><label class="q"><span>Trade</span><select data-action="set-category" data-id="' + esc(req.id) + '" aria-label="Trade">' + categories + '</select></label><div class="vendor-pick"><p class="kicker">Suggested vendor</p><p>' + vendorLine + '</p><p class="fine">' + (suggestedVendor ? 'Rules suggest ' + esc(suggestedVendor.name) + ' for ' + esc(propertyById(req.propertyId).city) + ' ' + esc(D.categoryLabel(req.category).toLowerCase()) + '.' : 'No directory match.') + ' Sample vendor.</p><label class="q"><span>Vendor on this request</span><select data-action="set-vendor" data-id="' + esc(req.id) + '" aria-label="Vendor">' + vendorOptions + '</select></label><button type="button" class="btn btn-ghost" data-action="use-suggested" data-id="' + esc(req.id) + '">Use suggested vendor</button></div>' + questions + '</section>';
  }

  function suggestedVendorFor(req) {
    var property = propertyById(req.propertyId);
    if (!req.category || !property) return null;
    return D.suggestVendor(db.vendors, req.category, property.city);
  }

  function nextStep(req) {
    var text = 'A person approves every outbound message.';
    var button = '';
    if (ui.readingId === req.id) {
      text = 'Reading the request. The card will move to Triaged when the rules finish.';
    } else if (req.status === 'new' || !req.suggestion) {
      text = 'Triage comes first. Dispatch stays locked until you do.';
      button = '<button type="button" class="btn btn-primary" data-action="run-triage" data-id="' + esc(req.id) + '">Triage this request</button>';
    } else if (req.status === 'triaged') {
      var vendorDraft = db.messages.filter(function (msg) {
        return msg.requestId === req.id && msg.audience === 'vendor' && msg.status === 'draft';
      })[0];
      if (!req.vendorId) {
        text = 'Choose a vendor, then prepare the drafts.';
      } else if (vendorDraft) {
        text = 'The vendor draft is waiting. Approve it to move this to Dispatched.';
        button = '<button type="button" class="btn btn-primary" data-action="scroll-to" data-target="composer">Review dispatch approval</button>';
      } else {
        text = 'Prepare tenant, vendor, and owner drafts. They stay here until you approve them.';
        button = '<button type="button" class="btn btn-primary" data-action="prepare" data-id="' + esc(req.id) + '">Prepare messages</button>';
      }
    } else if (req.status === 'dispatched') {
      if (!req.accessWindow || !req.accessWindow.date) {
        text = 'Vendor dispatch is marked sent in this demo. Set an access window next.';
        button = '<button type="button" class="btn btn-primary" data-action="scroll-to" data-target="access-window">Set an access window</button>';
      } else {
        text = 'Access window is ' + D.formatWindow(req.accessWindow) + '. Mark the visit scheduled when you are ready.';
        button = '<button type="button" class="btn btn-primary" data-action="mark-scheduled" data-id="' + esc(req.id) + '">Mark scheduled</button>';
      }
    } else if (req.status === 'scheduled') {
      text = 'Visit is scheduled' + (req.accessWindow ? ' for ' + D.formatWindow(req.accessWindow) : '') + '. Close it when the work is done.';
      button = '<button type="button" class="btn btn-primary" data-action="mark-completed" data-id="' + esc(req.id) + '">Mark completed</button>';
    } else {
      text = 'Closed in the sample ledger. Costs stay on the unit.';
    }
    return '<section class="next-step"><div><p class="kicker">Next</p><p>' + esc(text) + '</p></div>' + button + '</section>';
  }

  function accessBlock(req) {
    if (!req.suggestion) return '';
    var date = req.accessWindow && req.accessWindow.date ? req.accessWindow.date : '';
    var slot = req.accessWindow && req.accessWindow.slot ? req.accessWindow.slot : SLOTS[1];
    var options = SLOTS.map(function (item) {
      return '<option' + (item === slot ? ' selected' : '') + '>' + esc(item) + '</option>';
    }).join('');
    return '<section class="block" id="access-window"><p class="kicker">Access</p><h3>Window for the vendor</h3><p class="fine">Saved on the request. Unsent drafts can be rebuilt so they mention it.</p><form class="stack-form" id="window-form" data-request="' + esc(req.id) + '"><label class="field"><span>Date</span><input id="window-date" type="date" value="' + esc(date) + '" required></label><label class="field"><span>Window</span><select id="window-slot">' + options + '</select></label><button class="btn btn-ghost" type="submit">Save access window</button></form></section>';
  }

  function composer(req) {
    if (!req.suggestion) return '';
    var messages = db.messages.filter(function (msg) { return msg.requestId === req.id; });
    var cards = messages.map(messageCard).join('');
    if (!cards) cards = '<p class="fine">No drafts yet. Prepare messages when the vendor is chosen. Approval is required before a draft is marked sent.</p>';
    var rebuild = messages.some(function (msg) { return msg.status === 'draft'; })
      ? '<button type="button" class="btn btn-ghost" data-action="rebuild-drafts" data-id="' + esc(req.id) + '">Rebuild unsent drafts</button>'
      : '';
    var prepare = req.status === 'completed' ? '' : '<button type="button" class="btn btn-ghost" data-action="prepare" data-id="' + esc(req.id) + '">Prepare missing messages</button>';
    return '<section class="block" id="composer"><p class="kicker">Composer</p><h3>Approve before it is marked sent</h3><p class="fine">Drafts are written from the request. Checking the box and approving only updates this browser.</p><div class="stack-form">' + prepare + rebuild + '</div>' + cards + '</section>';
  }

  function audienceLabel(id) {
    return { tenant: 'Tenant', vendor: 'Vendor', owner: 'Owner' }[id] || id;
  }

  function recipient(req, audience) {
    var person = people(req);
    var property = propertyById(req.propertyId);
    var vendor = vendorById(req.vendorId);
    if (audience === 'tenant') return person.name + ' · ' + (person.phone || 'no phone');
    if (audience === 'vendor') return vendor ? vendor.name : 'No vendor selected';
    if (!property) return 'Owner';
    return property.ownerIsSelf ? property.ownerName + ' · owner file' : property.ownerName + ' · property owner';
  }

  function messageCard(msg) {
    var req = requestById(msg.requestId);
    var locked = msg.status === 'sent';
    var checked = !!ui.checked[msg.id];
    var approve = locked
      ? '<p class="fine">Marked sent in this demo ' + esc(when(msg.sentAt)) + '. Nothing was delivered.</p>'
      : '<label class="approve"><input type="checkbox" data-action="toggle-approve" data-id="' + esc(msg.id) + '"' + (checked ? ' checked' : '') + '><span>I approve this message. Mark it sent inside this demo.</span></label><button type="button" class="btn btn-primary" id="send-' + esc(msg.id) + '" data-action="send" data-id="' + esc(msg.id) + '"' + (checked ? '' : ' disabled') + '>Approve and mark sent</button>';
    return '<article class="message"><header><div><strong>' + esc(audienceLabel(msg.audience)) + '</strong><div class="meta">' + esc(req ? recipient(req, msg.audience) : '') + '</div></div>' + pill(msg.status, msg.status === 'sent' ? 'Marked sent' : 'Draft') + '</header><label class="q"><span>Subject</span><input data-bind="subject" data-id="' + esc(msg.id) + '" value="' + esc(msg.subject) + '"' + (locked ? ' readonly' : '') + '></label><label class="q"><span>Message</span><textarea data-bind="body" data-id="' + esc(msg.id) + '" rows="8"' + (locked ? ' readonly' : '') + '>' + esc(msg.body) + '</textarea></label>' + approve + '</article>';
  }

  function costBlock(req) {
    var rows = (req.costs || []).map(function (cost) {
      var vendor = vendorById(cost.vendorId);
      return '<tr><td>' + esc(cost.description) + '</td><td>' + esc(vendor ? vendor.name : '—') + '</td><td>' + esc(cost.status) + '</td><td>' + esc(money(cost.amount)) + '</td><td><button type="button" class="btn btn-ghost" data-action="remove-cost" data-id="' + esc(req.id) + '" data-cost="' + esc(cost.id) + '">Remove</button></td></tr>';
    }).join('');
    var table = rows ? '<table><thead><tr><th>Description</th><th>Vendor</th><th>Status</th><th>Amount</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p class="fine">No costs on this request yet.</p>';
    return '<section class="block"><p class="kicker">Ledger</p><h3>Cost on this unit</h3><p class="fine">Fictional until you replace it. Amounts stay in this browser.</p>' + table + '<form class="stack-form" id="cost-form" data-request="' + esc(req.id) + '"><label class="field"><span>Description</span><input name="description" required placeholder="After-hours call"></label><label class="field"><span>Amount (USD)</span><input name="amount" type="number" min="0.01" step="0.01" required></label><label class="field"><span>Status</span><select name="status"><option value="estimated">Estimated</option><option value="invoiced">Invoiced</option><option value="paid">Paid</option></select></label><button class="btn btn-ghost" type="submit">Add to unit ledger</button></form></section>';
  }

  function timeline(req) {
    var items = (req.events || []).slice().reverse().map(function (event) {
      return '<li><time datetime="' + esc(event.at) + '">' + esc(when(event.at)) + '</time>' + esc(event.text) + '</li>';
    }).join('');
    return '<section class="block"><p class="kicker">History</p><h3>On this request</h3><ul class="timeline">' + (items || '<li>No events yet.</li>') + '</ul></section>';
  }

  function viewBoard() {
    var columns = ['new', 'triaged', 'dispatched', 'scheduled', 'completed'].map(function (status) {
      var items = sorted(db.requests.filter(function (req) { return req.status === status; }));
      var cards = items.map(function (req) {
        var property = propertyById(req.propertyId);
        var unit = unitOf(req);
        var vendor = vendorById(req.vendorId);
        var tone = req.urgency || 'wait';
        return '<a class="card-link ' + esc(tone) + '" href="#inbox/' + esc(req.id) + '">' + (req.urgency ? pill(req.urgency, D.urgencyLabel(req.urgency)) : pill('wait', 'Needs triage')) + '<strong>' + esc(req.subject) + '</strong><span class="meta">' + esc(property ? property.name : '') + ' ' + esc(unit.label) + (vendor ? ' · ' + esc(vendor.name) : '') + '</span></a>';
      }).join('');
      return '<section class="column"><h2>' + esc(D.statusLabel(status)) + ' · ' + items.length + '</h2>' + (cards || '<p class="empty">Nothing in this column.</p>') + '</section>';
    }).join('');
    return viewShell('Board', 'New to completed. Move work forward from the request, after you approve the dispatch.', '<div class="board">' + columns + '</div>');
  }

  function viewVendors() {
    var vendors = db.vendors.filter(function (vendor) {
      return ui.trade === 'all' || vendor.trades.indexOf(ui.trade) !== -1;
    });
    var filters = [{ id: 'all', label: 'All' }].concat(Object.keys(D.CATEGORIES).map(function (key) {
      return { id: key, label: D.CATEGORIES[key] };
    })).map(function (item) {
      return chip('filter-trade', item.id, ui.trade, item.label);
    }).join('');
    var cards = vendors.map(function (vendor) {
      var jobs = db.requests.filter(function (req) {
        return req.vendorId === vendor.id && req.status !== 'completed';
      }).length;
      var tags = vendor.trades.map(function (trade) { return pill('wait', D.categoryLabel(trade)); }).join(' ');
      return '<article class="v-card"><p class="kicker">Sample vendor</p><h2>' + esc(vendor.name) + '</h2><div class="tags">' + tags + '</div><p>' + esc((vendor.areas || []).join(', ') || 'Coverage not set') + '</p><p class="meta">' + (vendor.rating ? esc(vendor.rating.toFixed(1)) + ' rating · ' : 'New · ') + esc(vendor.rateLabel) + ' · ' + jobs + ' open</p><p class="meta">' + esc(vendor.phone) + ' · ' + esc(vendor.email) + '</p><p>' + esc(vendor.notes || '') + '</p></article>';
    }).join('');
    var head = '<div class="head-row"><div class="chips">' + filters + '</div><button type="button" class="btn btn-primary" data-action="open-vendor">Add vendor</button></div>';
    return viewShell('Vendors', 'Your fictional directory. Suggestions prefer a trade match in the property city.', head + '<div class="vendor-grid">' + (cards || '<p class="empty">No vendors for that trade.</p>') + '</div>');
  }

  function viewProperties() {
    var cards = db.properties.map(function (property) {
      var totals = spend(property.id);
      var open = db.requests.filter(function (req) {
        return req.propertyId === property.id && req.status !== 'completed';
      }).length;
      var rows = property.units.map(function (unit) {
        var unitSpend = spend(property.id, unit.id);
        var unitOpen = db.requests.filter(function (req) {
          return req.propertyId === property.id && req.unitId === unit.id && req.status !== 'completed';
        }).length;
        return '<tr><td>' + esc(unit.label) + '</td><td>' + esc(unit.tenant.name) + '</td><td>' + unitOpen + '</td><td>' + esc(money(unitSpend.total)) + '</td></tr>';
      }).join('');
      return '<article class="p-card"><p class="kicker">Fictional property</p><h2>' + esc(property.name) + '</h2><p class="meta">' + esc(property.address) + ', ' + esc(property.city) + ', ' + esc(property.region) + ' ' + esc(property.postal) + '</p><p class="meta">Owner: ' + esc(property.ownerName) + (property.ownerIsSelf ? ' (desk user)' : ' (client)') + ' · ' + open + ' open</p><p>Recorded cost ' + esc(money(totals.total)) + ' · paid ' + esc(money(totals.paid)) + '</p><table><thead><tr><th>Unit</th><th>Tenant</th><th>Open</th><th>Cost</th></tr></thead><tbody>' + rows + '</tbody></table></article>';
    }).join('');
    return viewShell('Properties', 'Sample units only. Costs roll up from the requests on each unit.', '<div class="property-grid">' + cards + '</div>');
  }

  function viewMessages(current) {
    var visible = db.messages.filter(function (msg) {
      if (ui.messageFilter === 'draft') return msg.status === 'draft';
      if (ui.messageFilter === 'sent') return msg.status === 'sent';
      return true;
    }).slice().sort(function (a, b) {
      if (a.status !== b.status) return a.status === 'draft' ? -1 : 1;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
    var reqId = current.id || (visible[0] && visible[0].requestId) || '';
    var selected = requestById(reqId);
    var filters = [
      chip('filter-messages', 'all', ui.messageFilter, 'All'),
      chip('filter-messages', 'draft', ui.messageFilter, 'Needs approval'),
      chip('filter-messages', 'sent', ui.messageFilter, 'Marked sent')
    ].join('');
    var rows = visible.map(function (msg) {
      var req = requestById(msg.requestId);
      var on = req && req.id === reqId;
      return '<a class="req ' + (on ? 'is-active' : '') + '" href="#messages/' + esc(msg.requestId) + '"' + (on ? ' aria-current="page"' : '') + '><div class="req-top">' + pill(msg.status, msg.status === 'draft' ? 'Draft' : 'Marked sent') + '<span class="meta">' + esc(audienceLabel(msg.audience)) + '</span></div><strong>' + esc(msg.subject) + '</strong><div class="meta">' + esc(req ? req.id + ' · ' + req.subject : msg.requestId) + '</div></a>';
    }).join('');
    var list = '<section class="pane list-pane"><div class="pane-head"><div class="chips">' + filters + '</div></div><div class="list-scroll">' + (rows || '<p class="empty">No messages in this filter. Prepare drafts from a triaged request.</p>') + '</div></section>';
    var detail = '<section class="pane detail-pane"><div class="detail-scroll">' + (selected ? '<p class="meta"><a class="linkish" href="#inbox/' + esc(selected.id) + '">Open ' + esc(selected.id) + ' in the inbox</a></p>' + composer(selected) : '<p class="empty">Triage a request and prepare messages to fill this queue.</p>') + '</div></section>';
    return viewShell('Messages', 'Drafts wait here until you approve them. Marking sent does not deliver anything.', '<div class="inbox ' + (ui.forceList ? 'is-list' : 'is-detail') + '">' + list + detail + '</div>', 'is-split');
  }

  function viewCosts() {
    var totals = db.properties.map(function (property) {
      return { property: property, sums: spend(property.id) };
    });
    var max = totals.reduce(function (best, item) { return Math.max(best, item.sums.total); }, 0) || 1;
    var cards = totals.map(function (item) {
      var width = Math.round((item.sums.total / max) * 100);
      return '<article class="cost-card"><p class="kicker">Fictional ledger</p><h2>' + esc(item.property.name) + '</h2><div class="bar" aria-hidden="true"><span style="width:' + width + '%"></span></div><p>Estimated ' + esc(money(item.sums.estimated)) + ' · Invoiced ' + esc(money(item.sums.invoiced)) + ' · Paid ' + esc(money(item.sums.paid)) + '</p><p><strong>Total ' + esc(money(item.sums.total)) + '</strong></p></article>';
    }).join('');
    var lines = [];
    db.requests.forEach(function (req) {
      var property = propertyById(req.propertyId);
      var unit = unitOf(req);
      (req.costs || []).forEach(function (cost) {
        var vendor = vendorById(cost.vendorId);
        lines.push('<tr><td>' + esc(property ? property.name : '') + '</td><td>' + esc(unit.label) + '</td><td><a href="#inbox/' + esc(req.id) + '">' + esc(req.id) + '</a></td><td>' + esc(cost.description) + '</td><td>' + esc(vendor ? vendor.name : '—') + '</td><td>' + esc(cost.status) + '</td><td>' + esc(money(cost.amount)) + '</td></tr>');
      });
    });
    var grand = db.properties.reduce(function (sum, property) { return sum + spend(property.id).total; }, 0);
    var table = '<table><thead><tr><th>Property</th><th>Unit</th><th>Request</th><th>Description</th><th>Vendor</th><th>Status</th><th>Amount</th></tr></thead><tbody>' + lines.join('') + '</tbody></table><p><strong>Portfolio total ' + esc(money(grand)) + '</strong> · sample figures only.</p>';
    return viewShell('Costs', 'Estimated, invoiced, and paid amounts per property. All figures are fictional.', '<div class="cost-grid">' + cards + '</div><div class="block" style="margin-top:12px">' + table + '</div>');
  }

  function modalHtml() {
    if (ui.modal === 'request') return requestModal();
    if (ui.modal === 'vendor') return vendorModal();
    return '';
  }

  function requestModal() {
    var form = ui.form;
    var property = propertyById(form.propertyId) || db.properties[0];
    var propertyOptions = db.properties.map(function (item) {
      return '<option value="' + esc(item.id) + '"' + (item.id === property.id ? ' selected' : '') + '>' + esc(item.name) + '</option>';
    }).join('');
    var unitOptions = property.units.map(function (unit) {
      return '<option value="' + esc(unit.id) + '"' + (unit.id === form.unitId ? ' selected' : '') + '>' + esc(unit.label + ' · ' + unit.tenant.name) + '</option>';
    }).join('');
    var sources = Object.keys(D.SOURCES).map(function (key) {
      return '<option value="' + key + '"' + (form.source === key ? ' selected' : '') + '>' + esc(D.SOURCES[key]) + '</option>';
    }).join('');
    function err(name) { return ui.formErrors[name] ? '<p class="field-error">' + esc(ui.formErrors[name]) + '</p>' : '<p class="field-error"></p>'; }
    return '<div class="modal-back"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="new-title"><div class="row-between"><h2 id="new-title">New request</h2><button type="button" class="btn btn-ghost" data-action="close-modal">Close</button></div><p class="fine">Fictional intake. After you add it, the desk reads the words and moves the card to Triaged. Nothing is sent.</p><div class="examples"><span class="fine">Try a sample:</span><button type="button" class="btn btn-ghost" data-action="fill-example" data-example="leak">Emergency sewage</button><button type="button" class="btn btn-ghost" data-action="fill-example" data-example="heat">No heat</button><button type="button" class="btn btn-ghost" data-action="fill-example" data-example="ants">Routine ants</button></div><form id="new-request-form" novalidate><div class="stack-form"><label class="field"><span>Channel</span><select name="source" data-form="source">' + sources + '</select></label><label class="field"><span>Property</span><select name="propertyId" data-form="propertyId">' + propertyOptions + '</select></label><label class="field"><span>Unit</span><select name="unitId" data-form="unitId">' + unitOptions + '</select></label></div><div class="stack-form"><label class="field"><span>Tenant</span><input name="tenantName" data-form="tenantName" value="' + esc(form.tenantName || '') + '" required>' + err('tenantName') + '</label><label class="field"><span>Phone or email</span><input name="contact" data-form="contact" value="' + esc(form.contact || '') + '"></label></div><label class="field"><span>Subject</span><input id="req-subject" name="subject" data-form="subject" value="' + esc(form.subject || '') + '" required>' + err('subject') + '</label><label class="field"><span>What the tenant said</span><textarea name="body" data-form="body" rows="4" required>' + esc(form.body || '') + '</textarea>' + err('body') + '</label><label class="field"><span>Photo note (optional)</span><input name="photoNote" data-form="photoNote" value="' + esc(form.photoNote || '') + '" placeholder="What the photo shows"></label><div class="form-actions" style="margin-top:12px"><button class="btn btn-primary" type="submit">Add to inbox</button></div></form></div></div>';
  }

  function vendorModal() {
    var form = ui.vendorForm;
    var trades = Object.keys(D.CATEGORIES).map(function (key) {
      var on = form.trades.indexOf(key) !== -1;
      return '<label class="check"><input type="checkbox" name="trade" value="' + key + '"' + (on ? ' checked' : '') + '>' + esc(D.CATEGORIES[key]) + '</label>';
    }).join('');
    var cities = ['Portland', 'Boise', 'Austin'].map(function (city) {
      var on = form.areas.indexOf(city) !== -1;
      return '<label class="check"><input type="checkbox" name="area" value="' + city + '"' + (on ? ' checked' : '') + '>' + esc(city) + '</label>';
    }).join('');
    var errors = ui.vendorErrors.length ? '<div class="form-summary">' + esc(ui.vendorErrors.join(' ')) + '</div>' : '';
    return '<div class="modal-back"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="vendor-title"><div class="row-between"><h2 id="vendor-title">Add a vendor</h2><button type="button" class="btn btn-ghost" data-action="close-modal">Close</button></div><p class="fine">Saved only on this device. The new card is still not a verified business.</p>' + errors + '<form id="vendor-form" novalidate><label class="field"><span>Name</span><input name="name" value="' + esc(form.name) + '" required></label><p class="kicker">Trades</p><div class="checks">' + trades + '</div><p class="kicker">Cities</p><div class="checks">' + cities + '</div><div class="stack-form"><label class="field"><span>Phone</span><input name="phone" value="' + esc(form.phone) + '"></label><label class="field"><span>Email</span><input name="email" type="email" value="' + esc(form.email) + '"></label><label class="field"><span>Rate label</span><input name="rateLabel" value="' + esc(form.rateLabel) + '" placeholder="$120/hr"></label></div><label class="field"><span>Notes</span><textarea name="notes" rows="3">' + esc(form.notes) + '</textarea></label><div style="margin-top:12px"><button class="btn btn-primary" type="submit">Save vendor</button></div></form></div></div>';
  }

  function onClick(event) {
    if (event.target.classList && event.target.classList.contains('modal-back')) {
      ui.modal = null;
      render();
      return;
    }
    var target = event.target.closest('[data-action]');
    if (!target) return;
    var action = target.getAttribute('data-action');
    var id = target.getAttribute('data-id');
    if (action === 'open-new') openRequest();
    else if (action === 'open-vendor') openVendor();
    else if (action === 'close-modal') { ui.modal = null; render(); }
    else if (action === 'fill-example') fillExample(target.getAttribute('data-example'));
    else if (action === 'back-list') { ui.forceList = true; render(); }
    else if (action === 'run-triage') startReading(id);
    else if (action === 'set-urgency') setUrgency(id, target.getAttribute('data-value'));
    else if (action === 'use-suggested') useSuggested(id);
    else if (action === 'prepare') prepare(id);
    else if (action === 'rebuild-drafts') rebuildDrafts(id);
    else if (action === 'send') send(id);
    else if (action === 'mark-scheduled') markScheduled(id);
    else if (action === 'mark-completed') markCompleted(id);
    else if (action === 'remove-cost') removeCost(id, target.getAttribute('data-cost'));
    else if (action === 'scroll-to') {
      var node = document.getElementById(target.getAttribute('data-target'));
      if (node) node.scrollIntoView({ block: 'start' });
    } else if (action === 'filter-urgency') { ui.urgency = target.getAttribute('data-value'); render(); }
    else if (action === 'filter-status') { ui.status = target.getAttribute('data-value'); render(); }
    else if (action === 'filter-trade') { ui.trade = target.getAttribute('data-value'); render(); }
    else if (action === 'filter-messages') { ui.messageFilter = target.getAttribute('data-value'); render(); }
  }

  function onChange(event) {
    var target = event.target;
    if (target.getAttribute('data-action') === 'toggle-approve') {
      ui.checked[target.getAttribute('data-id')] = target.checked;
      var button = document.getElementById('send-' + target.getAttribute('data-id'));
      if (button) button.disabled = !target.checked;
      return;
    }
    if (target.getAttribute('data-action') === 'set-category') {
      setCategory(target.getAttribute('data-id'), target.value);
      return;
    }
    if (target.getAttribute('data-action') === 'set-vendor') {
      setVendor(target.getAttribute('data-id'), target.value);
    }
  }

  function onInput(event) {
    var target = event.target;
    if (target.id === 'inbox-search') {
      ui.search = target.value;
      render();
      return;
    }
    if (target.getAttribute('data-bind') === 'answer') {
      var req = requestById(target.getAttribute('data-request'));
      if (!req) return;
      req.answers = req.answers || {};
      req.answers[target.getAttribute('data-qid')] = target.value;
      save();
      return;
    }
    if (target.getAttribute('data-bind') === 'subject' || target.getAttribute('data-bind') === 'body') {
      var msg = messageById(target.getAttribute('data-id'));
      if (!msg || msg.status === 'sent') return;
      msg[target.getAttribute('data-bind') === 'subject' ? 'subject' : 'body'] = target.value;
      save();
      return;
    }
    if (target.getAttribute('data-form')) {
      ui.form[target.getAttribute('data-form')] = target.value;
      if (target.getAttribute('data-form') === 'propertyId') {
        var property = propertyById(target.value);
        if (property && property.units[0]) {
          ui.form.unitId = property.units[0].id;
          ui.form.tenantName = property.units[0].tenant.name;
          ui.form.contact = property.units[0].tenant.phone;
        }
        render();
      } else if (target.getAttribute('data-form') === 'unitId') {
        var current = propertyById(ui.form.propertyId);
        var unit = current && current.units.filter(function (item) { return item.id === target.value; })[0];
        if (unit) {
          ui.form.tenantName = unit.tenant.name;
          ui.form.contact = unit.tenant.phone;
        }
        render();
      }
      return;
    }
    if (target.closest && target.closest('#vendor-form')) syncVendorFromDom();
  }

  function onSubmit(event) {
    if (event.target.id === 'new-request-form') {
      event.preventDefault();
      createRequest();
    } else if (event.target.id === 'vendor-form') {
      event.preventDefault();
      createVendor();
    } else if (event.target.id === 'cost-form') {
      event.preventDefault();
      addCost(event.target);
    } else if (event.target.id === 'window-form') {
      event.preventDefault();
      saveWindow(event.target.getAttribute('data-request'));
    }
  }

  function openRequest() {
    var property = db.properties[0];
    var unit = property.units[0];
    ui.modal = 'request';
    ui.formErrors = {};
    ui.form = {
      source: 'text',
      propertyId: property.id,
      unitId: unit.id,
      tenantName: unit.tenant.name,
      contact: unit.tenant.phone,
      subject: '',
      body: '',
      photoNote: ''
    };
    ui.focusId = 'req-subject';
    render();
  }

  function fillExample(key) {
    var example = EXAMPLES[key];
    if (!example) return;
    var property = propertyById(example.propertyId);
    var unit = property.units.filter(function (item) { return item.id === example.unitId; })[0];
    ui.form = {
      source: example.source,
      propertyId: example.propertyId,
      unitId: example.unitId,
      tenantName: unit.tenant.name,
      contact: unit.tenant.phone,
      subject: example.subject,
      body: example.body,
      photoNote: example.photoNote
    };
    ui.formErrors = {};
    ui.focusId = 'req-subject';
    render();
  }

  function readRequestForm() {
    var form = document.getElementById('new-request-form');
    if (!form) return ui.form;
    ['source', 'propertyId', 'unitId', 'tenantName', 'contact', 'subject', 'body', 'photoNote'].forEach(function (key) {
      if (form.elements[key]) ui.form[key] = form.elements[key].value;
    });
    return ui.form;
  }

  function createRequest() {
    var form = readRequestForm();
    var errors = {};
    if (!form.tenantName || form.tenantName.trim().length < 2) errors.tenantName = 'Enter the tenant name.';
    if (!form.subject || form.subject.trim().length < 4) errors.subject = 'Add a short subject.';
    if (!form.body || form.body.trim().length < 8) errors.body = 'Describe the issue in a sentence or two.';
    ui.formErrors = errors;
    if (Object.keys(errors).length) {
      render();
      var first = document.querySelector('#new-request-form [aria-invalid="true"], #new-request-form .field-error');
      return;
    }
    var id = 'WO-' + db.seq;
    db.seq += 1;
    var req = {
      id: id,
      createdAt: new Date().toISOString(),
      source: form.source || 'text',
      propertyId: form.propertyId,
      unitId: form.unitId,
      tenantName: form.tenantName.trim(),
      contact: (form.contact || '').trim(),
      subject: form.subject.trim(),
      body: form.body.trim(),
      photoNote: (form.photoNote || '').trim(),
      status: 'new',
      urgency: null,
      category: null,
      vendorId: null,
      vendorPinned: false,
      suggestion: null,
      questions: [],
      answers: {},
      accessWindow: null,
      costs: [],
      events: [{ at: new Date().toISOString(), text: D.sourceLabel(form.source || 'text') + ' added from the desk.' }]
    };
    db.requests.unshift(req);
    save();
    ui.modal = null;
    ui.forceList = false;
    if (location.hash !== '#inbox/' + id) location.hash = '#inbox/' + id;
    startReading(id);
  }

  function startReading(id) {
    var req = requestById(id);
    if (!req || ui.readingId === id) return;
    ui.readingId = id;
    ui.forceList = false;
    render();
    say('Reading request ' + id + '.');
    later(function () {
      var current = requestById(id);
      if (!current) return;
      applyTriage(current);
      ui.readingId = null;
      ui.flashId = id;
      save();
      render();
      var label = D.urgencyLabel(current.urgency) + ' ' + D.categoryLabel(current.category).toLowerCase();
      toast('Triaged as ' + label + '. Nothing was sent.');
      say('Request ' + id + ' triaged as ' + label + '. It now sits in Triaged. Nothing was sent.');
      later(function () {
        if (ui.flashId === id) {
          ui.flashId = null;
          render();
        }
      }, 1700);
    }, reduceMotion ? 200 : 1100);
  }

  function applyTriage(req) {
    var text = [req.subject, req.body, req.photoNote].filter(Boolean).join('\n');
    var result = D.triage(text);
    var property = propertyById(req.propertyId);
    var vendor = D.suggestVendor(db.vendors, result.category, property ? property.city : '');
      req.suggestion = {
        urgency: result.urgency,
        category: result.category,
        confidence: result.confidence,
        rationale: result.rationale,
        summary: result.summary,
        sentence: result.sentence,
        vendorId: vendor ? vendor.id : null
      };
    req.urgency = result.urgency;
    req.category = result.category;
    req.questions = D.questionsFor(result.category, result.urgency);
    req.vendorId = vendor ? vendor.id : null;
    req.vendorPinned = false;
    if (req.status === 'new') req.status = 'triaged';
    req.events = req.events || [];
    req.events.push({
      at: new Date().toISOString(),
      text: 'Triaged as ' + result.urgency + ' ' + D.categoryLabel(result.category).toLowerCase() + '. Moved to Triaged.'
    });
  }

  function setUrgency(id, urgency) {
    var req = requestById(id);
    if (!req || !req.suggestion || req.urgency === urgency) return;
    var previous = req.urgency;
    req.urgency = urgency;
    req.questions = D.questionsFor(req.category || 'general', urgency);
    req.events.push({ at: new Date().toISOString(), text: 'Urgency set to ' + D.urgencyLabel(urgency) + ' (was ' + D.urgencyLabel(previous) + ').' });
    save();
    render();
  }

  function setCategory(id, category) {
    var req = requestById(id);
    if (!req || !req.suggestion || req.category === category) return;
    var previous = req.category;
    req.category = category;
    req.questions = D.questionsFor(category, req.urgency || 'routine');
    if (!req.vendorPinned) {
      var vendor = suggestedVendorFor(req);
      req.vendorId = vendor ? vendor.id : null;
    }
    req.events.push({ at: new Date().toISOString(), text: 'Trade set to ' + D.categoryLabel(category) + ' (was ' + D.categoryLabel(previous) + ').' });
    save();
    render();
  }

  function setVendor(id, vendorId) {
    var req = requestById(id);
    if (!req) return;
    req.vendorId = vendorId || null;
    req.vendorPinned = true;
    var vendor = vendorById(vendorId);
    req.events.push({ at: new Date().toISOString(), text: 'Vendor set to ' + (vendor ? vendor.name : 'none') + '.' });
    save();
    render();
  }

  function useSuggested(id) {
    var req = requestById(id);
    if (!req) return;
    var vendor = suggestedVendorFor(req);
    req.vendorPinned = false;
    req.vendorId = vendor ? vendor.id : null;
    if (req.suggestion) req.suggestion.vendorId = req.vendorId;
    save();
    render();
    toast(vendor ? 'Using ' + vendor.name + '.' : 'No suggested vendor for this trade.');
  }

  function prepare(id) {
    var req = requestById(id);
    if (!req || !req.suggestion) {
      toast('Triage the request before drafting messages.');
      return;
    }
    if (!req.vendorId) {
      toast('Choose a vendor before drafting the dispatch.');
      return;
    }
    var ctx = contextFor(req);
    var created = 0;
    ['tenant', 'vendor', 'owner'].forEach(function (audience) {
      var exists = db.messages.some(function (msg) {
        return msg.requestId === req.id && msg.audience === audience;
      });
      if (exists) return;
      var built = D.buildMessage(audience, ctx);
      db.msgSeq = (db.msgSeq || 100) + 1;
      db.messages.push({
        id: 'MSG-' + db.msgSeq,
        requestId: req.id,
        audience: audience,
        subject: built.subject,
        body: built.body,
        status: 'draft',
        createdAt: new Date().toISOString(),
        sentAt: null
      });
      created += 1;
    });
    if (created) {
      req.events.push({ at: new Date().toISOString(), text: 'Drafts prepared for tenant, vendor, and owner. They wait for approval.' });
    }
    save();
    ui.scrollTarget = 'composer';
    toast(created ? 'Drafts are ready. Approve each one before it is marked sent.' : 'Drafts are already on this request.');
    if (location.hash !== '#inbox/' + req.id && route().view === 'inbox') {
      location.hash = '#inbox/' + req.id;
    } else {
      render();
    }
  }

  function rebuildDrafts(id) {
    var req = requestById(id);
    if (!req) return;
    var ctx = contextFor(req);
    var count = 0;
    db.messages.forEach(function (msg) {
      if (msg.requestId !== req.id || msg.status !== 'draft') return;
      var built = D.buildMessage(msg.audience, ctx);
      msg.subject = built.subject;
      msg.body = built.body;
      count += 1;
    });
    if (!count) {
      toast('There is no unsent draft to rebuild.');
      return;
    }
    save();
    render();
    toast('Unsent drafts rebuilt from the current request.');
  }

  function send(id) {
    if (!ui.checked[id]) return;
    var msg = messageById(id);
    if (!msg || msg.status === 'sent') return;
    var req = requestById(msg.requestId);
    msg.status = 'sent';
    msg.sentAt = new Date().toISOString();
    if (req) {
      req.events.push({ at: msg.sentAt, text: audienceLabel(msg.audience) + ' message marked sent in this demo.' });
      if (msg.audience === 'vendor' && (req.status === 'new' || req.status === 'triaged')) {
        req.status = 'dispatched';
        req.events.push({ at: msg.sentAt, text: 'Dispatch recorded. Status is Dispatched.' });
      }
    }
    delete ui.checked[id];
    save();
    toast('Marked sent in this browser. Nothing was delivered.');
    say('Message approved and marked sent. Nothing left this browser.');
    render();
  }

  function saveWindow(id) {
    var req = requestById(id);
    var dateInput = document.getElementById('window-date');
    var slotInput = document.getElementById('window-slot');
    if (!req || !dateInput || !slotInput) return;
    if (!dateInput.value || !slotInput.value) {
      toast('Choose a date and a window.');
      return;
    }
    req.accessWindow = { date: dateInput.value, slot: slotInput.value };
    req.events.push({ at: new Date().toISOString(), text: 'Access window set to ' + D.formatWindow(req.accessWindow) + '.' });
    save();
    render();
    toast('Access window saved on this request.');
  }

  function markScheduled(id) {
    var req = requestById(id);
    if (!req) return;
    if (req.status !== 'dispatched' && req.status !== 'scheduled') {
      toast('Approve the vendor dispatch before scheduling.');
      return;
    }
    if (!req.accessWindow || !req.accessWindow.date) {
      toast('Set an access window first.');
      return;
    }
    req.status = 'scheduled';
    req.events.push({ at: new Date().toISOString(), text: 'Status is Scheduled.' });
    save();
    render();
    toast('Moved to Scheduled.');
  }

  function markCompleted(id) {
    var req = requestById(id);
    if (!req) return;
    if (req.status === 'new' || req.status === 'triaged') {
      toast('Dispatch the job before completing it.');
      return;
    }
    req.status = 'completed';
    req.completedAt = new Date().toISOString();
    req.events.push({ at: req.completedAt, text: 'Marked completed.' });
    save();
    render();
    toast('Marked completed. The cost stays on the unit.');
  }

  function addCost(form) {
    var req = requestById(form.getAttribute('data-request'));
    if (!req) return;
    var description = form.description.value.trim();
    var amount = Math.round(Number(form.amount.value) * 100) / 100;
    if (!description) {
      toast('Describe the cost.');
      return;
    }
    if (!isFinite(amount) || amount <= 0) {
      toast('Enter an amount greater than zero.');
      return;
    }
    req.costs = req.costs || [];
    req.costs.push({
      id: 'cost-' + Date.now(),
      description: description,
      amount: amount,
      status: form.status.value || 'estimated',
      vendorId: req.vendorId || ''
    });
    req.events.push({ at: new Date().toISOString(), text: 'Cost added: ' + money(amount) + ' (' + (form.status.value || 'estimated') + ').' });
    save();
    render();
    toast('Cost saved on this unit.');
  }

  function removeCost(id, costId) {
    var req = requestById(id);
    if (!req) return;
    req.costs = (req.costs || []).filter(function (cost) { return cost.id !== costId; });
    save();
    render();
  }

  function openVendor() {
    ui.modal = 'vendor';
    ui.vendorForm = emptyVendor();
    ui.vendorErrors = [];
    ui.focusId = null;
    render();
    var field = document.querySelector('#vendor-form [name="name"]');
    if (field) field.focus();
  }

  function syncVendorFromDom() {
    var form = document.getElementById('vendor-form');
    if (!form) return;
    ui.vendorForm.name = form.name.value;
    ui.vendorForm.phone = form.phone.value;
    ui.vendorForm.email = form.email.value;
    ui.vendorForm.rateLabel = form.rateLabel.value;
    ui.vendorForm.notes = form.notes.value;
    ui.vendorForm.trades = readChecks('trade');
    ui.vendorForm.areas = readChecks('area');
  }

  function readChecks(name) {
    return Array.prototype.map.call(document.querySelectorAll('input[name="' + name + '"]:checked'), function (node) {
      return node.value;
    });
  }

  function createVendor() {
    syncVendorFromDom();
    var form = ui.vendorForm;
    var errors = [];
    if (!form.name || form.name.trim().length < 2) errors.push('Enter a vendor name.');
    if (!form.trades.length) errors.push('Pick at least one trade.');
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errors.push('Email looks incomplete.');
    ui.vendorErrors = errors;
    if (errors.length) {
      render();
      return;
    }
    db.vendors.push({
      id: 'ven-' + Date.now(),
      name: form.name.trim(),
      trades: form.trades.slice(),
      areas: form.areas.slice(),
      phone: form.phone.trim() || 'Not listed',
      email: form.email.trim() || 'Not listed',
      rating: null,
      rateLabel: form.rateLabel.trim() || 'Rate not set',
      notes: (form.notes.trim() || 'Added in this browser.') + ' Not a verified business.'
    });
    save();
    ui.modal = null;
    toast(form.name.trim() + ' added on this device.');
    if (location.hash !== '#vendors') location.hash = '#vendors';
    else render();
  }

  function resetDesk() {
    var ok = window.confirm('Replace the desk stored in this browser with the original fictional sample data?');
    if (!ok) return;
    clearTimers();
    db = D.seed();
    save();
    ui = freshUi();
    if (location.hash !== '#inbox/WO-1042') location.hash = '#inbox/WO-1042';
    render();
    toast('Sample desk restored on this device.');
  }
})();
