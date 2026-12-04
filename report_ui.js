(function () {
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const hn = u => String(u || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/\.+$/, '').replace(/^www\./, '');
  const btn = x => 'background:var(--t-muted);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:6px 12px;font-size:12px;cursor:pointer;font-family:inherit;' + (x || '');
  const pri = 'background:var(--t-accent);color:#fff;border-color:var(--t-accent)';
  const inp = 'background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:6px 8px;font-size:13px;font-family:inherit;box-sizing:border-box';
  const box = 'background:var(--t-subtle);border:1px solid var(--t-border);border-radius:10px;padding:12px 14px;margin-bottom:12px';
  const CHIPS = ['Mới mở bot', 'Tín hiệu kém', 'Có tín hiệu', 'Theo dõi thêm', 'Đang trỏ theo trend', 'Có đăng ký', 'Cắn key phụ', 'Mất gốc', 'Đang build lại gốc', 'Nhận lại', 'Đang audit', 'Bổ sung content + DV'];
  const DAYS = [5, 10, 15, 20, 25, 30];
  const ST_CLR = { 'Tốt': 'var(--t-success)', 'CMB': 'var(--t-warn)', 'Lỗi web': 'var(--t-danger)' };
  const S = { st: null, buys: null, err: '', date: '', dirty: false, view: '', focus: null, sig: '', timer: null, saveT: {}, loading: null };
  let root = null;

  async function api(p, body) {
    const r = await fetch(p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    let d = {};
    try { d = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error(d.detail || d.error || ('Lỗi ' + r.status));
    return d;
  }
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => ymd(new Date());
  const vnDate = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[3] + '/' + m[2] + '/' + m[1] : s; };
  const lastDay = (y, m) => new Date(y, m, 0).getDate();
  function rptDays(y, m) {
    const L = lastDay(y, m);
    return [...new Set(DAYS.map(d => Math.min(d, L)))];
  }
  function nextRpt(s) {
    const [y, m, d] = s.split('-').map(Number);
    const n = rptDays(y, m).find(x => x >= d);
    if (n) return ymd(new Date(y, m - 1, n));
    return ymd(new Date(y, m, rptDays(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1)[0]));
  }

  function wsList() {
    const W = typeof websites !== 'undefined' && Array.isArray(websites) ? websites : [];
    const T = typeof siteTracking !== 'undefined' && Array.isArray(siteTracking) ? siteTracking : [];
    const cur = typeof wstCurrent301Site === 'function' ? wstCurrent301Site : (w => w);
    const seen = new Set();
    return T.map(t => W.find(w => w.id === t.wsId)).filter(w => w && !w.mergeInto && !seen.has(w.id) && seen.add(w.id)).map(w => {
      const c = cur(w) || w;
      return { k: String(w.id), w, host: hn(c.url) || hn(w.url), root: hn(w.url), brand: w.brand || '', status: w.status || '' };
    });
  }
  const siteOf = k => (S.st && S.st.sites[k]) || {};

  function kho() {
    const b = S.buys || {};
    const g = b.grp || '';
    const list = (b.batches || []).filter(x => !g || x.grp === g);
    const ds = new Map();
    list.forEach(x => (x.ds || []).forEach(d => { if (!ds.has(d.d)) ds.set(d.d, d); }));
    const all = [...ds.values()];
    return { grp: g, buy: all.length, used: all.filter(d => d.u).length };
  }

  function numbers(L) {
    const k = kho();
    const sites = (S.st && S.st.sites) || {};
    const inList = new Set(L.map(x => x.k));
    const recv = Object.keys(sites).filter(x => sites[x].recv);
    return { seo: L.length, buy: k.buy, used: k.used, grp: k.grp, recv: recv.length, recvSeo: recv.filter(x => inList.has(x)).length, cmb: L.filter(x => x.status === 'CMB').length };
  }

  function planOf(d) {
    const m = String(d || '').slice(0, 7);
    const p = S.st && S.st.plans[m];
    return p != null ? p : (S.st ? S.st.defPlan : '');
  }

  function gen() {
    const L = wsList();
    const N = numbers(L);
    const cfg = (S.st && S.st.cfg) || {};
    const lines = L.map(x => { const n = (siteOf(x.k).note || '').trim(); return x.host + (n ? ' - ' + n : ''); });
    return [
      'Tên nhân viên : ' + (cfg.name || ''),
      vnDate(S.date),
      '',
      '1. Domain :',
      'Số lượng domain đang SEO hiện tại : ' + N.seo,
      ...lines,
      '',
      'Số lượng domain 301 đã mua : ' + N.buy,
      'Số lượng domain 301 đã dùng : ' + N.used,
      'Số lượng domain nhận lại các bạn đã nghỉ : ' + N.recv,
      'Số lượng domain nhận lại các bạn đã nghỉ đang SEO : ' + N.recvSeo,
      '2. Tiến độ SEO : ',
      'Dự án chưa mở bot : ' + N.cmb,
      'Tiến độ dự án chưa mở bot : ' + (cfg.prog || '0'),
      '3. Kế hoạch dự kiến trong tháng',
      planOf(S.date).replace(/\s+$/, ''),
      '',
      'Link báo cáo ( cập nhật chính xác tới thời điển báo cáo )',
      cfg.link || ''
    ].join('\n');
  }

  function q(s) { return root.querySelector(s); }

  function refreshOut() {
    if (!root || !S.st) return;
    const L = wsList();
    const N = numbers(L);
    const set = (k, v) => { const e = root.querySelector('[data-n="' + k + '"]'); if (e) e.textContent = v; };
    set('seo', N.seo); set('buy', N.buy); set('used', N.used); set('recv', N.recv); set('recvSeo', N.recvSeo); set('cmb', N.cmb);
    const ta = q('[data-k="out"]');
    if (ta && !S.dirty && !S.view) ta.value = gen();
    const w = q('[data-k="dirty"]');
    if (w) w.hidden = !S.dirty && !S.view;
    if (w) w.innerHTML = S.view ? '👁 Đang xem báo cáo đã lưu ngày ' + esc(vnDate(S.view)) + '. Bấm ↻ Tạo lại để quay về số liệu hiện tại.' : '✏️ Bạn đã sửa tay nội dung. Đổi dữ liệu phía trên sẽ không ghi đè, bấm ↻ Tạo lại để lấy lại theo dữ liệu.';
  }

  function rowHtml(x) {
    const s = siteOf(x.k);
    const moved = s.note && s.h && s.h !== x.host;
    const clr = ST_CLR[x.status] || 'var(--t-fg-muted)';
    return '<tr data-row="' + esc(x.k) + '" style="border-top:1px solid var(--t-border)">'
      + '<td style="padding:7px 8px;vertical-align:top"><div style="font-weight:600;word-break:break-all">' + esc(x.host) + '</div>'
      + '<div style="font-size:11px;color:var(--t-fg-muted)">' + esc(x.brand) + (x.root !== x.host ? ' · gốc ' + esc(x.root) : '') + '</div>'
      + (moved ? '<div style="font-size:11px;color:var(--t-warn)">⚠ Ghi chú viết cho ' + esc(s.h) + ', domain đã đổi, kiểm lại</div>' : '') + '</td>'
      + '<td style="padding:7px 8px;vertical-align:top;white-space:nowrap"><span style="color:' + clr + ';font-weight:600;font-size:12px">' + esc(x.status || '—') + '</span></td>'
      + '<td style="padding:7px 8px;vertical-align:top;white-space:nowrap"><label style="display:flex;align-items:center;gap:5px;font-size:12px;cursor:pointer"><input type="checkbox" data-recv="' + esc(x.k) + '"' + (s.recv ? ' checked' : '') + '> Nhận lại</label>'
      + '<input type="date" data-recvat="' + esc(x.k) + '" value="' + esc(s.recvAt || '') + '" style="' + inp + ';margin-top:4px;padding:3px 6px;font-size:12px;color-scheme:light dark"' + (s.recv ? '' : ' hidden') + '></td>'
      + '<td style="padding:7px 8px;vertical-align:top;width:52%"><input type="text" data-note="' + esc(x.k) + '" value="' + esc(s.note || '') + '" placeholder="vd: Đang trỏ theo trend - có đăng ký" style="' + inp + ';width:100%"></td>'
      + '</tr>';
  }

  function render() {
    if (!root) return;
    if (S.err && !S.st) { root.innerHTML = '<div class="panel" style="padding:20px"><div style="color:var(--t-danger)">Không tải được dữ liệu báo cáo: ' + esc(S.err) + '</div><button type="button" data-act="reload" style="' + btn('margin-top:10px') + '">⟳ Thử lại</button></div>'; return; }
    if (!S.st) { root.innerHTML = '<div class="panel" style="padding:20px;color:var(--t-fg-muted)">Đang tải…</div>'; return; }
    const L = wsList();
    S.sig = JSON.stringify(L.map(x => [x.k, x.host, x.status]));
    const N = numbers(L);
    const cfg = S.st.cfg || {};
    const [y, m, d] = S.date.split('-').map(Number);
    const isDay = rptDays(y, m).includes(d);
    const nx = nextRpt(today());
    const hist = S.st.hist || [];
    const plan = planOf(S.date);
    const own = S.st.plans[S.date.slice(0, 7)] != null;
    const stat = (k, label, v, hint) => '<div style="background:var(--t-canvas);border:1px solid var(--t-border);border-radius:8px;padding:8px 10px;min-width:0"><div style="font-size:11px;color:var(--t-fg-muted)">' + label + '</div><div data-n="' + k + '" style="font-size:20px;font-weight:700;font-variant-numeric:tabular-nums">' + v + '</div>' + (hint ? '<div style="font-size:11px;color:var(--t-fg-muted)">' + hint + '</div>' : '') + '</div>';
    root.innerHTML = '<div class="panel" style="padding:16px 18px;max-width:1280px">'
      + '<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px">'
      + '<div class="panel-title" style="margin:0">📝 Báo cáo kỳ</div>'
      + '<span style="font-size:12px;color:var(--t-fg-muted)">Dữ liệu: ' + esc(S.st.label || S.st.me) + (N.grp ? ' · Kho domain nhóm ' + esc(N.grp) : '') + '</span>'
      + '<span style="flex:1"></span>'
      + '<span style="font-size:12px;color:' + (isDay ? 'var(--t-success)' : 'var(--t-fg-muted)') + '">' + (isDay ? '📅 Ngày báo cáo' : 'Kỳ báo cáo tới: ' + esc(vnDate(nx))) + '</span>'
      + '<input type="date" data-k="date" value="' + esc(S.date) + '" style="' + inp + ';color-scheme:light dark">'
      + '<button type="button" data-act="reload" style="' + btn() + '" title="Tải lại số liệu">⟳</button>'
      + '</div>'
      + '<div style="' + box + ';display:grid;grid-template-columns:1fr 2fr 1fr;gap:10px">'
      + '<label style="font-size:12px;color:var(--t-fg-muted)">Tên nhân viên<input type="text" data-cfg="name" value="' + esc(cfg.name || '') + '" placeholder="vd: ZAYN - Team 3" style="' + inp + ';width:100%;margin-top:3px"></label>'
      + '<label style="font-size:12px;color:var(--t-fg-muted)">Link báo cáo (Google Sheet)<input type="text" data-cfg="link" value="' + esc(cfg.link || '') + '" placeholder="https://docs.google.com/spreadsheets/…" style="' + inp + ';width:100%;margin-top:3px"></label>'
      + '<label style="font-size:12px;color:var(--t-fg-muted)">Tiến độ dự án chưa mở bot<input type="text" data-cfg="prog" value="' + esc(cfg.prog || '') + '" placeholder="0" style="' + inp + ';width:100%;margin-top:3px"></label>'
      + '</div>'
      + '<div style="' + box + '">'
      + '<div style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px">'
      + stat('seo', 'Domain đang SEO', N.seo, 'web trong Theo dõi web')
      + stat('buy', 'Domain 301 đã mua', N.buy, 'domain gốc trong Kho')
      + stat('used', 'Domain 301 đã dùng', N.used, 'dùng 1 phần hoặc hết')
      + stat('recv', 'Nhận lại (bạn đã nghỉ)', N.recv, 'tick ở bảng dưới')
      + stat('recvSeo', 'Nhận lại đang SEO', N.recvSeo, '')
      + stat('cmb', 'Dự án chưa mở bot', N.cmb, 'trạng thái CMB')
      + '</div></div>'
      + '<div style="display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:12px;align-items:start">'
      + '<div>'
      + '<div style="' + box + '">'
      + '<div style="font-weight:600;margin-bottom:6px">1. Domain đang SEO · ghi chú báo cáo</div>'
      + '<div style="font-size:12px;color:var(--t-fg-muted);margin-bottom:6px">Ghi chú tự lưu và giữ sang kỳ sau. Bấm ô ghi chú rồi bấm nhãn để thêm nhanh.</div>'
      + '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px">' + CHIPS.map(c => '<button type="button" data-chip="' + esc(c) + '" style="' + btn('padding:3px 9px;border-radius:14px;font-size:11.5px') + '">' + esc(c) + '</button>').join('') + '</div>'
      + (L.length ? '<table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr style="text-align:left;color:var(--t-fg-muted);font-size:12px"><th style="padding:5px 8px">Domain hiện tại</th><th style="padding:5px 8px">Trạng thái</th><th style="padding:5px 8px">Nhận lại</th><th style="padding:5px 8px">Ghi chú báo cáo</th></tr></thead><tbody>' + L.map(rowHtml).join('') + '</tbody></table>'
        : '<div style="color:var(--t-fg-muted);padding:10px 0">Chưa có web nào trong Theo dõi web (hoặc dữ liệu web chưa tải xong).</div>')
      + '</div>'
      + '<div style="' + box + '">'
      + '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><b>3. Kế hoạch dự kiến tháng ' + esc(S.date.slice(5, 7) + '/' + S.date.slice(0, 4)) + '</b><span style="flex:1"></span>' + (own ? '' : '<span style="font-size:11px;color:var(--t-fg-muted)">đang dùng mẫu mặc định</span>') + '</div>'
      + '<textarea data-k="plan" rows="7" style="' + inp + ';width:100%;resize:vertical;line-height:1.5">' + esc(plan) + '</textarea>'
      + '</div>'
      + '</div>'
      + '<div style="' + box + ';position:sticky;top:10px">'
      + '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><b>Bản báo cáo</b><span style="flex:1"></span>'
      + '<select data-k="hist" style="' + inp + ';padding:4px 6px;font-size:12px"><option value="">🕘 Đã lưu (' + hist.length + ')</option>' + hist.map(h => '<option value="' + esc(h.d) + '"' + (S.view === h.d ? ' selected' : '') + '>' + esc(vnDate(h.d)) + '</option>').join('') + '</select>'
      + '<button type="button" data-act="regen" style="' + btn() + '" title="Tạo lại theo dữ liệu hiện tại">↻ Tạo lại</button>'
      + '<button type="button" data-act="copy" style="' + btn(pri) + '">📋 Copy</button></div>'
      + '<div data-k="dirty" hidden style="font-size:12px;color:var(--t-warn);margin-bottom:6px"></div>'
      + '<textarea data-k="out" rows="30" spellcheck="false" style="' + inp + ';width:100%;resize:vertical;font-family:ui-monospace,Consolas,monospace;font-size:12.5px;line-height:1.5"></textarea>'
      + '<div style="font-size:11.5px;color:var(--t-fg-muted);margin-top:4px">Sửa thẳng trong khung được. Bấm Copy sẽ chép vào bộ nhớ và lưu lại bản của ngày ' + esc(vnDate(S.date)) + '.</div>'
      + '</div>'
      + '</div></div>';
    const ta = q('[data-k="out"]');
    if (S.view) { const h = S.viewText; ta.value = h || ''; } else ta.value = S.dirtyText != null && S.dirty ? S.dirtyText : gen();
    refreshOut();
  }

  function saveLater(key, fn, ms) {
    clearTimeout(S.saveT[key]);
    S.saveT[key] = setTimeout(() => { delete S.saveT[key]; fn().catch(e => toastErr(e)); }, ms == null ? 600 : ms);
  }
  function toastErr(e) { if (typeof toast === 'function') toast('Lưu báo cáo lỗi: ' + esc(e.message || e), '#e74c3c', 4000); }
  function toastOk(m) { if (typeof toast === 'function') toast(m); }

  async function siteSave(k, v) {
    const r = await api('/api/report/site', { k, v });
    if (r.v) S.st.sites[k] = r.v; else delete S.st.sites[k];
  }

  function bind() {
    root.addEventListener('focusin', e => { const t = e.target; if (t && t.dataset && t.dataset.note) S.focus = t.dataset.note; });
    root.addEventListener('input', e => {
      const t = e.target, D = t.dataset || {};
      if (D.note) {
        const k = D.note, x = wsList().find(z => z.k === k);
        const v = t.value;
        S.st.sites[k] = Object.assign({}, siteOf(k), { note: v, h: x ? x.host : '' });
        refreshOut();
        saveLater('n' + k, () => siteSave(k, { note: v, h: x ? x.host : '', root: x ? x.root : '', brand: x ? x.brand : '' }));
      } else if (D.cfg) {
        S.st.cfg[D.cfg] = t.value;
        refreshOut();
        const c = {}; c[D.cfg] = t.value;
        saveLater('c' + D.cfg, () => api('/api/report/cfg', { cfg: c }).then(r => { S.st.cfg = Object.assign(S.st.cfg, r.cfg, c); }));
      } else if (D.k === 'plan') {
        const m = S.date.slice(0, 7), v = t.value;
        S.st.plans[m] = v;
        refreshOut();
        saveLater('p' + m, () => api('/api/report/plan', { m, text: v }).then(r => { if (r.text) S.st.plans[m] = r.text; else delete S.st.plans[m]; }));
      } else if (D.k === 'out') {
        if (!S.view) { S.dirty = true; S.dirtyText = t.value; refreshOut(); }
      }
    });
    root.addEventListener('change', e => {
      const t = e.target, D = t.dataset || {};
      if (D.recv) {
        const k = D.recv, x = wsList().find(z => z.k === k);
        const on = t.checked;
        const dt = q('[data-recvat="' + k + '"]');
        const at = on ? (siteOf(k).recvAt || today()) : '';
        if (dt) { dt.hidden = !on; dt.value = at; }
        const cur = Object.assign({}, siteOf(k));
        if (on) { cur.recv = true; cur.recvAt = at; } else { delete cur.recv; delete cur.recvAt; }
        S.st.sites[k] = cur;
        refreshOut();
        siteSave(k, { recv: on, recvAt: at, root: x ? x.root : '', brand: x ? x.brand : '' }).then(refreshOut).catch(toastErr);
      } else if (D.recvat) {
        const k = D.recvat;
        if (!t.value) return;
        S.st.sites[k] = Object.assign({}, siteOf(k), { recvAt: t.value });
        siteSave(k, { recv: true, recvAt: t.value }).catch(toastErr);
      } else if (D.k === 'date') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(t.value)) return;
        S.date = t.value; S.view = ''; S.dirty = false; S.dirtyText = null;
        render();
      } else if (D.k === 'hist') {
        const d = t.value;
        if (!d) { S.view = ''; render(); return; }
        api('/api/report/hist?d=' + encodeURIComponent(d)).then(h => { S.view = d; S.viewText = h.text; render(); }).catch(toastErr);
      }
    });
    root.addEventListener('mousedown', e => { if (e.target.closest('[data-chip]')) e.preventDefault(); });
    root.addEventListener('click', e => {
      const c = e.target.closest('[data-chip]');
      if (c) {
        const el = S.focus && q('[data-note="' + S.focus + '"]');
        if (!el) { toastOk('Bấm vào ô ghi chú của domain trước, rồi bấm nhãn'); return; }
        const v = el.value.replace(/[\s-]+$/, '');
        el.value = v ? v + ' - ' + c.dataset.chip : c.dataset.chip;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.focus();
        return;
      }
      const a = e.target.closest('[data-act]');
      if (!a) return;
      const act = a.dataset.act;
      if (act === 'reload') { load(true); }
      else if (act === 'regen') { S.view = ''; S.dirty = false; S.dirtyText = null; render(); }
      else if (act === 'copy') copy();
    });
  }

  async function copy() {
    const ta = q('[data-k="out"]');
    const text = ta.value;
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
      ta.focus(); ta.select();
      try { ok = document.execCommand('copy'); } catch (e2) {}
    }
    if (!ok) { toastErr(new Error('Không chép được, hãy bôi đen và Ctrl+C')); return; }
    if (S.view) { toastOk('📋 Đã copy báo cáo ngày ' + vnDate(S.view)); return; }
    try {
      const st = await api('/api/report/hist', { d: S.date, text });
      S.st.hist = st.hist;
      const sel = q('[data-k="hist"]');
      if (sel) sel.innerHTML = '<option value="">🕘 Đã lưu (' + st.hist.length + ')</option>' + st.hist.map(h => '<option value="' + esc(h.d) + '">' + esc(vnDate(h.d)) + '</option>').join('');
      toastOk('📋 Đã copy và lưu bản ngày ' + vnDate(S.date));
    } catch (e) { toastOk('📋 Đã copy (chưa lưu được lịch sử: ' + esc(e.message) + ')'); }
  }

  function load(force) {
    if (S.loading) return S.loading;
    if (force) { S.dirty = false; S.dirtyText = null; S.view = ''; }
    S.loading = Promise.all([api('/api/report/state'), api('/api/domain-hunt/buys')]).then(([a, b]) => {
      S.st = a; S.buys = b; S.err = '';
    }).catch(e => { S.err = e.message || String(e); }).finally(() => { S.loading = null; render(); });
    return S.loading;
  }

  function tick() {
    const page = document.getElementById('page-rptk');
    if (!root || !S.st || !page || page.classList.contains('is-hidden') || document.hidden) return;
    const sig = JSON.stringify(wsList().map(x => [x.k, x.host, x.status]));
    if (sig === S.sig) return;
    const a = document.activeElement;
    if (a && root.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
    render();
  }

  window.rkInit = function () {
    const page = document.getElementById('page-rptk');
    if (!page) return;
    if (!root) { root = page; bind(); }
    if (!S.date) S.date = today();
    if (!S.st) render();
    load();
    if (!S.timer) S.timer = setInterval(tick, 3000);
  };
  window.RKUI = { gen, numbers, wsList, nextRpt, rptDays, S };
})();
