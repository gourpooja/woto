/* Letterheads for printed letters (the authorisation letter and the estimate request / reminder letters).
   The office keeps a library of letterhead pictures in Settings > Letterheads. When a letter is printed
   or saved as PDF, a box asks which one to use, or "No letterhead" to leave blank space on top.
   AE, DE, GD Form, MOD and the proposal summary do not use this.
   Settings are kept inside the "letter" setting (letter.heads, letter.headDefault); the pictures are ordinary
   documents in the document store. */
window.WOTO_LH = (function () {
  'use strict';
  const W = window.WOTO, M = W.M, esc = W.esc;
  const cfg = () => M.letter || {};
  const PAGE_MM = 186; /* printable width of A4 with the 12 mm page margins */

  /* the letterheads this person may use: a depot user sees those for their depot (or for all), a reviewer sees all */
  function heads() {
    const u = W.currentUser();
    return (cfg().heads || []).filter((h) => h && h.id && h.fileId && (W.isReviewer() || !h.depots || !h.depots.length || (u && h.depots.includes(u.depot))));
  }
  const defaultId = (list) => (list.find((h) => h.id === cfg().headDefault) || list[0] || {}).id;

  /* picture addresses, made once per page */
  const urls = new Map();
  async function url(fileId) {
    if (urls.has(fileId)) return urls.get(fileId);
    const f = await W.store.getFile(fileId);
    if (!f) throw new Error('A letterhead picture is missing. Ask the reviewer to add it again in Settings > Letterheads.');
    const u = URL.createObjectURL(f.blob);
    urls.set(fileId, u);
    return u;
  }

  /* Where the letter text starts (mm from the top edge of the page) and how much stays clear at the bottom. */
  const topOf = (h) => Number(h.topMM !== undefined ? h.topMM : h.heightMM) || 40;
  const botOf = (h) => (h.bottomMM !== undefined && h.bottomMM !== '' ? Number(h.bottomMM) : 12);
  /* sizes are written in "mm of an A4 page" and scale with the sheet, so the screen preview matches the print */
  const cq = (mm) => `calc(${Number(mm)} * 100cqw / 210)`;

  /* blank space, for "No letterhead" */
  function block(choice) {
    return `<div class="lhblock blank headspace" style="height:${Math.min(120, Math.max(0, Number(choice && choice.space) || 0))}mm"><span class="noprint">Space for letterhead</span></div>`;
  }
  /* The letter put on its paper. With a letterhead the picture is the BACKGROUND of page 1, edge to edge
     (the page is printed with no margin); the typed letter starts where the letterhead leaves room.
     Pages after the first have plain 12 mm margins at top and bottom. Without a letterhead: blank space on top. */
  function wrap(inner, choice) {
    if (!choice || choice.none) return block(choice) + inner;
    const h = choice.head;
    return `<div class="lhpaper"><img class="lh" src="${choice.url}" alt="${esc(h.name)}">
      <table class="lhflow"><thead><tr><td><div style="height:${cq(12)}"></div></td></tr></thead>
      <tfoot><tr><td><div style="height:${cq(Math.max(5, botOf(h)))}"></div></td></tr></tfoot>
      <tbody><tr><td><div class="lhbody" style="padding:0 ${cq(12)}"><div style="height:${cq(Math.max(0, topOf(h) - 12))}"></div>${inner}</div></td></tr></tbody></table></div>`;
  }
  /* an estimate letter, whose typed office heading gives way to the choice */
  function apply(el, choice) {
    if (el._lhOrig === undefined) el._lhOrig = el.innerHTML;
    el.innerHTML = el._lhOrig;
    if (!choice) return;
    const slot = el.querySelector('[data-lhslot]');
    if (choice.none) { if (slot) slot.innerHTML = block(choice); return; }
    if (slot) slot.remove();
    el.innerHTML = wrap(el.innerHTML, choice);
  }
  /* A letterhead is printed with no page margin; this is switched on just before printing and off afterwards. */
  function armPrint(on) {
    let st = document.getElementById('lhprint');
    if (!on) { if (st) st.remove(); return; }
    if (!st) { st = document.createElement('style'); st.id = 'lhprint'; document.head.appendChild(st); }
    st.textContent = '@page{size:A4;margin:0}';
    window.addEventListener('afterprint', () => armPrint(false), { once: true });
  }
  const ready = (root) => Promise.all([...root.querySelectorAll('img.lh')].map((i) => (i.decode ? i.decode().catch(() => {}) : null)));
  /* a miniature of page 1; guides show where the text starts and where the bottom is kept clear */
  const page = (img, h, guides) => `<span class="lhpage">${img}${guides && h ? `<i class="g" style="top:${cq(topOf(h))}"></i><i class="g" style="top:${cq(297 - botOf(h))}"></i>` : ''}</span>`;

  /* ---------- the box ---------- */
  let box = null;
  /* o.space: blank space (mm) offered for "No letterhead".
     Resolves to undefined when the office has no letterheads (print as before), null when cancelled,
     { none: true, space } or { head, url }. */
  function choose(o = {}) {
    const list = heads();
    if (!list.length) return Promise.resolve(undefined);
    if (!box) { box = document.createElement('dialog'); box.id = 'lhpick'; document.body.appendChild(box); }
    const def = defaultId(list);
    const space = o.space !== undefined && o.space !== '' ? Number(o.space) : Number(M.authLetter && M.authLetter.headerSpaceMM) || 45;
    box.innerHTML = `<form method="dialog" novalidate><h2>Letterhead</h2><p class="mute">Choose the letterhead for this letter. It becomes the background of page 1, edge to edge. Or choose none to leave blank space on top for pre-printed paper.</p>
      <div class="lhlist">${list.map((h) => `<label class="lhopt"><input type="radio" name="lh" value="${esc(h.id)}" ${h.id === def ? 'checked' : ''}>
        ${page(`<img data-f="${esc(h.fileId)}" alt="">`)}
        <span class="lhinfo"><b>${esc(h.name)}</b>${h.id === def ? ' <em class="lhdef">default</em>' : ''}<small class="mute">${esc(h.depots && h.depots.length ? h.depots.join(', ') : 'all depots')}</small></span></label>`).join('')}
        <label class="lhopt"><input type="radio" name="lh" value="none"><span class="lhpage blank"><small>blank</small></span>
        <span class="lhinfo"><b>No letterhead</b><small class="mute">Blank space on top: <input type="number" name="space" min="0" max="120" step="1" value="${space}" aria-label="Blank space in millimetres"> mm</small></span></label></div>
      <p class="over" data-err></p>
      <div class="actions"><button type="submit" class="pri">Print / Save as PDF</button><button type="button" data-x>Cancel</button></div></form>`;
    const f = box.querySelector('form');
    box.querySelectorAll('img[data-f]').forEach((img) => url(img.dataset.f).then((u) => { img.src = u; }).catch(() => { img.alt = 'missing'; img.parentElement.classList.add('blank'); }));
    /* typing in the space box means "no letterhead" */
    f.elements.space.addEventListener('focus', () => { f.elements.lh.value = 'none'; });
    return new Promise((res) => {
      let settled = false;
      const finish = (v) => { if (settled) return; settled = true; box.close(); res(v); };
      f.querySelector('[data-x]').onclick = () => finish(null);
      box.oncancel = (e) => { e.preventDefault(); finish(null); };
      f.onsubmit = async (e) => {
        e.preventDefault();
        const v = f.elements.lh.value;
        if (v === 'none') {
          const mm = Number(f.elements.space.value);
          if (!(mm >= 0 && mm <= 120)) { f.querySelector('[data-err]').textContent = 'Blank space must be 0 to 120 mm'; return; }
          return finish({ none: true, space: mm });
        }
        const head = list.find((h) => h.id === v);
        try { finish({ head, url: await url(head.fileId) }); }
        catch (x) { f.querySelector('[data-err]').textContent = x.message; }
      };
      box.showModal();
    });
  }

  return { heads, choose, block, wrap, apply, armPrint, ready, url, page, topOf, botOf, cq, PAGE_MM };
})();
