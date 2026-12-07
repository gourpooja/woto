(function () {
  'use strict';
  const C = window.WOTO_CLOUD || {}, rows = document.getElementById('rows');
  const base = String(C.url || '').replace(/\/+$/, '');
  const headers = () => Object.assign({ apikey: C.key, 'Content-Type': 'application/json' }, /^ey/.test(C.key) ? { Authorization: 'Bearer ' + C.key } : {});
  function row(name) {
    const tr = rows.insertRow();
    tr.insertCell().textContent = name;
    const a = tr.insertCell(), b = tr.insertCell();
    a.textContent = 'Checking…';
    return (ok, detail) => { a.textContent = ok ? '✓ Passed' : '✗ Failed'; a.className = ok ? 'good' : 'over'; b.textContent = detail; };
  }
  async function test(name, fn) {
    const done = row(name);
    try { done(true, await fn()); } catch (e) { done(false, e.message === 'Failed to fetch' ? 'No answer. Check the address, the internet connection and any office web filter.' : e.message); }
  }
  async function call(url, options) {
    const res = await fetch(url, options), text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, body, text };
  }
  const bridge = (options) => call(C.bridge, options).then((r) => {
    if (!r.body) throw new Error('The bridge did not answer with data. In Apps Script, "Who has access" must be "Anyone", and the address must end in /exec.');
    if (r.body.error) throw new Error(r.body.error);
    return r.body;
  });
  async function run() {
    rows.textContent = '';
    await test('Configuration', async () => {
      if (!C.url || !C.key || !C.bridge) throw new Error('Fill url, key and bridge in woto-config.js');
      let role = '';
      try { role = JSON.parse(atob(C.key.split('.')[1])).role; } catch (e) { /* new style key */ }
      if (/^sb_secret_/.test(C.key) || role === 'service_role') throw new Error('This is a SECRET key. Remove it from the file and change it in Supabase.');
      return 'All three values are filled';
    });
    await test('Database answers', async () => {
      const r = await call(base + '/rest/v1/rpc/woto_boot', { method: 'POST', headers: headers(), body: '{}' });
      if (r.status !== 200 || !r.body) throw new Error((r.body && r.body.message) || 'Status ' + r.status + '. Has supabase.sql been run?');
      if (!r.body.needCode || r.body.users.length) throw new Error('Unexpected reply: names are given out without the office code');
      return 'Reached, and it asks for the office code';
    });
    await test('Tables are closed to the public', async () => {
      const r = await call(base + '/rest/v1/users?select=*', { method: 'GET', headers: Object.assign(headers(), { 'Accept-Profile': 'woto' }) });
      if (r.status >= 200 && r.status < 300) throw new Error('The woto tables can be read directly. In Supabase > Project Settings > API, remove "woto" from the exposed schemas.');
      return 'Direct reading is refused';
    });
    await test('Drive bridge answers', async () => {
      const b = await bridge({ method: 'GET' });
      if (b.service !== 'woto-bridge') throw new Error('This address is not the WOTO bridge');
      return 'Reached';
    });
    await test('Bridge can reach the database and the Drive folder', async () => {
      await bridge({ method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'ping' }) });
      return 'Bridge key accepted and folder found';
    });
  }
  document.getElementById('again').addEventListener('click', run);
  run();
})();
