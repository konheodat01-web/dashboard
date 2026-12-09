(function () {
  const API = '/api/ga4/';
  const RI = { 1: 0, 7: 1, 28: 2, 90: 3 };
  const G = { st: null, reps: {}, rt: {}, D: 7, F: 'all', Q: '', sort: { k: 'u', dir: -1 }, sel: null, poll: null, rtT: null, built: false, mw: null, mp: null };
  try { const s = JSON.parse(localStorage.getItem('g4_ui') || '{}'); if (RI[s.D] !== undefined) G.D = s.D; } catch (e) {}
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const hn = u => String(u || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[/?#\s]/)[0].replace(/:\d+$/, '');
  const nf = new Intl.NumberFormat('vi-VN');
  const fmt = v => v == null || !isFinite(v) ? '—' : nf.format(Math.round(v));
  const pct = v => v == null || !isFinite(v) ? '—' : (v * 100).toFixed(1).replace('.', ',') + '%';
  const tsHm = ts => { const x = new Date(Number(ts) + 7 * 3600e3).toISOString(); return x.slice(11, 16) + ' ' + x.slice(8, 10) + '/' + x.slice(5, 7); };
  const $ = id => document.getElementById(id);
  const ROLE = { old: ['Gốc cũ', 'o'], root: ['Gốc', 'g'], rootrun: ['Gốc · đang chạy', 'r'], '301': ['301', 'x'], run: ['Đang chạy', 'r'], dest: ['Đích lệnh 301', 'd'] };

  async function api(p, body) {
    try {
      const r = await fetch(API + p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
      const j = await r.json().catch(() => ({}));
      if (!r.ok && !j.error) j.error = 'Lỗi máy chủ ' + r.status;
      return j;
    } catch (e) { return { error: 'Không gọi được máy chủ' }; }
  }

  function webs() {
    if (typeof siteTracking === 'undefined' || typeof websites === 'undefined') return [];
    const seen = new Set();
    return (siteTracking || []).map(s => s && websites.find(w => w.id === s.wsId)).filter(w => w && !w.mergeInto && !seen.has(w.id) && seen.add(w.id));
  }
  const cur301 = w => (typeof wstLatest301 === 'function' && wstLatest301(w)) || null;

  function chain(w) {
    const out = [], seen = new Set();
    const add = (u, role, x) => { const h = hn(u); if (!h || seen.has(h)) return; seen.add(h); out.push({ h, role, w: x || null }); };
    (Array.isArray(w.prevRoots) ? w.prevRoots : []).forEach(u => add(u, 'old'));
    add(w.url, 'root', w);
    const vis = new Set([w.id]);
    const kids = x => websites.filter(k => k.is301 && k.sourceUrl && k.id !== x.id && (hn(k.sourceUrl) === hn(x.url) || (!x.is301 && x.brand && k.sourceUrl === x.brand)));
    const walk = x => kids(x).forEach(k => { if (vis.has(k.id)) return; vis.add(k.id); add(k.url, '301', k); walk(k); });
    walk(w);
    const t = typeof getWstSite === 'function' ? getWstSite(w.id) : null;
    ((t && t.redirectCommands) || []).forEach(c => { if (c && c.status === 'Đang 301') add(c.destUrl, 'dest'); });
    const ch = hn((cur301(w) || w).url);
    out.forEach(o => { if (o.h === ch) o.role = o.role === 'root' ? 'rootrun' : 'run'; });
    return { list: out, cur: ch };
  }

  let byHost = new Map(), byId = new Map();
  function index() {
    byHost = new Map(); byId = new Map();
    ((G.st && G.st.props) || []).forEach(p => {
      byId.set(p.id, p);
      (p.streams || []).forEach(s => { if (!s.host) return; const a = byHost.get(s.host) || []; if (!a.includes(p)) a.push(p); byHost.set(s.host, a); });
    });
  }

  function linkOf(w) {
    const m = G.st && G.st.links && G.st.links[w.id];
    if (m && byId.has(m.pid)) return { p: byId.get(m.pid), host: m.host, by: m.by };
    const c = chain(w);
    const order = [c.cur].concat(c.list.map(x => x.h).filter(h => h !== c.cur).reverse());
    let first = null;
    for (const h of order) {
      for (const p of byHost.get(h) || []) {
        if (!first) first = { p, host: h, by: 'auto' };
        if (p.u28 > 0) return { p, host: h, by: 'auto' };
      }
    }
    return first;
  }

  function stat(w) {
    const L = linkOf(w);
    if (!L) return null;
    const rep = G.reps[L.p.id];
    const o = { L, rep };
    if (!rep || !rep.r) return o;
    const r = rep.r[RI[G.D]] || {};
    const mob = (r.dev || []).find(d => d[0] === 'mobile');
    const devT = (r.dev || []).reduce((t, d) => t + d[1], 0);
    return Object.assign(o, {
      u: r.u, du: r.pu ? (r.u - r.pu) / r.pu : null, s: r.s, o: r.ou, dO: r.pou ? (r.ou - r.pou) / r.pou : null,
      orgP: r.u ? r.ou / r.u : null, eng: r.s ? r.e / r.s : null, mob: devT ? (mob ? mob[1] : 0) / devT : null,
      lp: (r.lp && r.lp[0] && r.lp[0][0]) || '', spark: series(rep, 28).map(x => x[1]), rt: G.rt[L.p.id],
    });
  }

  function series(rep, n) {
    const m = new Map((rep.days || []).map(d => [d[0], d]));
    const out = [], base = new Date(Date.now() + 7 * 3600e3);
    for (let k = n; k >= 1; k--) {
      const d = new Date(base); d.setUTCDate(d.getUTCDate() - k);
      const key = d.toISOString().slice(0, 10).replace(/-/g, '');
      const x = m.get(key);
      out.push([d, x ? x[1] : 0, x ? x[3] : 0, x ? x[2] : 0]);
    }
    return out;
  }

  function css() {
    if ($('g4css')) return;
    const s = document.createElement('style');
    s.id = 'g4css';
    s.textContent = `
.g4{--g4s1:#257de0;--g4s2:#f47230;--g4s3:#00b894;padding:16px 18px 40px;color:var(--t-fg);font-size:13px}
[data-theme=dark] .g4{--g4s1:#338ced;--g4s2:#e76624;--g4s3:#00a888}
.g4 h1{font-size:18px;margin:0 0 12px;color:var(--t-fg2)}
.g4-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:12px}
.g4-seg{display:inline-flex;border:1px solid var(--t-border);border-radius:6px;overflow:hidden}
.g4-seg button{background:var(--t-subtle);color:var(--t-fg);border:0;padding:6px 12px;cursor:pointer;font:inherit}
.g4-seg button+button{border-left:1px solid var(--t-border)}
.g4-seg button.on{background:var(--t-accent3);color:#fff}
.g4 input.g4-q{background:var(--t-canvas);border:1px solid var(--t-border);color:var(--t-fg);border-radius:6px;padding:6px 10px;font:inherit;width:220px}
.g4-btn{background:var(--t-muted);color:var(--t-fg2);border:1px solid var(--t-border);border-radius:6px;padding:6px 12px;cursor:pointer;font:inherit}
.g4-btn:hover{border-color:var(--t-border2)}
.g4-btn.pri{background:#238636;border-color:#2ea043;color:#fff}
.g4-btn:disabled{opacity:.45;cursor:not-allowed}
.g4-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;background:var(--t-subtle2);border:1px solid var(--t-border);color:var(--t-fg-muted);font-size:12px}
.g4-dot{width:8px;height:8px;border-radius:50%;display:inline-block;background:var(--t-success)}
.g4-sp{flex:1}
.g4-kpis{display:grid;grid-template-columns:repeat(5,minmax(140px,1fr));gap:10px;margin-bottom:12px}
.g4-kpi{background:var(--t-subtle);border:1px solid var(--t-border);border-radius:8px;padding:12px 14px}
.g4-kpi .l{color:var(--t-fg-muted);font-size:12px}
.g4-kpi .v{font-size:24px;font-weight:600;color:var(--t-fg2);margin:4px 0 2px;font-variant-numeric:tabular-nums}
.g4-kpi .d{font-size:12px;color:var(--t-fg-muted)}
.g4 .up{color:var(--t-success)}.g4 .dn{color:var(--t-danger)}
.g4-card{background:var(--t-subtle);border:1px solid var(--t-border);border-radius:8px}
.g4-tw{overflow:auto;max-height:560px}
.g4 table{border-collapse:collapse;width:100%}
.g4 th,.g4 td{padding:7px 9px;border-bottom:1px solid var(--t-muted);text-align:left;white-space:nowrap}
.g4 thead th{position:sticky;top:0;background:var(--t-subtle2);color:var(--t-fg-muted);font-weight:600;font-size:11px;cursor:pointer;user-select:none;z-index:1}
.g4 th.n,.g4 td.n{text-align:right;font-variant-numeric:tabular-nums}
.g4-tb tbody tr{cursor:pointer}
.g4-tb tbody tr:hover{background:color-mix(in srgb,var(--t-accent) 7%,transparent)}
.g4-tb tbody tr.sel{background:color-mix(in srgb,var(--t-accent) 14%,transparent)}
.g4 td.lp{color:var(--t-fg-muted);max-width:200px;overflow:hidden;text-overflow:ellipsis}
.g4-none{color:var(--t-fg-subtle)}
.g4-tag{font-size:11px;padding:1px 7px;border-radius:4px;border:1px solid var(--t-border);color:var(--t-fg-muted)}
.g4-gid{font-family:ui-monospace,Consolas,monospace;font-size:12px;color:var(--t-fg2)}
.g4-ban{background:var(--t-subtle);border:1px solid var(--t-warn,#9e6a03);border-radius:8px;padding:12px 14px;margin-bottom:12px;line-height:1.6}
.g4-ban b{color:var(--t-fg2)}
.g4-ban code{background:var(--t-canvas);border:1px solid var(--t-border);padding:1px 6px;border-radius:4px;color:var(--t-fg2)}
.g4-ban a{color:var(--t-accent)}
.g4-det{margin-top:12px}
.g4-dh{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--t-border)}
.g4-dh h2{font-size:14px;margin:0;color:var(--t-fg2)}
.g4-grid{display:grid;grid-template-columns:2fr 1fr}
.g4-pane{padding:12px 14px;border-right:1px solid var(--t-border);border-bottom:1px solid var(--t-border);min-width:0}
.g4-pane:nth-child(2n){border-right:0}
.g4-pane h3{font-size:11px;font-weight:600;color:var(--t-fg-muted);margin:0 0 8px;text-transform:uppercase;letter-spacing:.3px}
.g4-lg{display:flex;gap:14px;font-size:12px;color:var(--t-fg-muted);margin-bottom:4px}
.g4-lg i{display:inline-block;width:14px;height:2px;vertical-align:middle;margin-right:5px}
.g4-lg i.sq{width:10px;height:10px;border-radius:2px}
.g4-chart{position:relative}
.g4-tip{position:absolute;pointer-events:none;background:var(--t-canvas);border:1px solid var(--t-border2);border-radius:6px;padding:6px 9px;font-size:12px;color:var(--t-fg2);white-space:nowrap;display:none;z-index:5;box-shadow:0 4px 14px rgba(0,0,0,.3)}
.g4-tip .t{color:var(--t-fg-muted);margin-bottom:3px}
.g4-tip .row{display:flex;align-items:center;gap:6px}
.g4-tip .row b{margin-left:auto;padding-left:12px;font-variant-numeric:tabular-nums}
.g4-hb{display:grid;grid-template-columns:120px 1fr 64px;align-items:center;gap:8px;margin:5px 0;font-size:12px}
.g4-hb .tr{height:12px}
.g4-hb .fl{height:12px;background:var(--g4s1);border-radius:0 4px 4px 0;min-width:2px}
.g4-hb .n{text-align:right;color:var(--t-fg2);font-variant-numeric:tabular-nums}
.g4-stack{display:flex;height:14px;gap:2px;margin:6px 0 8px}
.g4-stack div{height:14px}
.g4 .g4-stack .g4c1{background:var(--g4s1)!important}.g4 .g4-stack .g4c2{background:var(--g4s2)!important}.g4 .g4-stack .g4c3{background:var(--g4s3)!important}
.g4-stack div:first-child{border-radius:4px 0 0 4px}.g4-stack div:last-child{border-radius:0 4px 4px 0}
.g4-mini td,.g4-mini th{padding:5px 6px;font-size:12px}
.g4-mini th{position:static!important;cursor:default!important;background:none!important}
.g4-ov{position:fixed;inset:0;background:rgba(1,4,9,.55);display:none;align-items:center;justify-content:center;z-index:3000}
.g4-ov.show{display:flex}
.g4-md{background:var(--t-subtle);border:1px solid var(--t-border2);border-radius:10px;width:min(900px,94vw);max-height:90vh;display:flex;flex-direction:column;box-shadow:0 12px 40px rgba(0,0,0,.4);color:var(--t-fg);font-size:13px}
.g4-md .mh{padding:14px 16px;border-bottom:1px solid var(--t-border)}
.g4-md .mh h2{font-size:15px;margin:0 0 4px;color:var(--t-fg2)}
.g4-md .mh div{color:var(--t-fg-muted);font-size:12px}
.g4-md .mb{overflow:auto;padding:4px 0}
.g4-md table{border-collapse:collapse;width:100%}
.g4-md td,.g4-md th{padding:9px 14px;border-bottom:1px solid var(--t-muted);text-align:left;white-space:nowrap}
.g4-md th{color:var(--t-fg-muted);font-size:11px;font-weight:600}
.g4-md tr.pick{cursor:pointer}
.g4-md tr.pick:hover{background:color-mix(in srgb,var(--t-accent) 7%,transparent)}
.g4-md tr.pick.on{background:color-mix(in srgb,var(--t-accent) 15%,transparent)}
.g4-md tr.no td{color:var(--t-fg-subtle)}
.g4-md .mf{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 16px;border-top:1px solid var(--t-border)}
.g4-md .mf input{background:var(--t-canvas);border:1px solid var(--t-border);color:var(--t-fg);border-radius:6px;padding:6px 10px;font:inherit;width:230px}
.g4-md .err{color:var(--t-danger);font-size:12px;width:100%}
.g4-role{font-size:11px;padding:1px 7px;border-radius:4px;border:1px solid var(--t-border);color:var(--t-fg-muted)}
.g4-role.g{color:var(--t-done);border-color:var(--t-done)}.g4-role.r{color:var(--t-success);border-color:var(--t-success)}.g4-role.d{color:var(--t-accent);border-color:var(--t-accent)}
`;
    document.head.appendChild(s);
  }

  function build() {
    const R = $('page-ga4');
    if (!R || G.built) return;
    G.built = true;
    css();
    R.innerHTML = `<div class="g4">
  <h1>📊 GA4</h1>
  <div id="g4Ban"></div>
  <div class="g4-bar">
    <div class="g4-seg" id="g4Rng">${[[1, 'Hôm qua'], [7, '7 ngày'], [28, '28 ngày'], [90, '90 ngày']].map(x => `<button type="button" data-d="${x[0]}">${x[1]}</button>`).join('')}</div>
    <span class="g4-chip">so với kỳ trước</span>
    <input class="g4-q" id="g4Q" type="search" placeholder="Tìm web / brand…">
    <div class="g4-seg" id="g4Flt"><button type="button" data-f="all" class="on">Tất cả</button><button type="button" data-f="ga">Có GA4</button><button type="button" data-f="none">Chưa gắn</button></div>
    <span class="g4-sp"></span>
    <span class="g4-chip" id="g4Cnt"></span>
    <span class="g4-chip" id="g4Sync"></span>
    <button type="button" class="g4-btn" id="g4SyncBtn">⟳ Đồng bộ</button>
  </div>
  <div class="g4-kpis" id="g4Kpis"></div>
  <div class="g4-card"><div class="g4-tw"><table class="g4-tb" id="g4Tb"><thead></thead><tbody></tbody></table></div></div>
  <div class="g4-card g4-det" id="g4Det" style="display:none">
    <div class="g4-dh"><h2 id="g4DT"></h2><span class="g4-tag" id="g4DP"></span><span class="g4-sp"></span><button type="button" class="g4-btn" id="g4DRe">Đổi domain gắn mã</button><button type="button" class="g4-btn" id="g4DX">Đóng</button></div>
    <div class="g4-grid">
      <div class="g4-pane"><h3>Người dùng theo ngày</h3><div class="g4-lg"><span><i style="background:var(--g4s1)"></i>Tất cả</span><span><i style="background:var(--g4s2)"></i>Organic Search</span></div><div class="g4-chart" id="g4CL"></div></div>
      <div class="g4-pane"><h3>Kênh (phiên)</h3><div id="g4CH"></div><h3 style="margin-top:14px">Thiết bị (người dùng)</h3><div class="g4-lg"><span><i class="sq" style="background:var(--g4s1)"></i>Mobile</span><span><i class="sq" style="background:var(--g4s2)"></i>Desktop</span><span><i class="sq" style="background:var(--g4s3)"></i>Tablet</span></div><div id="g4DV"></div></div>
      <div class="g4-pane"><h3>Trang đích top (Organic Search)</h3><table class="g4-mini" id="g4LP"></table></div>
      <div class="g4-pane"><h3>Quốc gia</h3><table class="g4-mini" id="g4CO"></table><h3 style="margin-top:14px">Đang online (30 phút)</h3><div id="g4RT" style="font-size:20px;font-weight:600;color:var(--t-fg2)"></div></div>
    </div>
  </div>
  <div class="g4-ov" id="g4Ov"><div class="g4-md">
    <div class="mh"><h2 id="g4MT"></h2><div>Chuỗi 301 của web này, từ gốc tới domain đang chạy. Chọn domain đã gắn mã GA4 (property có data stream trùng domain đó).</div></div>
    <div class="mb"><table id="g4MTb"></table></div>
    <div class="mf"><span style="color:var(--t-fg-muted);font-size:12px">Không thấy trong danh sách? Nhập tay</span><input id="g4MIn" placeholder="G-XXXXXXX hoặc Property ID"><span class="g4-sp"></span><button type="button" class="g4-btn" id="g4MAuto" style="display:none">↺ Về tự dò</button><button type="button" class="g4-btn" id="g4MX">Hủy</button><button type="button" class="g4-btn pri" id="g4MOk" disabled>Gắn</button><div class="err" id="g4MErr"></div></div>
  </div></div>
</div>`;
    R.querySelectorAll('#g4Rng button').forEach(b => b.onclick = () => { G.D = +b.dataset.d; try { localStorage.setItem('g4_ui', JSON.stringify({ D: G.D })); } catch (e) {} render(); });
    R.querySelectorAll('#g4Flt button').forEach(b => b.onclick = () => { G.F = b.dataset.f; render(); });
    $('g4Q').oninput = e => { G.Q = e.target.value.trim().toLowerCase(); render(); };
    $('g4SyncBtn').onclick = syncNow;
    $('g4DX').onclick = () => { G.sel = null; render(); };
    $('g4DRe').onclick = () => { const w = webs().find(x => x.id === G.sel); if (w) openPick(w); };
    $('g4MX').onclick = closePick;
    $('g4Ov').onclick = e => { if (e.target.id === 'g4Ov') closePick(); };
    $('g4MIn').oninput = () => { if ($('g4MIn').value.trim()) { G.mp = null; markPick(); } okState(); };
    $('g4MOk').onclick = savePick;
    $('g4MAuto').onclick = () => savePick(true);
    window.addEventListener('resize', () => { if (G.sel != null && visible()) detail(); });
  }

  const visible = () => { const R = $('page-ga4'); return R && !R.classList.contains('is-hidden'); };

  async function load() {
    const st = await api('state');
    if (st.error) { G.st = G.st || { props: [], links: {}, err: st.error }; render(); return; }
    G.st = st;
    index();
    const ids = [...new Set(webs().map(w => linkOf(w)).filter(Boolean).map(L => L.p.id))];
    if (ids.length) { const j = await api('rep?ids=' + ids.join(',')); if (j.reps) Object.assign(G.reps, j.reps); }
    render();
    if (st.syncing) startPoll();
    loadRt();
  }

  async function loadRt() {
    clearTimeout(G.rtT);
    if (!visible() || !G.st) return;
    const ids = [...new Set(webs().map(w => linkOf(w)).filter(Boolean).map(L => L.p.id))];
    if (ids.length) { const j = await api('rt?ids=' + ids.join(',')); if (j.rt) { Object.assign(G.rt, j.rt); render(); } }
    G.rtT = setTimeout(loadRt, 120000);
  }

  function startPoll() {
    clearTimeout(G.poll);
    G.poll = setTimeout(async () => {
      const st = await api('state');
      if (!st.error) { const was = G.st && G.st.syncing; G.st = st; index(); if (!st.syncing && was) { await load(); return; } render(); }
      if (!st.error && st.syncing) startPoll();
    }, 3000);
  }

  async function syncNow() {
    $('g4SyncBtn').disabled = true;
    const st = await api('sync', {});
    $('g4SyncBtn').disabled = false;
    if (st.error) { if (typeof toast === 'function') toast(st.error, '#e74c3c'); return; }
    G.st = st; index(); render(); startPoll();
  }

  function delta(v) {
    if (v == null || !isFinite(v)) return '<span style="color:var(--t-fg-subtle)">—</span>';
    return '<span class="' + (v >= 0 ? 'up' : 'dn') + '">' + (v >= 0 ? '▲ ' : '▼ ') + pct(Math.abs(v)) + '</span>';
  }

  function spark(a) {
    if (!a || !a.length || !a.some(v => v > 0)) return '<span style="color:var(--t-fg-subtle)">—</span>';
    const W = 96, H = 24, mx = Math.max(...a), mn = Math.min(...a);
    const pts = a.map((v, k) => [(k / (a.length - 1)) * (W - 4) + 2, H - 3 - ((v - mn) / (mx - mn || 1)) * (H - 6)]);
    const l = pts[pts.length - 1];
    return '<svg width="' + W + '" height="' + H + '" style="vertical-align:middle"><title>28 ngày: ' + fmt(mn) + ' – ' + fmt(mx) + ' người dùng/ngày</title><path d="' + pts.map((p, k) => (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('') + '" fill="none" stroke="var(--g4s1)" stroke-width="1.5" stroke-linejoin="round"/><circle cx="' + l[0] + '" cy="' + l[1] + '" r="2.5" fill="var(--g4s1)"/></svg>';
  }

  function webCell(dW, other) {
    const C = typeof WS_STATUS_COLOR !== 'undefined' ? WS_STATUS_COLOR : {}, I = typeof WS_STATUS_ICON !== 'undefined' ? WS_STATUS_ICON : {};
    const sc = C[dW.status] || '#999';
    const tags = (dW.tags && dW.tags.length ? dW.tags : (other && other.tags) || []);
    const brand = typeof wstBrandHtml === 'function' ? wstBrandHtml(dW) : esc(dW.brand || '');
    const badge = typeof wstVerifiedBadge === 'function' ? wstVerifiedBadge(dW) : '';
    const url = typeof wstUrlHtml === 'function' ? wstUrlHtml(dW) : esc(dW.url || '');
    return `<div style="display:flex;align-items:center;gap:6px">
      <button type="button" data-info="${dW.id}" style="font-size:16px;flex-shrink:0;background:none;border:none;cursor:pointer;padding:0;line-height:1" title="Xem thông tin ${esc(dW.brand || '')}">${I[dW.status] || '🌐'}</button>
      <div style="min-width:0">
        <div style="font-weight:600;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${brand}${badge}</div>
        <div style="font-size:10px;color:${other ? '#6c5ce7' : 'var(--blue)'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:150px">${url}</div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:2px">
          <span style="font-size:10px;padding:0 5px;border-radius:8px;background:${sc}18;color:${sc}">${esc(dW.status || '')}</span>
          ${tags.map(t => `<span style="font-size:9px;padding:1px 4px;border-radius:4px;background:#1f6feb20;color:var(--t-accent);border:1px solid #1f6feb40;white-space:nowrap">${esc(t)}</span>`).join('')}
        </div>
      </div>
    </div>`;
  }

  const COLS = [['url301', 'URL hiện tại (301)', 0], ['brand', 'Website (gốc)', 0], ['rt', 'Online', 1], ['u', 'Người dùng', 1], ['du', 'Δ kỳ trước', 1], ['s', 'Phiên', 1], ['o', 'ND Organic', 1], ['dO', 'Δ Organic', 1], ['orgP', '% Organic', 1], ['eng', 'Tương tác', 1], ['mob', 'Mobile', 1], ['spark', '28 ngày', 0], ['lp', 'Trang đích top', 0]];

  function rows() {
    const q = G.Q;
    const L = webs().map(w => ({ w, c: cur301(w), s: stat(w) })).filter(r => {
      if (G.F === 'ga' && !r.s) return false;
      if (G.F === 'none' && r.s) return false;
      if (q) { const t = [r.w.url, r.w.brand, r.c && r.c.url, r.c && r.c.brand].concat(chain(r.w).list.map(x => x.h)).join(' ').toLowerCase(); if (!t.includes(q)) return false; }
      return true;
    });
    const k = G.sort.k, dir = G.sort.dir;
    const val = r => k === 'brand' ? String(r.w.brand || r.w.url || '').toLowerCase() : k === 'url301' ? hn((r.c || r.w).url) : k === 'rt' ? (r.s && r.s.rt && r.s.rt.n) : r.s ? r.s[k] : null;
    return L.sort((a, b) => {
      const va = val(a), vb = val(b);
      const na = va == null || (typeof va === 'number' && !isFinite(va)), nb = vb == null || (typeof vb === 'number' && !isFinite(vb));
      if (na && nb) return 0; if (na) return 1; if (nb) return -1;
      return (va > vb ? 1 : va < vb ? -1 : 0) * dir;
    });
  }

  function banner() {
    const st = G.st, el = $('g4Ban');
    if (!el) return;
    if (!st) { el.innerHTML = ''; return; }
    const sa = st.sa ? `<code>${esc(st.sa)}</code> <button type="button" class="g4-btn" id="g4Copy" style="padding:2px 8px;font-size:11px">Copy</button>` : '';
    const step2 = `Thêm service account ${sa} vào GA4: <b>Quản trị → Quản lý quyền truy cập tài khoản → ＋ → Thêm người dùng</b>, vai trò <b>Người xem</b>. Thêm ở cấp <b>tài khoản</b> thì thấy hết mọi property trong tài khoản đó; mỗi tài khoản GA4 thêm 1 lần.`;
    let h = '';
    if (st.err && !st.sa) h = `<b>⚠️ Chưa dùng được GA4:</b> ${esc(st.err)}`;
    else if (st.code === 'SERVICE_DISABLED') h = `<b>⚠️ Google Cloud chưa bật API GA4 cho project <code>${esc(st.project)}</code>.</b><br>1. Bật 2 API (bấm Enable ở mỗi trang): <a href="https://console.cloud.google.com/apis/library/analyticsadmin.googleapis.com?project=${encodeURIComponent(st.project)}" target="_blank" rel="noopener">Google Analytics Admin API</a> · <a href="https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com?project=${encodeURIComponent(st.project)}" target="_blank" rel="noopener">Google Analytics Data API</a><br>2. ${step2}<br>3. Bấm <b>⟳ Đồng bộ</b>.`;
    else if (st.err) h = `<b>⚠️ Lần đồng bộ gần nhất lỗi:</b> ${esc(st.err)}`;
    else if (!st.at && !st.syncing) h = `<b>Chưa đồng bộ GA4 lần nào.</b> ${step2} Xong bấm <b>⟳ Đồng bộ</b>.`;
    else if (st.at && !(st.props || []).length) h = `<b>Service account chưa thấy property GA4 nào.</b> ${step2} Xong bấm <b>⟳ Đồng bộ</b>.`;
    el.innerHTML = h ? '<div class="g4-ban">' + h + '</div>' : '';
    const cp = $('g4Copy');
    if (cp) cp.onclick = () => { try { navigator.clipboard.writeText(st.sa); if (typeof toast === 'function') toast('Đã copy email service account'); } catch (e) {} };
  }

  function render() {
    if (!G.built) return;
    banner();
    document.querySelectorAll('#g4Rng button').forEach(b => b.classList.toggle('on', +b.dataset.d === G.D));
    document.querySelectorAll('#g4Flt button').forEach(b => b.classList.toggle('on', b.dataset.f === G.F));
    const st = G.st || {};
    $('g4Sync').textContent = st.syncing ? 'Đang đồng bộ ' + (st.total ? st.done + '/' + st.total + ' property' : '…') : st.at ? 'Đồng bộ lúc ' + tsHm(st.at) : 'Chưa đồng bộ';
    $('g4SyncBtn').disabled = !!st.syncing;
    const all = webs(), linked = all.filter(w => linkOf(w));
    $('g4Cnt').innerHTML = '<span class="g4-dot"></span>Đã gắn <b style="color:var(--t-fg2)">' + linked.length + '/' + all.length + '</b> web · ' + ((st.props || []).length) + ' property';
    const th = $('g4Tb').querySelector('thead');
    th.innerHTML = '<tr>' + COLS.map(c => `<th data-k="${c[0]}" class="${c[2] ? 'n' : ''}">${c[1]}${G.sort.k === c[0] ? ' ' + (G.sort.dir < 0 ? '▼' : '▲') : ''}</th>`).join('') + '</tr>';
    th.querySelectorAll('th').forEach(x => x.onclick = () => { const k = x.dataset.k; if (k === 'spark' || k === 'lp') return; G.sort = G.sort.k === k ? { k, dir: -G.sort.dir } : { k, dir: k === 'brand' || k === 'url301' ? 1 : -1 }; render(); });
    const R = rows();
    const tb = $('g4Tb').querySelector('tbody');
    tb.innerHTML = R.map(({ w, c, s }) => {
      const c1 = webCell(c || w, c ? w : null), c2 = webCell(w, null);
      if (!s) return `<tr data-w="${w.id}" class="g4-none"><td>${c1}</td><td>${c2}</td><td colspan="10"><span class="g4-tag">⚪ Chưa gắn GA4</span> &nbsp;domain đang chạy chưa có property · bấm để chọn domain có mã trong chuỗi 301</td><td><button type="button" class="g4-btn" data-pick="${w.id}" style="padding:3px 10px">Gắn property</button></td></tr>`;
      if (s.u == null) return `<tr data-w="${w.id}" class="${G.sel === w.id ? 'sel' : ''}"><td>${c1}</td><td>${c2}</td><td colspan="11" style="color:var(--t-fg-subtle)">${esc(s.L.p.name)} · <span class="g4-gid">${esc((s.L.p.streams.find(x => x.host === s.L.host) || s.L.p.streams[0] || {}).mid || s.L.p.id)}</span> · ${s.L.p.err ? '⚠️ ' + esc(s.L.p.err) : 'chưa có số liệu, chờ đồng bộ'}</td></tr>`;
      const rt = s.rt;
      const rtc = rt ? (rt.n == null ? `<span title="${esc(rt.err || '')}" style="color:var(--t-fg-subtle)">—</span>` : '<span style="display:inline-flex;align-items:center;gap:5px"><span class="g4-dot"' + (rt.n ? '' : ' style="background:var(--t-fg-subtle)"') + '></span>' + fmt(rt.n) + '</span>') : '<span style="color:var(--t-fg-subtle)">…</span>';
      return `<tr data-w="${w.id}" class="${G.sel === w.id ? 'sel' : ''}"><td>${c1}</td><td>${c2}</td><td class="n">${rtc}</td><td class="n">${fmt(s.u)}</td><td class="n">${delta(s.du)}</td><td class="n">${fmt(s.s)}</td><td class="n">${fmt(s.o)}</td><td class="n">${delta(s.dO)}</td><td class="n">${pct(s.orgP)}</td><td class="n">${pct(s.eng)}</td><td class="n">${pct(s.mob)}</td><td>${spark(s.spark)}</td><td class="lp" title="${esc(s.lp)}">${esc(s.lp)}</td></tr>`;
    }).join('') || `<tr><td colspan="13" style="color:var(--t-fg-subtle);padding:14px">${webs().length ? 'Không có web nào khớp bộ lọc' : 'Chưa có web nào trong Theo dõi web'}</td></tr>`;
    tb.querySelectorAll('tr[data-w]').forEach(tr => tr.onclick = e => {
      const info = e.target.closest('[data-info]');
      if (info) { e.stopPropagation(); if (typeof wstShowWebInfo === 'function') wstShowWebInfo(+info.dataset.info); return; }
      const w = webs().find(x => String(x.id) === tr.dataset.w);
      if (!w) return;
      if (!linkOf(w)) { openPick(w); return; }
      G.sel = w.id; render();
      const d = $('g4Det'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    kpis(R);
    detail();
  }

  function kpis(R) {
    const seen = new Set(), L = [];
    R.forEach(r => { if (r.s && r.s.u != null && !seen.has(r.s.L.p.id)) { seen.add(r.s.L.p.id); L.push(r.s); } });
    const sum = (f) => L.reduce((t, s) => t + (f(s) || 0), 0);
    const rr = s => s.rep.r[RI[G.D]];
    const U = sum(s => s.u), PU = sum(s => rr(s).pu), S = sum(s => s.s), O = sum(s => s.o), PO = sum(s => rr(s).pou), E = sum(s => rr(s).e);
    const RT = L.reduce((t, s) => t + ((s.rt && s.rt.n) || 0), 0);
    const lab = G.D === 1 ? 'hôm qua' : G.D + ' ngày';
    $('g4Kpis').innerHTML = [
      ['Người dùng · ' + lab, fmt(U), delta(PU ? (U - PU) / PU : null) + ' so với kỳ trước'],
      ['Phiên · ' + lab, fmt(S), U ? (S / U).toFixed(2).replace('.', ',') + ' phiên/người' : '—'],
      ['Người dùng Organic Search', fmt(O), delta(PO ? (O - PO) / PO : null) + ' · ' + pct(U ? O / U : null) + ' người dùng'],
      ['Tỷ lệ tương tác', pct(S ? E / S : null), 'phiên có tương tác / tổng phiên'],
      ['Đang online', '<span style="display:inline-flex;align-items:center;gap:6px"><span class="g4-dot" style="width:10px;height:10px"></span>' + fmt(RT) + '</span>', '30 phút gần nhất · ' + L.length + ' web'],
    ].map(k => '<div class="g4-kpi"><div class="l">' + k[0] + '</div><div class="v">' + k[1] + '</div><div class="d">' + k[2] + '</div></div>').join('');
  }

  function lineChart(el, series, dates) {
    const W = Math.max(320, el.clientWidth || 640), H = 220, P = { l: 46, r: 92, t: 10, b: 24 };
    const n = dates.length, mx = Math.max(1, ...series.flatMap(s => s.v)) * 1.08;
    const step = Math.pow(10, Math.floor(Math.log10(mx / 4))) || 1;
    const st = [1, 2, 2.5, 5, 10].map(m => m * step).find(v => mx / v <= 5) || step * 10;
    const ticks = []; for (let v = 0; v <= mx; v += st) ticks.push(v);
    const x = k => P.l + (n < 2 ? 0 : k / (n - 1)) * (W - P.l - P.r), y = v => H - P.b - (v / mx) * (H - P.t - P.b);
    let g = '';
    ticks.forEach(t => { g += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--t-muted)"/><text x="${P.l - 6}" y="${y(t) + 4}" fill="var(--t-fg-subtle)" font-size="11" text-anchor="end">${fmt(t)}</text>`; });
    const every = Math.ceil(n / 7);
    dates.forEach((d, k) => { if (k % every === 0) g += `<text x="${x(k)}" y="${H - 6}" fill="var(--t-fg-subtle)" font-size="11" text-anchor="middle">${d.getUTCDate()}/${d.getUTCMonth() + 1}</text>`; });
    series.forEach(s => {
      g += `<path d="${s.v.map((v, k) => (k ? 'L' : 'M') + x(k).toFixed(1) + ' ' + y(v).toFixed(1)).join('')}" fill="none" stroke="${s.c}" stroke-width="2" stroke-linejoin="round"/>`;
      const lv = s.v[n - 1];
      g += `<circle cx="${x(n - 1)}" cy="${y(lv)}" r="4" fill="${s.c}" stroke="var(--t-subtle)" stroke-width="2"/>`;
    });
    const lab = series.map(s => ({ s, y: y(s.v[n - 1]) + 4 })).sort((a, b) => a.y - b.y);
    for (let k = 1; k < lab.length; k++) if (lab[k].y - lab[k - 1].y < 13) lab[k].y = lab[k - 1].y + 13;
    lab.forEach(o => { g += `<text x="${x(n - 1) + 8}" y="${o.y}" fill="var(--t-fg)" font-size="11">${o.s.n} ${fmt(o.s.v[n - 1])}</text>`; });
    g += `<line class="xh" y1="${P.t}" y2="${H - P.b}" stroke="var(--t-border2)" stroke-dasharray="3 3" style="display:none"/>`;
    series.forEach((s, j) => { g += `<circle class="hd" data-j="${j}" r="5" fill="${s.c}" stroke="var(--t-subtle)" stroke-width="2" style="display:none"/>`; });
    g += `<rect class="hit" x="${P.l}" y="${P.t}" width="${W - P.l - P.r}" height="${H - P.t - P.b}" fill="transparent"/>`;
    el.innerHTML = `<svg width="${W}" height="${H}" style="display:block">${g}</svg><div class="g4-tip"></div>`;
    const svg = el.querySelector('svg'), tip = el.querySelector('.g4-tip'), xh = svg.querySelector('.xh'), hd = svg.querySelectorAll('.hd'), hit = svg.querySelector('.hit');
    const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    hit.onmousemove = e => {
      const bx = svg.getBoundingClientRect();
      const k = Math.max(0, Math.min(n - 1, Math.round((e.clientX - bx.left - P.l) / ((W - P.l - P.r) / (n - 1 || 1)))));
      xh.setAttribute('x1', x(k)); xh.setAttribute('x2', x(k)); xh.style.display = '';
      hd.forEach(c => { const s = series[+c.dataset.j]; c.setAttribute('cx', x(k)); c.setAttribute('cy', y(s.v[k])); c.style.display = ''; });
      const d = dates[k];
      tip.innerHTML = `<div class="t">${DOW[d.getUTCDay()]}, ${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}</div>` + series.map(s => `<div class="row"><span class="g4-dot" style="background:${s.c}"></span>${s.n}<b>${fmt(s.v[k])}</b></div>`).join('') + `<div class="row" style="color:var(--t-fg-muted)">% Organic<b>${pct(series[0].v[k] ? series[1].v[k] / series[0].v[k] : null)}</b></div>`;
      tip.style.display = 'block';
      const tx = x(k) + 12 + tip.offsetWidth > W ? x(k) - 12 - tip.offsetWidth : x(k) + 12;
      tip.style.left = tx + 'px'; tip.style.top = '14px';
    };
    hit.onmouseleave = () => { tip.style.display = 'none'; xh.style.display = 'none'; hd.forEach(c => c.style.display = 'none'); };
  }

  function detail() {
    const box = $('g4Det');
    if (!box) return;
    const w = G.sel != null && webs().find(x => x.id === G.sel);
    const s = w && stat(w);
    if (!w || !s) { box.style.display = 'none'; return; }
    box.style.display = '';
    const c = cur301(w);
    $('g4DT').textContent = (w.brand ? w.brand + ' · ' : '') + hn((c || w).url) + (c ? ' ← gốc ' + hn(w.url) : '');
    const mid = (s.L.p.streams.find(x => x.host === s.L.host) || s.L.p.streams[0] || {}).mid || '';
    $('g4DP').innerHTML = esc(s.L.p.name) + ' · <span class="g4-gid">' + esc(mid || 'property ' + s.L.p.id) + '</span> · ghép qua <b>' + esc(s.L.host || '—') + '</b> (' + (s.L.by === 'auto' ? 'tự dò' : s.L.by === 'manual' ? 'nhập tay' : 'chọn tay') + ')';
    const rep = s.rep;
    if (!rep || !rep.r) { ['g4CL', 'g4CH', 'g4DV', 'g4LP', 'g4CO', 'g4RT'].forEach(id => $(id).innerHTML = '<span style="color:var(--t-fg-subtle);font-size:12px">Chưa có số liệu</span>'); return; }
    const r = rep.r[RI[G.D]];
    const sr = series(rep, Math.max(G.D, 7));
    lineChart($('g4CL'), [{ n: 'Tất cả', c: 'var(--g4s1)', v: sr.map(x => x[1]) }, { n: 'Organic', c: 'var(--g4s2)', v: sr.map(x => x[2]) }], sr.map(x => x[0]));
    const ch = (r.ch || []).slice(0, 7), cm = Math.max(1, ...ch.map(x => x[2]));
    $('g4CH').innerHTML = ch.length ? ch.map(x => `<div class="g4-hb" title="${esc(x[0])}: ${fmt(x[2])} phiên (${pct(r.s ? x[2] / r.s : null)})"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x[0])}</span><div class="tr"><div class="fl" style="width:${(x[2] / cm * 100).toFixed(1)}%"></div></div><span class="n">${fmt(x[2])}</span></div>`).join('') : '<span style="color:var(--t-fg-subtle);font-size:12px">Không có dữ liệu</span>';
    const dt = (r.dev || []).reduce((t, d) => t + d[1], 0);
    const DV = [['mobile', 'Mobile', 'g4c1'], ['desktop', 'Desktop', 'g4c2'], ['tablet', 'Tablet', 'g4c3']].map(d => { const f = (r.dev || []).find(x => x[0] === d[0]); return [d[1], dt ? (f ? f[1] : 0) / dt : 0, d[2]]; });
    $('g4DV').innerHTML = dt ? '<div class="g4-stack">' + DV.filter(d => d[1] > 0).map(d => `<div class="${d[2]}" style="width:${(d[1] * 100).toFixed(2)}%" title="${d[0]}: ${pct(d[1])}"></div>`).join('') + '</div><div style="font-size:12px;color:var(--t-fg-muted)">' + DV.map(d => d[0] + ' <b style="color:var(--t-fg2)">' + pct(d[1]) + '</b>').join(' · ') + '</div>' : '<span style="color:var(--t-fg-subtle);font-size:12px">Không có dữ liệu</span>';
    $('g4LP').innerHTML = '<tr><th>Trang</th><th class="n">Phiên</th><th class="n">Tương tác</th></tr>' + ((r.lp || []).slice(0, 8).map(x => `<tr><td style="max-width:320px;overflow:hidden;text-overflow:ellipsis" title="${esc(x[0])}">${esc(x[0] || '(not set)')}</td><td class="n">${fmt(x[1])}</td><td class="n">${pct(x[1] ? x[2] / x[1] : null)}</td></tr>`).join('') || '<tr><td colspan="3" style="color:var(--t-fg-subtle)">Không có dữ liệu</td></tr>');
    $('g4CO').innerHTML = '<tr><th>Quốc gia</th><th class="n">Người dùng</th><th class="n">%</th></tr>' + ((r.co || []).slice(0, 6).map(x => `<tr><td>${esc(x[0])}</td><td class="n">${fmt(x[1])}</td><td class="n">${pct(r.u ? x[1] / r.u : null)}</td></tr>`).join('') || '<tr><td colspan="3" style="color:var(--t-fg-subtle)">Không có dữ liệu</td></tr>');
    const rt = s.rt;
    $('g4RT').innerHTML = !rt ? '…' : rt.n == null ? '<span style="font-size:12px;color:var(--t-fg-subtle)">Không đọc được: ' + esc(rt.err || '') + '</span>' : '<span style="display:inline-flex;align-items:center;gap:6px"><span class="g4-dot" style="width:10px;height:10px"></span>' + fmt(rt.n) + ' người</span>' + (rt.top && rt.top[0] ? ' <span style="font-size:12px;color:var(--t-fg-muted);font-weight:400">đang xem nhiều nhất: ' + esc(rt.top[0][0]) + '</span>' : '');
  }

  function openPick(w) {
    G.mw = w; G.mp = null;
    const c = chain(w), cur = (G.st && G.st.links && G.st.links[w.id]) || null, now = linkOf(w);
    $('g4MT').textContent = 'Gắn GA4 cho ' + (w.brand ? w.brand + ' · ' : '') + hn(w.url);
    $('g4MIn').value = ''; $('g4MErr').textContent = '';
    $('g4MAuto').style.display = cur ? '' : 'none';
    const rowsH = [];
    G.mc = [];
    c.list.forEach((z, k) => {
      const ps = (byHost.get(z.h) || []).map(p => [p, z.h, false]);
      const near = [];
      byHost.forEach((L, sh) => { if (sh !== z.h && (sh.endsWith('.' + z.h) || z.h.endsWith('.' + sh))) L.forEach(p => near.push([p, sh, true])); });
      const all = ps.concat(near);
      const role = ROLE[z.role] || ROLE['301'];
      const lead = `<td><span style="color:var(--t-fg-subtle);padding-right:4px">${k ? '↳' : ''}</span>${esc(z.h)}</td><td><span class="g4-role ${role[1]}">${role[0]}</span></td>`;
      if (!all.length) { rowsH.push(`<tr class="no"><td></td>${lead}<td>— không có property nào</td><td class="n"></td></tr>`); return; }
      all.forEach(([p, sh, nr]) => {
        const i = G.mc.push({ h: z.h, p }) - 1;
        const on = now && now.p.id === p.id && now.host === z.h;
        if (on) G.mp = i;
        const mid = ((p.streams.find(s => s.host === sh) || {}).mid || '') + (nr ? ' · gần khớp: stream ' + sh : '');
        const u = p.u7 == null ? '<span style="color:var(--t-fg-subtle)">chưa đồng bộ</span>' : p.u7 ? fmt(p.u7) : '<span style="color:var(--t-fg-subtle)">0 · không có dữ liệu</span>';
        rowsH.push(`<tr class="pick${on ? ' on' : ''}" data-i="${i}"><td><input type="radio" name="g4mp"${on ? ' checked' : ''}></td>${lead}<td>${esc(p.name)} · <span class="g4-gid">${esc(mid)}</span><div style="font-size:11px;color:var(--t-fg-subtle)">${esc(p.acct)} · property ${esc(p.id)}</div></td><td class="n">${u}</td></tr>`);
      });
    });
    $('g4MTb').innerHTML = '<tr><th></th><th>Domain trong chuỗi</th><th>Vai trò</th><th>Property GA4 khớp</th><th style="text-align:right">Người dùng 7 ngày</th></tr>' + rowsH.join('');
    $('g4MTb').querySelectorAll('tr.pick').forEach(tr => tr.onclick = () => { G.mp = +tr.dataset.i; $('g4MIn').value = ''; markPick(); okState(); });
    okState();
    $('g4Ov').classList.add('show');
  }
  function markPick() { $('g4MTb').querySelectorAll('tr.pick').forEach(z => { const on = +z.dataset.i === G.mp; z.classList.toggle('on', on); z.querySelector('input').checked = on; }); }
  function okState() { $('g4MOk').disabled = G.mp == null && !/^(G-[A-Z0-9]{4,}|(properties\/)?\d{5,})$/i.test($('g4MIn').value.trim()); }
  function closePick() { $('g4Ov').classList.remove('show'); G.mw = null; }

  async function savePick(auto) {
    const w = G.mw;
    if (!w) return;
    let body;
    if (auto === true) body = { wid: w.id, pid: '' };
    else if (G.mp != null) body = { wid: w.id, pid: G.mc[G.mp].p.id, host: G.mc[G.mp].h, by: 'pick' };
    else body = { wid: w.id, pid: $('g4MIn').value.trim(), host: '', by: 'manual' };
    $('g4MOk').disabled = true; $('g4MErr').textContent = '';
    const j = await api('link', body);
    if (j.error) { $('g4MErr').textContent = '⚠️ ' + j.error; okState(); return; }
    G.st.links = j.links || {};
    closePick();
    const L = linkOf(w);
    if (L && !G.reps[L.p.id]) { const r = await api('rep?ids=' + L.p.id); if (r.reps) Object.assign(G.reps, r.reps); }
    G.sel = L ? w.id : null;
    render();
    loadRt();
    if (L) { const d = $('g4Det'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  }

  window.g4Init = function () {
    build();
    render();
    load();
  };
})();
