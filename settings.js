/* Settings screen. Personal presets for every user; office presets, departments, rules and users for reviewers. */
(function () {
  'use strict';
  const W = window.WOTO, M = W.M, SET = W.SET, S = window.WOTO_SIGN, esc = W.esc;
  const $ = (id) => document.getElementById(id);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const u = W.currentUser(), R = window.WOTO_REMOTE;
  const SECRET = R ? 'password' : 'PIN';
  let st = null, dirty = false, tab = '', reqs = [], props = [];

  const need = (ok, msg) => { if (!ok) throw new Error(msg); };
  const field = (path, label, value, o = {}) => {
    const attrs = `data-p="${path}" ${o.readonly ? 'readonly' : ''}`;
    let input;
    if (o.type === 'area') input = `<textarea ${attrs} rows="${o.rows || 3}" maxlength="${o.max || 800}">${esc(value)}</textarea>`;
    else if (o.type === 'select') input = `<select ${attrs}>${o.options.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    else if (o.type === 'number') input = `<input ${attrs} type="number" step="${o.step || 1}" value="${esc(value)}">`;
    else input = `<input ${attrs} maxlength="${o.max || 150}" value="${esc(value)}" placeholder="${esc(o.hint || '')}">`;
    return `<label class="f ${o.cls || 'c2'}"><span>${label}</span>${input}${o.note ? `<small class="mute">${o.note}</small>` : ''}</label>`;
  };
  const check = (path, label, on) => `<label class="actions c4"><input type="checkbox" data-p="${path}" ${on ? 'checked' : ''}> ${label}</label>`;
  const card = (title, note, body) => `<section class="card"><h3 style="margin-top:0">${title}</h3>${note ? `<p class="mute">${note}</p>` : ''}${body}</section>`;
  const btn = (act, label, attrs = '', cls = '') => `<button type="button" class="sm ${cls}" data-act="${act}" ${attrs}>${label}</button>`;
  const mover = (act, i, n, attrs = '') => btn(act, '↑', `data-i="${i}" data-d="-1" ${attrs} aria-label="Move up" ${i === 0 ? 'disabled' : ''}`) + btn(act, '↓', `data-i="${i}" data-d="1" ${attrs} aria-label="Move down" ${i === n - 1 ? 'disabled' : ''}`);
  const move = (list, i, d) => { const j = i + d; if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]]; };

  /* where a preset value is already used, so that it cannot be removed from under a record */
  const used = {
    departments: (v) => reqs.some((r) => r.department === v) || props.some((p) => (p.items || []).some((i) => i.department === v)),
    units: (v) => reqs.some((r) => r.unit === v),
    depots: (v) => reqs.some((r) => r.depot === v) || W.users(true).some((x) => x.depot === v),
    planHeads: (v) => props.some((p) => p.planHead === v),
    allocations: (v) => props.some((p) => p.allocation === v),
    workTypes: (v) => props.some((p) => p.workType === v),
    proposalStatuses: (v) => props.some((p) => p.status === v)
  };

  /* =============== tabs: each has load() -> state, draw(state) -> html, save(state) -> message =============== */
  const TABS = {};

  /* ---------- my profile ---------- */
  TABS.profile = {
    title: 'My Profile',
    load: () => {
      const p = SET.profile(u.id);
      return { name: u.name, designation: u.designation || '', depot: u.depot, letter: Object.assign({ no: '', to: '', intro: '', space: '' }, p.letter) };
    },
    draw: (s) => card('About me', 'Your name and parent depot appear on new requisitions and letters. Requisitions already raised stay with the depot they were raised for.',
      `<div class="grid">${field('name', 'Name', s.name, { max: 60 })}${field('designation', 'Designation', s.designation, { max: 80, hint: 'e.g. SSE/DRG/SGT' })}${field('depot', 'Parent depot', s.depot, { type: 'select', options: M.depots.map((d) => [d, d]) })}<div class="f c2"><span>Role</span><div>${u.role === 'reviewer' ? 'Reviewer' : 'Depot user'}</div></div></div>
       <div class="actions" style="margin-top:12px">${btn('pin', 'Change ' + SECRET)}</div>`) +
      card('My authorisation letter', 'Filled in automatically each time you prepare a letter. Leave a box empty to use the office text or what you typed last time.',
        `<div class="grid">${field('letter.no', 'Letter No. (starting part)', s.letter.no, { hint: u.depot + '/WOTO/' })}${field('letter.space', 'Blank space on top for letterhead (mm)', s.letter.space, { type: 'number' })}${field('letter.to', 'To', s.letter.to, { type: 'area', rows: 2, cls: 'c4', max: 300 })}${field('letter.intro', 'Opening line', s.letter.intro, { type: 'area', rows: 2, cls: 'c4', max: 600 })}</div>`),
    act: (s, a) => { if (a === 'pin') W.pinDialog(); },
    save: (s) => {
      need(s.name.trim(), 'Enter your name');
      const space = s.letter.space === '' ? '' : Number(s.letter.space);
      need(space === '' || (space >= 0 && space <= 120), 'Letterhead space must be 0 to 120 mm');
      SET.saveProfile(u.id, { name: s.name.trim(), designation: s.designation.trim(), depot: s.depot, letter: { no: s.letter.no.trim(), to: s.letter.to.trim(), intro: s.letter.intro.trim(), space } });
      return 'Profile saved';
    }
  };

  /* ---------- my signatories ---------- */
  const DOCS = [
    { key: 'letter', title: 'Authorisation letter', max: 2 },
    { key: 'est', title: 'Estimate request letters and reminders', fixed: ['Signatory'], reviewer: true },
    { key: 'ae', title: 'Abstract Estimate footer', max: 3, layout: true, reviewer: true },
    { key: 'de', title: 'Detailed Estimate footer', max: 3, layout: true, reviewer: true },
    { key: 'gd', title: 'GD Form', fixed: ['Signatory (top and bottom)', 'Finance signatory (middle)'], reviewer: true }
  ];
  /* the same left / middle / right places that the documents use */
  const places = (count) => S.placed({ count: Number(count), texts: [] }).map((x, i) => `${['1st', '2nd', '3rd'][i]} (${x.pos})`);
  const myDocs = () => DOCS.filter((d) => !d.reviewer || u.role === 'reviewer');
  const MAX_LEVELS = 6;
  TABS.signs = {
    title: 'My Signatories',
    load: () => {
      const p = SET.profile(u.id);
      const suggest = u.role === 'reviewer' ? M.de.signatories : [`Depot In-charge / ${u.depot}`, `JE / ${u.depot}`];
      const levels = p.levels ? clone(p.levels) : suggest.filter(Boolean).map((t) => ({ id: W.uid('lv'), name: '', designation: t }));
      const docs = clone(p.docs || {});
      DOCS.forEach((d) => {
        const first = d.key === 'est' ? [2] : d.key === 'gd' ? [2, -1] : [0, 1, 2];
        docs[d.key] = Object.assign({ on: false, count: d.max ? Math.min(d.max, Math.max(1, levels.length)) : 1, layout: d.key === 'letter' ? 'line' : M.de.signLayout || 'steps', who: first.map((i) => levels[i] ? levels[i].id : '') }, docs[d.key]);
      });
      return { levels, docs, suggested: !p.levels };
    },
    draw: (s) => {
      const options = [['', 'Select level…']].concat(s.levels.map((l, i) => [l.id, `Level ${i + 1}: ${SET.levelText(l).replace(/\n/g, ', ') || '(empty)'}`]));
      const levels = card('My signing levels', 'List the people who sign for you, lowest level first. A name is optional; the designation can be just a post, such as "SSE/DRG/SBC".' + (s.suggested ? ' These are suggestions: nothing is kept until you press Save.' : ''),
        (s.levels.length ? `<div class="tw"><table class="levels"><thead><tr><th>Level</th><th>Name</th><th>Designation</th><th></th></tr></thead><tbody>${s.levels.map((l, i) => `<tr><td><b>${i + 1}</b></td><td><input data-p="levels.${i}.name" maxlength="60" value="${esc(l.name)}" aria-label="Name, level ${i + 1}"></td><td><input data-p="levels.${i}.designation" maxlength="90" value="${esc(l.designation)}" aria-label="Designation, level ${i + 1}"></td><td class="acts">${mover('lvmove', i, s.levels.length)}${btn('lvdel', 'Remove', `data-i="${i}"`, 'danger')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">No levels yet.</p>') +
        (s.levels.length < MAX_LEVELS ? btn('lvadd', '+ Add level') : ''));
      return levels + myDocs().map((d) => {
        const v = s.docs[d.key], n = d.fixed ? d.fixed.length : v.count, roles = d.fixed || places(v.count);
        const body = !v.on ? '' : `<div class="grid">${d.max ? field(`docs.${d.key}.count`, 'Number of signatories', v.count, { type: 'select', options: Array.from({ length: d.max }, (_, i) => [i + 1, i + 1]) }) : ''}${d.layout ? field(`docs.${d.key}.layout`, 'Arrangement', v.layout, { type: 'select', options: [['line', 'Single line (side by side)'], ['steps', 'Multiple lines (one below another)']] }) : ''}
          ${Array.from({ length: n }, (_, i) => field(`docs.${d.key}.who.${i}`, roles[i], v.who[i] || '', { type: 'select', options })).join('')}</div><div data-pv="${d.key}">${preview(s, d)}</div>`;
        return card(d.title, '', `<div class="grid">${check(`docs.${d.key}.on`, 'Use my levels (otherwise the office default)', v.on)}</div>${body}`);
      }).join('');
    },
    typed: (s) => myDocs().forEach((d) => { const el = document.querySelector(`[data-pv="${d.key}"]`); if (el) el.innerHTML = preview(s, d); }),
    redraw: (path) => /\.(on|count|who\.\d|layout)$/.test(path),
    act: (s, a, d) => {
      if (a === 'lvadd') s.levels.push({ id: W.uid('lv'), name: '', designation: '' });
      if (a === 'lvmove') move(s.levels, Number(d.i), Number(d.d));
      if (a === 'lvdel') s.levels.splice(Number(d.i), 1);
      return true;
    },
    save: (s) => {
      need(s.levels.every((l) => SET.levelText(l)), 'Fill or remove the empty level');
      myDocs().forEach((d) => {
        const v = s.docs[d.key];
        v.count = Number(v.count);
        if (!v.on) return;
        const chosen = (d.fixed || places(v.count)).map((_, i) => s.levels.some((l) => l.id === v.who[i]));
        need(d.key === 'gd' ? chosen.some(Boolean) : chosen.every(Boolean), d.title + ': select a level for each signatory');
      });
      SET.saveProfile(u.id, { levels: s.levels, docs: s.docs });
      return 'Signatories saved';
    }
  };
  function preview(s, d) {
    const v = s.docs[d.key];
    const at = (i) => SET.levelText(s.levels.find((l) => l.id === v.who[i]));
    if (d.fixed) return `<div class="signs">${d.fixed.map((t, i) => `<div><span class="mute">${esc(t)}</span><br>${esc(at(i) || 'Office default')}</div>`).join('')}</div>`;
    const count = Number(v.count);
    return S.preview({ count, layout: d.key === 'letter' ? 'line' : v.layout, texts: [0, 1, 2].map(at) });
  }

  /* ---------- departments and charges (reviewer) ---------- */
  TABS.depts = {
    title: 'Departments & Charges', reviewer: true,
    load: () => {
      const order = M.de.order.filter((d) => M.departments.includes(d)).concat(M.departments.filter((d) => !M.de.order.includes(d))).filter((d) => d !== 'Others');
      return {
        add: '',
        list: order.map((name) => {
          const c = M.de.charges[name] || { contingency: 1, lines: [] };
          return { name, hidden: M.hiddenDepartments.includes(name), contingency: c.contingency, lines: c.lines.map((l) => ({ name: l.name, basis: l.basis || 'sub', rate: l.rate })) };
        })
      };
    },
    draw: (s) => '<p class="mute">The order here is the order in the estimates; "Others" (extra costs, no charges) always comes last. New rates apply to estimates prepared from now on: a saved Abstract or Detailed Estimate keeps its own rates.</p>' +
      s.list.map((d, k) => {
        const inUse = used.departments(d.name);
        return `<section class="card dept"><div class="bar"><h3 style="margin:0">${esc(d.name)} ${d.hidden ? '<span class="tag">Hidden for new requisitions</span>' : ''}</h3><div class="actions">${mover('dpmove', k, s.list.length)}${inUse ? '<span class="mute">In use</span>' : btn('dpdel', 'Remove department', `data-i="${k}"`, 'danger')}</div></div>
          <div class="grid">${field(`list.${k}.contingency`, 'Contingency (% of estimate total)', d.contingency, { type: 'number', step: 'any' })}<div class="f c2"><span>Use</span>${check(`list.${k}.hidden`, 'Hide from new requisitions', d.hidden)}</div></div>
          ${d.lines.length ? `<div class="tw"><table class="charges"><thead><tr><th>Charge name</th><th>Applied on</th><th>Rate %</th><th></th></tr></thead><tbody>${d.lines.map((l, i) => `<tr><td><input class="nm" data-p="list.${k}.lines.${i}.name" maxlength="200" value="${esc(l.name)}" aria-label="Charge name"></td><td><select data-p="list.${k}.lines.${i}.basis" aria-label="Applied on"><option value="sub" ${l.basis === 'sub' ? 'selected' : ''}>Sub Total</option><option value="prev" ${l.basis === 'prev' ? 'selected' : ''}>Charge above</option></select></td><td><input type="number" step="any" data-p="list.${k}.lines.${i}.rate" value="${esc(l.rate)}" aria-label="Rate"></td><td class="acts">${mover('chmove', i, d.lines.length, `data-k="${k}"`)}${btn('chdel', 'Remove', `data-k="${k}" data-i="${i}"`, 'danger')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">No charges under this department.</p>'}
          ${btn('chadd', '+ Add charge', `data-i="${k}"`)}</section>`;
      }).join('') +
      card('Add a department', 'It starts with 1% contingency and the four usual charges at 0%.', `<div class="actions"><input data-p="add" maxlength="30" value="${esc(s.add)}" placeholder="Department name" aria-label="New department name">${btn('dpadd', 'Add department', '', 'pri')}</div>`),
    act: (s, a, d) => {
      const i = Number(d.i), k = Number(d.k);
      if (a === 'dpadd') {
        const name = s.add.trim().replace(/\s+/g, ' ');
        need(name, 'Type the department name');
        need(/^[A-Za-z0-9][A-Za-z0-9 &/().-]*$/.test(name), 'Use letters, digits, spaces and & / ( ) . - only');
        need(!s.list.map((x) => x.name).concat('Others').some((x) => x.toLowerCase() === name.toLowerCase()), 'This department already exists');
        s.list.push({ name, hidden: false, contingency: 1, lines: [['D&G Charges', 0], ['Environment related Works', 0], ['Security Charges', 0], ['Sports Development Fee', 0]].map(([n, rate]) => ({ name: n, basis: 'sub', rate })) });
        s.add = '';
      }
      if (a === 'dpmove') move(s.list, i, Number(d.d));
      if (a === 'dpdel' && confirm('Remove the department "' + s.list[i].name + '" and its charges?')) s.list.splice(i, 1);
      if (a === 'chadd') s.list[i].lines.push({ name: '', basis: 'sub', rate: 0 });
      if (a === 'chmove') move(s.list[k].lines, i, Number(d.d));
      if (a === 'chdel') s.list[k].lines.splice(i, 1);
      return true;
    },
    redraw: (path) => path.endsWith('.hidden'),
    save: (s) => {
      need(s.list.length, 'Keep at least one department');
      const charges = {};
      s.list.forEach((d) => {
        const c = Number(d.contingency);
        need(d.contingency !== '' && c >= 0 && c <= 100, d.name + ': contingency must be 0 to 100%');
        charges[d.name] = {
          contingency: c,
          lines: d.lines.map((l) => {
            need(l.name.trim(), d.name + ': give every charge a name, or remove it');
            const rate = Number(l.rate);
            need(l.rate !== '' && rate >= -100 && rate <= 100, d.name + ': each rate must be between -100 and 100');
            return Object.assign({ name: l.name.trim(), rate }, l.basis === 'prev' ? { basis: 'prev' } : {});
          })
        };
      });
      const names = s.list.map((d) => d.name);
      M.departments.filter((d) => d !== 'Others' && !names.includes(d)).forEach((d) => need(!used.departments(d), d + ' is in use and cannot be removed; hide it instead'));
      SET.saveOffice({ departments: names.concat('Others'), hiddenDepartments: s.list.filter((d) => d.hidden).map((d) => d.name), de: Object.assign(clone(M.de), { order: names.concat('Others'), charges }) }, u.name, 'Departments and charges');
      return 'Departments and charges saved';
    }
  };

  /* ---------- lists (reviewer) ---------- */
  const LISTS = [['units', 'Units'], ['depots', 'Depots'], ['planHeads', 'Plan Heads'], ['allocations', 'Allocations'], ['workTypes', 'Work Types']];
  const CORE = ['Draft', 'Created', 'Sanctioned', 'Not Sanctioned'];
  const lines = (t) => [...new Set(String(t).split('\n').map((x) => x.trim()).filter(Boolean))];
  TABS.lists = {
    title: 'Lists', reviewer: true,
    load: () => {
      const s = {};
      LISTS.forEach(([k]) => { s[k] = M[k].join('\n'); });
      s.stages = M.proposalStatuses.filter((x) => !CORE.includes(x)).join('\n');
      s.open = M.editableProposalStatuses.filter((x) => !['Draft', 'Created'].includes(x)).join('\n');
      return s;
    },
    draw: (s) => card('Drop-down lists', 'One entry per line, in the order to be shown. An entry already used by a record cannot be removed or renamed.',
      `<div class="grid">${LISTS.map(([k, label]) => field(k, label, s[k], { type: 'area', rows: 9, max: 4000 })).join('')}</div>`) +
      card('Proposal stages', 'Every proposal goes Draft → Created → the stages below → Sanctioned or Not Sanctioned. These four are fixed.',
        `<div class="grid">${field('stages', 'Stages between Created and Sanctioned', s.stages, { type: 'area', rows: 5, max: 600 })}${field('open', 'Of these, stages in which the proposal can still be edited', s.open, { type: 'area', rows: 5, max: 600, note: 'Leave empty to lock a proposal once it moves beyond Created.' })}</div>`),
    save: (s) => {
      const patch = {};
      LISTS.forEach(([k, label]) => {
        patch[k] = lines(s[k]);
        need(patch[k].length, label + ' cannot be empty');
        need(patch[k].every((x) => x.length <= 60), label + ': keep each entry within 60 characters');
        M[k].filter((x) => !patch[k].includes(x)).forEach((x) => need(!used[k](x), `${label}: "${x}" is in use and cannot be removed or renamed`));
      });
      const stages = lines(s.stages), open = lines(s.open);
      need(stages.every((x) => x.length <= 40 && !CORE.concat('Dropped').includes(x)), 'A stage name must be within 40 characters and differ from the fixed ones');
      need(open.every((x) => stages.includes(x)), 'The editable stages must be taken from the stage list');
      M.proposalStatuses.filter((x) => !CORE.includes(x) && !stages.includes(x)).forEach((x) => need(!used.proposalStatuses(x), `A proposal is at "${x}"; it cannot be removed or renamed now`));
      patch.proposalStatuses = ['Draft', 'Created'].concat(stages, 'Sanctioned', 'Not Sanctioned');
      patch.editableProposalStatuses = ['Draft', 'Created'].concat(open);
      SET.saveOffice(patch, u.name, 'Lists and proposal stages');
      return 'Lists saved';
    }
  };

  /* ---------- documents (reviewer) ---------- */
  TABS.docs = {
    title: 'Documents', reviewer: true,
    load: () => ({ letter: clone(M.letter), authLetter: clone(M.authLetter), gd: Object.assign(clone(M.gd), { funds: M.gd.funds.join('\n') }), signs: { count: S.defaults().count, layout: M.de.signLayout || 'steps', texts: M.de.signatories.concat('', '', '').slice(0, 3) }, pid: M.pid.example }),
    draw: (s) => card('Office default signatories for Abstract and Detailed Estimates', 'Used when a reviewer has no preset of their own.', '<div id="officeSigns"></div>') +
      card('Estimate request letter', '', `<div class="grid">${field('letter.office', 'Office heading', s.letter.office)}${field('letter.signatory', 'Default signatory', s.letter.signatory, { type: 'area', rows: 2, max: 150 })}</div>`) +
      card('Authorisation letter', 'A depot user\'s own preset, if any, is used first.', `<div class="grid">${field('authLetter.to', 'To', s.authLetter.to, { type: 'area', rows: 2, max: 300 })}${field('authLetter.headerSpaceMM', 'Blank space on top for letterhead (mm)', s.authLetter.headerSpaceMM, { type: 'number' })}${field('authLetter.subject', 'Subject', s.authLetter.subject, { cls: 'c4', max: 300 })}${field('authLetter.intro', 'Opening line', s.authLetter.intro, { type: 'area', rows: 2, cls: 'c4', max: 600 })}</div>`) +
      card('GD Form', '', `<div class="grid">${field('gd.branch', 'Branch heading', s.gd.branch)}${field('gd.itemNo', 'Item No. (starting part; the year is added)', s.gd.itemNo, { max: 40 })}${field('gd.provision', 'Provision in current year budget (in 000’s)', s.gd.provision, { max: 30 })}${field('gd.funds', 'Fund boxes (3 to 6, one per line)', s.gd.funds, { type: 'area', rows: 6, max: 100 })}${field('gd.authority', 'Signatory (top and bottom)', s.gd.authority, { type: 'area', max: 200 })}${field('gd.finance', 'Finance signatory (middle)', s.gd.finance, { type: 'area', max: 200 })}</div>`) +
      card('PID format', 'Type one example. New PIDs must have the same number of digits between the dots.', `<div class="grid">${field('pid', 'Example PID', s.pid, { max: 40 })}</div>`),
    after: (s) => S.editor($('officeSigns'), s.signs, touch),
    save: (s) => {
      need(!S.missing(s.signs), 'Type each office signatory, or reduce the number');
      const space = Number(s.authLetter.headerSpaceMM);
      need(space >= 0 && space <= 120, 'Letterhead space must be 0 to 120 mm');
      const funds = lines(s.gd.funds).map((x) => x.toUpperCase());
      need(funds.length >= 3 && funds.length <= 6 && funds.every((x) => x.length <= 10), 'Give 3 to 6 fund boxes of up to 10 characters');
      const pid = s.pid.trim();
      need(/^\d+(\.\d+){2,}$/.test(pid), 'The PID example must be digits separated by dots');
      SET.saveOffice({
        de: Object.assign(clone(M.de), { signatories: s.signs.texts.slice(0, s.signs.count), signLayout: s.signs.layout }),
        letter: s.letter, authLetter: Object.assign(s.authLetter, { headerSpaceMM: space }), gd: Object.assign(s.gd, { funds }),
        pid: { example: pid, pattern: '^' + pid.split('.').map((x) => `\\d{${x.length}}`).join('\\.') + '$' }
      }, u.name, 'Document texts and signatories');
      return 'Document settings saved';
    }
  };

  /* ---------- letterheads (reviewer) ---------- */
  const pend = {}; /* pictures chosen but not saved yet: by letterhead id, or "new" */
  const pendUrl = (id) => { const k = '_u' + id; if (!pend[k] || pend[k].f !== pend[id]) pend[k] = { f: pend[id], u: URL.createObjectURL(pend[id]) }; return pend[k].u; };
  /* a suggestion from the picture's shape: a wide strip is a header, a tall picture is a whole page of paper */
  const suggest = (bmp) => { const r = bmp.height / bmp.width; return r > 0.5 ? { top: 50, bottom: 25 } : { top: Math.min(100, Math.round(210 * r) + 6), bottom: 12 }; };
  TABS.heads = {
    title: 'Letterheads', reviewer: true, noSave: true,
    load: () => {
      Object.keys(pend).forEach((k) => delete pend[k]);
      const L = M.letter || {};
      const heads = (L.heads || []).map((h) => ({ id: h.id, name: h.name, fileId: h.fileId, topMM: window.WOTO_LH.topOf(h), bottomMM: window.WOTO_LH.botOf(h), dep: Object.fromEntries((h.depots || []).map((d) => [d, true])) }));
      return { heads, def: L.headDefault || (heads[0] && heads[0].id) || '', add: { name: '', file: '', top: 50, bottom: 25 } };
    },
    draw: (s) => card('Letterheads', 'A letterhead is a picture of the whole A4 page (or just its header strip), JPG or PNG, 2000 pixels wide or more. It is printed as the BACKGROUND of page 1, edge to edge with no margin; the letter text starts below the header. Pages after the first have normal margins and no picture. When a letter is printed or saved as PDF, the user chooses one of these, or "No letterhead" to leave blank space. The Abstract and Detailed Estimates, GD Form and Memorandum do not use letterheads.',
      (s.heads.length ? s.heads.map((h, i) => `<div class="lhrow">${window.WOTO_LH.page(`<img data-lhimg="${esc(h.id)}" alt="">`, h, true)}<div>
        <div class="grid">${field(`heads.${i}.name`, 'Name', h.name, { max: 40, hint: 'e.g. SBC Depot' })}${field(`heads.${i}.topMM`, 'Letter text starts (mm from the top of the page)', h.topMM, { type: 'number', note: 'Below the letterhead\'s header. The upper dashed line.' })}${field(`heads.${i}.bottomMM`, 'Keep clear at the bottom (mm)', h.bottomMM, { type: 'number', note: 'For a footer on the letterhead. The lower dashed line. Applies to every page.' })}</div>
        <div class="f" style="margin-top:8px"><span>Offered to</span><div class="actions">${M.depots.map((d) => `<label class="actions"><input type="checkbox" data-p="heads.${i}.dep.${esc(d)}" ${h.dep[d] ? 'checked' : ''}> ${esc(d)}</label>`).join('')}</div><small class="mute">Tick none to offer it to every depot. Reviewers always see all letterheads.</small></div>
        <div class="actions" style="margin-top:10px"><label class="actions"><input type="radio" name="lhdef" data-act="lhdef" data-i="${i}" ${s.def === h.id ? 'checked' : ''}> Default</label>${mover('lhmv', i, s.heads.length)}<label class="btn sm">Replace picture<input type="file" accept=".jpg,.jpeg,.png" data-lhfile="${esc(h.id)}" hidden></label>${btn('lhrm', 'Remove', `data-i="${i}"`, 'danger')}</div>
        ${pend[h.id] ? '<small class="over">New picture chosen. It is kept when you press "Save letterheads".</small>' : ''}</div></div>`).join('')
        : '<p class="mute">No letterhead yet. Letters print as before, with blank space on top.</p>') +
      `<div class="actions" style="margin-top:12px">${btn('lhsave', 'Save letterheads', '', 'pri')}</div>`) +
      card('Add a letterhead', 'Choose the picture, give it a name, press Add, then Save letterheads. Check the two dashed lines on its preview and adjust the numbers until the text area sits where you want it.',
        `<div class="grid">${field('add.name', 'Name', s.add.name, { max: 40, hint: 'e.g. SBC Depot' })}<div class="f c2"><span>Picture</span><div class="actions"><label class="btn sm">Choose picture<input type="file" accept=".jpg,.jpeg,.png" data-lhfile="new" hidden></label><span class="mute">${esc(s.add.file || 'none chosen')}</span></div></div></div><div class="actions" style="margin-top:12px">${btn('lhadd', 'Add to the list')}</div>`),
    after: (s) => document.querySelectorAll('[data-lhimg]').forEach((img) => {
      const id = img.dataset.lhimg, h = s.heads.find((x) => x.id === id);
      if (pend[id]) { img.src = pendUrl(id); return; }
      window.WOTO_LH.url(h.fileId).then((x) => { img.src = x; }).catch(() => { img.alt = 'picture missing'; });
    }),
    act: (s, a, d) => {
      const i = Number(d.i);
      if (a === 'lhdef') { s.def = s.heads[i].id; return true; }
      if (a === 'lhmv') { const j = i + Number(d.d); [s.heads[i], s.heads[j]] = [s.heads[j], s.heads[i]]; return true; }
      if (a === 'lhrm') {
        if (!confirm('Remove "' + s.heads[i].name + '" from the list? Letters already printed are not affected.')) return false;
        const [gone] = s.heads.splice(i, 1);
        delete pend[gone.id];
        if (s.def === gone.id) s.def = s.heads[0] ? s.heads[0].id : '';
        return true;
      }
      if (a === 'lhadd') {
        need(s.add.name.trim(), 'Type a name for the letterhead');
        need(pend.new, 'Choose the picture first');
        const id = W.uid('lh');
        pend[id] = pend.new; delete pend.new;
        s.heads.push({ id, name: s.add.name.trim(), fileId: '', topMM: s.add.top, bottomMM: s.add.bottom, dep: {} });
        if (!s.def) s.def = id;
        s.add = { name: '', file: '', top: 50, bottom: 25 };
        return true;
      }
      if (a === 'lhsave') {
        const names = new Set();
        s.heads.forEach((h) => {
          const n = String(h.name || '').trim();
          need(n && n.length <= 40, 'Every letterhead needs a name of up to 40 characters');
          need(!names.has(n.toLowerCase()), 'Two letterheads are named "' + n + '". Give each its own name.');
          names.add(n.toLowerCase());
          const t = Number(h.topMM), bt = Number(h.bottomMM);
          need(t >= 12 && t <= 150, '"' + n + '": the letter text must start between 12 and 150 mm from the top');
          need(bt >= 5 && bt <= 100, '"' + n + '": keep between 5 and 100 mm clear at the bottom');
        });
        need(!s.heads.length || s.heads.some((h) => h.id === s.def), 'Choose the default letterhead');
        (async () => {
          const out = [];
          for (const h of s.heads) {
            let fileId = h.fileId;
            if (pend[h.id]) { const rec = W.fileRecord(pend[h.id], M.limits.fileMB); await W.store.save([], [rec]); fileId = rec.id; }
            out.push({ id: h.id, name: h.name.trim(), fileId, topMM: Number(h.topMM), bottomMM: Number(h.bottomMM), depots: M.depots.filter((x) => h.dep[x]) });
          }
          SET.saveOffice({ letter: Object.assign(clone(M.letter), { heads: out, headDefault: s.def }) }, u.name, 'Letterheads');
          done('heads', 'Letterheads saved');
        })().catch((x) => W.toast(x.message, true));
      }
      return false;
    }
  };
  /* a picture chosen for a new or an existing letterhead */
  $('pane').addEventListener('change', async (e) => {
    const el = e.target, key = el.dataset && el.dataset.lhfile;
    if (!key || !el.files[0]) return;
    const f = el.files[0];
    try {
      need(['image/jpeg', 'image/png'].includes(f.type), 'A letterhead must be a JPG or PNG picture');
      const bmp = await createImageBitmap(f).catch(() => { throw new Error('That picture could not be read'); });
      pend[key] = f;
      const sg = suggest(bmp);
      if (key === 'new') { st.add.file = f.name; st.add.top = sg.top; st.add.bottom = sg.bottom; }
      else { const h = st.heads.find((x) => x.id === key); if (h) { h.topMM = sg.top; h.bottomMM = sg.bottom; } }
      touch(); draw();
    } catch (x) { W.toast(x.message, true); } finally { el.value = ''; }
  });

  /* ---------- rules and limits (reviewer) ---------- */
  const LIMITS = [['limits.name', 'Requisition name (characters)', 10, 100], ['limits.description', 'Description (characters)', 50, 500], ['limits.specWords', 'Specification (words)', 10, 500], ['limits.justWords', 'Justification (words)', 50, 1000], ['limits.gdJustWords', 'GD Form justification (words)', 50, 600], ['limits.fileMB', 'Attachment size (MB)', 1, 20], ['limits.signedMB', 'Signed copy size (MB)', 1, 25]];
  const RULES = [['ageing.amberDays', 'Age turns amber after (days)', 1, 999], ['ageing.redDays', 'Age turns red after (days)', 2, 1000]];
  const LOGIN = [['pin.maxTries', R ? 'Wrong password tries before locking' : 'Wrong PIN tries before locking', 3, 20], ['pin.lockSeconds', 'Lock duration (seconds)', R ? 30 : 10, R ? 300 : 3600]];
  const get = (o, path) => path.split('.').reduce((x, k) => x[k], o);
  TABS.rules = {
    title: 'Rules & Limits', reviewer: true,
    load: () => ({ limits: clone(M.limits), ageing: clone(M.ageing), pin: clone(M.pin), fresh: M.freshAuthOnChange }),
    draw: (s) => {
      const grid = (list) => `<div class="grid">${list.map(([path, label, a, b]) => field(path, label, get(s, path), { type: 'number', note: `${a} to ${b}` })).join('')}</div>`;
      return card('Requisition limits', '', grid(LIMITS)) +
        card('Ageing and authorisation', '', grid(RULES) + `<div class="grid" style="margin-top:12px">${check('fresh', 'Ask for a fresh Signed Authorization when department, name, quantity, unit or specification changes', s.fresh)}</div>`) +
        (R ? card('Login', 'Each further lock of the same account lasts twice as long, up to five minutes.', grid(LOGIN))
          : card('Login', 'The default PIN applies to everyone who has not chosen their own.', `<div class="grid">${field('pin.default', 'Default PIN (4 to 6 digits)', s.pin.default, { max: 6 })}</div>` + grid(LOGIN)));
    },
    save: (s) => {
      LIMITS.concat(RULES, LOGIN).forEach(([path, label, a, b]) => {
        const [g, k] = path.split('.'), n = Number(s[g][k]);
        need(Number.isInteger(n) && n >= a && n <= b, `${label}: enter ${a} to ${b}`);
        s[g][k] = n;
      });
      need(s.ageing.redDays > s.ageing.amberDays, 'Red must come after amber');
      need(/^\d{4,6}$/.test(s.pin.default), 'The default PIN must be 4 to 6 digits');
      SET.saveOffice({ limits: s.limits, ageing: s.ageing, pin: s.pin, freshAuthOnChange: s.fresh }, u.name, 'Rules and limits');
      return 'Rules and limits saved';
    }
  };

  /* a temporary password is shown once and kept nowhere */
  function hand(name, password, after) {
    const d = document.createElement('dialog');
    d.id = 'hand';
    d.innerHTML = `<h3>Temporary password for ${esc(name)}</h3><p class="secret">${esc(password)}</p><p class="mute">Note it now and hand it over in person. It is not shown again. It must be changed at first login.</p><div class="actions"><button type="button" class="pri">Done</button></div>`;
    document.body.appendChild(d);
    d.addEventListener('close', () => { d.remove(); if (after) after(); });
    d.querySelector('button').addEventListener('click', () => d.close());
    d.showModal();
  }

  /* ---------- users (reviewer) ---------- */
  TABS.users = {
    title: 'Users', reviewer: true,
    load: () => ({ list: W.users(true).map((x) => ({ id: x.id, name: x.name, designation: x.designation || '', depot: x.depot, role: x.role === 'reviewer' ? 'reviewer' : 'depot', off: !!x.off })), add: { name: '', designation: '', depot: M.depots[0], role: 'depot' } }),
    draw: (s) => {
      const depot = (path, v) => `<select data-p="${path}" aria-label="Depot">${[...new Set(M.depots.concat(v))].map((d) => `<option ${d === v ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>`;
      const role = (path, v, locked) => `<select data-p="${path}" aria-label="Role" ${locked ? 'disabled' : ''}><option value="depot" ${v === 'depot' ? 'selected' : ''}>Depot user</option><option value="reviewer" ${v === 'reviewer' ? 'selected' : ''}>Reviewer</option></select>`;
      return card('Users', 'A user who has left is switched off, not deleted, so that old records keep the name. You cannot change your own role or switch yourself off.',
        `<div class="tw"><table class="people"><thead><tr><th>Name</th><th>Designation</th><th>Parent depot</th><th>Role</th><th>Active</th><th>${R ? 'Password' : 'PIN'}</th></tr></thead><tbody>${s.list.map((x, i) => `<tr><td><input data-p="list.${i}.name" maxlength="60" value="${esc(x.name)}" aria-label="Name"></td><td><input data-p="list.${i}.designation" maxlength="80" value="${esc(x.designation)}" aria-label="Designation"></td><td>${depot(`list.${i}.depot`, x.depot)}</td><td>${role(`list.${i}.role`, x.role, x.id === u.id)}</td><td><input type="checkbox" data-p="list.${i}.active" ${x.off ? '' : 'checked'} ${x.id === u.id ? 'disabled' : ''} aria-label="Active"></td><td>${btn('reset', R ? 'New temporary' : 'Reset', `data-i="${i}"`, '')}</td></tr>`).join('')}</tbody></table></div>`) +
        card('Add a user', R ? 'After adding, you are shown a temporary password to hand to the new user.' : 'The new user starts with the default PIN.', `<div class="grid">${field('add.name', 'Name', s.add.name, { max: 60 })}${field('add.designation', 'Designation', s.add.designation, { max: 80 })}<label class="f c2"><span>Parent depot</span>${depot('add.depot', s.add.depot)}</label><label class="f c2"><span>Role</span>${role('add.role', s.add.role)}</label></div><div class="actions" style="margin-top:12px">${btn('uadd', 'Add user', '', 'pri')}</div>`);
    },
    act: (s, a, d) => {
      if (a === 'reset') {
        const x = s.list[Number(d.i)];
        if (R) {
          if (x.id === u.id) throw new Error('Use "Change password" for your own account');
          if (confirm('Give ' + x.name + ' a new temporary password? The present one stops working.')) hand(x.name, W.resetPin(x.id));
        } else if (confirm('Reset the PIN of ' + x.name + ' to the default?')) { W.resetPin(x.id); W.toast('PIN reset to the default'); }
        return false;
      }
      if (a !== 'uadd') return false;
      need(!s.changed, 'Save or undo the changes in the table first');
      const name = s.add.name.trim();
      need(name, 'Enter the name');
      need(!W.users(true).some((x) => x.name.toLowerCase() === name.toLowerCase() && x.depot === s.add.depot), 'This user already exists');
      const id = W.addUser(name, s.add.depot);
      SET.saveProfile(id, { name, designation: s.add.designation.trim(), depot: s.add.depot, role: s.add.role });
      if (R) hand(name, W.resetPin(id), () => done('users', name + ' added'));
      else done('users', name + ' added, with the default PIN');
      return false;
    },
    typed: (s, path) => { if (path.startsWith('list.')) s.changed = true; },
    save: (s) => {
      s.list.forEach((x) => { if (x.active !== undefined) x.off = !x.active; need(x.name.trim(), 'Every user needs a name'); });
      const before = new Map(W.users(true).map((x) => [x.id, x]));
      let n = 0;
      s.list.forEach((x) => {
        const o = before.get(x.id);
        const next = { name: x.name.trim(), designation: x.designation.trim(), depot: x.depot, role: x.role, off: x.off };
        if (next.name === o.name && next.designation === (o.designation || '') && next.depot === o.depot && next.role === (o.role === 'reviewer' ? 'reviewer' : 'depot') && next.off === !!o.off) return;
        SET.saveProfile(x.id, next); n += 1;
      });
      if (n) SET.saveOffice({}, u.name, `Users: ${n} changed`);
      return n ? n + ' user(s) updated' : 'Nothing had changed';
    }
  };

  /* ---------- backup and history (reviewer) ---------- */
  TABS.backup = {
    title: 'Backup & History', reviewer: true, noSave: true,
    load: () => ({}),
    draw: () => {
      const log = SET.read().office.log || [];
      return card('Move settings to another PC', 'The settings file holds office settings, users, profiles and signatories. ' + (R ? 'Passwords' : 'PINs') + ' are not included. The full data export on the Hub includes the same settings.',
        `<div class="actions">${btn('exp', 'Export settings', '', 'pri')}<label class="btn sm">Import settings<input type="file" accept=".json" data-imp hidden></label></div>`) +
        card('Original presets', 'Puts departments, charges, lists, document texts and rules back to those in woto-masters.js. Users, profiles and signatories are not touched.', btn('restore', 'Restore original presets', '', 'danger')) +
        card('Changes to office settings', '', log.length ? `<div class="tw"><table><thead><tr><th>When</th><th>By</th><th>What</th></tr></thead><tbody>${log.slice(0, 40).map((x) => `<tr><td>${esc(W.fmtDateTime(x.at))}</td><td>${esc(x.by)}</td><td>${esc(x.what)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">No changes yet.</p>');
    },
    act: (s, a) => {
      if (a === 'exp') {
        W.download('WOTO_settings_' + W.today() + '.json', JSON.stringify({ app: 'WOTO-settings', version: 1, exportedAt: new Date().toISOString(), users: W.addedUsers(), settings: SET.exportData() }, null, 1), 'application/json');
      }
      if (a === 'restore') {
        const base = SET.BASE, keys = ['departments', 'hiddenDepartments', 'units', 'depots', 'planHeads', 'allocations', 'workTypes', 'proposalStatuses', 'editableProposalStatuses', 'pid', 'de', 'letter', 'authLetter', 'gd', 'limits', 'ageing', 'freshAuthOnChange', 'pin'];
        Object.keys(used).forEach((k) => M[k].filter((x) => !base[k].includes(x)).forEach((x) => need(!used[k](x), `"${x}" was added later and is in use, so the original presets cannot be restored`)));
        if (confirm('Restore the original office presets?')) {
          SET.saveOffice(Object.fromEntries(keys.map((k) => [k, base[k]])), u.name, 'Original presets restored');
          done('backup', 'Original presets restored');
        }
      }
      return false;
    },
    file: async (f) => {
      const j = JSON.parse(await f.text());
      need(j.app === 'WOTO-settings' && j.settings, 'This is not a WOTO settings file');
      (j.users || []).forEach((x) => W.addUser(String(x.name), String(x.depot)));
      const n = SET.mergeData(j.settings);
      done('backup', n ? n + ' setting(s) taken in' : 'Nothing newer in that file');
    }
  };

  /* =============== screen =============== */
  const allowed = () => Object.keys(TABS).filter((k) => !TABS[k].reviewer || W.isReviewer());
  function touch() {
    dirty = true;
    $('saveNote').textContent = 'Unsaved changes';
    $('savebar').classList.add('dirty');
  }
  function draw() {
    const t = TABS[tab];
    $('pane').innerHTML = t.draw(st);
    if (t.after) t.after(st);
  }
  function open(k) {
    tab = k; dirty = false;
    st = TABS[k].load();
    try { history.replaceState(null, '', '#' + k); } catch (e) { location.hash = k; }
    $('tabs').innerHTML = allowed().map((x) => `<button type="button" data-tab="${x}" class="${x === k ? 'on' : ''}">${TABS[x].title}</button>`).join('');
    $('savebar').hidden = !!TABS[k].noSave;
    $('savebar').classList.remove('dirty');
    $('saveNote').textContent = TABS[k].reviewer ? 'These settings apply to the whole office.' : 'These settings are yours alone.';
    draw();
  }
  /* reload, so that the header and every preset are read afresh, then say what happened */
  function done(k, message) {
    dirty = false;
    try { sessionStorage.setItem('woto.said', message); } catch (e) { /* storage blocked */ }
    location.hash = k;
    location.reload();
  }
  const guard = (fn) => { try { fn(); } catch (e) { W.toast(e.message, true); } };

  function typed(e) {
    const path = e.target.dataset.p;
    if (!path) return;
    const keys = path.split('.'), last = keys.pop(), at = keys.reduce((x, k) => x[k], st);
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (at[last] === v) return;
    at[last] = v;
    const t = TABS[tab];
    if (path !== 'add' && !path.startsWith('add.')) touch();
    if (t.typed) t.typed(st, path);
    if (e.type === 'change' && t.redraw && t.redraw(path)) draw();
  }
  $('pane').addEventListener('input', typed);
  $('pane').addEventListener('change', (e) => {
    if (e.target.hasAttribute('data-imp')) { const f = e.target.files[0]; if (f) TABS.backup.file(f).catch((x) => W.toast(x.message, true)); e.target.value = ''; return; }
    const path = e.target.dataset.p;
    typed(e);
    /* the input event has usually stored the value already, so redraw here as well */
    if (path && TABS[tab].redraw && TABS[tab].redraw(path)) draw();
  });
  $('pane').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    guard(() => { if (TABS[tab].act(st, b.dataset.act, b.dataset)) { touch(); draw(); } });
  });
  $('tabs').addEventListener('click', (e) => {
    const k = e.target.dataset.tab;
    if (!k || k === tab || (dirty && !confirm('Leave without saving the changes?'))) return;
    open(k);
  });
  $('save').addEventListener('click', () => guard(() => {
    need(W.currentUser() && (!TABS[tab].reviewer || W.isReviewer()), 'Only a reviewer can change these settings');
    done(tab, TABS[tab].save(clone(st)));
  }));
  $('undo').addEventListener('click', () => open(tab));
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  async function start() {
    W.header('Settings');
    if (!u) return;
    [reqs, props] = await Promise.all([W.store.list(), W.store.listProps()]);
    const wanted = location.hash.slice(1);
    open(allowed().includes(wanted) ? wanted : 'profile');
    let said = '';
    try { said = sessionStorage.getItem('woto.said'); sessionStorage.removeItem('woto.said'); } catch (e) { /* storage blocked */ }
    if (said) W.toast(said);
  }
  start().catch((e) => W.toast('Storage unavailable: ' + e.message, true));
})();
