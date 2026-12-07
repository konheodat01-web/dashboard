(() => {
  const API = '/api/agent/';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const EXT_DIR = 'C:\\Users\\Admin\\Claude\\nthieu-agent';
  let W = { list: [], at: 0 };
  let seq = 0;

  async function j(p, b) {
    const r = await fetch(API + p, b ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) } : { cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'HTTP ' + r.status);
    return d;
  }

  const installed = () => !!document.documentElement.dataset.nthAgent;
  const mine = () => document.documentElement.dataset.nthWid || '';

  async function workers(force) {
    if (!force && Date.now() - W.at < 3000) return W.list;
    const d = await j('workers');
    W = { list: d.workers || [], at: Date.now() };
    return W.list;
  }

  function ask(type, extra) {
    return new Promise((resolve) => {
      const id = 'n' + Date.now() + (++seq);
      const on = (e) => {
        if (e.source !== window || !e.data || e.data.source !== 'nth-agent' || e.data.type !== 'ack' || e.data.id !== id) return;
        window.removeEventListener('message', on);
        clearTimeout(t);
        resolve(e.data);
      };
      const t = setTimeout(() => { window.removeEventListener('message', on); resolve(null); }, 4000);
      window.addEventListener('message', on);
      window.postMessage(Object.assign({ source: 'nthieu-dash', type, id }, extra || {}), location.origin);
    });
  }

  async function pair(label) {
    if (!installed()) throw new Error('Trình duyệt này chưa cài tiện ích nthieu Agent');
    const list = await workers(true);
    const me = mine();
    const d = await j('pair', { label, wid: me && list.some((w) => w.wid === me) ? me : undefined });
    const a = await ask('nth-pair', { token: d.token, wid: d.wid, label: d.label, space: d.space });
    if (!a || !a.ok) throw new Error('Tiện ích không nhận lệnh kết nối — tải lại trang (F5) rồi thử lại');
    await workers(true);
    return d;
  }

  const labelOf = (wid) => { const w = W.list.find((x) => x.wid === wid); return w ? w.label : wid; };

  async function serp(wid, job, onProg, isCancel) {
    let id;
    try { id = (await j('serp', Object.assign({ wid }, job))).id; } catch (e) { return { error: e.message }; }
    let last = '';
    const lab = labelOf(wid);
    for (;;) {
      await sleep(1200);
      if (isCancel && isCancel()) { j('cancel', { ids: [id] }).catch(() => {}); return { error: 'Đã dừng', cancelled: true }; }
      let v;
      try { v = await j('job?id=' + encodeURIComponent(id)); } catch (e) { return { error: e.message }; }
      if (v.st === 'done') return { items: (v.res && v.res.items) || [], pages: (v.res && v.res.pages) || 0, none: !!(v.res && v.res.none) };
      if (v.st === 'err') return { error: v.err || 'Tiện ích báo lỗi' };
      if (v.st === 'cancel') return { error: 'Việc đã bị huỷ', cancelled: true };
      const txt = v.captcha ? '⚠️ Google đòi CAPTCHA — giải trên máy ' + lab
        : v.st === 'q' ? (v.paused ? '⏸ máy ' + lab + ' đang tạm dừng' : !v.online ? '📴 máy ' + lab + ' đang offline, chờ máy bật…' : 'chờ máy ' + lab + ' nhận việc')
        : '🔎 máy ' + lab + ' đang tìm ' + (v.prog || '');
      if (onProg && txt !== last) { last = txt; try { onProg(txt, v); } catch (e) {} }
    }
  }

  async function ncsv(wid, url, onProg, isCancel) {
    let id;
    try { id = (await j('ncsv', { wid, url })).id; } catch (e) { return { error: e.message }; }
    let last = '';
    const lab = labelOf(wid);
    for (;;) {
      await sleep(1500);
      if (isCancel && isCancel()) { j('cancel', { ids: [id] }).catch(() => {}); return { error: 'Đã dừng', cancelled: true }; }
      let v;
      try { v = await j('job?id=' + encodeURIComponent(id)); } catch (e) { return { error: e.message }; }
      if (v.st === 'done') return { res: v.res || {} };
      if (v.st === 'err') return { error: v.err || 'Tiện ích báo lỗi' };
      if (v.st === 'cancel') return { error: 'Việc đã bị huỷ', cancelled: true };
      const txt = v.st === 'q' ? (v.paused ? '⏸ máy ' + lab + ' đang tạm dừng' : !v.online ? '📴 máy ' + lab + ' đang offline, chờ máy bật…' : 'chờ máy ' + lab + ' nhận việc')
        : '📥 máy ' + lab + ': ' + (v.prog || 'đang mở Namecheap');
      if (onProg && txt !== last) { last = txt; try { onProg(txt, v); } catch (e) {} }
    }
  }

  async function fillSel(sel) {
    let list = [];
    try { list = await workers(true); } catch (e) { sel.innerHTML = '<option value="">lỗi tải danh sách máy</option>'; return false; }
    if (!list.length) { sel.innerHTML = '<option value="">chưa có máy nào kết nối</option>'; return false; }
    const me = mine();
    const keep = sel.value;
    const ord = list.slice().sort((a, b) => (b.wid === me) - (a.wid === me) || (b.online - a.online));
    sel.innerHTML = ord.map((w) => '<option value="' + esc(w.wid) + '">' + esc(w.label) + (w.wid === me ? ' (trình duyệt này)' : '') + ' · ' + (w.online ? (w.paused ? 'tạm dừng' : w.busy ? 'đang bận' : 'online') : 'offline') + '</option>').join('');
    const has = (id) => id && list.some((w) => w.wid === id);
    sel.value = has(keep) ? keep : has(me) ? me : (ord.find((w) => w.online) || ord[0]).wid;
    return true;
  }

  const SRC_KEY = 'nth_src';
  const getPref = () => { try { return JSON.parse(localStorage.getItem(SRC_KEY) || '{}'); } catch (e) { return {}; } };
  const setPref = (o) => { try { localStorage.setItem(SRC_KEY, JSON.stringify(o)); } catch (e) {} };

  function srcBox(key, note) {
    const p = getPref();
    const ext = p.mode === 'ext';
    return '<div id="nthSrc_' + key + '" style="border:1px solid var(--gray-border,#34495e);border-radius:8px;padding:10px;margin-top:10px;font-size:13px">'
      + '<div style="font-weight:600;margin-bottom:6px">Nguồn tìm Google</div>'
      + '<label style="display:flex;gap:8px;align-items:center;cursor:pointer;margin:4px 0"><input type="radio" name="nthSrc_' + key + '" value="serper"' + (ext ? '' : ' checked') + '> Serper API <span style="font-size:11px;color:var(--text-muted)">(tốn credit)</span></label>'
      + '<label style="display:flex;gap:8px;align-items:center;cursor:pointer;margin:4px 0"><input type="radio" name="nthSrc_' + key + '" value="ext"' + (ext ? ' checked' : '') + '> 🤖 Tiện ích trên máy <select data-k="wid" style="flex:1;min-width:0;height:28px;font-size:12px;background:var(--t-muted,#2d3748);color:var(--t-fg,#fff);border:1px solid var(--t-border,#4a5568);border-radius:6px"><option value="">đang tải…</option></select></label>'
      + '<div data-k="hint" style="font-size:11px;color:var(--text-muted);margin-top:4px">' + (note || '') + '</div></div>';
  }

  async function fillSrc(key) {
    const box = document.getElementById('nthSrc_' + key);
    if (!box) return;
    const sel = box.querySelector('[data-k="wid"]');
    const hint = box.querySelector('[data-k="hint"]');
    let list = [];
    try { list = await workers(true); } catch (e) { sel.innerHTML = '<option value="">lỗi tải danh sách máy</option>'; return; }
    const me = mine();
    if (!list.length) {
      sel.innerHTML = '<option value="">chưa có máy nào kết nối</option>';
      hint.innerHTML = (hint.innerHTML ? hint.innerHTML + '<br>' : '') + 'Bấm <b>🤖 Tiện ích</b> trên thanh công cụ để kết nối máy.';
      return;
    }
    const ord = list.slice().sort((a, b) => (b.wid === me) - (a.wid === me) || (b.online - a.online));
    sel.innerHTML = ord.map((w) => '<option value="' + esc(w.wid) + '">' + esc(w.label) + (w.wid === me ? ' (trình duyệt này)' : '') + ' · ' + (w.online ? (w.paused ? 'tạm dừng' : w.captcha ? 'chờ CAPTCHA' : 'online') : 'offline') + '</option>').join('');
    const p = getPref();
    const def = (p.wid && list.some((w) => w.wid === p.wid) && p.wid) || (me && list.some((w) => w.wid === me) && me) || (ord.find((w) => w.online) || ord[0]).wid;
    sel.value = me && list.some((w) => w.wid === me && w.online) ? me : def;
    sel.onchange = () => { box.querySelector('input[value="ext"]').checked = true; };
  }

  function readSrc(key) {
    const box = document.getElementById('nthSrc_' + key);
    if (!box) return { mode: 'serper' };
    const mode = (box.querySelector('input[type=radio]:checked') || {}).value || 'serper';
    const wid = box.querySelector('[data-k="wid"]').value;
    const out = mode === 'ext' ? { mode, wid, label: labelOf(wid) } : { mode: 'serper' };
    setPref(mode === 'ext' ? { mode, wid } : { mode: 'serper' });
    return out;
  }

  const ago = (t) => { if (!t) return 'chưa thấy'; const s = Math.round((Date.now() - t) / 1000); return s < 60 ? s + ' giây trước' : s < 3600 ? Math.round(s / 60) + ' phút trước' : new Date(t).toLocaleString('vi-VN'); };

  function panel() {
    const old = document.getElementById('nthPanel');
    if (old) old.remove();
    const m = document.createElement('div');
    m.id = 'nthPanel';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9998;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
    m.innerHTML = '<div style="background:var(--card-bg,#1e2530);color:var(--text,#e6e6e6);border:1px solid var(--gray-border,#34495e);border-radius:10px;width:100%;max-width:860px;max-height:90vh;overflow:auto;box-shadow:0 10px 30px rgba(0,0,0,.5)">'
      + '<div style="padding:14px 18px;border-bottom:1px solid var(--gray-border,#34495e);display:flex;align-items:center;gap:10px"><b style="font-size:15px">🤖 Tiện ích nthieu Agent</b><span style="font-size:12px;color:var(--text-muted)">máy làm việc trên trình duyệt: check index site:, check rank (top 30, desktop), lấy CSV Namecheap Beast Mode về Kho domain</span><button data-x="close" class="btn btn-sm btn-outline" style="margin-left:auto">Đóng</button></div>'
      + '<div style="padding:14px 18px"><div data-k="me" style="margin-bottom:12px"></div><div data-k="list"></div>'
      + '<div style="font-size:11px;color:var(--text-muted);margin-top:10px;line-height:1.6">Mỗi máy làm lần lượt từng việc. Gặp CAPTCHA, tiện ích bật cửa sổ làm việc lên và chờ bạn giải (tối đa 10 phút) rồi tự chạy tiếp. Giãn cách = thời gian chờ ngẫu nhiên giữa 2 lần tải trang Google.</div></div></div>';
    document.body.appendChild(m);
    const q = (k) => m.querySelector('[data-k="' + k + '"]');
    let timer = null;
    const close = () => { clearInterval(timer); m.remove(); };
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-x="close"]')) close(); });

    const meBox = () => {
      const me = mine();
      const box = q('me');
      if (!installed()) {
        box.innerHTML = '<div style="padding:10px;border:1px dashed #f39c12;border-radius:8px;font-size:13px;line-height:1.6">Trình duyệt này <b>chưa cài tiện ích</b>. Cài: mở <code>chrome://extensions</code> → bật <b>Chế độ nhà phát triển</b> → <b>Tải tiện ích đã giải nén</b> → chọn thư mục <code>' + esc(EXT_DIR) + '</code> → tải lại trang này.</div>';
        return;
      }
      const w = W.list.find((x) => x.wid === me);
      if (w) { box.innerHTML = '<div style="padding:10px;border:1px solid #27ae60;border-radius:8px;font-size:13px">✅ Trình duyệt này đã kết nối: <b>' + esc(w.label) + '</b></div>'; return; }
      if (box.dataset.st === 'form') return;
      box.dataset.st = 'form';
      box.innerHTML = '<div style="padding:10px;border:1px dashed #3498db;border-radius:8px;font-size:13px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">Trình duyệt này đã cài tiện ích nhưng <b>chưa kết nối</b>. Tên máy: <input data-k="newlabel" maxlength="60" placeholder="vd: PC nhà, Laptop" style="height:28px;padding:0 8px;background:var(--t-muted,#2d3748);color:var(--t-fg,#fff);border:1px solid var(--t-border,#4a5568);border-radius:6px"><button data-x="pair" class="btn btn-sm" style="background:#27ae60;color:#fff;border:none">Kết nối máy này</button><span data-k="perr" style="color:#e74c3c"></span></div>';
      box.querySelector('[data-x="pair"]').onclick = async () => {
        const b = box.querySelector('[data-x="pair"]');
        b.disabled = true;
        try { await pair(box.querySelector('[data-k="newlabel"]').value.trim()); delete box.dataset.st; if (typeof toast === 'function') toast('✓ Đã kết nối trình duyệt này với Dashboard', '#27ae60'); await paint(); }
        catch (e) { box.querySelector('[data-k="perr"]').textContent = e.message; b.disabled = false; }
      };
    };

    const row = (w) => {
      const me = w.wid === mine();
      const st = !w.online ? '<span style="color:#7f8c8d">● offline · ' + esc(ago(w.last)) + '</span>'
        : w.captcha ? '<span style="color:#e74c3c;font-weight:600">⚠️ chờ giải CAPTCHA</span>'
        : w.paused ? '<span style="color:#f39c12">⏸ tạm dừng</span>'
        : w.busy ? '<span style="color:#3498db">🔎 ' + esc(w.busy.q) + (w.busy.prog ? ' · ' + esc(w.busy.prog) : '') + '</span>'
        : '<span style="color:#2ecc71">● online · rảnh</span>';
      const inp = 'height:26px;background:var(--t-muted,#2d3748);color:var(--t-fg,#fff);border:1px solid var(--t-border,#4a5568);border-radius:6px;padding:0 6px;font-size:12px';
      return '<tr data-wid="' + esc(w.wid) + '" style="border-bottom:1px solid var(--gray-border,#34495e)">'
        + '<td style="padding:8px"><input data-k="label" value="' + esc(w.label) + '" maxlength="60" style="' + inp + ';width:150px">' + (me ? '<div style="font-size:10px;color:#2ecc71;margin-top:2px">trình duyệt này</div>' : '') + '</td>'
        + '<td style="padding:8px;font-size:12px">' + st + (w.queue ? '<div style="font-size:11px;color:var(--text-muted)">' + w.queue + ' việc đang chờ</div>' : '') + (w.ver ? '<div style="font-size:10px;color:var(--text-muted)">v' + esc(w.ver) + '</div>' : '') + '</td>'
        + '<td style="padding:8px;font-size:12px;white-space:nowrap"><input data-k="dmin" type="number" min="2" max="300" value="' + w.cfg.dmin + '" style="' + inp + ';width:52px"> – <input data-k="dmax" type="number" min="2" max="600" value="' + w.cfg.dmax + '" style="' + inp + ';width:52px"> giây</td>'
        + '<td style="padding:8px;white-space:nowrap"><button data-x="pause" class="btn btn-sm btn-outline">' + (w.paused ? '▶ Chạy tiếp' : '⏸ Tạm dừng') + '</button> <button data-x="revoke" class="btn btn-sm btn-outline" style="color:#e74c3c">Gỡ</button></td></tr>';
    };

    const paint = async () => {
      let list;
      try { list = await workers(true); } catch (e) { q('list').innerHTML = '<div style="color:#e74c3c">' + esc(e.message) + '</div>'; return; }
      meBox();
      const L = q('list');
      if (L.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
      L.innerHTML = list.length
        ? '<table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr style="text-align:left;color:var(--text-muted);font-size:12px"><th style="padding:6px 8px">Máy</th><th style="padding:6px 8px">Trạng thái</th><th style="padding:6px 8px">Giãn cách</th><th></th></tr></thead><tbody>' + list.map(row).join('') + '</tbody></table>'
        : '<div style="color:var(--text-muted);font-size:13px">Chưa có máy nào kết nối.</div>';
      L.querySelectorAll('tr[data-wid]').forEach((tr) => {
        const wid = tr.dataset.wid;
        const w = list.find((x) => x.wid === wid);
        const up = async (b) => { try { await j('worker', Object.assign({ wid }, b)); } catch (e) { if (typeof toast === 'function') toast('⚠️ ' + e.message, '#e74c3c'); } await paint(); };
        tr.querySelector('[data-k="label"]').onchange = (e) => up({ label: e.target.value });
        const cf = () => up({ cfg: { dmin: tr.querySelector('[data-k="dmin"]').value, dmax: tr.querySelector('[data-k="dmax"]').value } });
        tr.querySelector('[data-k="dmin"]').onchange = cf;
        tr.querySelector('[data-k="dmax"]').onchange = cf;
        tr.querySelector('[data-x="pause"]').onclick = () => up({ paused: !w.paused });
        tr.querySelector('[data-x="revoke"]').onclick = async () => {
          if (!confirm('Gỡ máy "' + w.label + '" khỏi Dashboard?\n\nViệc đang chờ của máy này bị huỷ. Muốn dùng lại phải bấm Kết nối máy này trên chính máy đó.')) return;
          try { await j('revoke', { wid }); if (wid === mine()) await ask('nth-unpair', { wid }); } catch (e) { if (typeof toast === 'function') toast('⚠️ ' + e.message, '#e74c3c'); }
          await paint();
        };
      });
    };
    paint();
    timer = setInterval(() => { if (!document.body.contains(m)) { clearInterval(timer); return; } paint(); }, 3000);
  }

  window.NTH = { panel, serp, ncsv, fillSel, workers, pair, srcBox, fillSrc, readSrc, mine, installed };
})();
