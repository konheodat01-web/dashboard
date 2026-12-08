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
    return '<div id="nthSrc_' + key + '" style="border:1px solid var(--t-border,#30363d);border-radius:8px;padding:10px;margin-top:10px;font-size:13px">'
      + '<div style="font-weight:600;margin-bottom:6px">Nguồn tìm Google</div>'
      + '<label style="display:flex;gap:8px;align-items:center;cursor:pointer;margin:4px 0"><input type="radio" name="nthSrc_' + key + '" value="serper"' + (ext ? '' : ' checked') + '> Serper API <span style="font-size:11px;color:var(--t-fg-muted,#8b949e)">(tốn credit)</span></label>'
      + '<label style="display:flex;gap:8px;align-items:center;cursor:pointer;margin:4px 0"><input type="radio" name="nthSrc_' + key + '" value="ext"' + (ext ? ' checked' : '') + '> 🤖 Tiện ích trên máy <select data-k="wid" style="flex:1;min-width:0;height:28px;font-size:12px;background:var(--t-muted,#21262d);color:var(--t-fg,#c9d1d9);border:1px solid var(--t-border,#30363d);border-radius:6px"><option value="">đang tải…</option></select></label>'
      + '<div data-k="hint" style="font-size:11px;color:var(--t-fg-muted,#8b949e);margin-top:4px">' + (note || '') + '</div></div>';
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

  const CNQ = { img_gemini: 'Làm ảnh (Gemini)', write: 'Viết bài (Gemini app)', research: 'Tra cứu AI Mode', img_gg: 'Làm ảnh (GG Search AI)', psi: 'Đo tốc độ (PageSpeed)' };
  const CNP = { gemini: '🌐 Gemini', gg: '🔎 GG Search', psi: '📊 PageSpeed' };
  const CNSW = { img_gemini: [['ggai', '⇄ GG Search']], img_gg: [['gemini', '⇄ Gemini']], write: [['openrouter', '→ OpenRouter']], research: [['sonar', '→ Sonar'], ['serper', '→ Serper']], psi: [['api', '→ PageSpeed API'], ['skip', '→ Bỏ qua đo']] };
  const ENG = { ggai: 'GG Search AI', gemini: 'Gemini' };
  const cnOpen = new Set();
  const hm = (t) => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  const btnS = 'padding:2px 9px;font-size:12px;margin:2px 4px 2px 0';
  const selS = 'height:26px;background:var(--t-muted,#21262d);color:var(--t-fg,#c9d1d9);border:1px solid var(--t-border,#30363d);border-radius:6px;padding:0 6px;font-size:12px';

  function cnRow(w) {
    const on = w.cfg.cn !== false;
    const head = '<button data-x="cnon" class="btn btn-sm btn-outline" style="' + btnS + '">' + (on ? '⏹ Tắt Chạy nền' : '▶ Bật Chạy nền') + '</button>'
      + '<select data-k="img" style="' + selS + '" title="Vẽ ảnh bằng">' + Object.keys(ENG).map((k) => '<option value="' + k + '"' + (w.cfg.img === k ? ' selected' : '') + '>🎨 ' + ENG[k] + '</option>').join('') + '</select>';
    let body = '';
    const c = w.cn;
    if (!on) body = '<span style="color:#7f8c8d">⏹ đang tắt — máy không nhận việc của SEO Writer / SEO Audit</span>';
    else if (!w.online) body = '<span style="color:#7f8c8d">📴 máy offline</span>';
    else if (!c) body = '<span style="color:#f39c12">⚪ Chạy nền chưa chạy trên máy này</span> <button data-x="cnwin" class="btn btn-sm btn-outline" style="' + btnS + '">▶ Khởi động Chạy nền</button>';
    else {
      const col = c.state.cls === 'err' ? '#e74c3c' : c.state.cls === 'busy' ? '#f39c12' : '#2ecc71';
      body = '<span style="color:' + col + '">● ' + esc(c.state.text) + '</span>' + (c.paused ? ' <span style="color:#f39c12">⏸ tạm dừng nhận việc</span>' : '')
        + (c.owner ? '<div style="font-size:12px">▶ ' + esc(CNQ[c.owner] || c.owner) + ': ' + esc(c.ownerTask) + ' <span style="color:var(--t-fg-muted,#8b949e)">(' + esc(ago(c.ownerSince)) + ')</span></div>' : '')
        + (c.imgGroup ? '<div style="font-size:12px">🖼️ Bài "' + esc(c.imgGroup.label) + '": ' + c.imgGroup.done + '/' + c.imgGroup.total + ' ảnh · ' + esc(ENG[c.imgGroup.engine] || '') + '</div>' : '')
        + (c.wait && c.wait.length ? '<div style="font-size:11px;color:var(--t-fg-muted,#8b949e)">Chờ lượt mở tab: ' + c.wait.map((q) => esc(CNQ[q] || q)).join(' · ') + '</div>' : '');
      Object.entries(c.plat || {}).forEach(([p, st]) => {
        const sw = (CNSW[st.q] || []).map(([to, lb]) => '<button data-x="cnsw" data-q="' + esc(st.q) + '" data-to="' + to + '" class="btn btn-sm btn-outline" style="' + btnS + '">' + lb + '</button>').join('');
        body += '<div style="margin-top:4px;padding:6px 8px;border:1px solid #e74c3c;border-radius:6px;font-size:12px">⛔ ' + esc(CNP[p] || p) + ' dừng — ' + esc(st.reason) + '<div style="color:var(--t-fg-muted,#8b949e)">' + esc(st.task || '') + ' · ' + esc(ago(st.since)) + '</div>'
          + (st.kind === 'fail' ? '<button data-x="cnresume" data-plat="' + esc(p) + '" class="btn btn-sm" style="' + btnS + ';background:#27ae60;color:#fff;border:none">▶ Chạy tiếp</button>' + sw : st.kind === 'captcha' ? '<div>Giải CAPTCHA ở tab Google trong nhóm "nthieu Chạy nền" trên máy này — xong tự chạy tiếp.</div>' : '') + '</div>';
      });
      Object.entries(c.qstop || {}).forEach(([q, st]) => {
        body += '<div style="margin-top:4px;padding:6px 8px;border:1px solid #f39c12;border-radius:6px;font-size:12px">⏸ ' + esc(CNQ[q] || q) + ': ' + esc(st.reason) + (st.until ? ' (tới ' + hm(st.until) + ')' : '')
          + (st.kind === 'quota' ? ' <button data-x="cnquota" class="btn btn-sm btn-outline" style="' + btnS + '">🔍 Kiểm tra lượt vẽ</button>' : '')
          + (q === 'research' && st.kind === 'limit' ? ' <button data-x="cnrs" class="btn btn-sm btn-outline" style="' + btnS + '">🔍 Thử lại ngay</button>' : '')
          + (CNSW[q] || []).map(([to, lb]) => '<button data-x="cnsw" data-q="' + esc(q) + '" data-to="' + to + '" class="btn btn-sm btn-outline" style="' + btnS + '">' + lb + '</button>').join('') + '</div>';
      });
      if (c.alert) body += '<div style="margin-top:4px;padding:6px 8px;border:1px solid #f39c12;border-radius:6px;font-size:12px"><b style="color:#f39c12">⚠️ ' + esc(c.alert.title) + '</b><div>' + esc(c.alert.msg) + '</div><div style="color:var(--t-fg-muted,#8b949e)">' + esc(c.alert.info) + '</div>' + (c.alert.check ? '<div>' + esc(c.alert.check) + '</div>' : '')
        + (c.alert.kind === 'quota' ? '<button data-x="cnquota" class="btn btn-sm btn-outline" style="' + btnS + '">🔍 Kiểm tra lượt vẽ</button>' : '')
        + (c.alert.kind === 'rscaptcha' ? (c.rs === 'limit' ? '<button data-x="cnrs" class="btn btn-sm btn-outline" style="' + btnS + '">🔍 Thử lại ngay</button>' : '') + '<button data-x="cnsw" data-q="research" data-to="sonar" class="btn btn-sm btn-outline" style="' + btnS + '">→ Sonar</button><button data-x="cnsw" data-q="research" data-to="serper" class="btn btn-sm btn-outline" style="' + btnS + '">→ Serper</button>' : '') + '</div>';
      const open = cnOpen.has(w.wid);
      body += '<div style="margin-top:4px"><button data-x="cnpause" class="btn btn-sm btn-outline" style="' + btnS + '">' + (c.paused ? '▶ Nhận việc tiếp' : '⏸ Tạm dừng nhận việc') + '</button><button data-x="cnlog" class="btn btn-sm btn-outline" style="' + btnS + '">' + (open ? '▾ Ẩn nhật ký' : '▸ Nhật ký') + '</button></div>'
        + (open ? '<div style="font:11px/1.5 ui-monospace,Consolas,monospace;max-height:180px;overflow:auto;white-space:pre-wrap;background:rgba(0,0,0,.2);padding:6px;border-radius:6px">' + (c.logs || []).map((l) => '<div style="color:' + (l.c === 'err' ? '#e74c3c' : l.c === 'warn' ? '#f39c12' : l.c === 'ok' ? '#2ecc71' : 'inherit') + '">' + esc(l.t) + '</div>').join('') + '</div>' : '');
    }
    return '<tr data-cn="' + esc(w.wid) + '" style="border-bottom:1px solid var(--t-border,#30363d)"><td style="padding:4px 8px 10px;font-size:12px;vertical-align:top;white-space:nowrap">🧩 Chạy nền<div style="margin-top:4px">' + head + '</div></td><td colspan="3" style="padding:4px 8px 10px;font-size:12px">' + body + '</td></tr>';
  }

  const TS = { sel: new Set(), data: null, busy: false };
  const RS_ST = { limit: '⚠️ GG AI hết lượt', serper: 'chuyển Serper', sonar: 'chuyển Sonar', refused: 'Google từ chối', captcha: '⚠️ chờ CAPTCHA', queued: 'đang xếp hàng', running: 'đang tra cứu', ready: 'đã có kết quả', consumed: 'tool đã nhận', done: 'xong', failed: 'lỗi', paused: 'tạm hoãn', skipped: 'bỏ qua' };
  const WR_ST = { pending: 'đang chờ', error: 'lỗi', paused: 'tạm hoãn' };
  const IM_ST = { running: 'đang vẽ', waiting: 'chờ tới lượt', retry: 'hẹn thử lại', failed: 'lỗi', paused: 'tạm hoãn' };

  function pinTag(x) {
    if (!x.pin) return '<span style="font-size:11px;color:var(--t-fg-muted,#8b949e)">tự động</span>';
    const nt = String(x.pin).startsWith('nt-');
    return '<span style="font-size:11px;padding:0 6px;border-radius:9px;background:' + (nt ? '#173a26;color:#81c995' : '#3a2f12;color:#fdd663') + '" title="' + (nt ? 'Máy nthieu Agent' : 'Hồ sơ GAMC') + (x.pin_alive ? '' : ' — đang không Chạy nền / hết lượt') + '">📌 ' + (nt ? '🤖 ' : '🧩 ') + esc(x.pin_name || x.pin) + (x.pin_alive ? '' : ' ⏳') + '</span>';
  }

  function taskTable(kind, list, cols) {
    if (!list.length) return '';
    const k = (x) => kind + '|' + (kind === 'write' ? x.id : kind === 'image' ? x.aid : x.key);
    const can = (x) => kind !== 'research' || !['done', 'consumed', 'ready', 'skipped'].includes(x.status);
    return '<table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:10px"><thead><tr style="text-align:left;color:var(--t-fg-muted,#8b949e)"><th style="padding:4px 6px;width:24px"><input type="checkbox" data-all="' + kind + '"></th>' + cols.map((c) => '<th style="padding:4px 6px">' + c[0] + '</th>').join('') + '</tr></thead><tbody>'
      + list.map((x) => '<tr style="border-top:1px solid var(--t-border,#30363d)"><td style="padding:4px 6px">' + (can(x) ? '<input type="checkbox" data-t="' + esc(k(x)) + '"' + (TS.sel.has(k(x)) ? ' checked' : '') + '>' : '') + '</td>' + cols.map((c) => '<td style="padding:4px 6px;vertical-align:top">' + c[1](x) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  }

  function drawTasks(box) {
    const d = TS.data;
    if (!d) return;
    const live = new Set([...(d.write || []).map((x) => 'write|' + x.id), ...(d.image || []).map((x) => 'image|' + x.aid), ...(d.research || []).map((x) => 'research|' + x.key)]);
    [...TS.sel].forEach((k) => { if (!live.has(k)) TS.sel.delete(k); });
    const err = (x) => '<span style="color:#e74c3c" title="' + esc(x.error || '') + '">' + esc(String(x.error || '').slice(0, 120)) + '</span>';
    const rs = taskTable('research', d.research || [], [['Trạng thái', (x) => esc(RS_ST[x.status] || x.status) + (x.status === 'queued' && x.rounds ? ' · vòng ' + (x.rounds + 1) : '')], ['Site', (x) => esc(x.domain)], ['Từ khóa', (x) => esc(x.keyword)], ['Chạy trên', pinTag], ['Lỗi', err]]);
    const wr = taskTable('write', d.write || [], [['Trạng thái', (x) => esc(WR_ST[x.status] || x.status)], ['Site', (x) => esc(x.domain)], ['Từ khóa', (x) => esc(x.keyword)], ['Chạy trên', pinTag], ['Lỗi', err]]);
    const im = taskTable('image', d.image || [], [['Trạng thái', (x) => esc(IM_ST[x.state] || x.state) + (x.retry_at ? ' ' + hm(x.retry_at * 1000) : '')], ['Site', (x) => esc(x.domain)], ['Bài', (x) => esc(x.keyword)], ['Chạy trên', pinTag], ['Lỗi', err]]);
    const n = TS.sel.size;
    const opts = W.list.map((w) => '<option value="' + esc(w.wid) + '">' + esc(w.label) + (w.wid === mine() ? ' (trình duyệt này)' : '') + (w.online && w.cn ? '' : w.online ? ' · chưa mở Chạy nền' : ' · offline') + '</option>').join('');
    const keepSel = box.querySelector('[data-k="claimto"]');
    const keepV = keepSel ? keepSel.value : '';
    box.innerHTML = '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px"><b>📋 Việc Chạy nền của SEO Writer</b><span style="font-size:12px;color:var(--t-fg-muted,#8b949e)">tra cứu ' + (d.research || []).filter((x) => x.status === 'queued').length + ' chờ · viết ' + (d.write || []).filter((x) => x.status === 'pending').length + ' chờ · ảnh ' + (d.image || []).filter((x) => !['failed', 'paused'].includes(x.state)).length + ' chờ · cập nhật ' + new Date().toLocaleTimeString('vi-VN') + '</span><button data-x="treload" class="btn btn-sm btn-outline" style="' + btnS + '">⟳ Tải lại</button></div>'
      + (n ? '<div style="position:sticky;top:0;z-index:2;display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:6px 8px;border:1px solid #27ae60;border-radius:6px;background:var(--t-subtle,#161b22);margin-bottom:8px;font-size:12px">Đã chọn <b>' + n + '</b> việc: <select data-k="claimto" style="' + selS + '">' + opts + '</select><button data-b="claim" class="btn btn-sm" style="' + btnS + ';background:#27ae60;color:#fff;border:none">📥 Nhận về máy này</button><button data-b="retry" class="btn btn-sm btn-outline" style="' + btnS + '">↻ Chạy lại</button><button data-b="pause" class="btn btn-sm btn-outline" style="' + btnS + '">⏸ Tạm hoãn</button><button data-b="gemini" class="btn btn-sm btn-outline" style="' + btnS + '">✨ Viết bằng Gemini</button><button data-b="sonar" class="btn btn-sm btn-outline" style="' + btnS + '">↪️ Sonar</button><button data-b="serper" class="btn btn-sm btn-outline" style="' + btnS + '">↪️ Serper</button><button data-b="dismiss" class="btn btn-sm btn-outline" style="' + btnS + ';color:#e74c3c">✕ Bỏ</button><button data-b="none" class="btn btn-sm btn-outline" style="' + btnS + '">Bỏ chọn</button></div>' : '')
      + (rs ? '<div style="font-size:12px;color:var(--t-fg-muted,#8b949e);margin:4px 0">🔎 Tra cứu GG AI Mode</div>' + rs : '')
      + (wr ? '<div style="font-size:12px;color:var(--t-fg-muted,#8b949e);margin:4px 0">✍️ Viết bài</div>' + wr : '')
      + (im ? '<div style="font-size:12px;color:var(--t-fg-muted,#8b949e);margin:4px 0">🖼️ Làm ảnh</div>' + im : '')
      + (rs || wr || im ? '' : '<div style="font-size:12px;color:var(--t-fg-muted,#8b949e)">Không có việc nào đang chờ hay lỗi.</div>')
      + '<div style="font-size:11px;color:var(--t-fg-muted,#8b949e);margin-top:4px">Việc treo / lỗi ở một hồ sơ: tick rồi chọn máy → 📥 Nhận về máy này, việc làm lại từ đầu ở máy đó. Nhận về hồ sơ GAMC thì làm trong tab Chạy nền của GAMC.</div>';
    const cs = box.querySelector('[data-k="claimto"]');
    if (cs) cs.value = W.list.some((w) => w.wid === keepV) ? keepV : (W.list.find((w) => w.wid === mine()) || W.list.find((w) => w.online && w.cn) || W.list[0] || {}).wid || '';
  }

  async function loadTasks(box, force) {
    if (TS.busy || (!force && TS.sel.size)) return;
    TS.busy = true;
    try { TS.data = await j('sw/tasks'); drawTasks(box); }
    catch (e) { box.innerHTML = '<b>📋 Việc Chạy nền của SEO Writer</b><div style="color:#e74c3c;font-size:12px">Không tải được: ' + esc(e.message) + '</div>'; }
    TS.busy = false;
  }

  function tasksWire(box) {
    box.addEventListener('change', (e) => {
      const c = e.target;
      if (c.dataset.t) { if (c.checked) TS.sel.add(c.dataset.t); else TS.sel.delete(c.dataset.t); drawTasks(box); }
      if (c.dataset.all) { c.closest('table').querySelectorAll('input[data-t]').forEach((x) => { if (c.checked) TS.sel.add(x.dataset.t); else TS.sel.delete(x.dataset.t); }); drawTasks(box); }
    });
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.x === 'treload') return loadTasks(box, true);
      const a = b.dataset.b;
      if (!a) return;
      if (a === 'none') { TS.sel.clear(); drawTasks(box); return; }
      const items = [...TS.sel].map((k) => { const i = k.indexOf('|'); return { kind: k.slice(0, i), id: k.slice(i + 1) }; });
      const wid = (box.querySelector('[data-k="claimto"]') || {}).value || '';
      const nm = { claim: 'nhận về máy "' + labelOf(wid) + '"', retry: 'chạy lại', pause: 'tạm hoãn', dismiss: 'bỏ', sonar: 'chuyển Sonar', serper: 'chuyển Serper', gemini: 'viết bằng Gemini' }[a];
      if (a === 'claim' && !confirm('Nhận ' + items.length + ' việc đã chọn về máy "' + labelOf(wid) + '"?\nTừ giờ các việc này chạy ở máy đó; việc hồ sơ khác đang làm dở sẽ làm lại từ đầu.')) return;
      if (a === 'dismiss' && !confirm('Bỏ ' + items.length + ' việc đã chọn?\nBài viết lỗi sẽ không viết lại; bài ảnh sẽ thôi tự làm ảnh.')) return;
      b.disabled = true;
      try { const r = await j('sw/bulk', { action: a, items, wid }); if (typeof toast === 'function') toast('✓ Đã ' + nm + ' ' + (r.n != null ? r.n : items.length) + '/' + items.length + ' việc', '#27ae60'); TS.sel.clear(); }
      catch (err) { if (typeof toast === 'function') toast('⚠️ Không ' + nm + ' được: ' + err.message, '#e74c3c'); }
      loadTasks(box, true);
    });
  }

  const ago = (t) => { if (!t) return 'chưa thấy'; const s = Math.round((Date.now() - t) / 1000); return s < 60 ? s + ' giây trước' : s < 3600 ? Math.round(s / 60) + ' phút trước' : new Date(t).toLocaleString('vi-VN'); };

  function panel() {
    const old = document.getElementById('nthPanel');
    if (old) old.remove();
    const m = document.createElement('div');
    m.id = 'nthPanel';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9998;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
    m.innerHTML = '<div style="background:var(--t-subtle,#161b22);color:var(--t-fg,#c9d1d9);border:1px solid var(--t-border,#30363d);border-radius:10px;width:100%;max-width:1100px;max-height:90vh;overflow:auto;box-shadow:0 10px 30px rgba(0,0,0,.5)">'
      + '<div style="padding:14px 18px;border-bottom:1px solid var(--t-border,#30363d);display:flex;align-items:center;gap:10px"><b style="font-size:15px">🤖 Tiện ích nthieu Agent</b><span style="font-size:12px;color:var(--t-fg-muted,#8b949e)">máy làm việc trên trình duyệt: check index site:, check rank (top 30, desktop), lấy CSV Namecheap Beast Mode về Kho domain, Chạy nền cho SEO Writer</span><button data-x="close" class="btn btn-sm btn-outline" style="margin-left:auto">Đóng</button></div>'
      + '<div style="padding:14px 18px"><div data-k="me" style="margin-bottom:12px"></div><div data-k="list"></div>'
      + '<div style="font-size:11px;color:var(--t-fg-muted,#8b949e);margin-top:10px;line-height:1.6">Mỗi máy làm lần lượt từng việc. Gặp CAPTCHA, tiện ích bật cửa sổ làm việc lên và chờ bạn giải (tối đa 10 phút) rồi tự chạy tiếp. Giãn cách = thời gian chờ ngẫu nhiên giữa 2 lần tải trang Google. 🧩 Chạy nền = nhận việc của SEO Writer (tra cứu GG AI Mode, viết Gemini app, vẽ ảnh) và đo PageSpeed của SEO Audit trên máy đó: chạy ẩn trong tiện ích (xem trạng thái + nhật ký ở biểu tượng nthieu Agent → tab 🎨 Chạy nền), tab việc mở trong nhóm tab xanh "nthieu Chạy nền" của cửa sổ Chrome đang dùng và tự dọn khi xong.</div>'
      + '<div data-k="tasks" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--t-border,#30363d)"><b>📋 Việc Chạy nền của SEO Writer</b><div style="font-size:12px;color:var(--t-fg-muted,#8b949e)">Đang tải…</div></div></div></div>';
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
      box.innerHTML = '<div style="padding:10px;border:1px dashed #3498db;border-radius:8px;font-size:13px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">Trình duyệt này đã cài tiện ích nhưng <b>chưa kết nối</b>. Tên máy: <input data-k="newlabel" maxlength="60" placeholder="vd: PC nhà, Laptop" style="height:28px;padding:0 8px;background:var(--t-muted,#21262d);color:var(--t-fg,#c9d1d9);border:1px solid var(--t-border,#30363d);border-radius:6px"><button data-x="pair" class="btn btn-sm" style="background:#27ae60;color:#fff;border:none">Kết nối máy này</button><span data-k="perr" style="color:#e74c3c"></span></div>';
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
      const inp = 'height:26px;background:var(--t-muted,#21262d);color:var(--t-fg,#c9d1d9);border:1px solid var(--t-border,#30363d);border-radius:6px;padding:0 6px;font-size:12px';
      return '<tr data-wid="' + esc(w.wid) + '" style="border-bottom:1px solid var(--t-border,#30363d)">'
        + '<td style="padding:8px"><input data-k="label" value="' + esc(w.label) + '" maxlength="60" style="' + inp + ';width:150px">' + (me ? '<div style="font-size:10px;color:#2ecc71;margin-top:2px">trình duyệt này</div>' : '') + '</td>'
        + '<td style="padding:8px;font-size:12px">' + st + (w.queue ? '<div style="font-size:11px;color:var(--t-fg-muted,#8b949e)">' + w.queue + ' việc đang chờ</div>' : '') + (w.ver ? '<div style="font-size:10px;color:var(--t-fg-muted,#8b949e)">v' + esc(w.ver) + '</div>' : '') + '</td>'
        + '<td style="padding:8px;font-size:12px;white-space:nowrap"><input data-k="dmin" type="number" min="2" max="300" value="' + w.cfg.dmin + '" style="' + inp + ';width:52px"> – <input data-k="dmax" type="number" min="2" max="600" value="' + w.cfg.dmax + '" style="' + inp + ';width:52px"> giây</td>'
        + '<td style="padding:8px;white-space:nowrap"><button data-x="pause" class="btn btn-sm btn-outline">' + (w.paused ? '▶ Chạy tiếp' : '⏸ Tạm dừng') + '</button> <button data-x="revoke" class="btn btn-sm btn-outline" style="color:#e74c3c">Gỡ</button></td></tr>';
    };

    const paint = async () => {
      let list;
      try { list = await workers(true); } catch (e) { q('list').innerHTML = '<div style="color:#e74c3c">' + esc(e.message) + '</div>'; return; }
      meBox();
      const L = q('list');
      if (L.contains(document.activeElement) && ['INPUT', 'SELECT'].includes(document.activeElement.tagName)) return;
      L.innerHTML = list.length
        ? '<table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr style="text-align:left;color:var(--t-fg-muted,#8b949e);font-size:12px"><th style="padding:6px 8px">Máy</th><th style="padding:6px 8px">Trạng thái</th><th style="padding:6px 8px">Giãn cách</th><th></th></tr></thead><tbody>' + list.map((w) => row(w) + cnRow(w)).join('') + '</tbody></table>'
        : '<div style="color:var(--t-fg-muted,#8b949e);font-size:13px">Chưa có máy nào kết nối.</div>';
      L.querySelectorAll('tr[data-wid]').forEach((tr) => {
        const wid = tr.dataset.wid;
        const w = list.find((x) => x.wid === wid);
        const up = async (b) => { try { await j('worker', Object.assign({ wid }, b)); } catch (e) { if (typeof toast === 'function') toast('⚠️ ' + e.message, '#e74c3c'); } await paint(); };
        tr.querySelector('[data-k="label"]').onchange = (e) => up({ label: e.target.value });
        const cf = () => up({ cfg: { dmin: tr.querySelector('[data-k="dmin"]').value, dmax: tr.querySelector('[data-k="dmax"]').value } });
        tr.querySelector('[data-k="dmin"]').onchange = cf;
        tr.querySelector('[data-k="dmax"]').onchange = cf;
        tr.querySelector('[data-x="pause"]').onclick = () => up({ paused: !w.paused });
        const cr = L.querySelector('tr[data-cn="' + CSS.escape(wid) + '"]');
        const cmd = async (c) => { try { await j('cmd', { wid, cmd: c }); if (typeof toast === 'function') toast('✓ Đã gửi lệnh tới máy ' + w.label, '#27ae60'); } catch (e) { if (typeof toast === 'function') toast('⚠️ ' + e.message, '#e74c3c'); } setTimeout(paint, 1500); };
        if (cr) {
          cr.querySelector('[data-x="cnon"]').onclick = () => up({ cfg: { cn: w.cfg.cn === false } });
          cr.querySelector('[data-k="img"]').onchange = (e) => { e.target.blur(); up({ cfg: { img: e.target.value } }); };
          cr.querySelectorAll('[data-x="cnresume"]').forEach((b) => (b.onclick = () => cmd({ t: 'resume', plat: b.dataset.plat })));
          cr.querySelectorAll('[data-x="cnquota"]').forEach((b) => (b.onclick = () => cmd({ t: 'quota' })));
          cr.querySelectorAll('[data-x="cnrs"]').forEach((b) => (b.onclick = () => cmd({ t: 'rsnow' })));
          cr.querySelectorAll('[data-x="cnwin"]').forEach((b) => (b.onclick = () => cmd({ t: 'open' })));
          cr.querySelectorAll('[data-x="cnsw"]').forEach((b) => (b.onclick = () => { if (confirm('Chuyển các việc ĐANG CHỜ của hàng "' + (CNQ[b.dataset.q] || b.dataset.q) + '" sang ' + b.textContent.replace(/^[→⇄]\s*/, '') + '?')) cmd({ t: 'switch', q: b.dataset.q, to: b.dataset.to }); }));
          cr.querySelectorAll('[data-x="cnpause"]').forEach((b) => (b.onclick = () => cmd({ t: 'pause', on: !(w.cn && w.cn.paused) })));
          cr.querySelectorAll('[data-x="cnlog"]').forEach((b) => (b.onclick = () => { if (cnOpen.has(wid)) cnOpen.delete(wid); else cnOpen.add(wid); paint(); }));
        }
        tr.querySelector('[data-x="revoke"]').onclick = async () => {
          if (!confirm('Gỡ máy "' + w.label + '" khỏi Dashboard?\n\nViệc đang chờ của máy này bị huỷ. Muốn dùng lại phải bấm Kết nối máy này trên chính máy đó.')) return;
          try { await j('revoke', { wid }); if (wid === mine()) await ask('nth-unpair', { wid }); } catch (e) { if (typeof toast === 'function') toast('⚠️ ' + e.message, '#e74c3c'); }
          await paint();
        };
      });
    };
    const tb = q('tasks');
    tasksWire(tb);
    paint().then(() => loadTasks(tb, true));
    let tick = 0;
    timer = setInterval(() => { if (!document.body.contains(m)) { clearInterval(timer); return; } paint(); if (++tick % 7 === 0) loadTasks(tb); }, 3000);
  }

  window.NTH = { panel, serp, ncsv, fillSel, workers, pair, srcBox, fillSrc, readSrc, mine, installed };
})();
