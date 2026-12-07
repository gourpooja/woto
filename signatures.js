/* Footer signatories: shared by the Abstract / Detailed Estimates and the authorisation letter.
   Shape: { count: 1-3, layout: 'line' | 'steps', texts: [first, second, third] }  (each text may have several lines) */
window.WOTO_SIGN = (function () {
  'use strict';
  const W = window.WOTO, M = W.M, esc = W.esc;
  const defaults = () => {
    const n = Math.min(3, Math.max(1, M.de.signatories.filter((t) => t.trim()).length));
    return { count: n, layout: M.de.signLayout || 'steps', texts: M.de.signatories.concat('', '', '').slice(0, 3) };
  };
  /* the current user's own choice from Settings, if made */
  const preset = (doc) => { const u = W.currentUser(); return u && doc ? W.SET.signPreset(u.id, doc) : null; };
  const myLevels = () => { const u = W.currentUser(); return (u && W.SET.profile(u.id).levels || []).map(W.SET.levelText).filter(Boolean); };
  /* Also reads headers saved by version 6 (signA, signB, signC). */
  function from(header, doc) {
    const h = header || {};
    if (h.signs) return JSON.parse(JSON.stringify(h.signs));
    if (h.signA !== undefined) return { count: 3, layout: 'steps', texts: [h.signA, h.signB, h.signC] };
    return preset(doc) || defaults();
  }
  /* Which side each signatory goes to: the first is right-most. */
  function placed(s) {
    const sides = { 1: ['right'], 2: ['right', 'left'], 3: ['right', 'middle', 'left'] }[s.count] || ['right'];
    return sides.map((pos, i) => ({ pos, text: String(s.texts[i] || '') }));
  }
  const missing = (s) => placed(s).some((x) => !x.text.trim());

  function preview(s) {
    const list = placed(s);
    if (s.layout === 'line') {
      return '<div class="signs line">' + ['left', 'middle', 'right'].map((p) => list.find((x) => x.pos === p)).filter(Boolean)
        .map((x) => `<div class="${x.pos}">${esc(x.text)}</div>`).join('') + '</div>';
    }
    return '<div class="signs steps">' + list.map((x) => `<div class="${x.pos}"><span>${esc(x.text)}</span></div>`).join('') + '</div>';
  }

  /* Draws the controls into `el` and keeps `s` up to date. */
  function editor(el, s, onChange, doc) {
    while (s.texts.length < 3) s.texts.push('');
    const draw = () => {
      const levels = myLevels(), mine = preset(doc);
      const pick = (i) => levels.length ? `<select data-s="level" data-i="${i}" aria-label="Fill signatory ${i + 1} from my levels"><option value="">Fill from my levels…</option>${levels.map((t, k) => `<option value="${k}">${esc(t.replace(/\n/g, ', '))}</option>`).join('')}</select>` : '';
      el.innerHTML = `<div class="grid"><label class="f c2"><span>Number of signatories</span><select data-s="count">${[1, 2, 3].map((n) => `<option ${n === s.count ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="f c2"><span>Arrangement</span><select data-s="layout"><option value="line" ${s.layout === 'line' ? 'selected' : ''}>Single line (side by side)</option><option value="steps" ${s.layout === 'steps' ? 'selected' : ''}>Multiple lines (one below another)</option></select></label>
        ${Array.from({ length: s.count }, (_, i) => `<label class="f ${s.count === 1 ? 'c4' : s.count === 2 ? 'c2' : ''}"><span>Signatory ${i + 1} (${placed(s)[i].pos})</span><textarea rows="2" maxlength="150" data-s="text" data-i="${i}">${esc(s.texts[i])}</textarea>${pick(i)}</label>`).join('')}</div>
        <p class="mute">Press Enter inside a box for a second line, such as name and designation. ${mine ? '<button type="button" class="sm" data-mine>Use my preset</button>' : 'Your own signing levels can be preset in Settings.'}</p><div data-pv>${preview(s)}</div>`;
    };
    el.onclick = (e) => {
      if (!e.target.hasAttribute('data-mine')) return;
      const mine = preset(doc);
      s.count = mine.count; s.layout = mine.layout; s.texts = mine.texts.slice();
      draw(); onChange();
    };
    el.oninput = (e) => {
      const k = e.target.dataset.s;
      if (!k) return;
      e.stopPropagation();
      if (k === 'level') {
        if (e.target.value === '') return;
        s.texts[Number(e.target.dataset.i)] = myLevels()[Number(e.target.value)]; draw();
      } else if (k === 'text') { s.texts[Number(e.target.dataset.i)] = e.target.value; el.querySelector('[data-pv]').innerHTML = preview(s); }
      else { s[k] = k === 'count' ? Number(e.target.value) : e.target.value; draw(); }
      onChange();
    };
    draw();
  }
  return { defaults, preset, from, placed, preview, editor, missing };
})();
