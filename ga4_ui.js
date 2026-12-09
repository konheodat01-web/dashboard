(function () {
  const API = '/api/ga4/';
  const RI = { 1: 0, 7: 1, 28: 2, 90: 3 };
  const G = { st: null, reps: {}, rt: {}, D: 7, F: 'all', loading: null, poll: null, rtT: null, acc: [], det: null, mw: null, mp: null, mc: [] };
  try { const s = JSON.parse(localStorage.getItem('g4_ui') || '{}'); if (RI[s.D] !== undefined) G.D = s.D; if (['all', 'ga', 'none'].includes(s.F)) G.F = s.F; } catch (e) {}
  const saveUi = () => { try { localStorage.setItem('g4_ui', JSON.stringify({ D: G.D, F: G.F })); } catch (e) {} };
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const hn = u => String(u || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[/?#\s]/)[0].replace(/:\d+$/, '');
  const nf = new Intl.NumberFormat('vi-VN');
  const fmt = v => v == null || !isFinite(v) ? '—' : nf.format(Math.round(v));
  const pct = v => v == null || !isFinite(v) ? '—' : (v * 100).toFixed(1).replace('.', ',') + '%';
  const tsHm = ts => { const x = new Date(Number(ts) + 7 * 3600e3).toISOString(); return x.slice(11, 16) + ' ' + x.slice(8, 10) + '/' + x.slice(5, 7); };
  const $ = id => document.getElementById(id);
  const on = () => typeof _wstMode !== 'undefined' && _wstMode === 'ga4';
  const visible = () => { const p = $('page-wstrack'); return on() && p && !p.classList.contains('is-hidden'); };
  const rerender = () => { if (on() && typeof renderWsTrack === 'function') renderWsTrack(); };
  const ROLE = { old: ['Gốc cũ', 'o'], root: ['Gốc', 'g'], rootrun: ['Gốc · đang chạy', 'r'], '301': ['301', 'x'], run: ['Đang chạy', 'r'], dest: ['Đích lệnh 301', 'd'] };
  const dash = '<span class="g4-m">—</span>';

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
  const webById = id => (typeof websites !== 'undefined' ? websites : []).find(w => String(w.id) === String(id));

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

  let byHost = new Map(), byId = new Map(), LC = new Map();
  function index() {
    byHost = new Map(); byId = new Map(); LC = new Map();
    ((G.st && G.st.props) || []).forEach(p => {
      byId.set(p.id, p);
      (p.streams || []).forEach(s => { if (!s.host) return; const a = byHost.get(s.host) || []; if (!a.includes(p)) a.push(p); byHost.set(s.host, a); });
    });
  }

  function linkOf(w) {
    if (!G.st) return null;
    const m = G.st.links && G.st.links[w.id];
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
  const link = w => { if (!LC.has(w.id)) LC.set(w.id, linkOf(w)); return LC.get(w.id); };

  function series(rep, n) {
    const m = new Map((rep.days || []).map(d => [d[0], d]));
    const out = [], base = new Date(Date.now() + 7 * 3600e3);
    for (let k = n; k >= 1; k--) {
      const d = new Date(base); d.setUTCDate(d.getUTCDate() - k);
      const x = m.get(d.toISOString().slice(0, 10).replace(/-/g, ''));
      out.push([d, x ? x[1] : 0, x ? x[3] : 0, x ? x[2] : 0]);
    }
    return out;
  }

  function stat(w) {
    const L = link(w);
    if (!L) return null;
    const rep = G.reps[L.p.id];
    const o = { L, rep, rt: G.rt[L.p.id] };
    if (!rep || !rep.r) return o;
    const r = rep.r[RI[G.D]] || {};
    const mob = (r.dev || []).find(d => d[0] === 'mobile');
    const devT = (r.dev || []).reduce((t, d) => t + d[1], 0);
    return Object.assign(o, {
      r, u: r.u, du: r.pu ? (r.u - r.pu) / r.pu : null, s: r.s, o: r.ou, dO: r.pou ? (r.ou - r.pou) / r.pou : null,
      orgP: r.u ? r.ou / r.u : null, eng: r.s ? r.e / r.s : null, mob: devT ? (mob ? mob[1] : 0) / devT : null,
      lp: (r.lp && r.lp[0] && r.lp[0][0]) || '', spark: series(rep, 28).map(x => x[1]),
    });
  }

  function css() {
    if ($('g4css')) return;
    const s = document.createElement('style');
    s.id = 'g4css';
    s.textContent = `
:root{--g4s1:#257de0;--g4s2:#f47230;--g4s3:#00b894}
[data-theme=dark]{--g4s1:#338ced;--g4s2:#e76624;--g4s3:#00a888}
.g4-m{color:var(--t-fg-subtle)}
.g4-up{color:var(--t-success)}.g4-dn{color:var(--t-danger)}
.g4-dot{width:8px;height:8px;border-radius:50%;display:inline-block;background:var(--t-success)}
.g4-dot.z{background:var(--t-fg-subtle)}
.g4-seg{display:inline-flex;border:1px solid var(--t-border);border-radius:6px;overflow:hidden}
.g4-seg button{background:var(--t-subtle)!important;color:var(--t-fg)!important;border:0!important;border-radius:0!important;padding:5px 10px;cursor:pointer;font-size:12px}
.g4-seg button+button{border-left:1px solid var(--t-border)!important}
.g4-seg button.on{background:var(--t-accent3)!important;color:#fff!important}
.g4-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;background:var(--t-subtle2);border:1px solid var(--t-border);color:var(--t-fg-muted);font-size:12px;white-space:nowrap}
.g4-strip{display:flex;flex-wrap:wrap;gap:8px;padding:8px 16px;border-bottom:1px solid var(--t-border)}
.g4-kpi{flex:1 1 150px;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:8px;padding:8px 12px}
.g4-kpi .l{color:var(--t-fg-muted);font-size:11px}
.g4-kpi .v{font-size:19px;font-weight:600;color:var(--t-fg2);margin:2px 0 0;font-variant-numeric:tabular-nums}
.g4-kpi .d{font-size:11px;color:var(--t-fg-muted)}
.g4-ban{margin:8px 16px 0;background:var(--t-subtle);border:1px solid var(--t-warn,#9e6a03);border-radius:8px;padding:10px 14px;line-height:1.6;font-size:12px;color:var(--t-fg)}
.g4-ban b{color:var(--t-fg2)}
.g4-ban code{background:var(--t-canvas);border:1px solid var(--t-border);padding:1px 6px;border-radius:4px;color:var(--t-fg2)}
.g4-ban a{color:var(--t-accent)}
#wstTable td.g4c{padding:8px 6px;text-align:right;font-variant-numeric:tabular-nums;cursor:pointer;white-space:nowrap}
#wstTable td.g4c.l{text-align:left;color:var(--t-fg-muted);overflow:hidden;text-overflow:ellipsis}
#wstTable td.g4c.first{border-left:2px solid var(--t-border)}
.g4-btn{background:var(--t-muted)!important;color:var(--t-fg2)!important;border:1px solid var(--t-border)!important;border-radius:6px!important;padding:5px 11px;cursor:pointer;font-size:12px}
.g4-btn:hover{border-color:var(--t-border2)!important}
.g4-btn.pri{background:#238636!important;border-color:#2ea043!important;color:#fff!important}
.g4-btn.xs{padding:2px 7px;font-size:11px}
.g4-btn:disabled{opacity:.45;cursor:not-allowed}
.g4-tag{font-size:11px;padding:1px 7px;border-radius:4px;border:1px solid var(--t-border);color:var(--t-fg-muted)}
.g4-gid{font-family:ui-monospace,Consolas,monospace;font-size:12px;color:var(--t-fg2)}
.g4-ov{position:fixed;inset:0;background:rgba(1,4,9,.55);display:none;align-items:center;justify-content:center;z-index:3000}
.g4-ov.show{display:flex}
#g4Ov{z-index:3010}
.g4-md{background:var(--t-subtle);border:1px solid var(--t-border2);border-radius:10px;width:min(900px,94vw);max-height:92vh;display:flex;flex-direction:column;box-shadow:0 12px 40px rgba(0,0,0,.4);color:var(--t-fg);font-size:13px}
.g4-md.wide{width:min(1180px,96vw)}
.g4-md .mh{padding:12px 16px;border-bottom:1px solid var(--t-border);display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.g4-md .mh h2{font-size:15px;margin:0;color:var(--t-fg2)}
.g4-md .mh .sub{color:var(--t-fg-muted);font-size:12px;width:100%}
.g4-md .mb{overflow:auto}
.g4-md table{border-collapse:collapse;width:100%}
.g4-md td,.g4-md th{padding:8px 14px;border-bottom:1px solid var(--t-muted);text-align:left;white-space:nowrap;background:none}
.g4-md th{color:var(--t-fg-muted);font-size:11px;font-weight:600}
.g4-md .n{text-align:right;font-variant-numeric:tabular-nums}
.g4-md tr.pick{cursor:pointer}
.g4-md tr.pick:hover{background:color-mix(in srgb,var(--t-accent) 7%,transparent)}
.g4-md tr.pick.on{background:color-mix(in srgb,var(--t-accent) 15%,transparent)}
.g4-md tr.no td{color:var(--t-fg-subtle)}
.g4-md .mf{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 16px;border-top:1px solid var(--t-border)}
.g4-md .mf input{background:var(--t-canvas)!important;border:1px solid var(--t-border)!important;color:var(--t-fg)!important;border-radius:6px;padding:6px 10px;font-size:13px;width:230px}
.g4-md .err{color:var(--t-danger);font-size:12px;width:100%}
.g4-sp{flex:1}
.g4-role{font-size:11px;padding:1px 7px;border-radius:4px;border:1px solid var(--t-border);color:var(--t-fg-muted)}
.g4-role.g{color:var(--t-done);border-color:var(--t-done)}.g4-role.r{color:var(--t-success);border-color:var(--t-success)}.g4-role.d{color:var(--t-accent);border-color:var(--t-accent)}
.g4-grid{display:grid;grid-template-columns:2fr 1fr}
.g4-pane{padding:12px 14px;border-right:1px solid var(--t-border);border-bottom:1px solid var(--t-border);min-width:0}
.g4-pane:nth-child(2n){border-right:0}
.g4-pane h3{font-size:11px;font-weight:600;color:var(--t-fg-muted);margin:0 0 8px;text-transform:uppercase;letter-spacing:.3px}
.g4-pane .g4-mini td,.g4-pane .g4-mini th{padding:5px 6px;font-size:12px}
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
.g4-hb .fl{height:12px;background:var(--g4s1)!important;border-radius:0 4px 4px 0;min-width:2px}
.g4-hb .n{text-align:right;color:var(--t-fg2);font-variant-numeric:tabular-nums}
.g4-stack{display:flex;height:14px;gap:2px;margin:6px 0 8px}
.g4-stack div{height:14px}
.g4-stack .g4c1{background:var(--g4s1)!important}.g4-stack .g4c2{background:var(--g4s2)!important}.g4-stack .g4c3{background:var(--g4s3)!important}
.g4-stack div:first-child{border-radius:4px 0 0 4px}.g4-stack div:last-child{border-radius:0 4px 4px 0}
.g4-wk{display:flex;flex-wrap:wrap;gap:8px;padding:10px 14px;border-bottom:1px solid var(--t-border)}
`;
    document.head.appendChild(s);
  }

  function overlays() {
    if ($('g4Ov')) return;
    const d = document.createElement('div');
    d.innerHTML = `<div class="g4-ov" id="g4Ov"><div class="g4-md">
    <div class="mh"><h2 id="g4MT"></h2><div class="sub">Chuỗi 301 của web này, từ gốc tới domain đang chạy. Chọn domain đã gắn mã GA4 (property có data stream trùng domain đó).</div></div>
    <div class="mb"><table id="g4MTb"></table></div>
    <div class="mf"><span style="color:var(--t-fg-muted);font-size:12px">Không thấy trong danh sách? Nhập tay</span><input id="g4MIn" placeholder="G-XXXXXXX hoặc Property ID"><span class="g4-sp"></span><button type="button" class="g4-btn" id="g4MAuto" style="display:none">↺ Về tự dò</button><button type="button" class="g4-btn" id="g4MX">Hủy</button><button type="button" class="g4-btn pri" id="g4MOk" disabled>Gắn</button><div class="err" id="g4MErr"></div></div>
  </div></div>
  <div class="g4-ov" id="g4DOv"><div class="g4-md wide">
    <div class="mh"><h2 id="g4DT"></h2><span class="g4-tag" id="g4DP"></span><span class="g4-sp"></span><button type="button" class="g4-btn" id="g4DRe">Đổi domain gắn mã</button><button type="button" class="g4-btn" id="g4DX">Đóng</button></div>
    <div class="mb">
      <div class="g4-wk" id="g4DK"></div>
      <div class="g4-grid">
        <div class="g4-pane"><h3>Người dùng theo ngày</h3><div class="g4-lg"><span><i style="background:var(--g4s1)"></i>Tất cả</span><span><i style="background:var(--g4s2)"></i>Organic Search</span></div><div class="g4-chart" id="g4CL"></div></div>
        <div class="g4-pane"><h3>Kênh (phiên)</h3><div id="g4CH"></div><h3 style="margin-top:14px">Thiết bị (người dùng)</h3><div class="g4-lg"><span><i class="sq" style="background:var(--g4s1)"></i>Mobile</span><span><i class="sq" style="background:var(--g4s2)"></i>Desktop</span><span><i class="sq" style="background:var(--g4s3)"></i>Tablet</span></div><div id="g4DV"></div></div>
        <div class="g4-pane"><h3>Trang đích top (Organic Search)</h3><table class="g4-mini" id="g4LP"></table></div>
        <div class="g4-pane"><h3>Quốc gia</h3><table class="g4-mini" id="g4CO"></table><h3 style="margin-top:14px">Đang online (30 phút)</h3><div id="g4RT" style="font-size:20px;font-weight:600;color:var(--t-fg2)"></div></div>
      </div>
    </div>
  </div></div>`;
    while (d.firstChild) document.body.appendChild(d.firstChild);
    $('g4MX').onclick = closePick;
    $('g4Ov').onclick = e => { if (e.target.id === 'g4Ov') closePick(); };
    $('g4MIn').oninput = () => { if ($('g4MIn').value.trim()) { G.mp = null; markPick(); } okState(); };
    $('g4MOk').onclick = () => savePick(false);
    $('g4MAuto').onclick = () => savePick(true);
    $('g4DX').onclick = closeDet;
    $('g4DOv').onclick = e => { if (e.target.id === 'g4DOv') closeDet(); };
    $('g4DRe').onclick = () => { const w = webById(G.det); if (w) openPick(w); };
    window.addEventListener('resize', () => { if (G.det != null) detail(); });
  }

  async function load() {
    if (G.loading) return G.loading;
    G.loading = (async () => {
      const st = await api('state');
      if (st.error) { G.st = G.st || { props: [], links: {}, err: st.error }; }
      else { G.st = st; index(); }
      const ids = [...new Set(webs().map(link).filter(Boolean).map(L => L.p.id))].filter(id => !G.reps[id] || (G.st.at && G.reps[id].at < G.st.at - 600000));
      if (ids.length) { const j = await api('rep?ids=' + ids.join(',')); if (j.reps) Object.assign(G.reps, j.reps); }
      if (G.st.syncing) startPoll();
    })();
    try { await G.loading; } finally { G.loading = null; }
  }

  async function loadRt() {
    clearTimeout(G.rtT);
    if (!visible() || !G.st) return;
    const ids = [...new Set(webs().map(link).filter(Boolean).map(L => L.p.id))];
    if (ids.length) { const j = await api('rt?ids=' + ids.join(',')); if (j.rt) { Object.assign(G.rt, j.rt); rerender(); if (G.det != null) detail(); } }
    G.rtT = setTimeout(loadRt, 120000);
  }

  function startPoll() {
    clearTimeout(G.poll);
    G.poll = setTimeout(async () => {
      const st = await api('state');
      if (st.error) return;
      const was = G.st && G.st.syncing;
      G.st = st; index();
      if (!st.syncing && was) { G.reps = {}; await load(); rerender(); loadRt(); return; }
      applyUI();
      if (st.syncing) startPoll();
    }, 3000);
  }

  async function syncNow() {
    const b = $('g4SyncBtn'); if (b) b.disabled = true;
    const st = await api('sync', {});
    if (st.error) { if (b) b.disabled = false; if (typeof toast === 'function') toast(st.error, '#e74c3c'); return; }
    G.st = st; index(); applyUI(); startPoll();
  }

  function delta(v) {
    if (v == null || !isFinite(v)) return dash;
    return '<span class="' + (v >= 0 ? 'g4-up' : 'g4-dn') + '">' + (v >= 0 ? '▲ ' : '▼ ') + pct(Math.abs(v)) + '</span>';
  }

  function spark(a) {
    if (!a || !a.length || !a.some(v => v > 0)) return dash;
    const W = 84, H = 24, mx = Math.max(...a), mn = Math.min(...a);
    const pts = a.map((v, k) => [(k / (a.length - 1)) * (W - 4) + 2, H - 3 - ((v - mn) / (mx - mn || 1)) * (H - 6)]);
    const l = pts[pts.length - 1];
    return '<svg width="' + W + '" height="' + H + '" style="vertical-align:middle"><title>28 ngày: ' + fmt(mn) + ' – ' + fmt(mx) + ' người dùng/ngày</title><path d="' + pts.map((p, k) => (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('') + '" fill="none" stroke="var(--g4s1)" stroke-width="1.5" stroke-linejoin="round"/><circle cx="' + l[0] + '" cy="' + l[1] + '" r="2.5" fill="var(--g4s1)"/></svg>';
  }

  const midOf = L => ((L.p.streams || []).find(x => x.host === L.host) || (L.p.streams || [])[0] || {}).mid || '';
  const rtCell = rt => !rt ? '<span class="g4-m">…</span>' : rt.n == null ? '<span class="g4-m" title="' + esc(rt.err || '') + '">—</span>' : '<span style="display:inline-flex;align-items:center;gap:5px"><span class="g4-dot' + (rt.n ? '' : ' z') + '"></span>' + fmt(rt.n) + '</span>';

  const COLS = [['g_rt', 'Online'], ['g_u', 'Người dùng'], ['g_du', 'Δ kỳ trước'], ['g_s', 'Phiên'], ['g_o', 'ND Organic'], ['g_dO', 'Δ Organic'], ['g_orgP', '% Organic'], ['g_eng', 'Tương tác'], ['g_mob', 'Mobile'], ['', '28 ngày'], ['', 'Trang đích top'], ['', '']];

  function headRight() {
    css();
    G.acc = [];
    LC = new Map();
    const ind = k => typeof wstGetSortIndicator === 'function' ? wstGetSortIndicator(k) : '';
    return COLS.map((c, i) => c[0]
      ? '<th onclick="wstHandleSort(\'' + c[0] + '\')" style="padding:8px 6px;text-align:right;font-size:11px;white-space:nowrap;cursor:pointer;user-select:none' + (i === 0 ? ';border-left:2px solid var(--t-border)' : '') + '">' + c[1] + ind(c[0]) + '</th>'
      : '<th style="padding:8px 6px;text-align:left;font-size:11px;white-space:nowrap">' + c[1] + '</th>').join('');
  }

  function rowRight(w) {
    if (!G.st) return '<td colspan="12" style="padding:8px 6px;text-align:center;color:var(--t-fg-muted);border-left:2px solid var(--t-border)">⏳ Đang tải GA4…</td>';
    const s = stat(w);
    if (!s) return `<td colspan="10" class="g4c l first" data-g4-pick="${w.id}" style="color:var(--t-fg-subtle)"><span class="g4-tag">⚪ Chưa gắn GA4</span> &nbsp;chưa tìm thấy property · bấm để chọn domain có mã trong chuỗi 301</td><td colspan="2" style="padding:8px 6px;text-align:right"><button type="button" class="g4-btn xs" data-g4-pick="${w.id}" style="white-space:nowrap">Gắn property</button></td>`;
    if (s.u == null) return `<td colspan="11" class="g4c l first" data-g4-det="${w.id}" style="color:var(--t-fg-subtle)">${esc(s.L.p.name)} · <span class="g4-gid">${esc(midOf(s.L) || s.L.p.id)}</span> · ${s.L.p.err ? '⚠️ ' + esc(s.L.p.err) : 'chưa có số liệu, chờ đồng bộ'}</td><td style="padding:8px 2px;text-align:center"><button type="button" class="g4-btn xs" data-g4-pick="${w.id}" title="Đổi domain gắn mã">⚙</button></td>`;
    G.acc.push(s);
    const td = (v, k) => `<td class="g4c${k || ''}" data-g4-det="${w.id}">${v}</td>`;
    return td(rtCell(s.rt), ' first') + td(fmt(s.u)) + td(delta(s.du)) + td(fmt(s.s)) + td(fmt(s.o)) + td(delta(s.dO)) + td(pct(s.orgP)) + td(pct(s.eng)) + td(pct(s.mob))
      + `<td class="g4c l" data-g4-det="${w.id}">${spark(s.spark)}</td>`
      + `<td class="g4c l" data-g4-det="${w.id}" title="${esc(s.lp)}">${esc(s.lp) || dash}</td>`
      + `<td style="padding:8px 2px;text-align:center"><button type="button" class="g4-btn xs" data-g4-det="${w.id}" title="Xem chi tiết GA4 · ${esc(s.L.p.name)}">📊</button></td>`;
  }

  function sortVal(w, key) {
    const s = stat(w);
    if (!s) return -2;
    if (key === 'g_rt') return s.rt && s.rt.n != null ? s.rt.n : -1;
    const v = s[key.slice(2)];
    return v == null || !isFinite(v) ? -1 : v;
  }

  function keep(w) {
    if (G.F === 'all' || !G.st) return true;
    const L = linkOf(w);
    return G.F === 'ga' ? !!L : !L;
  }

  function colgroup() { return { LEFT: [2.5, 13, 12, 5, 7.5], RIGHT: [4.5, 6, 5.5, 5.5, 6, 5.5, 5, 5, 4.5, 6.5, 4, 2.5] }; }

  function toolbarHtml() {
    const st = G.st || {};
    const n = webs().length, k = webs().filter(w => link(w)).length;
    return '<span class="g4-seg">' + [[1, 'Hôm qua'], [7, '7 ngày'], [28, '28 ngày'], [90, '90 ngày']].map(x => '<button type="button" data-g4-d="' + x[0] + '" class="' + (G.D === x[0] ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</span>'
      + '<span class="g4-seg">' + [['all', 'Tất cả'], ['ga', 'Có GA4'], ['none', 'Chưa gắn']].map(x => '<button type="button" data-g4-f="' + x[0] + '" class="' + (G.F === x[0] ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</span>'
      + '<span class="g4-chip" id="g4Cnt"><span class="g4-dot"></span>Đã gắn <b style="color:var(--t-fg2)">' + k + '/' + n + '</b> · ' + ((st.props || []).length) + ' property</span>'
      + '<span class="g4-chip" id="g4Sync">' + (st.syncing ? 'Đang đồng bộ ' + (st.total ? st.done + '/' + st.total + ' property' : '…') : st.at ? 'Đồng bộ lúc ' + tsHm(st.at) : 'Chưa đồng bộ') + '</span>'
      + '<button type="button" class="btn btn-outline btn-sm" id="g4SyncBtn" data-g4-a="sync"' + (st.syncing ? ' disabled' : '') + '>⟳ Đồng bộ GA4</button>';
  }

  function bannerHtml() {
    const st = G.st;
    if (!st) return '';
    const sa = st.sa ? `<code>${esc(st.sa)}</code> <button type="button" class="g4-btn xs" data-g4-a="copy">Copy</button>` : '';
    const step2 = `Thêm service account ${sa} vào GA4: <b>Quản trị → Quản lý quyền truy cập tài khoản → ＋ → Thêm người dùng</b>, vai trò <b>Người xem</b>. Thêm ở cấp <b>tài khoản</b> thì thấy hết mọi property trong tài khoản đó; mỗi tài khoản GA4 thêm 1 lần.`;
    let h = '';
    if (st.err && !st.sa) h = `<b>⚠️ Chưa dùng được GA4:</b> ${esc(st.err)}`;
    else if (st.code === 'SERVICE_DISABLED') h = `<b>⚠️ Google Cloud chưa bật API GA4 cho project <code>${esc(st.project)}</code>.</b><br>1. Bật 2 API (bấm Enable ở mỗi trang): <a href="https://console.cloud.google.com/apis/library/analyticsadmin.googleapis.com?project=${encodeURIComponent(st.project)}" target="_blank" rel="noopener">Google Analytics Admin API</a> · <a href="https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com?project=${encodeURIComponent(st.project)}" target="_blank" rel="noopener">Google Analytics Data API</a><br>2. ${step2}<br>3. Bấm <b>⟳ Đồng bộ GA4</b>.`;
    else if (st.err) h = `<b>⚠️ Lần đồng bộ gần nhất lỗi:</b> ${esc(st.err)}`;
    else if (!st.at && !st.syncing) h = `<b>Chưa đồng bộ GA4 lần nào.</b> ${step2} Xong bấm <b>⟳ Đồng bộ GA4</b>.`;
    else if (st.at && !(st.props || []).length) h = `<b>Service account chưa thấy property GA4 nào.</b> ${step2} Xong bấm <b>⟳ Đồng bộ GA4</b>.`;
    return h ? '<div class="g4-ban" id="g4Ban">' + h + '</div>' : '';
  }

  function kpiHtml() {
    const seen = new Set(), L = [];
    G.acc.forEach(s => { if (!seen.has(s.L.p.id)) { seen.add(s.L.p.id); L.push(s); } });
    const sum = f => L.reduce((t, s) => t + (f(s) || 0), 0);
    const U = sum(s => s.u), PU = sum(s => s.r.pu), S = sum(s => s.s), O = sum(s => s.o), PO = sum(s => s.r.pou), E = sum(s => s.r.e);
    const RT = L.reduce((t, s) => t + ((s.rt && s.rt.n) || 0), 0);
    const lab = G.D === 1 ? 'hôm qua' : G.D + ' ngày';
    return '<div class="g4-strip" id="g4Kpis">' + [
      ['Người dùng · ' + lab, fmt(U), delta(PU ? (U - PU) / PU : null) + ' so với kỳ trước'],
      ['Phiên · ' + lab, fmt(S), U ? (S / U).toFixed(2).replace('.', ',') + ' phiên/người' : '—'],
      ['Người dùng Organic Search', fmt(O), delta(PO ? (O - PO) / PO : null) + ' · ' + pct(U ? O / U : null) + ' người dùng'],
      ['Tỷ lệ tương tác', pct(S ? E / S : null), 'phiên có tương tác / tổng phiên'],
      ['Đang online', '<span style="display:inline-flex;align-items:center;gap:6px"><span class="g4-dot"></span>' + fmt(RT) + '</span>', '30 phút gần nhất · ' + L.length + ' web đang hiện'],
    ].map(k => '<div class="g4-kpi"><div class="l">' + k[0] + '</div><div class="v">' + k[1] + '</div><div class="d">' + k[2] + '</div></div>').join('') + '</div>';
  }

  function applyUI() {
    css();
    const isOn = on();
    ['seo', 'budget', 'ga4'].forEach(k => {
      const b = $('wstModeBtn_' + k);
      if (!b) return;
      const me = k === _wstMode;
      b.style.setProperty('background', me ? '#e74c3c' : 'var(--t-subtle)', 'important');
      b.style.setProperty('color', me ? '#ffffff' : 'var(--t-fg-muted)', 'important');
      b.style.setProperty('border-radius', '0', 'important');
      b.style.setProperty('border', '0', 'important');
      b.style.fontWeight = me ? '700' : '500';
      b.style.cursor = me ? 'default' : 'pointer';
    });
    const tools = $('wstToolsGa4'), bar = $('g4Bar');
    if (tools) { tools.style.display = isOn ? 'flex' : 'none'; if (isOn) tools.innerHTML = toolbarHtml(); }
    if (bar) { bar.style.display = isOn ? 'block' : 'none'; if (isOn) bar.innerHTML = bannerHtml() + (G.st ? kpiHtml() : '<div class="g4-strip" style="color:var(--t-fg-muted);font-size:12px">⏳ Đang tải GA4…</div>'); }
  }

  function afterRender() { if (on()) applyUI(); }

  function enter() {
    css(); overlays();
    load().then(() => { rerender(); loadRt(); });
  }

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-g4-d],[data-g4-f],[data-g4-a],[data-g4-det],[data-g4-pick]');
    if (!t) return;
    if (t.dataset.g4D) { G.D = +t.dataset.g4D; saveUi(); rerender(); if (G.det != null) detail(); return; }
    if (t.dataset.g4F) { G.F = t.dataset.g4F; saveUi(); rerender(); return; }
    if (t.dataset.g4Pick) { const w = webById(t.dataset.g4Pick); if (w) openPick(w); return; }
    if (t.dataset.g4Det) { const w = webById(t.dataset.g4Det); if (w) openDet(w); return; }
    const a = t.dataset.g4A;
    if (a === 'sync') syncNow();
    else if (a === 'copy') { try { navigator.clipboard.writeText(G.st.sa); if (typeof toast === 'function') toast('Đã copy email service account'); } catch (x) {} }
  });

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
      g += `<circle cx="${x(n - 1)}" cy="${y(s.v[n - 1])}" r="4" fill="${s.c}" stroke="var(--t-subtle)" stroke-width="2"/>`;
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

  function openDet(w) { overlays(); G.det = w.id; $('g4DOv').classList.add('show'); detail(); }
  function closeDet() { G.det = null; const o = $('g4DOv'); if (o) o.classList.remove('show'); }

  function detail() {
    const w = webById(G.det);
    LC.delete(w && w.id);
    const s = w && stat(w);
    if (!w || !s) { closeDet(); return; }
    const c = cur301(w);
    $('g4DT').textContent = (w.brand ? w.brand + ' · ' : '') + hn((c || w).url) + (c ? ' ← gốc ' + hn(w.url) : '');
    $('g4DP').innerHTML = esc(s.L.p.name) + ' · <span class="g4-gid">' + esc(midOf(s.L) || 'property ' + s.L.p.id) + '</span> · ghép qua <b>' + esc(s.L.host || '—') + '</b> (' + (s.L.by === 'auto' ? 'tự dò' : s.L.by === 'manual' ? 'nhập tay' : 'chọn tay') + ')';
    const none = '<span class="g4-m" style="font-size:12px">Chưa có số liệu</span>';
    if (!s.rep || !s.rep.r) { ['g4DK', 'g4CL', 'g4CH', 'g4DV', 'g4LP', 'g4CO', 'g4RT'].forEach(id => $(id).innerHTML = none); return; }
    const r = s.r, lab = G.D === 1 ? 'hôm qua' : G.D + ' ngày';
    $('g4DK').innerHTML = [
      ['Người dùng · ' + lab, fmt(s.u), delta(s.du) + ' so với kỳ trước'], ['Phiên', fmt(s.s), pct(s.eng) + ' tương tác'],
      ['Người dùng Organic', fmt(s.o), delta(s.dO) + ' · ' + pct(s.orgP)], ['Lượt xem trang', fmt(r.v), r.s ? (r.v / r.s).toFixed(2).replace('.', ',') + ' trang/phiên' : '—'], ['Mobile', pct(s.mob), 'tỷ lệ người dùng'],
    ].map(k => '<div class="g4-kpi"><div class="l">' + k[0] + '</div><div class="v">' + k[1] + '</div><div class="d">' + k[2] + '</div></div>').join('');
    const sr = series(s.rep, Math.max(G.D, 7));
    lineChart($('g4CL'), [{ n: 'Tất cả', c: 'var(--g4s1)', v: sr.map(x => x[1]) }, { n: 'Organic', c: 'var(--g4s2)', v: sr.map(x => x[2]) }], sr.map(x => x[0]));
    const ch = (r.ch || []).slice(0, 7), cm = Math.max(1, ...ch.map(x => x[2]));
    $('g4CH').innerHTML = ch.length ? ch.map(x => `<div class="g4-hb" title="${esc(x[0])}: ${fmt(x[2])} phiên (${pct(r.s ? x[2] / r.s : null)})"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x[0])}</span><div class="tr"><div class="fl" style="width:${(x[2] / cm * 100).toFixed(1)}%"></div></div><span class="n">${fmt(x[2])}</span></div>`).join('') : none;
    const dt = (r.dev || []).reduce((t, d) => t + d[1], 0);
    const DV = [['mobile', 'Mobile', 'g4c1'], ['desktop', 'Desktop', 'g4c2'], ['tablet', 'Tablet', 'g4c3']].map(d => { const f = (r.dev || []).find(x => x[0] === d[0]); return [d[1], dt ? (f ? f[1] : 0) / dt : 0, d[2]]; });
    $('g4DV').innerHTML = dt ? '<div class="g4-stack">' + DV.filter(d => d[1] > 0).map(d => `<div class="${d[2]}" style="width:${(d[1] * 100).toFixed(2)}%" title="${d[0]}: ${pct(d[1])}"></div>`).join('') + '</div><div style="font-size:12px;color:var(--t-fg-muted)">' + DV.map(d => d[0] + ' <b style="color:var(--t-fg2)">' + pct(d[1]) + '</b>').join(' · ') + '</div>' : none;
    $('g4LP').innerHTML = '<tr><th>Trang</th><th class="n">Phiên</th><th class="n">Tương tác</th></tr>' + ((r.lp || []).slice(0, 8).map(x => `<tr><td style="max-width:380px;overflow:hidden;text-overflow:ellipsis" title="${esc(x[0])}">${esc(x[0] || '(not set)')}</td><td class="n">${fmt(x[1])}</td><td class="n">${pct(x[1] ? x[2] / x[1] : null)}</td></tr>`).join('') || '<tr><td colspan="3" class="g4-m">Không có dữ liệu</td></tr>');
    $('g4CO').innerHTML = '<tr><th>Quốc gia</th><th class="n">Người dùng</th><th class="n">%</th></tr>' + ((r.co || []).slice(0, 6).map(x => `<tr><td>${esc(x[0])}</td><td class="n">${fmt(x[1])}</td><td class="n">${pct(r.u ? x[1] / r.u : null)}</td></tr>`).join('') || '<tr><td colspan="3" class="g4-m">Không có dữ liệu</td></tr>');
    const rt = s.rt;
    $('g4RT').innerHTML = !rt ? '…' : rt.n == null ? '<span class="g4-m" style="font-size:12px">Không đọc được: ' + esc(rt.err || '') + '</span>' : '<span style="display:inline-flex;align-items:center;gap:6px"><span class="g4-dot" style="width:10px;height:10px"></span>' + fmt(rt.n) + ' người</span>' + (rt.top && rt.top[0] ? ' <span style="font-size:12px;color:var(--t-fg-muted);font-weight:400">đang xem nhiều nhất: ' + esc(rt.top[0][0]) + '</span>' : '');
  }

  function openPick(w) {
    overlays();
    G.mw = w; G.mp = null; G.mc = [];
    LC.delete(w.id);
    const c = chain(w), cur = (G.st && G.st.links && G.st.links[w.id]) || null, now = link(w);
    $('g4MT').textContent = 'Gắn GA4 cho ' + (w.brand ? w.brand + ' · ' : '') + hn(w.url);
    $('g4MIn').value = ''; $('g4MErr').textContent = '';
    $('g4MAuto').style.display = cur ? '' : 'none';
    const rowsH = [];
    c.list.forEach((z, k) => {
      const ps = (byHost.get(z.h) || []).map(p => [p, z.h, false]);
      const near = [];
      byHost.forEach((L, sh) => { if (sh !== z.h && (sh.endsWith('.' + z.h) || z.h.endsWith('.' + sh))) L.forEach(p => near.push([p, sh, true])); });
      const all = ps.concat(near);
      const role = ROLE[z.role] || ROLE['301'];
      const lead = `<td><span class="g4-m" style="padding-right:4px">${k ? '↳' : ''}</span>${esc(z.h)}</td><td><span class="g4-role ${role[1]}">${role[0]}</span></td>`;
      if (!all.length) { rowsH.push(`<tr class="no"><td></td>${lead}<td>— không có property nào</td><td class="n"></td></tr>`); return; }
      all.forEach(([p, sh, nr]) => {
        const i = G.mc.push({ h: z.h, p }) - 1;
        const isOn = now && now.p.id === p.id && now.host === z.h;
        if (isOn) G.mp = i;
        const mid = ((p.streams.find(s => s.host === sh) || {}).mid || '') + (nr ? ' · gần khớp: stream ' + sh : '');
        const u = p.u7 == null ? '<span class="g4-m">chưa đồng bộ</span>' : p.u7 ? fmt(p.u7) : '<span class="g4-m">0 · không có dữ liệu</span>';
        rowsH.push(`<tr class="pick${isOn ? ' on' : ''}" data-i="${i}"><td><input type="radio" name="g4mp"${isOn ? ' checked' : ''}></td>${lead}<td>${esc(p.name)} · <span class="g4-gid">${esc(mid)}</span><div class="g4-m" style="font-size:11px">${esc(p.acct)} · property ${esc(p.id)}</div></td><td class="n">${u}</td></tr>`);
      });
    });
    $('g4MTb').innerHTML = '<tr><th></th><th>Domain trong chuỗi</th><th>Vai trò</th><th>Property GA4 khớp</th><th class="n">Người dùng 7 ngày</th></tr>' + rowsH.join('');
    $('g4MTb').querySelectorAll('tr.pick').forEach(tr => tr.onclick = () => { G.mp = +tr.dataset.i; $('g4MIn').value = ''; markPick(); okState(); });
    okState();
    $('g4Ov').classList.add('show');
  }
  function markPick() { $('g4MTb').querySelectorAll('tr.pick').forEach(z => { const isOn = +z.dataset.i === G.mp; z.classList.toggle('on', isOn); z.querySelector('input').checked = isOn; }); }
  function okState() { $('g4MOk').disabled = G.mp == null && !/^(G-[A-Z0-9]{4,}|(properties\/)?\d{5,})$/i.test($('g4MIn').value.trim()); }
  function closePick() { $('g4Ov').classList.remove('show'); G.mw = null; }

  async function savePick(auto) {
    const w = G.mw;
    if (!w) return;
    let body;
    if (auto) body = { wid: w.id, pid: '' };
    else if (G.mp != null) body = { wid: w.id, pid: G.mc[G.mp].p.id, host: G.mc[G.mp].h, by: 'pick' };
    else body = { wid: w.id, pid: $('g4MIn').value.trim(), host: '', by: 'manual' };
    $('g4MOk').disabled = true; $('g4MErr').textContent = '';
    const j = await api('link', body);
    if (j.error) { $('g4MErr').textContent = '⚠️ ' + j.error; okState(); return; }
    G.st.links = j.links || {};
    LC.delete(w.id);
    closePick();
    const L = link(w);
    if (L && !G.reps[L.p.id]) { const r = await api('rep?ids=' + L.p.id); if (r.reps) Object.assign(G.reps, r.reps); }
    rerender();
    loadRt();
    if (L) openDet(w); else closeDet();
  }

  window.G4 = { enter, applyUI, afterRender, headRight, rowRight, sortVal, keep, colgroup, _G: G };
})();
