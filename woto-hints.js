/* WOTO entry hints: a placeholder in every field that has a fixed way of being written,
   the allowed size beside every upload button, and a photo reducer for large JPG / PNG scans.

   The wording of the examples is all in EXAMPLES below. Change a text there and reload; nothing else
   needs touching. A field that already has its own placeholder is left alone.
   Loaded after woto-core.js on every page. */
(function () {
  'use strict';
  const W = window.WOTO;
  if (!W) return;
  const M = W.M;
  const page = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '');
  const pid = () => (M.pid && M.pid.example) || '14.01.42.17.6.50.001';
  const depot = () => { try { const u = W.currentUser(); return (u && u.depot) || 'SBC'; } catch (e) { return 'SBC'; } };

  /* ---------- the examples. [page or *, selector, text or function] ---------- */
  const EXAMPLES = [
    /* login and account */
    ['*', 'input[name=code]', 'Office code given by your reviewer'],
    ['*', 'input[name=pw]', () => 'Your password'],

    /* Requisition */
    ['requisition', 'input[name=name]', 'Short name, e.g. LED flood light 150 W'],
    ['requisition', 'input[name=description]', 'What is required, e.g. Supply and fixing of 150 W LED flood light with bracket'],
    ['requisition', 'input[name=quantity]', 'Numbers only, e.g. 4'],
    ['requisition', 'input[name=estCost]', 'Total in rupees, no commas, e.g. 125000'],
    ['requisition', 'textarea[name=specification]', 'Make, model, size, rating and standard, in plain sentences'],
    ['requisition', 'textarea[name=justification]', 'One paragraph: the present problem, its effect on safety or working, and the benefit after the work'],
    ['requisition', 'textarea[name=note]', 'Anything the reviewer should know (optional)'],

    /* Proposition */
    ['proposition', 'input[name=name]', 'e.g. Provision of LED lighting at coaching depot'],
    ['proposition', 'textarea[name=description]', 'What the work is and why, in a few sentences'],
    ['proposition', 'input[name=location]', 'e.g. SBC Coaching Depot, yard side'],
    ['proposition', 'textarea[name=note]', 'Optional note'],

    /* dialogs in Proposition and Sanctions */
    ['*', 'input[name=to]', 'Designation / office, e.g. Sr.DEN/Co/SBC'],
    ['*', 'input[name=letterNo]', () => 'e.g. ' + depot() + '/WOTO/26/014'],
    ['*', 'input[name=no]', 'e.g. EST/2026/118'],
    ['*', 'input[name=amount]', 'Total for the quantity in rupees, e.g. 125000.50'],
    ['*', 'input[name=docName]', 'e.g. Estimate no. 118 dtd 22-01-2026'],
    ['*', 'input[name=qty]', 'Quantity as in the Detailed Estimate, e.g. 4'],
    ['*', 'input[name=ref]', 'Letter / reference no. and date, e.g. SBC/M/WOTO/26/014 dtd 22-01-2026'],
    ['*', 'textarea[name=remarks]', 'Remarks in a sentence or two'],

    /* Abstract / Detailed Estimate header */
    ['*', 'input[name=title]', 'Name of the work, as in the proposal'],
    ['*', 'input[name=aeNo]', 'e.g. AE/SBC/2026/05'],
    ['*', 'input[name=deNo]', 'e.g. DE/SBC/2026/05'],
    ['*', 'input[name=pid]', () => 'e.g. ' + pid()],
    ['*', 'input[name=wid]', 'Work ID (WID) as in Shell'],
    ['*', 'input[name=allocation]', 'e.g. DRF'],

    /* Authorisation letter */
    ['*', 'input[data-k=letterNo]', () => 'e.g. ' + depot() + '/WOTO/26/014'],
    ['*', 'textarea[data-k=to]', 'e.g. Sr.DME / SBC'],
    ['*', 'textarea[data-k=subject]', 'e.g. Authorisation of new works requisition(s)'],
    ['*', 'textarea[data-k=reference]', 'e.g. Your letter no. ... dated DD-MM-YYYY'],
    ['*', 'textarea[data-k=intro]', 'The opening sentence of the letter'],
    ['*', 'textarea[data-k=closing]', 'Optional closing sentence'],
    ['*', 'input[data-k=space]', 'Millimetres, e.g. 45'],
    ['*', 'input[data-rate]', 'Rupees per unit, e.g. 31250'],

    /* GD Form */
    ['*', 'input[name=gmRef]', 'e.g. GM(W)/SWR/LSWP/2026 dtd 15-03-2026'],
    ['*', 'input[name=drgNo]', 'e.g. SBC/MECH/DRG/102'],
    ['*', 'input[name=itemNo]', 'e.g. LSWP/2026'],
    ['*', 'input[name=programme]', 'In thousands, e.g. 1250'],
    ['*', 'input[name=uwid]', 'UWID as in Shell'],
    ['*', 'input[name=outlay]', 'e.g. 31-03-2026'],
    ['*', 'input[name=provision]', 'In thousands, e.g. 1'],
    ['*', 'input[name=sdNo]', 'e.g. SD/SBC/2026/05'],
    ['*', 'textarea[name=authority]', 'Name and office, one per line'],
    ['*', 'textarea[name=finance]', 'Name and office, one per line'],
    ['*', 'textarea[name=justification]', 'The justification for the work, in one paragraph'],

    /* Settings */
    ['settings', 'input[data-p="add.name"]', 'Full name, e.g. Ravi Kumar'],
    ['settings', 'input[data-p="add.designation"]', 'e.g. SSE/DRG/SGT'],
    ['settings', 'input[data-p=name]', 'Full name'],
    ['settings', 'input[data-p="letter.office"]', 'e.g. South Western Railway, Bengaluru Division'],
    ['settings', 'input[data-p="gd.branch"]', 'e.g. MECHANICAL BRANCH'],
    ['settings', 'input[data-p="gd.itemNo"]', 'e.g. LSWP/'],
    ['settings', 'input[data-p="gd.provision"]', 'In thousands, e.g. 1'],
    ['settings', 'input[data-p=pid]', () => 'e.g. ' + pid()],
    ['settings', 'input[data-p="pin.default"]', '4 to 6 digits'],
    ['settings', 'input[data-p*=".lines."][data-p$=".name"]', 'e.g. D&G Charges'],
    ['settings', 'input[data-p$=".name"]:not([data-p*=".lines."])', 'Name'],
    ['settings', 'input[data-p$=".designation"]', 'e.g. SSE/DRG/SGT']
  ];

  /* ---------- placeholders ---------- */
  function mark(root) {
    for (const [where, sel, text] of EXAMPLES) {
      if (where !== '*' && where !== page) continue;
      root.querySelectorAll(sel).forEach((el) => {
        if (el.getAttribute('placeholder') || el.readOnly || el.disabled) return;
        const t = typeof text === 'function' ? text() : text;
        el.setAttribute('placeholder', t);
        if (!el.title) el.title = t;
      });
    }
    /* dates are written by the browser's own picker: say how they read */
    root.querySelectorAll('input[type=date]:not([data-hinted])').forEach((el) => { el.dataset.hinted = '1'; if (!el.title) el.title = 'Pick from the calendar, or type DD-MM-YYYY'; });
  }

  /* ---------- upload hints ---------- */
  const mbOf = (el) => Math.min(el.dataset.mb === 'signed' ? M.limits.signedMB || 15 : M.limits.fileMB || 5, 25); /* the Drive bridge takes 25 MB at most */
  const LINE = (el) => `${/pdf/.test(el.accept || '.pdf') ? 'PDF, JPG or PNG' : 'JPG or PNG'}, up to ${mbOf(el)} MB`;
  function hint(root) {
    root.querySelectorAll('input[type=file]:not([data-hinted]):not([accept=".json"])').forEach((el) => {
      el.dataset.hinted = '1';
      const label = el.closest('label');
      const note = document.createElement('small');
      note.className = 'mute lim';
      note.textContent = LINE(el);
      if (label && label.classList.contains('btn')) {
        label.title = LINE(el);
        label.after(note);
        note.style.marginLeft = '6px';
      } else if (label) label.appendChild(note);
      else el.after(note);
    });
  }

  /* ---------- big photos are reduced when picked ---------- */
  const SHRINK_OVER = 1.5 * 1048576, MAX_SIDE = 2600;
  async function shrink(file) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.[A-Za-z0-9]{1,5}$/, '') + '.jpg', { type: 'image/jpeg', lastModified: Date.now() }) : null;
  }
  const handled = new WeakSet();
  const mbText = (n) => (n / 1048576).toFixed(1) + ' MB';
  document.addEventListener('change', async (e) => {
    const el = e.target;
    if (!el || el.type !== 'file' || el.accept === '.json' || !el.files || !el.files[0]) return;
    const f = el.files[0], max = mbOf(el) * 1048576;
    if (!W.ALLOWED.includes(f.type) || (el.accept && !/pdf/.test(el.accept) && f.type === 'application/pdf')) { W.toast(`${f.name}: only ${/pdf/.test(el.accept || '.pdf') ? 'PDF, JPG or PNG' : 'JPG or PNG'} can be attached here`, true); el.value = ''; return; }
    if (f.type !== 'application/pdf' && f.size > SHRINK_OVER && !handled.has(el)) {
      /* the other listeners wait: they see the reduced file, not the original */
      e.stopImmediatePropagation();
      try {
        W.toast('Reducing the photo…');
        const small = await shrink(f);
        if (small) {
          const dt = new DataTransfer(); dt.items.add(small); el.files = dt.files;
          W.toast(`Photo reduced from ${mbText(f.size)} to ${mbText(small.size)}`);
        }
      } catch (x) { /* the original goes on and is checked as usual */ }
      const now = el.files[0];
      if (now.size > max) { W.toast(`${now.name} is ${mbText(now.size)}. The limit here is ${mbOf(el)} MB.`, true); el.value = ''; return; }
      handled.add(el);
      el.dispatchEvent(new Event('change', { bubbles: true }));
      handled.delete(el);
      return;
    }
    if (f.size > max) { W.toast(`${f.name} is ${mbText(f.size)}. The limit here is ${mbOf(el)} MB. Reduce it (for a PDF, scan at a lower resolution or in black and white) and try again.`, true); el.value = ''; }
  }, true);

  /* ---------- keep up with screens that draw their fields later ---------- */
  let queued = false;
  const run = () => { queued = false; mark(document); hint(document); };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } }).observe(document.documentElement, { childList: true, subtree: true });
  run();

  /* the PDF tools are fetched once the screen has settled, so the first download is quick too */
  if (page === 'proposition' || page === 'sanctions') {
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
    window.addEventListener('load', () => idle(() => W.libs('pdf').catch(() => {})));
  }
})();
