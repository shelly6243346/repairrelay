/* RepairRelay sample desk and deterministic triage. No network calls. */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'repairrelay.desk.v1';

  var CATEGORIES = {
    plumbing: 'Plumbing',
    electrical: 'Electrical',
    hvac: 'HVAC',
    appliance: 'Appliance',
    pest: 'Pest',
    locksmith: 'Locksmith',
    general: 'General'
  };

  var URGENCIES = {
    emergency: 'Emergency',
    urgent: 'Urgent',
    routine: 'Routine'
  };

  var STATUSES = {
    new: 'New',
    triaged: 'Triaged',
    dispatched: 'Dispatched',
    scheduled: 'Scheduled',
    completed: 'Completed'
  };

  var SOURCES = {
    text: 'Text',
    email: 'Email',
    web: 'Web form',
    photo: 'Photo'
  };

  var SIGNALS = [
    { re: /\b(smell of gas|gas smell|smells like gas|smell gas|smelled gas|carbon monoxide|co alarm)\b/i, category: 'hvac', urgency: 'emergency', weight: 6, label: 'gas or carbon monoxide' },
    { re: /\b(no heat|no heating|without heat|heater is out|furnace is out|furnace died|heat is out)\b/i, category: 'hvac', urgency: 'emergency', weight: 5, label: 'no heat' },
    { re: /\b(spark|sparked|sparking|scorch|scorched)\b/i, category: 'electrical', urgency: 'emergency', weight: 6, label: 'spark or scorch' },
    { re: /\b(smoke|smoking|flames?|on fire|\bfire\b)\b/i, category: 'electrical', urgency: 'emergency', weight: 6, label: 'smoke or fire' },
    { re: /\b(flood|flooding|gushing|pouring|burst pipe|sewage|sewer backup|overflowing sewage|water everywhere)\b/i, category: 'plumbing', urgency: 'emergency', weight: 6, label: 'active water or sewage' },
    { re: /\b(dishwasher|washing machine)\b[\s\S]{0,40}\b(leak|leaked|leaking|puddle)\b|\b(leak|leaked|leaking|puddle)\b[\s\S]{0,40}\b(dishwasher|washing machine)\b/i, category: 'appliance', urgency: 'urgent', weight: 5, label: 'appliance leak' },
    { re: /\b(fridge|refrigerator|freezer)\b/i, category: 'appliance', urgency: 'urgent', weight: 4, label: 'refrigeration' },
    { re: /\b(no hot water|water heater)\b/i, category: 'plumbing', urgency: 'urgent', weight: 4, label: 'hot water' },
    { re: /\b(not cooling|isn'?t cooling|is not cooling|no cool|won'?t cool|will not cool)\b/i, category: 'hvac', urgency: 'urgent', weight: 4, label: 'not cooling' },
    { re: /\b(9\d\s*degrees|heat wave)\b/i, category: 'hvac', urgency: 'urgent', weight: 3, label: 'heat in the unit' },
    { re: /\b(no power|power is out|lost power|breaker keeps|breaker tripped)\b/i, category: 'electrical', urgency: 'urgent', weight: 4, label: 'power loss' },
    { re: /\btoilet\b[\s\S]{0,40}\b(run|running|flush|flushes|clog|clogged|leak|overflow|overflowing)\b|\b(clogged|running|overflowing)\s+toilet\b/i, category: 'plumbing', urgency: 'urgent', weight: 4, label: 'toilet failure' },
    { re: /\b(locked out|lockout|can'?t get in|cannot get in|broken lock|won'?t lock|will not lock)\b/i, category: 'locksmith', urgency: 'urgent', weight: 4, label: 'lock or access' },
    { re: /\b(bed bugs?|roaches?|cockroaches?|rats?|mice|mouse|termites?)\b/i, category: 'pest', urgency: 'urgent', weight: 4, label: 'infestation' },
    { re: /\b(leak|leaking|leaks|leaked)\b/i, category: 'plumbing', urgency: 'urgent', weight: 3, label: 'leak' },
    { re: /\b(ants?|spiders?|silverfish)\b/i, category: 'pest', urgency: 'routine', weight: 3, label: 'minor pest' },
    { re: /\b(slow\b[\s\S]{0,24}\bdrain|drain\b[\s\S]{0,24}\bslow|dripping faucet|faucet drip|drippy faucet)\b/i, category: 'plumbing', urgency: 'routine', weight: 3, label: 'minor fixture' },
    { re: /\b(dishwasher|oven|stove|microwave|dryer|garbage disposal|disposal)\b/i, category: 'appliance', urgency: 'routine', weight: 3, label: 'appliance' },
    { re: /\b(furnace|thermostat|heat pump|boiler|hvac|ac|a\/c|air conditioning|air conditioner)\b/i, category: 'hvac', urgency: 'routine', weight: 2, label: 'HVAC equipment' },
    { re: /\b(outlet|switch|gfci|light bulb|bulb is out)\b/i, category: 'electrical', urgency: 'routine', weight: 2, label: 'electrical fixture' },
    { re: /\b(door|window|drywall|baseboard|cabinet|closet|paint)\b/i, category: 'general', urgency: 'routine', weight: 1, label: 'interior finish' }
  ];

  function categoryLabel(id) { return CATEGORIES[id] || 'General'; }
  function urgencyLabel(id) { return URGENCIES[id] || 'Untriaged'; }
  function statusLabel(id) { return STATUSES[id] || id; }
  function sourceLabel(id) { return SOURCES[id] || 'Note'; }

  function norm(text) {
    return String(text || '').toLowerCase().replace(/[’‘]/g, "'");
  }

  function urgencyRank(u) {
    if (u === 'emergency') return 0;
    if (u === 'urgent') return 1;
    return 2;
  }

  function categoryPhrase(category) {
    if (category === 'hvac') return 'HVAC';
    return categoryLabel(category).toLowerCase();
  }

  function firstSentence(text) {
    var parts = String(text || '').split(/\n+/).map(function (part) { return part.trim(); }).filter(Boolean);
    var source = (parts.length > 1 ? parts.slice(1).join(' ') : (parts[0] || '')).replace(/\s+/g, ' ').trim();
    var match = source.match(/^[^.!?]+[.!?]?/);
    var sentence = (match ? match[0] : source).trim();
    if (sentence.length > 180) sentence = sentence.slice(0, 177).trim() + '…';
    return sentence;
  }

  function summarize(text, category, urgency) {
    return urgencyLabel(urgency) + ' ' + categoryPhrase(category) + ' issue. ' + firstSentence(text);
  }

  function triage(text) {
    var raw = norm(text);
    var hits = SIGNALS.filter(function (signal) { return signal.re.test(raw); });
    if (!hits.length) {
      return {
        urgency: 'routine',
        category: 'general',
        confidence: 'low',
        rationale: ['No emergency or trade keyword matched. Filed as routine general so a person can reclassify it.'],
        summary: summarize(text, 'general', 'routine'),
        sentence: firstSentence(text)
      };
    }
    var urgency = hits.reduce(function (best, hit) {
      return urgencyRank(hit.urgency) < urgencyRank(best) ? hit.urgency : best;
    }, 'routine');
    var pool = hits.filter(function (hit) { return hit.urgency === urgency; });
    pool.sort(function (a, b) { return b.weight - a.weight; });
    var category = pool[0].category;
    var topWeight = pool[0].weight;
    var confidence = topWeight >= 5 ? 'high' : topWeight >= 3 ? 'medium' : 'low';
    var rationale = pool.slice(0, 3).map(function (hit) {
      return 'Matched “' + hit.label + '” → ' + urgencyLabel(hit.urgency).toLowerCase() + ' · ' + categoryLabel(hit.category) + '.';
    });
    return {
      urgency: urgency,
      category: category,
      confidence: confidence,
      rationale: rationale,
      summary: summarize(text, category, urgency),
      sentence: firstSentence(text)
    };
  }

  function questionsFor(category, urgency) {
    var list = [];
    if (urgency === 'emergency') {
      list.push({ id: 'safe', text: 'Is everyone safe, and have you left the unit if there is gas, fire, smoke, or active flooding?' });
      list.push({ id: 'utilities', text: 'If it was safe, have you shut off the water, gas, or the breaker for this area?' });
    }
    var bank = {
      plumbing: [
        { id: 'where', text: 'Where is the water or the backup showing up, and in which room?' },
        { id: 'spread', text: 'Is it still spreading, or has it slowed?' },
        { id: 'below', text: 'Is there a stain or drip in the unit below, if there is one?' }
      ],
      electrical: [
        { id: 'rooms', text: 'Which rooms, outlets, or switches are affected?' },
        { id: 'scorch', text: 'Do you see scorch marks, smell burning, or has a breaker tripped?' },
        { id: 'inuse', text: 'Have you stopped using the outlet or switch?' }
      ],
      hvac: [
        { id: 'thermo', text: 'What is the thermostat set to, and what does the room feel like?' },
        { id: 'since', text: 'When did the equipment last work normally?' },
        { id: 'noise', text: 'Any gas smell, burning smell, or unusual noise from the equipment?' }
      ],
      appliance: [
        { id: 'which', text: 'Which appliance is it, and what is it doing or not doing?' },
        { id: 'brand', text: 'Any brand, model, or error code you can see without moving it?' },
        { id: 'power', text: 'Is it leaking, warm, or without power?' }
      ],
      pest: [
        { id: 'what', text: 'What are you seeing, and in which rooms?' },
        { id: 'since', text: 'When did it start, and is it getting worse?' },
        { id: 'pets', text: 'Any pets or children the vendor should know about before they arrive?' }
      ],
      locksmith: [
        { id: 'locked', text: 'Is anyone locked out right now, or is the lock failing while you are inside?' },
        { id: 'secure', text: 'Can the door still be secured?' },
        { id: 'keys', text: 'Did keys break or go missing?' }
      ],
      general: [
        { id: 'start', text: 'When did this start?' },
        { id: 'livable', text: 'Is the unit comfortable to live in while this waits?' },
        { id: 'access', text: 'Which daytime windows work in the next few days?' }
      ]
    };
    return list.concat(bank[category] || bank.general);
  }

  function suggestVendor(vendors, category, city) {
    var pool = vendors.filter(function (vendor) {
      return vendor.trades.indexOf(category) !== -1;
    });
    if (!pool.length) {
      pool = vendors.filter(function (vendor) {
        return vendor.trades.indexOf('general') !== -1;
      });
    }
    pool = pool.slice().sort(function (a, b) {
      var aCity = a.areas.indexOf(city) !== -1 ? 1 : 0;
      var bCity = b.areas.indexOf(city) !== -1 ? 1 : 0;
      if (aCity !== bCity) return bCity - aCity;
      return (b.rating || 0) - (a.rating || 0);
    });
    return pool[0] || null;
  }

  function formatWindow(windowValue) {
    if (!windowValue || !windowValue.date || !windowValue.slot) return '';
    var parsed = new Date(windowValue.date + 'T12:00:00');
    if (isNaN(parsed.getTime())) return windowValue.date + ', ' + windowValue.slot;
    var day = parsed.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return day + ', ' + windowValue.slot;
  }

  function firstName(name) {
    var parts = String(name || '').trim().split(/\s+/);
    return parts[0] || 'there';
  }

  function money(amount) {
    return Number(amount || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  }

  function buildMessage(audience, ctx) {
    var request = ctx.request;
    var property = ctx.property;
    var unit = ctx.unit;
    var vendor = ctx.vendor;
    var owner = ctx.owner;
    var win = formatWindow(request.accessWindow);
    var urgency = urgencyLabel(request.urgency).toLowerCase();
    var category = categoryLabel(request.category).toLowerCase();
    var where = property.address + ', ' + property.city + ', ' + property.region + ' ' + property.postal;
    var article = request.urgency === 'emergency' ? 'an emergency' : 'a ' + urgency;
    var costTotal = (request.costs || []).reduce(function (sum, line) { return sum + Number(line.amount || 0); }, 0);
    var costLine = costTotal ? 'Costs recorded so far: ' + money(costTotal) + '.' : 'No cost has been recorded yet.';
    var footer = 'Prepared in RepairRelay. A person approves this before it goes out. This copy stays in the browser.';

    if (audience === 'tenant') {
      var paragraphs = [
        'Hi ' + firstName(unit.tenant.name) + ',',
        'We have your ' + sourceLabel(request.source).toLowerCase() + ' about “' + request.subject + '” at ' + property.name + ', Unit ' + unit.label + '. We are treating it as ' + article + ' ' + category + ' issue.',
        request.suggestion && request.suggestion.summary ? 'What we have: ' + request.suggestion.summary : '',
        win ? 'Access window: ' + win + '.' : 'We will confirm an access window before the vendor is on the way.',
        'Reply with pets, a gate code, or a better time if you have one.',
        request.urgency === 'emergency' ? 'If water, gas, smoke, or sparks get worse, leave the unit if you need to and call emergency services.' : '',
        '— ' + owner.name + '\n' + owner.company,
        footer
      ];
      return {
        subject: 'Update on your repair (' + request.id + ')',
        body: paragraphs.filter(Boolean).join('\n\n')
      };
    }

    if (audience === 'vendor') {
      var vendorName = vendor ? vendor.name : 'vendor';
      var vendorParas = [
        'Hi ' + vendorName + ',',
        owner.name + ' (' + owner.company + ') is requesting ' + urgency + ' ' + category + ' service.',
        'Work order: ' + request.id + '\nProperty: ' + property.name + '\nAddress: ' + where + '\nUnit: ' + unit.label + '\nTenant: ' + unit.tenant.name + ' · ' + unit.tenant.phone + '\nAccess: ' + (win || 'Not set. Please propose the soonest arrival window.'),
        'Issue: ' + request.body,
        request.photoNote ? 'Photo note from the tenant: ' + request.photoNote : '',
        'Please confirm you can take this call, with an arrival window and a not-to-exceed amount.',
        '— RepairRelay desk, on behalf of ' + owner.name,
        footer
      ];
      return {
        subject: urgencyLabel(request.urgency) + ' ' + categoryLabel(request.category) + ' — ' + request.id + ' — ' + property.address + ', Unit ' + unit.label,
        body: vendorParas.filter(Boolean).join('\n\n')
      };
    }

    if (property.ownerIsSelf) {
      return {
        subject: 'Owner file · ' + request.id + ' · ' + request.subject,
        body: [
          'File note for ' + property.name + ', Unit ' + unit.label + '.',
          'Tenant ' + unit.tenant.name + ' reported: ' + request.subject,
          'Classification: ' + urgencyLabel(request.urgency) + ' · ' + categoryLabel(request.category) + '.',
          'Vendor: ' + (vendor ? vendor.name : 'Not selected') + '.',
          'Access: ' + (win || 'Not set') + '.',
          costLine,
          '— ' + owner.name,
          footer
        ].join('\n\n')
      };
    }

    return {
      subject: 'Maintenance update · ' + property.name + ' · ' + request.id,
      body: [
        'Hi ' + firstName(property.ownerName) + ',',
        'A tenant at ' + property.name + ', Unit ' + unit.label + ', reported “' + request.subject + '.”',
        'We classed it as ' + article + ' ' + category + ' issue. Vendor: ' + (vendor ? vendor.name : 'not selected yet') + '. Access: ' + (win || 'not set') + '.',
        costLine,
        'No action is needed from you. This note is for your records.',
        '— ' + owner.name + '\n' + owner.company,
        footer
      ].join('\n\n')
    };
  }

  function ago(minutes) {
    return new Date(Date.now() - minutes * 60000).toISOString();
  }

  function isoDate(offsetDays) {
    var date = new Date();
    date.setDate(date.getDate() + offsetDays);
    var month = String(date.getMonth() + 1).padStart(2, '0');
    var day = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + '-' + month + '-' + day;
  }

  function seed() {
    var properties = [
      {
        id: 'prop-hawthorne',
        name: 'Hawthorne Court',
        address: '1842 Hawthorne Ave',
        city: 'Portland',
        region: 'OR',
        postal: '97214',
        ownerName: 'Alex Rivera',
        ownerIsSelf: true,
        units: [
          { id: 'haw-1a', label: '1A', tenant: { name: 'Lena Cho', phone: '(503) 555-0134', email: 'lena.cho@example.com' } },
          { id: 'haw-2b', label: '2B', tenant: { name: 'Marcus Hale', phone: '(503) 555-0177', email: 'marcus.hale@example.com' } },
          { id: 'haw-3c', label: '3C', tenant: { name: 'Priya Shah', phone: '(503) 555-0190', email: 'priya.shah@example.com' } },
          { id: 'haw-4d', label: '4D', tenant: { name: 'Owen Blake', phone: '(503) 555-0118', email: 'owen.blake@example.com' } }
        ]
      },
      {
        id: 'prop-maple',
        name: 'Maple Row',
        address: '910 Maple St',
        city: 'Boise',
        region: 'ID',
        postal: '83702',
        ownerName: 'Alex Rivera',
        ownerIsSelf: true,
        units: [
          { id: 'map-a', label: 'A', tenant: { name: 'Dana Ruiz', phone: '(208) 555-0144', email: 'dana.ruiz@example.com' } },
          { id: 'map-b', label: 'B', tenant: { name: 'Chris Adelman', phone: '(208) 555-0162', email: 'chris.adelman@example.com' } }
        ]
      },
      {
        id: 'prop-cedar',
        name: 'Cedar Flats',
        address: '44 Cedar Lane',
        city: 'Austin',
        region: 'TX',
        postal: '78702',
        ownerName: 'Helen Cho',
        ownerIsSelf: false,
        units: [
          { id: 'ced-4', label: '4', tenant: { name: 'Noah Kim', phone: '(512) 555-0188', email: 'noah.kim@example.com' } },
          { id: 'ced-8', label: '8', tenant: { name: 'Elena Vasquez', phone: '(512) 555-0126', email: 'elena.vasquez@example.com' } },
          { id: 'ced-12', label: '12', tenant: { name: 'Jordan Ellis', phone: '(512) 555-0194', email: 'jordan.ellis@example.com' } }
        ]
      }
    ];

    var vendors = [
      { id: 'ven-rio', name: 'Rio Plumbing Co.', trades: ['plumbing'], areas: ['Portland', 'Boise'], phone: '(503) 555-0148', email: 'dispatch@rio-plumbing.example', rating: 4.8, rateLabel: '$145/hr', notes: 'Same-day emergency calls before 6 p.m. Sample vendor.' },
      { id: 'ven-hill', name: 'Hill Country Plumbing', trades: ['plumbing'], areas: ['Austin'], phone: '(512) 555-0172', email: 'jobs@hillcountry-plumbing.example', rating: 4.7, rateLabel: '$135/hr', notes: 'Covers central Austin. Sample vendor.' },
      { id: 'ven-bright', name: 'Brightline Electric', trades: ['electrical'], areas: ['Portland', 'Boise', 'Austin'], phone: '(503) 555-0104', email: 'service@brightline-electric.example', rating: 4.9, rateLabel: '$165/hr', notes: 'Licensed electrical only. Will not quote HVAC. Sample vendor.' },
      { id: 'ven-north', name: 'Northwind HVAC', trades: ['hvac'], areas: ['Portland', 'Boise', 'Austin'], phone: '(208) 555-0199', email: 'desk@northwind-hvac.example', rating: 4.7, rateLabel: '$155/hr', notes: 'No-heat calls are treated as same day. Sample vendor.' },
      { id: 'ven-harbor', name: 'Harbor Appliance Service', trades: ['appliance'], areas: ['Portland', 'Boise', 'Austin'], phone: '(503) 555-0166', email: 'repair@harbor-appliance.example', rating: 4.6, rateLabel: '$125/hr', notes: 'Fridge, dishwasher, washer, and dryer. Sample vendor.' },
      { id: 'ven-clear', name: 'Clearpath Pest Co.', trades: ['pest'], areas: ['Portland', 'Boise', 'Austin'], phone: '(512) 555-0139', email: 'routes@clearpath-pest.example', rating: 4.5, rateLabel: '$95 visit', notes: 'Asks for pet notes before interior treatment. Sample vendor.' },
      { id: 'ven-key', name: 'Keystone Lock & Door', trades: ['locksmith', 'general'], areas: ['Portland', 'Boise', 'Austin'], phone: '(503) 555-0182', email: 'keys@keystone-lock.example', rating: 4.8, rateLabel: '$110 visit', notes: 'Locks, doors off track, and simple hardware. Sample vendor.' },
      { id: 'ven-west', name: 'Westside Glass & Drywall', trades: ['general'], areas: ['Portland', 'Austin'], phone: '(512) 555-0115', email: 'board@westside-glass.example', rating: 4.4, rateLabel: '$95/hr', notes: 'Drywall, glass, and paint after a leak. Sample vendor.' }
    ];

    var requests = [
      {
        id: 'WO-1043',
        createdAt: ago(12),
        source: 'email',
        propertyId: 'prop-cedar',
        unitId: 'ced-12',
        subject: 'Gas smell by the furnace closet',
        body: 'I smell gas near the furnace closet. The carbon monoxide alarm chirped once. I opened a window and I am standing outside.',
        photoNote: '',
        status: 'new',
        skipTriage: true,
        costs: [],
        answers: {},
        events: [{ at: ago(12), text: 'Email received from Jordan Ellis. Waiting for triage.' }]
      },
      {
        id: 'WO-1042',
        createdAt: ago(28),
        source: 'text',
        propertyId: 'prop-hawthorne',
        unitId: 'haw-2b',
        subject: 'Water pouring through the kitchen ceiling',
        body: 'Water is pouring through the kitchen ceiling. It started about 10 minutes ago and the light fixture is full of water. I put a pot down but it is coming fast.',
        photoNote: 'Kitchen ceiling darkening around the light',
        status: 'triaged',
        costs: [],
        answers: { safe: 'Yes. I am in the living room. Nobody is hurt.' },
        events: [
          { at: ago(28), text: 'Text received from Marcus Hale.' },
          { at: ago(27), text: 'Triaged as emergency plumbing.' }
        ]
      },
      {
        id: 'WO-1049',
        createdAt: ago(120),
        source: 'text',
        propertyId: 'prop-hawthorne',
        unitId: 'haw-4d',
        subject: 'Bedroom outlet sparked',
        body: 'The bedroom outlet sparked when I plugged in a lamp. I stopped using it. The breaker did not trip. There is a scorch mark on the plate.',
        photoNote: 'Scorch mark on the bedroom outlet plate',
        status: 'dispatched',
        vendorPinned: true,
        costs: [{ id: 'cost-1049', description: 'Outlet diagnosis and plate replacement (estimate)', amount: 240, status: 'estimated', vendorId: 'ven-bright' }],
        answers: { safe: 'I am fine. I unplugged the lamp.', inuse: 'Yes. Nothing is plugged in now.' },
        events: [
          { at: ago(120), text: 'Text received from Owen Blake.' },
          { at: ago(110), text: 'Triaged as emergency electrical.' },
          { at: ago(100), text: 'Vendor message marked sent in this demo. Status is Dispatched.' }
        ]
      },
      {
        id: 'WO-1044',
        createdAt: ago(300),
        source: 'web',
        propertyId: 'prop-maple',
        unitId: 'map-a',
        subject: 'AC is not cooling',
        body: 'The AC is not cooling and it is 94 degrees in the apartment. The thermostat is set to 72. It has been like this since last night.',
        photoNote: '',
        status: 'triaged',
        costs: [{ id: 'cost-1044', description: 'After-hours cooling call (estimate)', amount: 280, status: 'estimated', vendorId: 'ven-north' }],
        answers: {},
        events: [
          { at: ago(300), text: 'Web form received from Dana Ruiz.' },
          { at: ago(298), text: 'Triaged as urgent HVAC.' }
        ]
      },
      {
        id: 'WO-1045',
        createdAt: ago(480),
        source: 'photo',
        propertyId: 'prop-hawthorne',
        unitId: 'haw-1a',
        subject: 'Fridge is warm',
        body: 'The fridge is warm and the freezer is soft. Food is starting to spoil. The model number is inside the door.',
        photoNote: 'Fridge display and the model sticker inside the door',
        status: 'triaged',
        costs: [],
        answers: {},
        events: [
          { at: ago(480), text: 'Photo note received from Lena Cho.' },
          { at: ago(470), text: 'Triaged as urgent appliance.' }
        ]
      },
      {
        id: 'WO-1051',
        createdAt: ago(60 * 26),
        source: 'web',
        propertyId: 'prop-hawthorne',
        unitId: 'haw-3c',
        subject: 'Toilet keeps running',
        body: 'The toilet keeps running and only half-flushes. We have a second bathroom, so this can wait until daytime.',
        photoNote: '',
        status: 'triaged',
        costs: [],
        answers: {},
        events: [
          { at: ago(60 * 26), text: 'Web form received from Priya Shah.' },
          { at: ago(60 * 25), text: 'Triaged as urgent plumbing.' }
        ]
      },
      {
        id: 'WO-1046',
        createdAt: ago(60 * 50),
        source: 'web',
        propertyId: 'prop-cedar',
        unitId: 'ced-4',
        subject: 'Slow bathroom sink',
        body: 'The bathroom sink drain is slow. There is no overflow. It just takes a minute to empty. It started last week.',
        photoNote: '',
        status: 'dispatched',
        vendorPinned: true,
        costs: [{ id: 'cost-1046', description: 'Drain clearing (estimate)', amount: 145, status: 'estimated', vendorId: 'ven-hill' }],
        answers: { where: 'Bathroom sink only.', spread: 'No overflow. It just sits there.' },
        events: [
          { at: ago(60 * 50), text: 'Web form received from Noah Kim.' },
          { at: ago(60 * 49), text: 'Triaged as routine plumbing.' },
          { at: ago(60 * 48), text: 'Vendor message marked sent in this demo. Status is Dispatched.' }
        ]
      },
      {
        id: 'WO-1047',
        createdAt: ago(60 * 72),
        source: 'text',
        propertyId: 'prop-maple',
        unitId: 'map-b',
        subject: 'Ants along the kitchen baseboard',
        body: 'Ants along the kitchen baseboard and around the sink. They are small. I started seeing them Sunday.',
        photoNote: 'Trail of ants along the sink baseboard',
        status: 'scheduled',
        vendorPinned: true,
        accessWindow: { date: isoDate(1), slot: '10:00–12:00' },
        costs: [{ id: 'cost-1047', description: 'Kitchen ant treatment', amount: 125, status: 'invoiced', vendorId: 'ven-clear' }],
        answers: {
          what: 'Small ants along the kitchen baseboard and sink.',
          since: 'Since Sunday. About the same each morning.',
          pets: 'One cat. Please text before coming in.'
        },
        events: [
          { at: ago(60 * 72), text: 'Text received from Chris Adelman.' },
          { at: ago(60 * 71), text: 'Triaged as routine pest.' },
          { at: ago(60 * 70), text: 'Messages marked sent in this demo.' },
          { at: ago(60 * 68), text: 'Access window set. Status is Scheduled.' }
        ]
      },
      {
        id: 'WO-1050',
        createdAt: ago(60 * 96),
        source: 'email',
        propertyId: 'prop-cedar',
        unitId: 'ced-4',
        subject: 'Closet door off the track',
        body: 'The hall closet door came off the track. It is not urgent. It is just annoying when we reach the coats.',
        photoNote: '',
        status: 'triaged',
        costs: [],
        answers: {},
        events: [
          { at: ago(60 * 96), text: 'Email received from Noah Kim.' },
          { at: ago(60 * 95), text: 'Triaged as routine general.' }
        ]
      },
      {
        id: 'WO-1048',
        createdAt: ago(60 * 24 * 12),
        source: 'email',
        propertyId: 'prop-cedar',
        unitId: 'ced-8',
        subject: 'Dishwasher leaked onto the floor',
        body: 'The dishwasher leaked a puddle onto the kitchen floor last Tuesday. It stopped when I canceled the cycle.',
        photoNote: 'Dry ring on the kitchen floor in front of the dishwasher',
        status: 'completed',
        completedAt: ago(60 * 24 * 9),
        vendorPinned: true,
        costs: [{ id: 'cost-1048', description: 'Dishwasher pump and door seal', amount: 186, status: 'paid', vendorId: 'ven-harbor' }],
        answers: { which: 'Dishwasher. It leaked during the wash cycle and then stopped.' },
        events: [
          { at: ago(60 * 24 * 12), text: 'Email received from Elena Vasquez.' },
          { at: ago(60 * 24 * 12), text: 'Triaged as urgent appliance.' },
          { at: ago(60 * 24 * 11), text: 'Dispatched to Harbor Appliance Service.' },
          { at: ago(60 * 24 * 9), text: 'Marked completed. Invoice paid in the sample ledger.' }
        ]
      }
    ];

    var db = {
      version: 1,
      owner: {
        name: 'Alex Rivera',
        company: 'Rivera Residential',
        email: 'alex@rivera-residential.example',
        role: 'Independent property manager'
      },
      seq: 1052,
      msgSeq: 100,
      properties: properties,
      vendors: vendors,
      requests: requests,
      messages: []
    };

    db.requests.forEach(function (request) {
      request.answers = request.answers || {};
      request.costs = request.costs || [];
      request.events = request.events || [];
      request.photoNote = request.photoNote || '';
      request.vendorPinned = !!request.vendorPinned;
      request.accessWindow = request.accessWindow || null;
      if (request.skipTriage) {
        request.urgency = null;
        request.category = null;
        request.vendorId = null;
        request.suggestion = null;
        request.questions = [];
        delete request.skipTriage;
        return;
      }
      var text = [request.subject, request.body, request.photoNote].filter(Boolean).join('\n');
      var result = triage(text);
      var property = properties.filter(function (item) { return item.id === request.propertyId; })[0];
      var vendor = suggestVendor(vendors, result.category, property.city);
      request.suggestion = {
        urgency: result.urgency,
        category: result.category,
        confidence: result.confidence,
        rationale: result.rationale,
        summary: result.summary,
        sentence: result.sentence,
        vendorId: vendor ? vendor.id : null
      };
      request.urgency = result.urgency;
      request.category = result.category;
      request.questions = questionsFor(result.category, result.urgency);
      request.vendorId = vendor ? vendor.id : null;
      delete request.skipTriage;
    });

    function contextFor(request) {
      var property = properties.filter(function (item) { return item.id === request.propertyId; })[0];
      var unit = property.units.filter(function (item) { return item.id === request.unitId; })[0];
      var vendor = vendors.filter(function (item) { return item.id === request.vendorId; })[0] || null;
      return { request: request, property: property, unit: unit, vendor: vendor, owner: db.owner };
    }

    function addMessage(request, audience, status, minutesAgo) {
      var built = buildMessage(audience, contextFor(request));
      db.msgSeq += 1;
      db.messages.push({
        id: 'MSG-' + db.msgSeq,
        requestId: request.id,
        audience: audience,
        subject: built.subject,
        body: built.body,
        status: status,
        createdAt: ago(minutesAgo),
        sentAt: status === 'sent' ? ago(minutesAgo) : null
      });
    }

    var byId = {};
    db.requests.forEach(function (request) { byId[request.id] = request; });
    addMessage(byId['WO-1049'], 'vendor', 'sent', 100);
    addMessage(byId['WO-1049'], 'tenant', 'draft', 95);
    addMessage(byId['WO-1049'], 'owner', 'draft', 95);
    addMessage(byId['WO-1045'], 'tenant', 'draft', 460);
    addMessage(byId['WO-1045'], 'vendor', 'draft', 460);
    addMessage(byId['WO-1045'], 'owner', 'draft', 460);
    addMessage(byId['WO-1046'], 'vendor', 'sent', 60 * 48);
    addMessage(byId['WO-1047'], 'tenant', 'sent', 60 * 70);
    addMessage(byId['WO-1047'], 'vendor', 'sent', 60 * 70);
    addMessage(byId['WO-1047'], 'owner', 'sent', 60 * 70);
    addMessage(byId['WO-1048'], 'owner', 'sent', 60 * 24 * 9);

    return db;
  }

  global.RepairRelayData = {
    STORAGE_KEY: STORAGE_KEY,
    CATEGORIES: CATEGORIES,
    URGENCIES: URGENCIES,
    STATUSES: STATUSES,
    SOURCES: SOURCES,
    seed: seed,
    triage: triage,
    questionsFor: questionsFor,
    suggestVendor: suggestVendor,
    buildMessage: buildMessage,
    formatWindow: formatWindow,
    categoryLabel: categoryLabel,
    urgencyLabel: urgencyLabel,
    statusLabel: statusLabel,
    sourceLabel: sourceLabel
  };
})(window);
