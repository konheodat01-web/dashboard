(function () {
  const API = '/api/domain-hunt/';
  const SYS_PEND = 'Đang lên lệnh';
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const btn = extra => `background:var(--t-muted);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:6px 12px;font-size:12px;cursor:pointer;font-family:inherit;${extra || ''}`;
  const pri = 'background:var(--t-accent);color:#fff;border-color:var(--t-accent)';
  const VIEWS = [
    ['pass', '📥 Kho chờ', 'Đạt kiểm subdomain, chờ bạn nhận'],
    ['mine', '✅ Kho của tôi', 'Domain bạn đã nhận'],
    ['man', '📝 Chờ xác nhận', 'Domain bạn nhập thủ công: tool kiểm subdomain, bạn xác nhận rồi chuyển vào Kho của tôi'],
    ['queue', '⏳ Hàng chờ kiểm', 'Đang chờ / đang kiểm Wayback'],
    ['fail', '✖ Không đạt', 'Không đủ 3–5 subdomain có nội dung · tự xoá khỏi danh sách sau 48 giờ nếu không phá lệ · tool vẫn nhớ, nhập CSV lần sau tự bỏ qua (Nhập thủ công thì vẫn kiểm)'],
    ['err', '⚠️ Lỗi', 'Wayback lỗi, tự kiểm lại sau 30 phút (tối đa 3 lần)'],
    ['age', '🕰 Hàng chờ aged', 'Aged domain bạn dán vào kèm giá, chọn rồi thêm vào Kho domain'],
  ];
  const TOPS = [['sub', '🔗 Domain sub', ['pass', 'man', 'queue', 'fail', 'err'], 'pass'], ['aged', '🕰 Aged domain', ['age'], 'age'], ['kho', '📦 Kho domain', ['mine'], 'mine']];
  const topOf = v => (TOPS.find(t => t[2].includes(v)) || TOPS[0])[0];
  const kindName = it => it.kind === 'aged' ? 'Aged domain' : 'Domain sub';
  const kindTag = it => `<span style="display:inline-block;padding:1px 8px;border-radius:10px;font-size:11px;font-weight:600;white-space:nowrap;border:1px solid ${it.kind === 'aged' ? 'var(--t-done)' : 'var(--t-accent)'};background:color-mix(in srgb,${it.kind === 'aged' ? 'var(--t-done)' : 'var(--t-accent)'} 16%,transparent)">${it.kind === 'aged' ? '🕰 Aged' : '🔗 Sub'}</span>`;
  const S = { view: 'pass', q: '', items: [], counts: {}, worker: {}, opt: {}, sel: new Set(), last: null, timer: null, seq: 0, busy: false, xfs: {}, sorts: { fail: { k: 'chk', dir: -1 } }, headKey: '', skew: 0, open: new Set(), ssel: new Set(), labels: { grp: [], stt: [] }, colors: { grp: {}, stt: {} }, mode: 'tree', lastH: null, wants: [], sys: { used: 'Đã sử dụng', pend: SYS_PEND, past: 'Từng dùng' }, usage: [], auto: [], fixed: [], recv: [], copying: false, cp: { cols: {}, sep: 'tab', head: false }, cpDirty: 0, cpN: 0 };
  const SENT = 'Đã gửi';
  try { const m = localStorage.getItem('dhMode'); if (['tree', 'sub', 'all'].includes(m)) S.mode = m; } catch (e) {}
  S.lastOf = { sub: 'pass' };
  const DEF_GRP = ({ main: '7', s01: '88' })[window.NT_SPACE || 'main'] || '';
  if (DEF_GRP) { S.xfs['mine:tree'] = { grp: { mode: 'in', set: new Set([DEF_GRP, '(Trống)']) } }; S.xfs['mine:flat'] = { hgrp: { mode: 'in', set: new Set([DEF_GRP, '(Trống)']) } }; }
  try { const v = localStorage.getItem('dhView'); if (VIEWS.some(x => x[0] === v)) { S.view = v; S.lastOf[topOf(v)] = v; } } catch (e) {}
  const MODES = [['tree', '🌳 Theo domain'], ['sub', '🔗 Chỉ subdomain'], ['all', '📋 Tất cả (gốc + sub)']];
  const flatMode = () => S.view === 'mine' && S.mode !== 'tree';
  const fk = () => S.view + (S.view === 'mine' ? (flatMode() ? ':flat' : ':tree') : '');
  const xf = () => S.xfs[fk()] || (S.xfs[fk()] = {});
  const srt = () => S.sorts[fk()] || null;
  function hostsAll() {
    const out = [];
    S.items.forEach(it => {
      if (S.mode === 'all') out.push({ k: it.d + '|', h: it.d, it, x: null });
      (it.subs || []).forEach(x => out.push({ k: it.d + '|' + x.s, h: x.s + '.' + it.d, it, x }));
    });
    return out;
  }
  function hostsRaw() {
    const q = S.q.trim().toLowerCase(), out = hostsAll();
    return q ? out.filter(o => o.h.includes(q)) : out;
  }
  function hosts() { return refine(hostsRaw()); }
  const useOf = (it, s) => (it.use || {})[s || ''];
  const sysKey = (it, s) => { const u = useOf(it, s); return u ? (u.cur || []).length ? (u.cur.every(c => c.p) ? 'pend' : 'used') : (u.past || []).length ? 'past' : '' : ''; };
  const sysName = (it, s) => { const k = sysKey(it, s); return k ? S.sys[k] : ''; };
  const buyStt = it => (S.auto || []).includes(it.stt || '') ? (it.sttPrev || '') : (it.stt || '');
  const hostName = (it, s) => sysName(it, s) || buyStt(it);
  const domName = it => (S.auto || []).includes(it.stt || '') ? it.stt : (sysName(it, '') || it.stt || '');
  const dm = t => { if (!t) return ''; const d = new Date(t); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getFullYear()).slice(2); };
  const useLine = c => `${c.l} → ${c.b ? c.b + ' · ' : ''}${c.r}${c.p ? ' · ⏳ Đang 301' : ''}`;
  function sysBadge(it, s) {
    const k = sysKey(it, s);
    if (!k) return '';
    const u = useOf(it, s), cur = u.cur || [], past = (u.past || []).slice().reverse();
    const tip = [...cur.map(c => (c.p ? 'Đang lên lệnh: ' : 'Đang dùng: ') + useLine(c) + ' (từ ' + dm(c.f) + ')'), ...past.map(c => (S.sys.past || 'Từng SD') + ': ' + useLine(c) + ' (' + dm(c.f) + ' – ' + dm(c.t) + ')')].join('\n');
    const col = k === 'used' ? 'var(--t-accent)' : k === 'pend' ? '#f2a154' : 'var(--t-fg-muted)';
    const rows = k !== 'past' ? cur.map(c => esc(useLine(c))) : past.slice(0, 2).map(c => esc(useLine(c)) + ` <span style="color:var(--t-fg-subtle)">(${dm(c.f)}–${dm(c.t)})</span>`).concat(past.length > 2 ? [`+${past.length - 2} lần khác`] : []);
    return `<div class="dh-sys" data-sys="${k}" title="${esc(tip)}" style="line-height:1.35"><span style="display:inline-block;padding:1px 8px;border-radius:10px;border:1px solid ${col};background:color-mix(in srgb,${col} 20%,transparent);color:var(--t-fg);font-size:12px;font-weight:600;white-space:nowrap">${k === 'pend' ? '⏳' : '🔒'} ${esc(S.sys[k])}</span>${rows.map(r => `<div style="font-size:11px;color:var(--t-fg-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px">${r}</div>`).join('')}</div>`;
  }
  function autoBadge(it) {
    if (!S.auto.includes(it.stt || '')) return '';
    const hs = ['', ...(it.subs || []).map(x => x.s)];
    const usub = hs.filter(h => h && sysKey(it, h)).length, rk = sysKey(it, '');
    const line = `${usub}/${hs.length - 1} sub đã dùng · gốc ${rk === 'used' ? 'đang dùng' : rk === 'pend' ? 'đang lên lệnh' : rk === 'past' ? 'từng SD' : 'chưa dùng'}`;
    const tip = 'Trạng thái tự động theo chuỗi 301 ở Theo dõi web, không đổi tay được\n' + hs.map(h => (h ? h + '.' : '') + it.d + ': ' + (sysName(it, h) || 'chưa dùng')).join('\n');
    return `<div class="dh-auto" data-auto="${esc(it.stt)}" title="${esc(tip)}" style="line-height:1.35"><span style="${selCss('stt', it.stt)};display:inline-block;cursor:default;white-space:nowrap">🔒 ${esc(it.stt)}</span><div style="font-size:11px;color:var(--t-fg-muted);white-space:nowrap">${esc(line)}</div></div>`;
  }
  const f301Note = (it, s) => {
    const L = (Array.isArray(it.f301) ? it.f301 : []).filter(x => s == null || x.h === (s ? s + '.' + it.d : it.d));
    if (!L.length) return '';
    const x = L[L.length - 1];
    return `<div class="dh-f301" title="${esc(L.map(y => `${y.h} · ${y.why} · ${y.b || y.r || ''} · ${new Date(y.at).toLocaleString('vi-VN')}${y.by ? ' · ' + y.by : ''}`).join('\n'))}" style="font-size:11px;color:var(--t-danger);margin-top:2px;white-space:normal;line-height:1.3">⛔ 301 fail ${esc(x.h)}: ${esc(x.why)}${L.length > 1 ? ' (+' + (L.length - 1) + ')' : ''}</div>`;
  };
  const sttRo = v => v ? `<span style="${selCss('stt', v)};display:inline-block;cursor:default;white-space:nowrap">${esc(v)}</span>` : '<span style="color:var(--t-fg-muted)">—</span>';
  const hostCell = (it, s, edit) => sysBadge(it, s) || (edit && !(S.auto || []).includes(it.stt || '') ? tagSel('stt', it) : sttRo(buyStt(it)));
  const sttCell = (it, s) => (s == null ? (autoBadge(it) || sysBadge(it, '') || tagSel('stt', it)) : hostCell(it, s, true)) + f301Note(it, s);
  const hostOf = k => { const j = k.indexOf('|'); const s = k.slice(j + 1); return (s ? s + '.' : '') + k.slice(0, j); };
  const subPicked = () => [...S.ssel].filter(k => !k.endsWith('|'));
  const rootsPicked = () => [...new Set([...S.ssel].map(k => k.slice(0, k.indexOf('|'))))];
  let root = null;

  async function api(p, body) {
    const r = await fetch(API + p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    let d = {};
    try { d = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error(d.detail || d.error || ('Lỗi ' + r.status));
    return d;
  }
  const say = (msg, col, ms) => { if (typeof toast === 'function') toast(msg, col || '#238636', ms || 3500); };
  const fail = e => say('⚠️ ' + (e && e.message || e), '#e74c3c');

  function parseCsv(txt) {
    const rows = [];
    let row = [], cell = '', q = false;
    txt = String(txt || '').replace(/^﻿/, '');
    for (let i = 0; i < txt.length; i++) {
      const c = txt[i];
      if (q) {
        if (c === '"' && txt[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') q = false;
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && txt[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some(x => x.trim())) rows.push(row);
        row = [];
      } else cell += c;
    }
    row.push(cell);
    if (row.some(x => x.trim())) rows.push(row);
    return rows;
  }

  function fromNamecheap(txt) {
    const rows = parseCsv(txt);
    if (!rows.length) return { rows: [], taken: 0 };
    const h = rows[0].map(x => x.trim().toLowerCase());
    const col = n => h.indexOf(n);
    let iD = col('domain'), iA = col('available'), iP = col('premium'), iPr = col('price');
    let body = rows.slice(1);
    if (iD < 0) { iD = 0; body = rows; iA = iP = iPr = -1; }
    let taken = 0;
    const out = [];
    body.forEach(r => {
      const d = String(r[iD] || '').trim();
      if (!d) return;
      if (iA >= 0 && String(r[iA] || '').trim().toLowerCase() !== 'available') { taken++; return; }
      out.push({ d, premium: iP >= 0 && /premium/i.test(r[iP] || ''), price: iPr >= 0 ? String(r[iPr] || '').trim() : '' });
    });
    return { rows: out, taken };
  }

  const impMsg = (d, taken) => `Thêm ${d.added} domain vào hàng chờ kiểm · bỏ ${taken} đã có chủ · ${d.dup} đã có sẵn${d.failed ? ' · ' + d.failed + ' đã kiểm không đạt trước đó' : ''}${d.deleted ? ' · ' + d.deleted + ' đã xoá trước đó (muốn kiểm lại thì dùng Nhập thủ công)' : ''}${d.used ? ' · ' + d.used + ' đã bị loại vì đang dùng 301' : ''}${d.bad ? ' · ' + d.bad + ' sai định dạng' : ''}`;

  async function ncFill() {
    const sel = root.querySelector('#dhNcWid');
    if (!sel || !window.NTH || sel.dataset.busy) return;
    sel.dataset.busy = '1';
    sel._t = Date.now();
    try { await window.NTH.fillSel(sel); sel.dataset.filled = '1'; } finally { delete sel.dataset.busy; }
  }

  async function ncRun() {
    const $ = id => root.querySelector('#' + id);
    const info = $('dhNcInfo'), b = root.querySelector('[data-a="ncsv"]');
    const url = $('dhNcUrl').value.trim();
    if (!window.NTH) { say('Dashboard chưa tải agent_ui.js — tải lại trang (Ctrl+F5)', '#d29922'); return; }
    if (!url) { say('Dán link share Namecheap Beast Mode vào ô trước', '#d29922'); $('dhNcUrl').focus(); return; }
    if (!$('dhNcWid').value) await ncFill();
    const wid = $('dhNcWid').value;
    if (!wid) { say('Chưa có máy nào kết nối tiện ích nthieu Agent — vào Theo dõi web → 🤖 Tiện ích để kết nối', '#d29922', 8000); return; }
    if (S.ncBusy) return;
    S.ncBusy = true;
    b.disabled = true;
    info.style.color = '';
    info.textContent = 'đang giao việc…';
    try {
      const r = await window.NTH.ncsv(wid, url, txt => { info.textContent = txt; });
      if (r.error) { info.style.color = '#e74c3c'; info.textContent = '⚠️ ' + r.error; say('⚠️ ' + r.error, '#e74c3c', 10000); return; }
      const d = r.res;
      const m = d.rows ? impMsg(d, d.taken) : 'CSV không có domain nào';
      info.style.color = d.added ? '#2ecc71' : '#d29922';
      info.textContent = '✓ ' + m;
      say(m, d.added ? '' : '#d29922', 10000);
      $('dhNcUrl').value = '';
      await load();
    } finally { S.ncBusy = false; b.disabled = false; }
  }

  async function importFiles(files) {
    let all = [], taken = 0, names = [];
    for (const f of files) {
      const r = fromNamecheap(await f.text());
      all = all.concat(r.rows);
      taken += r.taken;
      names.push(f.name);
    }
    if (!all.length) { say(`Không có domain còn trống nào trong file (bỏ ${taken} domain đã có chủ)`, '#d29922'); return; }
    try {
      const d = await api('import', { rows: all, src: names.join(', ') });
      say(impMsg(d, taken), d.added ? '' : '#d29922', 10000);
      await load();
    } catch (e) { fail(e); }
  }

  const priceTxt = it => (String(it.price || '').replace(/,/g, '').match(/\d+(\.\d+)?/) || [''])[0];
  const priceNum = it => { const m = String(it.price || '').replace(/,/g, '').match(/[\d.]+/); return m ? Number(m[0]) : null; };
  const pad = n => String(n).padStart(2, '0');
  const hourKey = t => { if (!t) return '(Trống)'; const d = new Date(t); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:00–${pad(d.getHours() + 1 > 23 ? 0 : d.getHours() + 1)}:00`; };
  const leftMs = it => (S.opt.failTtl || 172800000) - (Date.now() + S.skew - (it.chk || 0));
  const leftKey = it => { const h = Math.floor(leftMs(it) / 3600000); return h < 1 ? 'còn dưới 1 giờ' : `còn ${h} giờ`; };
  const COLS = {
    d: { label: 'Domain', kind: 'text', key: it => it.d, sort: it => it.d },
    price: { label: 'Giá', kind: 'num', key: it => priceTxt(it) ? priceTxt(it) + (it.premium ? ' · premium' : '') : (it.premium ? '(Trống) · premium' : '(Trống)'), sort: priceNum },
    sub: { label: 'Sub', kind: 'num', key: it => String((it.subs || []).length), sort: it => (it.subs || []).length },
    why: { label: 'Lý do · subdomain có nội dung', kind: 'text', key: it => it.reason || '(Trống)', sort: it => it.reason || '' },
    chk: { label: 'Kiểm lúc', kind: 'time', key: it => hourKey(it.chk), sort: it => it.chk || 0 },
    left: { label: 'Tự xoá sau', kind: 'left', key: leftKey, sort: it => it.chk || 0 },
    subs: { label: 'Subdomain có nội dung', kind: 'text', multi: true, key: it => (it.subs || []).length ? it.subs.map(x => x.s) : ['(Trống)'], sort: it => (it.subs || []).map(x => x.s).join(' ') },
    err: { label: 'Lỗi', kind: 'text', key: it => it.reason || '(Trống)', sort: it => it.reason || '' },
    mres: { label: 'Kết quả kiểm', kind: 'text', key: it => manRes(it), sort: it => manRes(it) },
    qst: { label: 'Trạng thái', kind: 'text', key: it => it.st === 'run' ? 'đang kiểm' : 'chờ kiểm', sort: it => it.st === 'run' ? 0 : 1 },
    grp: { label: 'Nhóm', kind: 'text', key: it => it.grp || '(Trống)', sort: it => it.grp || '' },
    stt: { label: 'Trạng thái', kind: 'text', key: it => domName(it) || '(Trống)', sort: it => domName(it) || '' },
    take: { label: 'Nhận lúc', kind: 'time', key: it => hourKey(it.take), sort: it => it.take || 0 },
    add: { label: 'Thêm lúc', kind: 'time', key: it => hourKey(it.add), sort: it => it.add || 0 },
    mtime: { label: 'Kiểm lúc', kind: 'time', key: it => hourKey(it.chk || it.man), sort: it => it.chk || it.man || 0 },
    kind: { label: 'Dạng', kind: 'text', key: it => kindName(it), sort: it => kindName(it) },
    h: { label: 'Host', kind: 'text', key: o => o.h, sort: o => o.h },
    hprice: { label: 'Giá', kind: 'num', key: o => COLS.price.key(o.it), sort: o => priceNum(o.it) },
    hpages: { label: 'Số trang', kind: 'num', key: o => o.x ? (o.x.n ? o.x.n + ' trang' : '—') : 'domain gốc', sort: o => o.x ? o.x.n : -1 },
    hgrp: { label: 'Nhóm', kind: 'text', key: o => o.it.grp || '(Trống)', sort: o => o.it.grp || '' },
    hstt: { label: 'Trạng thái', kind: 'text', key: o => hostName(o.it, o.x ? o.x.s : '') || '(Trống)', sort: o => hostName(o.it, o.x ? o.x.s : '') || '' },
    htake: { label: 'Nhận lúc', kind: 'time', key: o => hourKey(o.it.take), sort: o => o.it.take || 0 },
    hkind: { label: 'Dạng', kind: 'text', key: o => kindName(o.it), sort: o => kindName(o.it) },
  };
  function manRes(it) { return it.st === 'q' ? 'chờ kiểm' : it.st === 'run' ? 'đang kiểm' : it.st === 'err' ? 'lỗi' : it.st === 'pass' ? 'đủ tiêu chí' : 'chưa đủ tiêu chí'; }
  const INFO = { pass: 'subs', man: 'mres', queue: 'qst', fail: 'why', err: 'err' };
  function colSpec() {
    const flat = flatMode(), v = S.view;
    if (v === 'age') return [{ c: 'd', label: 'Domain' }, { c: 'price', label: 'Giá' }, { c: 'add', label: 'Thêm lúc' }];
    const out = [{ c: flat ? 'h' : 'd', label: flat ? 'Host' : 'Domain' }];
    if (v === 'mine') out.push({ c: flat ? 'hkind' : 'kind', label: 'Dạng' });
    out.push({ c: flat ? 'hprice' : 'price', label: 'Giá' },
      { c: flat ? 'hpages' : v === 'queue' ? null : 'sub', label: flat ? 'Số trang' : 'Sub', extra: 'text-align:center' });
    if (v === 'mine') out.push({ c: flat ? 'hgrp' : 'grp', label: 'Nhóm' }, { c: flat ? 'hstt' : 'stt', label: 'Trạng thái' });
    else out.push({ c: INFO[v], label: v === 'man' ? 'Kết quả kiểm subdomain (số trang)' : v === 'queue' ? 'Trạng thái' : v === 'err' ? 'Lỗi' : v === 'fail' ? COLS.why.label : 'Subdomain có nội dung (số trang)' });
    out.push({ c: v === 'mine' ? (flat ? 'htake' : 'take') : v === 'queue' ? 'add' : v === 'man' ? 'mtime' : 'chk', label: v === 'mine' ? 'Nhận lúc' : v === 'queue' ? 'Thêm lúc' : 'Kiểm lúc' });
    if (v === 'fail') out.push({ c: 'left', label: 'Tự xoá sau' });
    return out;
  }
  const keysOf = (c, r) => { const k = COLS[c].key(r); return Array.isArray(k) ? k : [k]; };
  const filtering = () => Object.keys(xf()).length > 0;
  const passCol = (c, r) => { const f = xf()[c]; if (!f) return true; const ks = keysOf(c, r); return f.mode === 'in' ? ks.some(k => f.set.has(k)) : ks.some(k => !f.set.has(k)); };
  function refine(list) {
    const cols = Object.keys(xf()), so = srt();
    if (cols.length) list = list.filter(r => cols.every(c => passCol(c, r)));
    return so && COLS[so.k] ? list.slice().sort(cmp(COLS[so.k].sort, so.dir)) : list;
  }
  const cmp = (fn, dir) => (a, b) => {
    const x = fn(a), y = fn(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir;
  };

  function itemsQ() {
    const q = S.q.trim().toLowerCase();
    return q ? S.items.filter(it => it.d.includes(q)) : S.items;
  }
  const base = () => flatMode() ? hostsRaw() : itemsQ();
  const shown = () => flatMode() ? itemsQ() : refine(itemsQ());

  function valuesFor(c) {
    const others = Object.keys(xf()).filter(x => x !== c);
    const m = new Map();
    base().filter(r => others.every(o => passCol(o, r))).forEach(r => {
      new Set(keysOf(c, r)).forEach(k => {
        const v = m.get(k) || { k, n: 0, s: COLS[c].multi ? k : COLS[c].sort(r) };
        v.n++;
        m.set(k, v);
      });
    });
    return [...m.values()].sort(cmp(v => v.s, c === 'left' ? -1 : 1));
  }

  function left(it) {
    const ms = leftMs(it);
    if (ms <= 0) return '<span style="color:var(--t-danger)">sắp xoá</span>';
    const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000);
    return `<span style="color:${ms < 3600000 ? 'var(--t-danger)' : 'var(--t-fg-muted)'}">${h ? h + ' giờ ' : ''}${m} phút</span>`;
  }

  const FUNNEL = '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 2h13l-5 6v5.5l-3-1.5V8z" fill="currentColor"/></svg>';
  let P = null, pop = null;

  function popClose() {
    if (pop) pop.remove();
    pop = null;
    P = null;
  }

  function popList() {
    const q = P.q.trim().toLowerCase();
    const vis = P.vals.filter(v => !q || v.k.toLowerCase().includes(q));
    P.vis = vis;
    const allOn = vis.length && vis.every(v => P.chk.has(v.k));
    const row = 'display:flex;align-items:center;gap:6px;padding:3px 4px;cursor:pointer;border-radius:4px';
    pop.querySelector('#dhPopList').innerHTML = (vis.length ? `<label style="${row};font-weight:600"><input type="checkbox" data-pall ${allOn ? 'checked' : ''}> (Chọn tất cả${q ? ' kết quả tìm' : ''})</label>` : '<div style="padding:8px;color:var(--t-fg-muted)">Không có giá trị nào</div>')
      + vis.map((v, i) => `<label style="${row}"><input type="checkbox" data-pv="${i}" ${P.chk.has(v.k) ? 'checked' : ''}><span style="flex:1;word-break:break-all">${esc(v.k)}</span><span style="color:var(--t-fg-muted)">${v.n}</span></label>`).join('');
  }

  function popOpen(c, anchor) {
    popClose();
    const vals = valuesFor(c);
    P = { c, vals, chk: new Set(vals.filter(v => { const f = xf()[c]; return !f || (f.mode === 'in' ? f.set.has(v.k) : !f.set.has(v.k)); }).map(v => v.k)), q: '', vis: vals };
    const kind = COLS[c].kind;
    const [up, down] = kind === 'num' ? ['Nhỏ → lớn', 'Lớn → nhỏ'] : kind === 'time' ? ['Cũ → mới', 'Mới → cũ'] : kind === 'left' ? ['Sắp bị xoá trước', 'Còn lâu trước'] : ['A → Z', 'Z → A'];
    const item = 'display:block;width:100%;text-align:left;background:none;border:0;color:var(--t-fg);padding:5px 6px;border-radius:4px;cursor:pointer;font:inherit';
    pop = document.createElement('div');
    pop.id = 'dhPop';
    pop.style.cssText = 'position:fixed;z-index:10000;width:270px;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border2);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.35);padding:6px;font-size:12px;font-family:inherit';
    pop.innerHTML = `<style>#dhPop [data-p]:hover:not(:disabled),#dhPop label:hover{background:var(--t-muted)}#dhPop [data-p]:disabled{opacity:.45;cursor:not-allowed}</style>
      <button data-p="asc" style="${item}">↑ Sắp xếp ${up}</button>
      <button data-p="desc" style="${item}">↓ Sắp xếp ${down}</button>
      <div style="border-top:1px solid var(--t-border);margin:4px 0"></div>
      <button data-p="clear" style="${item}" ${xf()[c] ? '' : 'disabled'}>✕ Xoá lọc "${esc(COLS[c].label)}"</button>
      <input id="dhPopQ" placeholder="Tìm…" style="width:100%;box-sizing:border-box;margin:4px 0;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:5px;padding:5px 7px;font-size:12px">
      <div id="dhPopList" style="max-height:240px;overflow:auto;border:1px solid var(--t-border);border-radius:5px;padding:2px"></div>
      <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:6px">
        <button data-p="ok" style="${btn(pri)}">OK</button>
        <button data-p="cancel" style="${btn()}">Hủy</button>
      </div>`;
    document.body.appendChild(pop);
    popList();
    const r = anchor.getBoundingClientRect();
    const w = 270, h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    pop.style.top = (r.bottom + 4 + h > innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + 'px';
    pop.addEventListener('click', popClick);
    pop.addEventListener('change', e => {
      if (e.target.hasAttribute('data-pall')) { P.vis.forEach(v => e.target.checked ? P.chk.add(v.k) : P.chk.delete(v.k)); popList(); }
      else if (e.target.dataset.pv != null) { const v = P.vis[Number(e.target.dataset.pv)]; e.target.checked ? P.chk.add(v.k) : P.chk.delete(v.k); popList(); }
    });
    pop.addEventListener('input', e => { if (e.target.id === 'dhPopQ') { P.q = e.target.value; if (P.q.trim()) P.vals.forEach(v => P.chk.add(v.k)); popList(); } });
    pop.addEventListener('keydown', e => { if (e.key === 'Enter') popApply(); });
    pop.querySelector('#dhPopQ').focus();
  }

  function popApply() {
    const c = P.c;
    if (P.q.trim()) {
      const keep = P.vis.filter(v => P.chk.has(v.k)).map(v => v.k);
      xf()[c] = { mode: 'in', set: new Set(keep) };
    } else {
      const off = P.vals.filter(v => !P.chk.has(v.k)).map(v => v.k);
      if (off.length) xf()[c] = { mode: 'ex', set: new Set(off) }; else delete xf()[c];
    }
    popClose();
    S.sel.clear(); S.ssel.clear(); S.last = null; S.lastH = null; draw();
  }

  function popClick(e) {
    const b = e.target.closest('[data-p]');
    if (!b || b.disabled) return;
    const a = b.dataset.p, c = P.c;
    if (a === 'asc' || a === 'desc') { S.sorts[fk()] = { k: c, dir: a === 'asc' ? 1 : -1 }; popClose(); S.last = null; S.lastH = null; draw(); }
    else if (a === 'clear') { delete xf()[c]; popClose(); S.sel.clear(); S.ssel.clear(); S.last = null; S.lastH = null; draw(); }
    else if (a === 'ok') popApply();
    else if (a === 'cancel') popClose();
  }

  document.addEventListener('mousedown', e => { if (pop && !pop.contains(e.target) && !e.target.closest('[data-fn]')) popClose(); }, true);
  document.addEventListener('keydown', e => { if (pop && e.key === 'Escape') popClose(); });

  async function load() {
    const seq = ++S.seq, cpN = S.cpN;
    try {
      const d = await api('state?view=' + S.view);
      if (seq !== S.seq) return;
      S.items = d.items || [];
      S.counts = d.counts || {};
      S.worker = d.worker || {};
      S.opt = d.opt || {};
      S.labels = d.labels || { grp: [], stt: [] };
      S.colors = d.colors || { grp: {}, stt: {} };
      S.wants = d.wants || [];
      if (d.sys) S.sys = Object.assign({ pend: SYS_PEND }, d.sys);
      S.usage = d.usage || [];
      S.auto = d.auto || [];
      S.fixed = d.fixed || [];
      S.recv = d.recv || [];
      if (d.copy && !S.cpDirty && cpN === S.cpN) S.cp = { cols: d.copy.cols || {}, sep: SEPS[d.copy.sep] ? d.copy.sep : 'tab', head: !!d.copy.head };
      S.items.forEach(it => {
        const have = new Set((it.subs || []).map(x => x.s));
        const extra = Object.keys(it.use || {}).filter(s => s && !have.has(s));
        if (extra.length) it.subs = (it.subs || []).concat(extra.map(s => ({ s, n: 0 })));
      });
      S.err = '';
      S.skew = d.now ? d.now - Date.now() : 0;
      const have = new Set(S.items.map(x => x.d));
      [...S.sel].forEach(x => { if (!have.has(x)) S.sel.delete(x); });
      const subKeys = new Set();
      S.items.forEach(it => { subKeys.add(it.d + '|'); (it.subs || []).forEach(x => subKeys.add(it.d + '|' + x.s)); });
      [...S.ssel].forEach(k => { if (!subKeys.has(k)) S.ssel.delete(k); });
      draw();
    } catch (e) { if (seq === S.seq) { S.err = e.message; draw(); } }
  }

  const when = t => t ? new Date(t).toLocaleString('vi-VN', { hour12: false, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  const wb = (s, d) => `https://web.archive.org/web/*/${s ? s + '.' : ''}${d}/*`;

  function workerLine() {
    const w = S.worker || {};
    const parts = [];
    const qn = S.counts.queue || 0;
    if (w.pauseUntil && w.pauseUntil > Date.now()) parts.push(`⏸ Wayback đang chặn tốc độ, tự chạy lại lúc ${new Date(w.pauseUntil).toLocaleTimeString('vi-VN', { hour12: false })}`);
    else if ((w.cur || []).length) parts.push('🔄 Đang kiểm: ' + w.cur.map(esc).join(', '));
    else if (qn) parts.push('🔄 Đang chạy');
    else parts.push('💤 Hàng chờ trống, tải CSV lên để kiểm tiếp');
    parts.push(`Hàng chờ ${qn}`);
    if (w.last) parts.push(`vừa xong ${esc(w.last.d)} → ${{ pass: 'đạt', fail: 'không đạt', err: 'lỗi' }[w.last.st] || w.last.st} (${when(w.last.at)})`);
    if (S.view === 'mine') return S.usage.length ? '🔀 Đối chiếu 301: ' + S.usage.map(u => `${esc(u.l)} ${when(u.at)}`).join(', ') : '🔀 Chưa có tài khoản nào gửi danh sách 301 (mở Dashboard là tự gửi)';
    return parts.join(' · ');
  }

  function hostRow(o, i) {
    const on = S.ssel.has(o.k), it = o.it;
    return `<tr class="${on ? 'dh-on' : ''}" style="border-top:1px solid var(--t-border);${on ? 'background:color-mix(in srgb,var(--t-accent) 12%,transparent)' : ''}">
      <td style="padding:5px 8px;width:28px"><input type="checkbox" class="dh-sck" data-k="${esc(o.k)}" data-hi="${i}" ${on ? 'checked' : ''}></td>
      <td style="padding:5px 8px;white-space:nowrap"><a href="${esc(wb(o.x ? o.x.s : '', it.d))}" target="_blank" rel="noopener" style="text-decoration:none;${o.x ? 'color:var(--t-accent)' : 'color:var(--t-fg);font-weight:600'}">${o.x ? esc(o.x.s) + `<span style="color:var(--t-fg-muted)">.${esc(it.d)}</span>` : esc(it.d)}</a></td>
      <td style="padding:5px 8px">${kindTag(it)}</td>
      <td style="padding:5px 8px;white-space:nowrap">${esc(priceTxt(it))}</td>
      <td style="padding:5px 8px;text-align:center;color:var(--t-fg-muted);font-size:12px;white-space:nowrap">${o.x ? (o.x.n ? o.x.n + ' trang' : '—') : 'domain gốc'}</td>
      <td style="padding:4px 8px">${tagSel('grp', it)}</td><td style="padding:4px 8px">${sttCell(it, o.x ? o.x.s : '')}</td>
      <td style="padding:5px 8px;white-space:nowrap;color:var(--t-fg-muted);font-size:11px">${when(it.take)}</td>
    </tr>`;
  }

  function ageRow(it, i) {
    const on = S.sel.has(it.d);
    return `<tr data-i="${i}" class="${on ? 'dh-on' : ''}" style="border-top:1px solid var(--t-border);${on ? 'background:color-mix(in srgb,var(--t-accent) 10%,transparent)' : ''}">
      <td style="padding:6px 8px;width:28px"><input type="checkbox" class="dh-ck" data-i="${i}" ${on ? 'checked' : ''}></td>
      <td style="padding:6px 8px;font-weight:600;white-space:nowrap"><a href="${esc(wb('', it.d))}" target="_blank" rel="noopener" style="color:var(--t-fg);text-decoration:none">${esc(it.d)}</a></td>
      <td style="padding:6px 8px;white-space:nowrap">${priceTxt(it) ? esc(priceTxt(it)) : '<span style="color:var(--t-warn)">chưa có giá</span>'}</td>
      <td style="padding:6px 8px;white-space:nowrap;color:var(--t-fg-muted);font-size:11px">${when(it.add)}</td>
    </tr>`;
  }

  function rowHtml(it, i) {
    if (S.view === 'age') return ageRow(it, i);
    const on = S.sel.has(it.d);
    const kw = new Set(it.kw || []);
    const subs = (it.subs || []).map(x => `<a href="${esc(wb(x.s, it.d))}" target="_blank" rel="noopener" style="color:var(--t-accent);text-decoration:none${kw.has(x.s) ? ';font-weight:700' : ''}">${kw.has(x.s) ? '🎯 ' : ''}${esc(x.s)}</a><span style="color:var(--t-fg-muted)"> ${x.n}</span>`).join(' · ');
    let info = '';
    const nreal = (it.subs || []).length;
    if (S.view === 'pass') info = subs;
    else if (S.view === 'man') {
      if (it.st === 'q') info = '<span style="color:var(--t-fg-muted)">⏳ chờ kiểm</span>';
      else if (it.st === 'run') info = '<span style="color:var(--t-accent)">🔄 đang kiểm</span>';
      else if (it.st === 'err') info = `<span style="color:var(--t-danger)">⚠ ${esc(it.reason || 'lỗi')}</span> <span style="color:var(--t-fg-muted)">· bấm Kiểm lại</span>`;
      else if (it.st === 'pass') info = `<span style="color:var(--t-success)">✔ ${nreal} subdomain hợp lệ</span> · ${subs}`;
      else info = `<span style="color:var(--t-warn)">⚠ ${nreal} subdomain hợp lệ (chưa đủ tiêu chí)</span>${subs ? ' · ' + subs : ''}`;
    }
    else if (S.view === 'fail') info = `<span style="color:var(--t-fg-muted)">${esc(it.reason || '')}</span>${subs ? ' · ' + subs : ''}`;
    else if (S.view === 'err') info = `<span style="color:var(--t-danger)">${esc(it.reason || '')}</span>`;
    else info = it.st === 'run' ? '<span style="color:var(--t-accent)">🔄 đang kiểm</span>' : '<span style="color:var(--t-fg-muted)">chờ kiểm</span>';
    const t = S.view === 'mine' ? it.take : S.view === 'queue' ? it.add : S.view === 'man' ? (it.chk || it.man) : it.chk;
    const mine = S.view === 'mine';
    const opened = mine && S.open.has(it.d);
    const nsub = (it.subs || []).length;
    const tg = mine ? `<button type="button" data-tg="${esc(it.d)}" title="${opened ? 'Thu gọn' : 'Xem subdomain'}" ${nsub ? '' : 'disabled'} style="background:none;border:0;color:var(--t-fg-muted);cursor:pointer;padding:0 4px 0 0;font-size:11px;width:16px">${opened ? '▼' : '▶'}</button>` : '';
    const rk = it.d + '|', ron = S.ssel.has(rk);
    const rootRow = opened ? `<tr class="${ron ? 'dh-on' : ''}" style="background:${ron ? 'color-mix(in srgb,var(--t-accent) 12%,transparent)' : 'var(--t-subtle)'}">
      <td></td>
      <td style="padding:4px 8px 4px 30px;white-space:nowrap"><label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" class="dh-sck" data-k="${esc(rk)}" ${ron ? 'checked' : ''}><a href="${esc(wb('', it.d))}" target="_blank" rel="noopener" style="color:var(--t-fg);text-decoration:none;font-weight:600">${esc(it.d)}</a></label></td>
      <td></td><td></td>
      <td style="padding:4px 8px;text-align:center;color:var(--t-fg-muted);font-size:12px;white-space:nowrap">domain gốc</td>
      <td></td><td style="padding:4px 8px">${hostCell(it, '', false)}</td><td></td>
    </tr>` : '';
    const kids = rootRow + (opened ? (it.subs || []).map(x => {
      const k = it.d + '|' + x.s, son = S.ssel.has(k);
      return `<tr class="${son ? 'dh-on' : ''}" style="background:${son ? 'color-mix(in srgb,var(--t-accent) 12%,transparent)' : 'var(--t-subtle)'}">
      <td></td>
      <td style="padding:4px 8px 4px 30px;white-space:nowrap"><label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" class="dh-sck" data-k="${esc(k)}" ${son ? 'checked' : ''}><a href="${esc(wb(x.s, it.d))}" target="_blank" rel="noopener" style="color:var(--t-accent);text-decoration:none">${esc(x.s)}<span style="color:var(--t-fg-muted)">.${esc(it.d)}</span></a></label></td>
      <td></td><td></td>
      <td style="padding:4px 8px;text-align:center;color:var(--t-fg-muted);font-size:12px;white-space:nowrap">${x.n ? x.n + ' trang' : '—'}</td>
      <td></td><td style="padding:4px 8px">${hostCell(it, x.s, false)}</td><td></td>
    </tr>`;
    }).join('') : '');
    return `<tr data-i="${i}" class="${on ? 'dh-on' : ''}" style="border-top:1px solid var(--t-border);${on ? 'background:color-mix(in srgb,var(--t-accent) 10%,transparent)' : ''}">
      <td style="padding:6px 8px;width:28px"><input type="checkbox" class="dh-ck" data-i="${i}" ${on ? 'checked' : ''}></td>
      <td style="padding:6px 8px;font-weight:600;white-space:nowrap">${tg}<a href="${esc(wb('', it.d))}" target="_blank" rel="noopener" style="color:var(--t-fg);text-decoration:none">${esc(it.d)}</a>${it.ex ? ' <span title="Phá lệ: không đạt nhưng bạn giữ lại" style="padding:1px 6px;border-radius:8px;background:color-mix(in srgb,var(--t-warn) 20%,transparent);color:var(--t-warn);font-size:11px;font-weight:400">phá lệ</span>' : ''}${kw.size ? ` <span class="dh-kw" title="Đạt nhờ có sub mong muốn" style="padding:1px 6px;border-radius:8px;background:color-mix(in srgb,var(--t-success) 18%,transparent);color:var(--t-success);font-size:11px;font-weight:400">🎯 ${esc([...kw].join(', '))}</span>` : ''}</td>${mine ? `
      <td style="padding:6px 8px">${kindTag(it)}</td>` : ''}
      <td style="padding:6px 8px;white-space:nowrap">${esc(priceTxt(it))}${it.premium ? ' <span style="padding:1px 6px;border-radius:8px;background:color-mix(in srgb,var(--t-done) 18%,transparent);color:var(--t-done);font-size:11px">premium</span>' : ''}</td>
      <td style="padding:6px 8px;text-align:center">${S.view === 'queue' ? '' : (it.subs || []).length}</td>
      ${mine ? `<td style="padding:4px 8px">${tagSel('grp', it)}</td><td style="padding:4px 8px">${sttCell(it, null)}</td>` : `<td style="padding:6px 8px">${info}</td>`}
      <td style="padding:6px 8px;white-space:nowrap;color:var(--t-fg-muted);font-size:11px">${when(t)}</td>${S.view === 'fail' ? `
      <td style="padding:6px 8px;white-space:nowrap;font-size:11px">${left(it)}</td>` : ''}
    </tr>${kids}`;
  }

  const LBL = { grp: ['nhóm', 'Nhóm'], stt: ['trạng thái', 'Trạng thái'] };
  const hue = v => { let h = 0; for (const c of String(v)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const PAL = [210, 135, 28, 280, 350, 175, 50, 315, 95, 0, 240, 195];
  const tagHue = (f, v) => { const i = (S.labels[f] || []).indexOf(v); return i < 0 ? hue(v) : PAL[(i + (f === 'stt' ? 3 : 0)) % PAL.length] + 15 * Math.floor(i / PAL.length); };
  const custom = (f, v) => ((S.colors || {})[f] || {})[v] || '';
  const tagLine = (f, v) => custom(f, v) || `hsl(${tagHue(f, v)} 70% 52%)`;
  const tagBg = (f, v) => custom(f, v) ? `color-mix(in srgb,${custom(f, v)} 34%,transparent)` : `hsl(${tagHue(f, v)} 70% 48% / .32)`;
  const toHex = h => { h = ((h % 360) + 360) % 360; const s = .7, l = .52, a = s * Math.min(l, 1 - l), k = n => (n + h / 30) % 12, c = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return '#' + [c(0), c(8), c(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join(''); };
  const pickHex = (f, v) => custom(f, v) || toHex(tagHue(f, v));
  const selCss = (f, v) => `max-width:150px;font-size:12px;font-family:inherit;border-radius:10px;padding:2px 6px;cursor:pointer;font-weight:${v ? 600 : 400};border:1px solid ${v ? tagLine(f, v) : 'var(--t-border)'} !important;background:${v ? tagBg(f, v) : 'var(--t-canvas)'} !important;color:${v ? 'var(--t-fg)' : 'var(--t-fg-muted)'} !important`;
  function tagOpts(f, cur, head) {
    const list = (S.labels[f] || []).filter(v => f !== 'stt' || !S.auto.includes(v));
    return `<option value="" ${cur ? '' : 'selected'}>${head}</option>` + list.map(v => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''} style="background:${tagBg(f, v)}">${esc(v)}</option>`).join('') + `<option value="__new">＋ Tạo ${LBL[f][0]} mới…</option>`;
  }
  function tagSel(f, it) {
    const cur = it[f] || '';
    return `<select class="dh-tag" data-f="${f}" data-d="${esc(it.d)}" style="${selCss(f, cur)}">${tagOpts(f, cur, '—')}</select>`;
  }

  async function newLabel(f) {
    const name = (prompt(`Tên ${LBL[f][0]} mới:`) || '').trim();
    if (!name) return '';
    const d = await api('labels', { field: f, op: 'add', name });
    S.labels[f] = d.list;
    return name;
  }

  async function setTag(f, ds, v) {
    if (!ds.length) return;
    S.busy = true;
    try {
      if (v === '__new') { v = await newLabel(f); if (!v) { draw(); return; } }
      const d = await api('tag', { field: f, ds, v });
      const skip = d.auto ? `${ds.length > 1 ? ' · ' : ''}${ds.length > 1 ? 'bỏ qua ' + d.auto + ' domain' : 'Domain này'} đang có trạng thái tự động (🔒), không đổi tay được` : '';
      const mk = f === 'stt' && v === SENT && d.n ? ` = 1 mẻ mới · xem ở 📦 Mẻ đã gửi` : '';
      if (ds.length > 1) say((v ? `Đã gán ${LBL[f][0]} "${v}" cho ${d.n} domain` : `Đã bỏ ${LBL[f][0]} của ${d.n} domain`) + mk + skip, d.auto ? '#d29922' : '', d.auto || mk ? 7000 : 3500);
      else if (d.auto) say(skip, '#d29922', 6000);
      else if (mk) say(`Đã gán "${SENT}"${mk}`, '', 5000);
      await load();
    } catch (e) { fail(e); draw(); } finally { S.busy = false; }
  }

  let lab = null;
  function labClose() { if (lab) lab.remove(); lab = null; }
  function labDraw() {
    const count = (f, v) => S.items.filter(it => it[f] === v).length;
    const sw = 'width:26px;height:22px;padding:0 !important;border:1px solid var(--t-border) !important;border-radius:5px;cursor:pointer;flex:none';
    const sysN = k => S.items.reduce((n, it) => n + ['', ...(it.subs || []).map(x => x.s)].filter(s => sysKey(it, s) === k).length, 0);
    const sysRows = f => f !== 'stt' ? '' : ['used', 'pend', 'past'].map(k => `<div class="dh-sysl" style="display:flex;align-items:center;gap:6px;padding:3px 0" title="Trạng thái hệ thống: tự gán theo chuỗi 301 ở Theo dõi web, không sửa/xoá được">
        <span style="width:26px;text-align:center;flex:none">🔒</span>
        <span style="flex:1;font-weight:600">${esc(S.sys[k])}</span>
        <span style="color:var(--t-fg-subtle);font-size:11px">hệ thống</span>
        <span style="color:var(--t-fg-muted);min-width:18px;text-align:right">${sysN(k)}</span></div>`).join('');
    const box = f => `<div style="flex:1;min-width:220px">
      <div style="font-weight:600;margin-bottom:6px">${LBL[f][1]}</div>
      ${sysRows(f)}
      ${(S.labels[f] || []).map(v => `<div style="display:flex;align-items:center;gap:6px;padding:3px 0">
        <input type="color" data-lcol="${f}" data-v="${esc(v)}" value="${pickHex(f, v)}" title="${custom(f, v) ? 'Màu tự chọn · bấm để đổi' : 'Màu tự động · bấm để chọn màu'}" style="${sw}">
        <span style="${selCss(f, v)};cursor:default;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(v)}</span>
        ${custom(f, v) ? `<button data-lcr="${f}" data-v="${esc(v)}" title="Về màu tự động" style="${btn('padding:2px 6px')}">↺</button>` : '<span style="color:var(--t-fg-subtle);font-size:11px">tự động</span>'}
        <span style="color:var(--t-fg-muted);min-width:18px;text-align:right">${count(f, v)}</span>
        ${f === 'stt' && S.fixed.includes(v) ? `<span class="dh-lfix" title="${S.auto.includes(v) ? 'Tool tự gán theo số sub/gốc đã dùng 301, không gán tay được' : 'Dùng cho Nhận domain (mẻ Đã gửi)'} · không đổi tên/xoá được, chỉ đổi màu" style="color:var(--t-fg-subtle);font-size:11px;white-space:nowrap;min-width:52px;text-align:right">🔒 ${S.auto.includes(v) ? 'tự động' : 'nhận'}</span>` : `<button data-lr="${f}" data-v="${esc(v)}" title="Đổi tên" style="${btn('padding:2px 6px')}">✎</button>
        <button data-ld="${f}" data-v="${esc(v)}" title="Xoá" style="${btn('padding:2px 6px;color:var(--t-danger)')}">✕</button>`}
      </div>`).join('') || '<div style="color:var(--t-fg-muted);padding:3px 0">Chưa có</div>'}
      <div style="display:flex;gap:6px;margin-top:6px;align-items:center">
        <input type="color" data-lnc="${f}" value="#3b82f6" title="Màu cho ${LBL[f][0]} mới · không chọn thì tự động" style="${sw}">
        <span data-lncl="${f}" style="color:var(--t-fg-subtle);font-size:11px;white-space:nowrap">tự động</span>
        <input data-li="${f}" placeholder="Tên ${LBL[f][0]} mới" style="flex:1;min-width:0;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:5px;padding:4px 7px;font-size:12px">
        <button data-la="${f}" style="${btn(pri + ';padding:4px 10px')}">Thêm</button>
      </div>
    </div>`;
    lab.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b>⚙ Nhóm & trạng thái</b><button data-lx style="${btn('padding:2px 8px')}">✕</button></div>
      <div style="display:flex;gap:16px;flex-wrap:wrap">${box('grp')}${box('stt')}</div>`;
  }
  const newColor = f => { const c = lab && lab.querySelector(`[data-lnc="${f}"]`); return c && c.dataset.set ? c.value : ''; };
  async function labAct(body) {
    try { const d = await api('labels', body); S.labels[body.field] = d.list; if (d.colors) S.colors = d.colors; await load(); if (lab) labDraw(); } catch (e) { fail(e); }
  }
  function labOpen(anchor) {
    labClose();
    lab = document.createElement('div');
    lab.id = 'dhLab';
    lab.style.cssText = 'position:fixed;z-index:10000;width:520px;max-width:calc(100vw - 16px);max-height:70vh;overflow:auto;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border2);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.35);padding:10px;font-size:12px;font-family:inherit;box-sizing:border-box';
    document.body.appendChild(lab);
    labDraw();
    const r = anchor.getBoundingClientRect();
    lab.style.left = Math.max(8, Math.min(r.left, innerWidth - lab.offsetWidth - 8)) + 'px';
    lab.style.top = Math.min(r.bottom + 4, innerHeight - lab.offsetHeight - 8) + 'px';
    lab.addEventListener('click', e => {
      const t = e.target;
      if (t.closest('[data-lx]')) return labClose();
      const add = t.closest('[data-la]');
      if (add) { const f = add.dataset.la, inp = lab.querySelector(`[data-li="${f}"]`), name = inp.value.trim(); if (name) labAct({ field: f, op: 'add', name, color: newColor(f) }); return; }
      const cr = t.closest('[data-lcr]');
      if (cr) { labAct({ field: cr.dataset.lcr, op: 'color', name: cr.dataset.v, color: '' }); return; }
      const ncl = t.closest('[data-lncl]');
      if (ncl && ncl.dataset.set) { const f = ncl.dataset.lncl, c = lab.querySelector(`[data-lnc="${f}"]`); delete c.dataset.set; delete ncl.dataset.set; ncl.textContent = 'tự động'; ncl.style.cursor = ''; return; }
      const ren = t.closest('[data-lr]');
      if (ren) { const f = ren.dataset.lr, v = ren.dataset.v, to = (prompt(`Đổi tên ${LBL[f][0]} "${v}" thành:`, v) || '').trim(); if (to && to !== v) labAct({ field: f, op: 'ren', name: v, to }); return; }
      const del = t.closest('[data-ld]');
      if (del) { const f = del.dataset.ld, v = del.dataset.v; if (confirm(`Xoá ${LBL[f][0]} "${v}"? Các domain đang mang ${LBL[f][0]} này sẽ về trống.`)) labAct({ field: f, op: 'del', name: v }); }
    });
    lab.addEventListener('keydown', e => { const i = e.target.closest('[data-li]'); if (i && e.key === 'Enter' && i.value.trim()) labAct({ field: i.dataset.li, op: 'add', name: i.value.trim(), color: newColor(i.dataset.li) }); });
    lab.addEventListener('input', e => {
      const c = e.target.closest('[data-lnc]');
      if (!c) return;
      const l = lab.querySelector(`[data-lncl="${c.dataset.lnc}"]`);
      c.dataset.set = '1'; l.dataset.set = '1'; l.textContent = c.value + ' ✕'; l.style.cursor = 'pointer'; l.title = 'Bỏ màu đã chọn (về tự động)';
    });
    lab.addEventListener('change', e => { const c = e.target.closest('[data-lcol]'); if (c) labAct({ field: c.dataset.lcol, op: 'color', name: c.dataset.v, color: c.value }); });
  }
  document.addEventListener('mousedown', e => { if (lab && !lab.contains(e.target) && !e.target.closest('[data-a="labels"]')) labClose(); }, true);
  document.addEventListener('keydown', e => { if (lab && e.key === 'Escape') labClose(); });

  function actions() {
    const n = S.sel.size;
    const b = [];
    if (S.view === 'pass') b.push(`<button data-a="take" style="${btn(pri)}" ${n ? '' : 'disabled'}>✅ Nhận ${n || ''} domain → Kho của tôi</button>`);
    if (S.view === 'age') b.push(`<button data-a="take" style="${btn(pri)}" ${n ? '' : 'disabled'}>📦 Thêm ${n || ''} domain vào Kho domain</button>`);
    if (S.view === 'pass' || S.view === 'man') b.push(`<button data-a="manual" style="${btn()}">＋ Nhập thủ công</button>`);
    if (S.view === 'man') {
      b.push(`<button data-a="confirm" style="${btn(pri)}" ${n ? '' : 'disabled'}>✅ Xác nhận ${n || ''} domain → Kho của tôi</button>`);
      b.push(`<button data-a="recheck" style="${btn()}" ${n ? '' : 'disabled'}>🔁 Kiểm lại</button>`);
      b.push(`<button data-a="unman" style="${btn('color:var(--t-danger)')}" ${n ? '' : 'disabled'}>✕ Hủy nhập</button>`);
    }
    if (S.view === 'mine') {
      const flat = flatMode();
      const tn = flat ? rootsPicked().length : n;
      const ns = subPicked().length;
      b.push(`<span style="display:inline-flex;border:1px solid var(--t-border);border-radius:7px;overflow:hidden">${MODES.map(([k, l]) => `<button data-mode="${k}" style="${btn('border:0;border-radius:0;' + (S.mode === k ? pri : ''))}">${l}</button>`).join('')}</span>`);
      const nt = trackPicked().length;
      b.push(`<button data-a="track" style="${btn(pri)}" ${nt ? '' : 'disabled'} title="Điền thông tin web → lưu vào Link quan trọng → đưa vào Theo dõi web (làm web gốc)">📈 Thêm ${nt || ''} vào Theo dõi web</button>`);
      if (!flat) b.push(`<button data-a="untake" style="${btn()}" ${n ? '' : 'disabled'} title="Domain sub về Kho chờ · Aged domain về Hàng chờ aged">↩ Trả về hàng chờ</button>`);
      b.push(`<select class="dh-bulk" data-f="grp" ${tn ? '' : 'disabled'} style="${btn('padding:5px 8px')}">${tagOpts('grp', '', `🏷 Gán nhóm${tn ? ' cho ' + tn + ' domain' : ''}…`)}<option value="__none">— Bỏ nhóm</option></select>`);
      b.push(`<select class="dh-bulk" data-f="stt" ${tn ? '' : 'disabled'} style="${btn('padding:5px 8px')}">${tagOpts('stt', '', `📌 Gán trạng thái${tn ? ' cho ' + tn + ' domain' : ''}…`)}<option value="__none">— Bỏ trạng thái</option></select>`);
      b.push(`<button data-a="labels" style="${btn()}">⚙ Nhóm & trạng thái</button>`);
      const nb = batches().length, sb = selBatch();
      b.push(`<button data-a="batches" style="${btn()}" title="Mỗi lần gán &quot;${SENT}&quot; (hàng loạt) = 1 mẻ · chọn mẻ rồi Nhận domain · xem lại lịch sử nhận / hoàn tác">📦 Mẻ đã gửi${nb ? ' ' + nb : ''}</button>`);
      if (sb) b.push(`<button data-a="recv" style="${btn(pri)}">📥 Nhận domain · mẻ ${esc(when(sb.id))} (${sb.list.length})</button>`);
      if (!flat) {
        const allOpen = S.items.some(it => (it.subs || []).length) && S.items.every(it => !(it.subs || []).length || S.open.has(it.d));
        b.push(`<button data-a="openall" style="${btn()}">${allOpen ? '▲ Thu gọn hết' : '▼ Mở hết subdomain'}</button>`);
      }
      b.push(`<button data-a="delsub" style="${btn('color:var(--t-danger)')}" ${ns ? '' : 'disabled'}>✂ Xoá ${ns || ''} subdomain đã chọn</button>`);
      if (flat) {
        if (filtering()) b.push(`<button data-a="clearf" style="${btn()}">✕ Xoá mọi bộ lọc</button>`);
        b.push(`<button data-a="cpmode" style="${btn(S.copying ? pri : '')}" title="Chọn cột ngay trên bảng rồi copy các hàng đã tick, hoặc bấm 1 hàng lẻ">🧩 ${S.copying ? 'Thoát chế độ copy' : 'Chế độ copy'}</button>`);
        b.push(`<button data-a="copy" style="${btn()}">📋 Copy ${S.ssel.size ? S.ssel.size + ' đã chọn' : 'tất cả'}</button>`);
        b.push(`<button data-a="csv" style="${btn()}">⬇ CSV</button>`);
        return b.join('');
      }
    }
    if (S.view === 'fail') b.push(`<button data-a="except" style="${btn(pri)}" ${n ? '' : 'disabled'}>⭐ Phá lệ ${n || ''} domain → Kho chờ</button>`);
    if (S.view === 'fail' || S.view === 'err') b.push(`<button data-a="recheck" style="${btn()}" ${n ? '' : 'disabled'}>🔁 Kiểm lại</button>`);
    if (filtering()) b.push(`<button data-a="clearf" style="${btn()}">✕ Xoá mọi bộ lọc</button>`);
    const cn = S.view === 'mine' && S.ssel.size ? S.ssel.size : n;
    b.push(`<button data-a="cpmode" style="${btn(S.copying ? pri : '')}" title="Chọn cột ngay trên bảng rồi copy các hàng đã tick, hoặc bấm 1 hàng lẻ">🧩 ${S.copying ? 'Thoát chế độ copy' : 'Chế độ copy'}</button>`);
    b.push(`<button data-a="copy" style="${btn()}">📋 Copy ${cn ? cn + ' đã chọn' : 'tất cả'}</button>`);
    b.push(`<button data-a="csv" style="${btn()}">⬇ CSV</button>`);
    if (S.view !== 'man') b.push(`<button data-a="del" style="${btn('color:var(--t-danger)')}" ${n ? '' : 'disabled'}>🗑 Xoá</button>`);
    return b.join('');
  }

  function shell() {
    root.innerHTML = `<style>#page-domainhunt button:disabled{opacity:.45;cursor:not-allowed}#dhBody tr.dh-on>td{background:color-mix(in srgb,var(--t-accent) 12%,var(--t-subtle)) !important}#dhBody tr:hover>td{background:color-mix(in srgb,var(--t-accent) 22%,var(--t-subtle)) !important;box-shadow:inset 0 1px 0 color-mix(in srgb,var(--t-accent) 55%,transparent),inset 0 -1px 0 color-mix(in srgb,var(--t-accent) 55%,transparent) !important}#dhBody tr:hover>td:first-child{box-shadow:inset 3px 0 0 var(--t-accent),inset 0 1px 0 color-mix(in srgb,var(--t-accent) 55%,transparent),inset 0 -1px 0 color-mix(in srgb,var(--t-accent) 55%,transparent) !important}</style><div style="padding:16px;display:flex;flex-direction:column;gap:12px;height:calc(100vh - 90px);box-sizing:border-box">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <h2 style="margin:0;font-size:18px;color:var(--t-fg)">🎯 Săn domain</h2>
        <span style="display:inline-flex;border:1px solid var(--t-border);border-radius:8px;overflow:hidden" id="dhTop"></span>
        <span style="color:var(--t-fg-muted);font-size:12px;flex:1;min-width:240px" id="dhHint"></span>
      </div>
      <div id="dhAgedBox" style="display:none;flex-direction:column;gap:6px">
        <textarea id="dhAgedTa" rows="5" placeholder="Mỗi dòng 1 domain + giá (USD), vd:&#10;abc.com 45&#10;xyz.net, 120.5&#10;old-site.org | $80" style="width:100%;box-sizing:border-box;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:8px;font-size:13px;font-family:inherit;resize:vertical"></textarea>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--t-fg-muted)"><button data-a="aged" style="${btn(pri)}">＋ Thêm vào hàng chờ</button><span id="dhAgedInfo">Domain cách giá bằng Tab, dấu cách, dấu phẩy hoặc | · giá tính USD · không kiểm Wayback · dán lại domain đã có ở hàng chờ thì cập nhật giá</span></div>
      </div>
      <label id="dhDrop" style="display:flex;align-items:center;gap:10px;padding:12px;border:1px dashed var(--t-border2);border-radius:8px;cursor:pointer;color:var(--t-fg-muted);font-size:13px">
        <input type="file" id="dhFile" accept=".csv,text/csv" multiple style="display:none">
        <span style="${btn(pri)}">📂 Chọn file CSV</span> hoặc kéo thả file vào đây · chỉ lấy dòng <b>available</b>, domain đã có sẵn thì bỏ qua
      </label>
      <div id="dhNcRow" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--t-fg-muted)">
        <b style="color:var(--t-fg);white-space:nowrap" title="Không cần tải file: tiện ích nthieu Agent trên máy được chọn tự mở link share, bấm Export của Namecheap và đẩy CSV thẳng về đây. Trên trang Beast Mode cũng có nút 📥 Đẩy về Kho cạnh Export.">🤖 Link share Beast Mode</b>
        <input id="dhNcUrl" placeholder="dán link Share của Namecheap Beast Mode (…&amp;type=beast&amp;share=…)" style="flex:1;min-width:260px;max-width:560px;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:6px 8px;font-size:12px;font-family:inherit">
        <select id="dhNcWid" title="Máy chạy tiện ích nthieu Agent" style="max-width:240px;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:5px 6px;font-size:12px;font-family:inherit"><option value="">đang tải máy…</option></select>
        <button data-a="ncsv" style="${btn(pri)}">📥 Lấy CSV về kho</button>
        <span id="dhNcInfo"></span>
      </div>
      <div id="dhWantRow" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--t-fg-muted)">
        <b style="color:var(--t-fg);white-space:nowrap" title="Domain có 1 trong các sub này (đúng nguyên tên sub, chỉ cần 1 trang trên Wayback) vào thẳng Kho chờ, không cần đủ số subdomain. Dùng chung cho mọi tài khoản.">🎯 Sub mong muốn</b>
        <input id="dhWant" placeholder="vd: blog, shop, news (cách nhau bằng dấu phẩy)" style="flex:1;min-width:220px;max-width:560px;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:6px 8px;font-size:12px;font-family:inherit">
        <button data-a="wants" style="${btn(pri)}">💾 Lưu</button>
        <span id="dhWantInfo"></span>
      </div>
      <div style="font-size:12px;color:var(--t-fg-muted)" id="dhWork"></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap" id="dhTabs"></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        <input id="dhQ" placeholder="Tìm domain…" style="background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:6px 8px;font-size:12px;width:200px">
        <span id="dhBar" style="display:contents"></span>
      </div>
      <div id="dhErr" style="color:var(--t-danger);font-size:12px"></div>
      <div class="dh-scroll" style="flex:1;overflow:auto;border:1px solid var(--t-border);border-radius:8px">
        <table style="width:100%;border-collapse:collapse;font-size:13px;color:var(--t-fg)">
          <thead style="position:sticky;top:0;background:var(--t-subtle);z-index:1" id="dhHead"></thead>
          <tbody id="dhBody"></tbody>
        </table>
      </div>
      <style id="dhCpCss"></style>
      <div id="dhFoot" style="display:contents"></div>
    </div>`;
  }

  const put = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } };

  function draw() {
    if (!root) return;
    if (!root.querySelector('#dhBody')) shell();
    const $ = id => root.querySelector('#' + id);
    const list = shown();
    const cap = 2000;
    const flat = flatMode();
    const hl = flat ? hosts() : [];
    const allOn = flat ? hl.length && hl.every(o => S.ssel.has(o.k)) : list.length && list.every(it => S.sel.has(it.d));
    const top = topOf(S.view);
    put($('dhTop'), TOPS.map(([k, l, vs]) => `<button data-top="${k}" style="${btn('border:0;border-radius:0;' + (top === k ? pri : ''))}">${l}${k === 'sub' ? '' : ` <b>${S.counts[vs[0]] || 0}</b>`}</button>`).join(''));
    $('dhDrop').style.display = $('dhWantRow').style.display = top === 'sub' ? 'flex' : 'none';
    $('dhNcRow').style.display = top === 'sub' && window.NTH ? 'flex' : 'none';
    if (top === 'sub' && window.NTH && document.activeElement !== $('dhNcWid') && Date.now() - ($('dhNcWid')._t || 0) > 15000) ncFill();
    $('dhAgedBox').style.display = top === 'aged' ? 'flex' : 'none';
    $('dhTabs').style.display = top === 'sub' ? 'flex' : 'none';
    $('dhWork').style.display = top === 'aged' ? 'none' : '';
    if (top !== 'sub') $('dhHint').textContent = top === 'aged' ? 'Dán aged domain kèm giá vào hàng chờ, tick chọn rồi bấm 📦 Thêm vào Kho domain. Vào kho rồi vẫn gán nhóm, trạng thái, mẻ, giá như domain sub.' : 'Kho domain gồm domain sub + aged domain (cột Dạng). Tick domain / subdomain → 📈 Thêm vào Theo dõi web để làm web gốc.';
    else $('dhHint').textContent = `Tải CSV xuất từ Namecheap (Beast Mode → Export), hoặc dán link share để tiện ích nthieu Agent tự lấy CSV. VPS tự kiểm subdomain trên Wayback 24/7: có ${S.opt.max ? (S.opt.min || 3) + '–' + S.opt.max : 'từ ' + (S.opt.min || 3)} subdomain thật (đã bỏ cổng đăng nhập/ứng dụng nội bộ), mỗi subdomain từ ${S.opt.pages || 2} trang trở lên thì vào Kho chờ. Có sub mong muốn thì vào Kho chờ luôn.`;
    put($('dhWork'), workerLine());
    const wi = $('dhWant');
    if (document.activeElement !== wi && !wi.dataset.dirty) { const v = S.wants.join(', '); if (wi.value !== v) wi.value = v; }
    put($('dhWantInfo'), S.wants.length ? `Đang dùng ${S.wants.length} sub · domain có 1 trong các sub này (đúng tên, chỉ cần 1 trang) vào thẳng Kho chờ, không cần đủ ${S.opt.min || 3} sub` : 'Chưa có · domain có sub đúng tên này (chỉ cần 1 trang) vào thẳng Kho chờ, không cần đủ điều kiện số sub');
    put($('dhTabs'), VIEWS.filter(x => TOPS[0][2].includes(x[0])).map(([k, label, tip]) => `<button data-v="${k}" title="${esc(tip)}" style="${btn(S.view === k ? pri : '')}">${label} <b>${S.counts[k] || 0}</b></button>`).join(''));
    const picked = S.view === 'mine' ? S.sel.size + S.ssel.size : S.sel.size;
    const total = flat ? `${hl.length} host` : `${list.length} domain`;
    const tl = flat ? hl.length : list.length;
    put($('dhBar'), actions() + `<span style="color:var(--t-fg-muted);font-size:12px">${picked ? `Đã chọn ${picked} · ` : ''}${total}${tl > cap ? ` (hiện ${cap} dòng đầu)` : ''}</span>`);
    $('dhErr').textContent = S.err ? '⚠️ ' + S.err : '';
    const so = srt() || {};
    const key = S.view + '|' + (S.view === 'mine' ? S.mode : '') + '|' + so.k + '|' + so.dir + '|' + Object.keys(xf()).sort().join(',') + '|' + (S.copying ? cpCols().join(',') : '-');
    if (S.headKey !== key) { S.headKey = key; $('dhHead').innerHTML = headHtml(); }
    put($('dhCpCss'), cpCss());
    put($('dhFoot'), cpFoot());
    const all = $('dhAll');
    if (all) all.checked = !!allOn;
    const cols = colSpec().length + 1;
    put($('dhBody'), (flat ? hl.slice(0, cap).map(hostRow) : list.slice(0, cap).map(rowHtml)).join('') || `<tr><td colspan="${cols}" style="padding:24px;text-align:center;color:var(--t-fg-muted)">${filtering() ? 'Không có domain nào khớp bộ lọc' : 'Chưa có domain nào'}</td></tr>`);
  }

  function headHtml() {
    const th = 'padding:6px 8px;text-align:left;white-space:nowrap';
    const so = srt();
    const picks = S.copying ? cpCols() : [];
    const num = c => { const i = picks.indexOf(c); return S.copying ? `<span class="dh-num" style="display:inline-grid;place-items:center;vertical-align:middle;width:18px;height:18px;margin-right:4px;border-radius:5px;font-size:11px;border:1px solid ${i < 0 ? 'var(--t-border2)' : 'var(--t-accent)'};${i < 0 ? '' : pri}">${i < 0 ? '' : i + 1}</span>` : ''; };
    const col = ({ c, label, extra }) => {
      if (!c) return `<th style="${th};${extra || ''}">${label}</th>`;
      const on = !!xf()[c], s = so && so.k === c;
      return `<th ${S.copying ? `data-cp="${c}" title="Bấm để chọn / bỏ cột này khi copy"` : ''} style="${th};${extra || ''}">${num(c)}${label}${s ? ` <span style="color:var(--t-accent)">${so.dir > 0 ? '▲' : '▼'}</span>` : ''} <button type="button" data-fn="${c}" title="${on ? 'Đang lọc · bấm để sửa' : 'Lọc / sắp xếp'}" style="border:1px solid ${on ? 'var(--t-accent)' : 'transparent'};background:${on ? 'color-mix(in srgb,var(--t-accent) 18%,transparent)' : 'none'};color:${on ? 'var(--t-accent)' : 'var(--t-fg-subtle)'};border-radius:4px;padding:1px 3px;cursor:pointer;vertical-align:middle;line-height:0">${FUNNEL}</button></th>`;
    };
    return `<tr>
      <th style="${th};width:28px"><input type="checkbox" id="dhAll"></th>
      ${colSpec().map(col).join('')}
    </tr>`;
  }

  function csvOut(list) {
    const cell = v => { const s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['domain', 'dang', 'gia', 'premium', 'so_sub', 'subdomain', 'ly_do', 'kiem_luc', 'nhan_luc', 'nhom', 'trang_thai'];
    const body = list.map(it => [it.d, kindName(it), priceTxt(it), it.premium ? 'premium' : '', (it.subs || []).length, (it.subs || []).map(x => `${x.s}.${it.d} (${x.n})`).join(' | '), it.reason || '', when(it.chk), when(it.take), it.grp || '', it.stt || '']);
    const blob = new Blob(['﻿' + [head, ...body].map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `san-domain-${S.view}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  function manOpen() {
    if (document.getElementById('dhManOv')) return;
    const ov = document.createElement('div');
    ov.id = 'dhManOv';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:10050;display:flex;align-items:center;justify-content:center;padding:20px';
    ov.innerHTML = `<div style="background:var(--t-subtle);border:1px solid var(--t-border);border-radius:12px;padding:16px;max-width:560px;width:100%;color:var(--t-fg)">
      <div style="font-weight:700;font-size:15px;margin-bottom:6px">＋ Nhập domain bạn đang có</div>
      <div style="font-size:12px;color:var(--t-fg-muted);margin-bottom:8px">Dán danh sách domain, mỗi dòng một domain (có thể kèm https://, www., hoặc ngăn bằng dấu phẩy). VPS sẽ kiểm subdomain hợp lệ trên Wayback, kết quả hiện ở tab "Chờ xác nhận" để bạn xác nhận rồi mới chuyển vào Kho của tôi.</div>
      <textarea id="dhManTa" rows="9" placeholder="example.com&#10;domain-khac.net" style="width:100%;box-sizing:border-box;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:8px;font-size:13px;font-family:inherit;resize:vertical"></textarea>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button id="dhManNo" style="${btn()}">Hủy</button><button id="dhManGo" style="${btn(pri)}">Kiểm subdomain</button></div>
    </div>`;
    document.body.appendChild(ov);
    const ta = ov.querySelector('#dhManTa');
    ta.focus();
    const close = () => ov.remove();
    ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
    ov.querySelector('#dhManNo').onclick = close;
    ta.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    ov.querySelector('#dhManGo').onclick = async () => {
      const domains = ta.value.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
      if (!domains.length) { say('Chưa nhập domain nào', '#e67e22'); return; }
      if (S.busy) return;
      S.busy = true;
      try {
        const d = await api('manual', { domains });
        close();
        const n = (d.added || 0) + (d.flagged || 0);
        say(`Đã đưa ${n} domain vào kiểm${d.mine ? ' · ' + d.mine + ' đã có trong Kho của tôi' : ''}${d.bad ? ' · ' + d.bad + ' mục không phải domain: ' + (d.badList || []).join(', ') : ''}`, d.bad ? '#e67e22' : '#238636');
        S.view = 'man'; S.sel.clear(); S.ssel.clear(); S.items = []; S.last = null;
        draw();
        await load();
      } catch (e) { fail(e); } finally { S.busy = false; }
    };
  }

  function agedRows(txt) {
    const rows = [];
    String(txt || '').split(/\r?\n/).forEach(line => {
      const m = line.trim().match(/^(\S+?)(?:[\s,;|]+(.*))?$/);
      if (!m) return;
      const rest = String(m[2] || '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
      const p = rest.match(/\d+(\.\d+)?/);
      rows.push({ d: m[1].replace(/[,;|]+$/, ''), price: p ? p[0] : '' });
    });
    return rows;
  }
  async function agedAdd() {
    const ta = root.querySelector('#dhAgedTa');
    const rows = agedRows(ta.value);
    if (!rows.length) { say('Chưa dán domain nào', '#e67e22'); return; }
    const nop = rows.filter(r => !r.price).length;
    if (nop && !confirm(`${nop} dòng chưa có giá. Vẫn thêm vào hàng chờ? (bổ sung giá sau bằng cách dán lại domain + giá)`)) return;
    if (S.busy) return;
    S.busy = true;
    try {
      const d = await api('aged', { rows });
      const bits = [`Thêm ${d.added} domain vào hàng chờ aged`];
      if (d.upd) bits.push(`cập nhật giá ${d.upd}`);
      if (d.moved) bits.push(`${d.moved} chuyển từ Domain sub sang`);
      if (d.mine) bits.push(`${d.mine} đã có trong Kho domain: ${(d.mineList || []).join(', ')}`);
      if (d.bad) bits.push(`${d.bad} dòng không phải domain: ${(d.badList || []).join(', ')}`);
      say(bits.join(' · '), d.bad || d.mine ? '#e67e22' : '#238636', 6000);
      ta.value = '';
      await load();
    } catch (e) { fail(e); } finally { S.busy = false; }
  }

  function trackPicked() {
    if (S.view !== 'mine') return [];
    const ks = new Set();
    [...S.sel].forEach(d => ks.add(d + '|'));
    [...S.ssel].forEach(k => ks.add(k));
    const byD = new Map(S.items.map(it => [it.d, it]));
    return [...ks].map(k => { const j = k.indexOf('|'), it = byD.get(k.slice(0, j)); return it ? { it, s: k.slice(j + 1), h: hostOf(k) } : null; }).filter(Boolean);
  }
  function trackOpen(list) {
    if (!list.length) return;
    if (typeof websites === 'undefined' || typeof siteTracking === 'undefined') { fail('Chưa tải xong dữ liệu Link quan trọng / Theo dõi web'); return; }
    const ov = ovOpen('dhTrkOv', 780);
    const box = ov.querySelector('.dh-ovb');
    const inp = 'width:100%;box-sizing:border-box;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:6px 8px;font-size:12px;font-family:inherit;margin-top:3px';
    const optsOf = (id, fb) => { const el = document.getElementById(id); return el && el.options.length ? [...el.options].map(o => [o.value, o.textContent.trim()]) : fb; };
    const TEAM = optsOf('wf_team', [['Team 01', 'Team 01'], ['Team 02', 'Team 02']]);
    const STT = optsOf('wf_status', [['Tốt', 'Tốt']]);
    const DIF = optsOf('wf_difficulty', [['', 'Chưa xác định']]);
    const sel = (f, L, v) => `<select data-f="${f}" style="${inp}">${L.map(([k, t]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    const tracked = new Set(siteTracking.map(t => t.wsId));
    const rows = list.map(r => {
      const w = websites.find(x => x.url && hn(x.url) === r.h);
      const u = useOf(r.it, r.s), cur = (u && u.cur) || [];
      let mode = 'new', note = '';
      if (w && tracked.has(w.id)) { mode = 'skip'; note = `Đã có trong Theo dõi web (${w.brand || w.url})`; }
      else if (w && w.is301) { mode = 'skip'; note = `Đang là web 301 của ${w.sourceUrl || '?'} trong Link quan trọng`; }
      else if (w) { mode = 'old'; note = `Đã có trong Link quan trọng (${w.brand || w.url}) · chỉ đưa vào Theo dõi web`; }
      return Object.assign({}, r, { w, mode, note, warn: mode === 'new' && cur.length ? '⚠ Host đang dùng: ' + cur.map(useLine).join(' ; ') : '' });
    });
    const card = (r, i) => `<div data-i="${i}" style="border:1px solid var(--t-border);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;${r.mode === 'skip' ? 'opacity:.6' : ''}">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="font-size:14px">${esc(r.h)}</b>${kindTag(r.it)}<span style="color:var(--t-fg-muted);font-size:12px">${r.s ? 'subdomain' : 'domain gốc'}${priceTxt(r.it) ? ' · giá ' + esc(priceTxt(r.it)) : ''}</span></div>
      ${r.note ? `<div style="font-size:12px;color:${r.mode === 'skip' ? 'var(--t-fg-muted)' : 'var(--t-accent)'}">${esc(r.note)}</div>` : ''}
      ${r.warn ? `<div style="font-size:12px;color:var(--t-danger)">${esc(r.warn)}</div>` : ''}
      ${r.mode === 'new' ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px;font-size:12px">
        <label>Tên brand *<input data-f="brand" style="${inp}" placeholder="VD: Debet"></label>
        <label>URL<input value="${esc(r.h)}" disabled style="${inp};opacity:.7"></label>
        <label>Quản trị<input data-f="admin" style="${inp}" placeholder="wp-admin"></label>
        <label>Tài khoản<input data-f="account" style="${inp}" autocomplete="off"></label>
        <label>Mật khẩu<input data-f="password" style="${inp}" autocomplete="off"></label>
        <label>App Password WP<input data-f="appwppass" style="${inp}" autocomplete="off"></label>
        <label>Team${sel('team', TEAM, 'Team 01')}</label>
        <label>Trạng thái${sel('status', STT, 'Tốt')}</label>
        <label>Độ khó${sel('difficulty', DIF, '')}</label>
        <label style="grid-column:1/-1">Ghi chú<input data-f="note" style="${inp}"></label>
      </div>` : ''}
    </div>`;
    const okN = rows.filter(r => r.mode !== 'skip').length;
    box.innerHTML = `<div style="display:flex;align-items:center;gap:10px;margin-bottom:6px"><b style="font-size:15px;flex:1">📈 Thêm vào Theo dõi web (${list.length})</b><button type="button" data-x="no" style="${btn('padding:4px 10px')}">✕</button></div>
      <div style="font-size:12px;color:var(--t-fg-muted);margin-bottom:10px">Lưu thành web gốc trong Link quan trọng rồi đưa vào Theo dõi web. Chỉ bắt buộc Tên brand, các ô khác bổ sung sau trong Link quan trọng cũng được. Đơn giá domain tính vào web này như bình thường.</div>
      <div style="display:flex;flex-direction:column;gap:10px">${rows.map(card).join('')}</div>
      <div id="dhTrkErr" style="color:var(--t-danger);font-size:12px;margin-top:8px"></div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button type="button" data-x="no" style="${btn()}">Hủy</button><button type="button" data-x="ok" style="${btn(pri)}" ${okN ? '' : 'disabled'}>✓ Lưu & thêm ${okN} web</button></div>`;
    const first = box.querySelector('input[data-f="brand"]');
    if (first) first.focus();
    box.addEventListener('click', e => {
      const x = e.target.closest('[data-x]');
      if (!x || x.disabled) return;
      if (x.dataset.x === 'no') { ov.remove(); return; }
      const cards = [...box.querySelectorAll('[data-i]')];
      const val = (c, f) => { const el = c.querySelector(`[data-f="${f}"]`); return el ? (f === 'password' ? el.value : el.value.trim()) : ''; };
      const miss = rows.map((r, i) => r.mode === 'new' && !val(cards[i], 'brand') ? i : -1).filter(i => i >= 0);
      if (miss.length) { box.querySelector('#dhTrkErr').textContent = 'Nhập Tên brand cho: ' + miss.map(i => rows[i].h).join(', '); cards[miss[0]].querySelector('[data-f="brand"]').focus(); return; }
      const ids = [];
      rows.forEach((r, i) => {
        if (r.mode === 'skip') return;
        let id = r.w && r.w.id;
        if (r.mode === 'new') {
          const c = cards[i];
          id = wsNextId++;
          websites.push({ id, brand: val(c, 'brand'), url: r.h, admin: typeof normalizeAdmin === 'function' ? normalizeAdmin(val(c, 'admin')) : val(c, 'admin'), account: val(c, 'account'), password: val(c, 'password'), appwppass: val(c, 'appwppass'), status: val(c, 'status') || 'Tốt', difficulty: val(c, 'difficulty'), note: val(c, 'note'), tags: [], team: val(c, 'team') || 'Team 01', owner: 'Công ty', group: '', is301: false, sourceUrl: '', kho: { d: r.it.d, s: r.s, kind: r.it.kind === 'aged' ? 'aged' : 'sub', at: Date.now() } });
        }
        if (!siteTracking.find(t => t.wsId === id)) siteTracking.push({ wsId: id, entries: [] });
        if (typeof wstAddChangelog === 'function') wstAddChangelog(id, 'manual_entry', `Thêm từ Kho domain (${kindName(r.it)}): ${r.h}`);
        ids.push(id);
      });
      if (typeof saveAppData === 'function') saveAppData();
      if (typeof saveWsTrack === 'function') saveWsTrack();
      if (typeof renderWebsites === 'function') try { renderWebsites(); } catch (er) {}
      if (typeof renderWsTrack === 'function') try { renderWsTrack(); } catch (er) {}
      ov.remove();
      S.sel.clear(); S.ssel.clear(); draw();
      say(`✓ Đã thêm ${ids.length} web vào Link quan trọng + Theo dõi web · Kho tự đổi sang Đã sử dụng sau vài giây`, '#238636', 5000);
    });
  }

  async function wantSave() {
    const inp = root.querySelector('#dhWant');
    if (!inp || S.busy) return;
    const list = inp.value.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
    S.busy = true;
    try {
      const d = await api('wants', { list });
      S.wants = d.wants || [];
      delete inp.dataset.dirty;
      inp.value = S.wants.join(', ');
      const parts = [S.wants.length ? `Đã lưu ${S.wants.length} sub mong muốn` : 'Đã xoá hết sub mong muốn'];
      if (d.up) parts.push(`${d.up} domain Không đạt chuyển sang Kho chờ`);
      if (d.down) parts.push(`${d.down} domain không còn khớp, về Không đạt`);
      if ((d.bad || []).length) parts.push('bỏ mục sai: ' + d.bad.join(', '));
      say(parts.join(' · '), (d.bad || []).length ? '#e67e22' : '#238636');
      await load();
    } catch (e) { fail(e); } finally { S.busy = false; }
  }

  function batches() {
    const m = new Map();
    S.items.forEach(it => { if (it.st === 'mine' && it.stt === SENT && it.sent) { if (!m.has(it.sent)) m.set(it.sent, []); m.get(it.sent).push(it); } });
    return [...m.entries()].sort((a, b) => b[0] - a[0]).map(([id, list]) => ({ id, list }));
  }
  function selBatch() {
    if (S.view !== 'mine' || flatMode() || !S.sel.size) return null;
    return batches().find(x => x.list.length === S.sel.size && x.list.every(it => S.sel.has(it.d))) || null;
  }
  function pickBatch(id) {
    const b = batches().find(x => x.id === id);
    if (!b) return null;
    if (flatMode()) { S.mode = 'tree'; try { localStorage.setItem('dhMode', S.mode); } catch (e) {} }
    S.xfs[fk()] = {}; S.q = '';
    const q = root && root.querySelector('#dhQ');
    if (q) q.value = '';
    S.sel = new Set(b.list.map(it => it.d)); S.ssel.clear(); S.last = null; S.lastH = null;
    draw();
    return b;
  }
  function ovOpen(id, w) {
    const old = document.getElementById(id);
    if (old) old.remove();
    const ov = document.createElement('div');
    ov.id = id;
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:10050;display:flex;align-items:center;justify-content:center;padding:20px';
    ov.innerHTML = `<div class="dh-ovb" style="background:var(--t-subtle);border:1px solid var(--t-border);border-radius:12px;padding:16px;max-width:${w}px;width:100%;max-height:calc(100vh - 40px);overflow:auto;box-sizing:border-box;color:var(--t-fg);font-size:13px"></div>`;
    document.body.appendChild(ov);
    ov.addEventListener('mousedown', e => { if (e.target === ov) ov.remove(); });
    ov.addEventListener('keydown', e => { if (e.key === 'Escape') ov.remove(); });
    return ov;
  }
  const RC = { 'Mua DONE': 'var(--t-success)', 'Không mua được': 'var(--t-danger)', 'Chưa gửi': 'var(--t-warn)', 'Sai định dạng': 'var(--t-fg-muted)' };
  const rTag = r => r ? `<span style="color:${RC[r] || 'var(--t-fg)'};font-weight:600">${esc(r)}</span>` : '<span style="color:var(--t-fg-subtle)">(dòng trống)</span>';
  async function copyTxt(txt, msg) { try { await navigator.clipboard.writeText(txt); say(msg); } catch (e) { fail('Không copy được: ' + e.message); } }
  function repHtml(r, opt) {
    const L = r.lines || [], c = k => L.filter(l => l.r === k).length;
    const head = `<div style="display:flex;gap:10px;flex-wrap:wrap;margin:8px 0">
      <span>Mẻ <b>${esc(when(r.batch))}</b> · ${r.n} domain đã gửi · list dán ${L.length} dòng</span></div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:10px">
        <span>✅ ${rTag('Mua DONE')} <b>${r.done.length}</b></span><span>❌ ${rTag('Không mua được')} <b>${r.fail.length}</b></span><span>⚠ ${rTag('Chưa gửi')} <b>${c('Chưa gửi')}</b></span>${c('Sai định dạng') ? `<span>${rTag('Sai định dạng')} <b>${c('Sai định dạng')}</b></span>` : ''}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <button data-rc="stt" style="${btn()}" title="Mỗi dòng của list bạn dán → trạng thái tương ứng, đúng thứ tự, dòng trống giữ trống">📋 Copy trạng thái (theo list dán · ${L.length} dòng)</button>
        <button data-rc="fail" style="${btn()}" ${r.fail.length ? '' : 'disabled'}>📋 Copy ${r.fail.length} domain Không mua được</button>
      </div>`;
    const rows = L.map((l, i) => `<tr style="border-top:1px solid var(--t-border)"><td style="padding:3px 6px;color:var(--t-fg-muted);text-align:right">${i + 1}</td><td style="padding:3px 6px;max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.raw)}</td><td style="padding:3px 6px;white-space:nowrap">${rTag(l.r)}${l.k ? ` <span style="color:var(--t-fg-muted);font-size:11px">(trong kho: ${esc(l.k)})</span>` : ''}</td></tr>`).join('');
    const tbl = `<div style="max-height:300px;overflow:auto;border:1px solid var(--t-border);border-radius:6px"><table style="width:100%;border-collapse:collapse;font-size:12px"><thead style="position:sticky;top:0;background:var(--t-subtle)"><tr><th style="padding:4px 6px;text-align:right">#</th><th style="padding:4px 6px;text-align:left">Dòng bạn dán</th><th style="padding:4px 6px;text-align:left">Kết quả</th></tr></thead><tbody class="dh-rrows">${rows}</tbody></table></div>`;
    const nob = r.fail.length ? `<div style="margin-top:10px"><b style="color:var(--t-danger)">❌ Đã gửi nhưng không có trong list nhận → Không mua được (${r.fail.length})</b><div class="dh-rfail" style="font-size:12px;color:var(--t-fg-muted);margin-top:4px;word-break:break-all">${r.fail.map(esc).join(' · ')}</div></div>` : '';
    return head + tbl + nob + (opt || '');
  }
  function bindCopy(ov, r) {
    ov.addEventListener('click', e => {
      const b = e.target.closest('[data-rc]');
      if (!b || b.disabled) return;
      if (b.dataset.rc === 'stt') copyTxt((r.lines || []).map(l => l.r).join('\n'), `Đã copy ${(r.lines || []).length} dòng trạng thái (đúng thứ tự list dán)`);
      else copyTxt(r.fail.join('\n'), `Đã copy ${r.fail.length} domain Không mua được`);
    });
  }
  function recvOpen(b) {
    const ov = ovOpen('dhRecvOv', 720), box = ov.querySelector('.dh-ovb');
    let text = '';
    const step1 = () => {
      box.innerHTML = `<div style="font-weight:700;font-size:15px;margin-bottom:6px">📥 Nhận domain · mẻ ${esc(when(b.id))} (${b.list.length} domain ${SENT})</div>
        <div style="font-size:12px;color:var(--t-fg-muted);margin-bottom:8px">Dán list domain mới nhận, mỗi dòng 1 domain (có thể kèm https://, www., cột khác sau dấu tab). Có trong mẻ → <b>Mua DONE</b> · không có trong mẻ → <b>Chưa gửi</b> · trong mẻ mà không có ở list dán → <b>Không mua được</b>. Xem báo cáo xong bấm Xác nhận mới đổi trạng thái.</div>
        <textarea id="dhRecvTa" rows="12" placeholder="domain-a.com&#10;domain-b.net" style="width:100%;box-sizing:border-box;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:8px;font-size:13px;font-family:inherit;resize:vertical"></textarea>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button data-x="no" style="${btn()}">Hủy</button><button data-x="go" style="${btn(pri)}">🔍 So khớp</button></div>`;
      const ta = box.querySelector('#dhRecvTa');
      ta.value = text;
      ta.focus();
    };
    const step2 = r => {
      box.innerHTML = `<div style="font-weight:700;font-size:15px">📥 Báo cáo nhận domain — chưa đổi gì, kiểm tra rồi xác nhận</div>` + repHtml(r, `<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button data-x="back" style="${btn()}">← Sửa list</button><button data-x="no" style="${btn()}">Hủy</button><button data-x="ok" style="${btn(pri)}">✅ Xác nhận đổi trạng thái (${r.done.length} Mua DONE · ${r.fail.length} Không mua được)</button></div>`);
    };
    let cur = null;
    bindCopy(ov, { get lines() { return cur ? cur.lines : []; }, get fail() { return cur ? cur.fail : []; } });
    box.addEventListener('click', async e => {
      const x = e.target.closest('[data-x]');
      if (!x || x.disabled) return;
      const k = x.dataset.x;
      if (k === 'no') { ov.remove(); return; }
      if (k === 'back') { step1(); return; }
      const ds = b.list.map(it => it.d);
      if (k === 'go') {
        text = box.querySelector('#dhRecvTa').value;
        if (!text.trim()) { say('Chưa dán domain nào', '#e67e22'); return; }
        x.disabled = true;
        try { cur = await api('recv', { batch: b.id, ds, text, dry: true }); step2(cur); } catch (er) { fail(er); x.disabled = false; }
        return;
      }
      if (k === 'ok') {
        if (S.busy) return;
        S.busy = true; x.disabled = true;
        try {
          const r = await api('recv', { batch: b.id, ds, text });
          ov.remove();
          say(`Đã nhận mẻ ${when(b.id)}: ${r.done.length} Mua DONE · ${r.fail.length} Không mua được${r.none.length ? ' · ' + r.none.length + ' domain chưa gửi' : ''} · xem lại / hoàn tác ở 📦 Mẻ đã gửi`, '', 8000);
          S.sel.clear();
          await load();
        } catch (er) { fail(er); x.disabled = false; } finally { S.busy = false; }
      }
    });
    step1();
  }
  function histOpen(r) {
    const ov = ovOpen('dhHistOv', 720), box = ov.querySelector('.dh-ovb');
    box.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:15px">🕘 Báo cáo nhận ${esc(when(r.at))}${r.by ? ' · ' + esc(r.by) : ''}</b><button data-x="no" style="${btn('padding:2px 8px')}">✕</button></div>${r.undone ? `<div style="color:var(--t-warn);margin-top:6px">↩ Đã hoàn tác ${esc(when(r.undone))}${r.undoBy ? ' · ' + esc(r.undoBy) : ''}</div>` : ''}` + repHtml(r);
    bindCopy(ov, r);
    box.addEventListener('click', e => { if (e.target.closest('[data-x="no"]')) ov.remove(); });
  }
  function batchOpen() {
    const ov = ovOpen('dhBatchOv', 760), box = ov.querySelector('.dh-ovb');
    const paint = () => {
      const bs = batches();
      const grp = b => [...new Set(b.list.map(it => it.grp).filter(Boolean))].join(', ');
      const bRows = bs.map(b => `<div class="dh-brow" data-b="${b.id}" style="border:1px solid var(--t-border);border-radius:8px;padding:8px 10px;margin-bottom:6px">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>Mẻ ${esc(when(b.id))}</b><span style="color:var(--t-fg-muted)">${b.list.length} domain${grp(b) ? ' · nhóm ' + esc(grp(b)) : ''}</span><span style="flex:1"></span>
          <button data-bp="${b.id}" style="${btn()}">☑ Chọn cả mẻ</button><button data-br="${b.id}" style="${btn(pri)}">📥 Nhận domain</button></div>
          <div style="font-size:11px;color:var(--t-fg-muted);margin-top:4px;word-break:break-all">${b.list.slice(0, 8).map(it => esc(it.d)).join(' · ')}${b.list.length > 8 ? ` · … +${b.list.length - 8}` : ''}</div></div>`).join('') || `<div style="color:var(--t-fg-muted);padding:6px 0">Chưa có mẻ nào đang ở trạng thái ${SENT}. Tick domain → 📌 Gán trạng thái "${SENT}" (gán 1 lần = 1 mẻ).</div>`;
      const hRows = S.recv.map(r => `<div class="dh-hrow" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--t-border);padding:6px 0;${r.undone ? 'opacity:.6' : ''}">
          <span style="min-width:96px">${esc(when(r.at))}</span><span style="color:var(--t-fg-muted)">mẻ ${esc(when(r.batch))}</span>
          <span>✅ ${r.done.length} · ❌ ${r.fail.length}${(r.none || []).length ? ' · ⚠ ' + r.none.length + ' chưa gửi' : ''}</span>${r.by ? `<span style="color:var(--t-fg-subtle);font-size:11px">${esc(r.by)}</span>` : ''}<span style="flex:1"></span>
          ${r.undone ? `<span style="color:var(--t-warn);font-size:12px">↩ đã hoàn tác ${esc(when(r.undone))}</span>` : ''}
          <button data-hv="${r.id}" style="${btn()}">👁 Xem báo cáo</button>${r.undone ? '' : `<button data-hu="${r.id}" style="${btn('color:var(--t-danger)')}">↩ Hoàn tác</button>`}</div>`).join('') || '<div style="color:var(--t-fg-muted);padding:6px 0">Chưa nhận mẻ nào.</div>';
      box.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b style="font-size:15px">📦 Mẻ đã gửi</b><span style="flex:1"></span>${window.BUD ? `<button data-x="price" style="${btn()};margin-right:6px" title="Giá gửi / giá thực tế của từng mẻ đã mua (tính vào tab Quản lý ngân sách)">💰 Giá mẻ đã mua</button>` : ''}<button data-x="no" style="${btn('padding:2px 8px')}">✕</button></div>
        <div style="font-size:12px;color:var(--t-fg-muted);margin-bottom:8px">Mỗi lần gán "${SENT}" (1 lần gán hàng loạt) = 1 mẻ. Nút Nhận domain chỉ hiện khi tick đúng đủ cả 1 mẻ.</div>
        ${bRows}
        <div style="font-weight:600;margin:12px 0 4px">🕘 Lịch sử nhận</div>${hRows}`;
    };
    paint();
    box.addEventListener('click', async e => {
      const t = e.target;
      if (t.closest('[data-x="no"]')) { ov.remove(); return; }
      if (t.closest('[data-x="price"]')) { window.BUD.khoBatches(); return; }
      const bp = t.closest('[data-bp]'), br = t.closest('[data-br]');
      if (bp || br) {
        const b = pickBatch(Number((bp || br).dataset[bp ? 'bp' : 'br']));
        ov.remove();
        if (!b) { say('Mẻ này không còn', '#e67e22'); return; }
        if (br) recvOpen(b); else say(`Đã chọn cả mẻ ${when(b.id)} (${b.list.length} domain) · bấm 📥 Nhận domain trên thanh công cụ`);
        return;
      }
      const hv = t.closest('[data-hv]');
      if (hv) { const r = S.recv.find(x => x.id === Number(hv.dataset.hv)); if (r) histOpen(r); return; }
      const hu = t.closest('[data-hu]');
      if (hu) {
        const r = S.recv.find(x => x.id === Number(hu.dataset.hu));
        if (!r || S.busy) return;
        if (!confirm(`Hoàn tác lần nhận ${when(r.at)}? ${r.done.length + r.fail.length} domain của mẻ ${when(r.batch)} về lại trạng thái trước khi nhận (${SENT}).`)) return;
        S.busy = true;
        try { const d = await api('recv-undo', { id: r.id }); say(`Đã hoàn tác: ${d.n} domain về trạng thái trước khi nhận`); await load(); paint(); } catch (er) { fail(er); } finally { S.busy = false; }
      }
    });
  }

  const SEPS = { tab: ['Tab (ra cột Excel)', '\t'], bar: ['Gạch đứng |', ' | '], comma: ['Dấu phẩy', ', '], space: ['Khoảng trắng', ' '] };
  const cpSpec = () => colSpec().filter(x => x.c);
  function cpCols() {
    const spec = cpSpec(), L = S.cp.cols[fk()];
    return Array.isArray(L) ? L.filter(c => spec.some(x => x.c === c)) : [spec[0].c];
  }
  const cpName = c => (cpSpec().find(x => x.c === c) || {}).label || c;
  const domRow = it => ({ k: 'D:' + it.d, it, s: null, x: null });
  const subRow = (it, k) => { const s = k.slice(it.d.length + 1); return { k, it, s, x: s ? (it.subs || []).find(y => y.s === s) || { s, n: 0 } : null }; };
  function cpPicked() {
    if (flatMode()) return refine(hostsAll()).filter(o => S.ssel.has(o.k)).map(o => subRow(o.it, o.k));
    return refine(S.items).flatMap(it => [
      ...(S.sel.has(it.d) ? [domRow(it)] : []),
      ...(S.view === 'mine' ? [...(S.ssel.has(it.d + '|') && !S.sel.has(it.d) ? [subRow(it, it.d + '|')] : []), ...(it.subs || []).filter(x => S.ssel.has(it.d + '|' + x.s)).map(x => subRow(it, it.d + '|' + x.s))] : []),
    ]);
  }
  function cpRows() {
    const p = cpPicked();
    if (p.length) return { list: p, all: false };
    return { list: flatMode() ? hosts().map(o => subRow(o.it, o.k)) : shown().map(domRow), all: true };
  }
  function cpVal(c, r) {
    const it = r.it, subs = (it.subs || []).map(x => `${x.s} ${x.n}`).join(' · ');
    const join = (...a) => a.filter(Boolean).join(' · ');
    if (c === 'd' || c === 'h') return (r.s ? r.s + '.' : '') + it.d;
    if (c === 'price' || c === 'hprice') return priceTxt(it);
    if (c === 'sub' || c === 'hpages') return r.s == null ? String((it.subs || []).length) : r.s ? (r.x.n ? r.x.n + ' trang' : '') : 'domain gốc';
    if (c === 'grp' || c === 'hgrp') return it.grp || '';
    if (c === 'stt' || c === 'hstt') return r.s == null ? domName(it) : hostName(it, r.s || '');
    if (c === 'take' || c === 'htake') return when(it.take);
    if (c === 'add') return when(it.add);
    if (c === 'mtime') return when(it.chk || it.man);
    if (c === 'kind' || c === 'hkind') return kindName(it);
    if (c === 'chk') return when(it.chk);
    if (c === 'subs') return subs;
    if (c === 'mres') return join(manRes(it), subs);
    if (c === 'qst') return it.st === 'run' ? 'đang kiểm' : 'chờ kiểm';
    if (c === 'why') return join(it.reason, subs);
    if (c === 'err') return it.reason || '';
    if (c === 'left') return left(it).replace(/<[^>]*>/g, '').trim();
    return '';
  }
  const cpClean = v => String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').trim();
  const trKey = tr => { const k = tr.querySelector('.dh-sck'); if (k) return k.dataset.k; const it = tr.dataset.i != null && shown()[Number(tr.dataset.i)]; return it ? 'D:' + it.d : ''; };
  function cpOne(tr) {
    const k = trKey(tr);
    if (!k) return null;
    const d = k.startsWith('D:') ? k.slice(2) : k.slice(0, k.indexOf('|'));
    const it = S.items.find(x => x.d === d);
    return it ? (k.startsWith('D:') ? domRow(it) : subRow(it, k)) : null;
  }
  async function cpDo(list) {
    const cols = cpCols();
    if (!cols.length) { say('Chưa chọn cột nào, bấm tên cột để chọn', '#d29922'); return; }
    if (!list.length) { say('Không có hàng nào để copy', '#d29922'); return; }
    const sep = SEPS[S.cp.sep][1];
    const lines = list.map(r => cols.map(c => cpClean(cpVal(c, r))).join(sep));
    if (S.cp.head) lines.unshift(cols.map(cpName).join(sep));
    try { await navigator.clipboard.writeText(lines.join('\n')); } catch (e) { fail('Không copy được: ' + e.message); return; }
    const ks = new Set(list.map(r => r.k));
    const trs = [...root.querySelectorAll('#dhBody tr')].filter(tr => ks.has(trKey(tr)));
    trs.forEach(tr => tr.classList.add('dh-fl'));
    setTimeout(() => trs.forEach(tr => tr.classList.remove('dh-fl')), 700);
    say(`Đã copy ${list.length} hàng × ${cols.map(cpName).join(' → ')}`);
  }
  function cpSave() {
    const n = S.cpDirty = ++S.cpN;
    clearTimeout(S.cpT);
    S.cpT = setTimeout(async () => {
      try { await api('copycfg', S.cp); } catch (e) { fail('Chưa lưu được lựa chọn copy: ' + e.message); }
      if (S.cpDirty === n) S.cpDirty = 0;
    }, 400);
  }
  function cpToggle(c) {
    const L = cpCols(), i = L.indexOf(c);
    if (i < 0) L.push(c); else L.splice(i, 1);
    S.cp.cols[fk()] = L;
    cpSave();
    draw();
  }
  function cpFoot() {
    if (!S.copying) return '';
    const { list, all } = cpRows(), cols = cpCols();
    return `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:8px 12px;border:1px solid var(--t-accent);border-radius:8px;background:var(--t-subtle);font-size:12px;color:var(--t-fg)"><b>${all ? `Tất cả ${list.length} ${flatMode() ? 'host' : 'domain'} đang hiện` : `${list.length} hàng đã chọn`}</b><span>× ${cols.length ? cols.map(c => esc(cpName(c))).join(' → ') : 'chưa chọn cột'}</span><select class="dh-sep" style="${btn('padding:5px 8px')}" title="Ngăn cách giữa các cột">${Object.entries(SEPS).map(([k, v]) => `<option value="${k}" ${S.cp.sep === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select><label style="display:inline-flex;gap:4px;align-items:center;cursor:pointer"><input type="checkbox" class="dh-cphead" ${S.cp.head ? 'checked' : ''}> Kèm tên cột</label><button data-a="cpgo" style="${btn(pri)}" ${cols.length && list.length ? '' : 'disabled'}>📋 Copy</button><button data-a="cpnone" style="${btn()}" ${cols.length ? '' : 'disabled'}>Bỏ chọn cột</button><span style="color:var(--t-fg-muted)">Bấm tên cột để chọn theo thứ tự · bấm vào 1 hàng để copy riêng hàng đó</span></div>`;
  }
  function cpCss() {
    if (!S.copying) return '';
    const spec = colSpec(), at = cpCols().map(c => spec.findIndex(x => x.c === c) + 2);
    return '#dhBody tr{cursor:copy}#dhHead th[data-cp]{cursor:pointer;user-select:none}#dhHead th[data-cp]:hover{background:color-mix(in srgb,var(--t-accent) 22%,var(--t-subtle))}'
      + at.map(i => `#dhHead th:nth-child(${i}){background:color-mix(in srgb,var(--t-accent) 30%,var(--t-subtle)) !important}#dhBody td:nth-child(${i}){background:color-mix(in srgb,var(--t-accent) 12%,var(--t-subtle));box-shadow:inset 1px 0 0 var(--t-accent),inset -1px 0 0 var(--t-accent)}`).join('')
      + '#dhBody tr.dh-fl>td{background:color-mix(in srgb,var(--t-success) 40%,var(--t-subtle)) !important}';
  }

  async function run(a) {
    if (a === 'cpmode') { S.copying = !S.copying; popClose(); draw(); return; }
    if (a === 'cpgo') { cpDo(cpRows().list); return; }
    if (a === 'cpnone') { S.cp.cols[fk()] = []; cpSave(); draw(); return; }
    if (a === 'manual') { manOpen(); return; }
    if (a === 'aged') { agedAdd(); return; }
    if (a === 'track') { trackOpen(trackPicked()); return; }
    if (a === 'batches') { batchOpen(); return; }
    if (a === 'recv') { const b = selBatch(); if (b) recvOpen(b); return; }
    if (a === 'wants') { wantSave(); return; }
    if (a === 'ncsv') { ncRun(); return; }
    const list = shown();
    const picked = list.filter(it => S.sel.has(it.d));
    const ds = picked.map(it => it.d);
    if (a === 'copy' && S.view === 'mine' && (S.ssel.size || flatMode())) {
      const hs = S.ssel.size ? [...S.ssel].map(hostOf) : hosts().map(o => o.h);
      try { await navigator.clipboard.writeText(hs.join('\n')); say(`Đã copy ${hs.length} host`); } catch (e) { fail('Không copy được: ' + e.message); }
      return;
    }
    if (a === 'csv' && flatMode()) {
      const doms = new Set(S.ssel.size ? rootsPicked() : hosts().map(o => o.it.d));
      csvOut(S.items.filter(it => doms.has(it.d)));
      return;
    }
    if (a === 'copy') {
      const src = picked.length ? picked : list;
      try { await navigator.clipboard.writeText(src.map(it => it.d).join('\n')); say(`Đã copy ${src.length} domain`); } catch (e) { fail('Không copy được: ' + e.message); }
      return;
    }
    if (a === 'csv') { csvOut(picked.length ? picked : list); return; }
    if (a === 'labels') { if (lab) labClose(); else labOpen(root.querySelector('[data-a="labels"]')); return; }
    if (a === 'openall') {
      const withSubs = S.items.filter(it => (it.subs || []).length);
      if (withSubs.every(it => S.open.has(it.d))) S.open.clear(); else withSubs.forEach(it => S.open.add(it.d));
      draw();
      return;
    }
    if (a === 'delsub') {
      const pairs = subPicked().map(k => { const j = k.indexOf('|'); return { d: k.slice(0, j), s: k.slice(j + 1) }; });
      if (!pairs.length || S.busy) return;
      if (!confirm(`Xoá ${pairs.length} subdomain khỏi Kho của tôi?`)) return;
      S.busy = true;
      try {
        const d = await api('delsub', { pairs });
        say(`Đã xoá ${d.n} subdomain`);
        S.ssel.clear();
        await load();
      } catch (e) { fail(e); } finally { S.busy = false; }
      return;
    }
    if (a === 'clearf') { S.xfs[fk()] = {}; popClose(); S.sel.clear(); S.ssel.clear(); S.last = null; S.lastH = null; draw(); return; }
    if (!ds.length || S.busy) return;
    if (a === 'del' && !confirm(`Xoá ${ds.length} domain? Domain đã xoá sẽ không được thêm lại khi tải CSV.`)) return;
    if (a === 'unman' && !confirm(`Hủy nhập ${ds.length} domain? Domain nhập thủ công sẽ bị bỏ khỏi danh sách chờ xác nhận.`)) return;
    const weak = picked.filter(it => it.st === 'fail').length;
    if (a === 'confirm' && weak && !confirm(`${weak} domain chưa đủ tiêu chí subdomain. Vẫn chuyển vào Kho của tôi?`)) return;
    S.busy = true;
    try {
      const d = await api(a, { ds });
      const msg = { take: S.view === 'age' ? 'Đã thêm vào Kho domain' : 'Đã nhận', untake: 'Đã trả về hàng chờ', recheck: 'Đã đưa vào hàng chờ kiểm lại', del: 'Đã xoá', confirm: 'Đã chuyển vào Kho của tôi', unman: 'Đã hủy nhập' }[a];
      say(a === 'except' ? `Đã phá lệ ${d.n} domain, chuyển vào Kho chờ` : `${msg} ${d.n} domain`);
      S.sel.clear();
      await load();
    } catch (e) { fail(e); } finally { S.busy = false; }
  }

  function setView(v) {
    if (S.view === v) return;
    popClose(); S.view = v; S.lastOf[topOf(v)] = v; S.sel.clear(); S.ssel.clear(); labClose(); S.last = null; S.items = [];
    try { localStorage.setItem('dhView', v); } catch (e) {}
    draw(); load();
  }

  function bind() {
    root.addEventListener('click', e => {
      const tp = e.target.closest('[data-top]');
      if (tp) { const t = TOPS.find(x => x[0] === tp.dataset.top); if (t) setView(S.lastOf[t[0]] || t[3]); return; }
      const v = e.target.closest('[data-v]');
      if (v) { setView(v.dataset.v); return; }
      const fn = e.target.closest('[data-fn]');
      if (fn) { if (P && P.c === fn.dataset.fn) popClose(); else popOpen(fn.dataset.fn, fn); return; }
      if (S.copying) {
        const cth = e.target.closest('th[data-cp]');
        if (cth) { cpToggle(cth.dataset.cp); return; }
        const tr = e.target.closest('#dhBody tr');
        if (tr && !e.target.closest('input,button,select,label,td:first-child') || tr && e.target.closest('a')) {
          e.preventDefault();
          const r = cpOne(tr);
          if (r) cpDo([r]);
          return;
        }
      }
      const a = e.target.closest('[data-a]');
      if (a && !a.disabled) { run(a.dataset.a); return; }
      const md = e.target.closest('[data-mode]');
      if (md) { if (S.mode !== md.dataset.mode) { S.mode = md.dataset.mode; try { localStorage.setItem('dhMode', S.mode); } catch (er) {} S.lastH = null; S.last = null; S.sel.clear(); S.ssel.clear(); draw(); } return; }
      const tg = e.target.closest('[data-tg]');
      if (tg && !tg.disabled) { const d = tg.dataset.tg; S.open.has(d) ? S.open.delete(d) : S.open.add(d); draw(); return; }
      const sck = e.target.closest('.dh-sck');
      if (sck) {
        const on = sck.checked;
        if (sck.dataset.hi != null) {
          const hl = hosts(), i = Number(sck.dataset.hi);
          if (e.shiftKey && S.lastH != null) {
            const [x, y] = [Math.min(S.lastH, i), Math.max(S.lastH, i)];
            for (let k = x; k <= y; k++) if (hl[k]) on ? S.ssel.add(hl[k].k) : S.ssel.delete(hl[k].k);
          } else on ? S.ssel.add(sck.dataset.k) : S.ssel.delete(sck.dataset.k);
          S.lastH = i;
        } else on ? S.ssel.add(sck.dataset.k) : S.ssel.delete(sck.dataset.k);
        draw();
        return;
      }
      const ck = e.target.closest('.dh-ck');
      if (ck) {
        const list = shown();
        const i = Number(ck.dataset.i);
        const on = ck.checked;
        if (e.shiftKey && S.last != null) {
          const [x, y] = [Math.min(S.last, i), Math.max(S.last, i)];
          for (let k = x; k <= y; k++) if (list[k]) on ? S.sel.add(list[k].d) : S.sel.delete(list[k].d);
        } else on ? S.sel.add(list[i].d) : S.sel.delete(list[i].d);
        S.last = i;
        draw();
        return;
      }
      if (e.target.id === 'dhAll' && flatMode()) {
        hosts().forEach(o => e.target.checked ? S.ssel.add(o.k) : S.ssel.delete(o.k));
        draw();
        return;
      }
      if (e.target.id === 'dhAll') {
        const list = shown();
        if (e.target.checked) list.forEach(it => S.sel.add(it.d)); else list.forEach(it => S.sel.delete(it.d));
        draw();
      }
    });
    root.addEventListener('input', e => {
      if (e.target.id === 'dhQ') { S.q = e.target.value; S.last = null; S.lastH = null; draw(); }
      if (e.target.id === 'dhWant') e.target.dataset.dirty = '1';
    });
    root.addEventListener('keydown', e => { if (e.target.id === 'dhWant' && e.key === 'Enter') { e.preventDefault(); wantSave(); } });
    root.addEventListener('change', e => {
      if (e.target.classList.contains('dh-tag')) { setTag(e.target.dataset.f, [e.target.dataset.d], e.target.value); return; }
      if (e.target.classList.contains('dh-sep')) { S.cp.sep = e.target.value; cpSave(); draw(); return; }
      if (e.target.classList.contains('dh-cphead')) { S.cp.head = e.target.checked; cpSave(); draw(); return; }
      if (e.target.classList.contains('dh-bulk')) {
        const v = e.target.value;
        if (!v) return;
        const ds = flatMode() ? rootsPicked() : shown().filter(it => S.sel.has(it.d)).map(it => it.d);
        setTag(e.target.dataset.f, ds, v === '__none' ? '' : v);
        return;
      }
      if (e.target.id === 'dhFile' && e.target.files.length) { importFiles([...e.target.files]); e.target.value = ''; }
    });
    root.addEventListener('scroll', () => popClose(), true);
    root.addEventListener('dragover', e => { if (e.target.closest('#dhDrop')) { e.preventDefault(); e.target.closest('#dhDrop').style.borderColor = 'var(--t-accent)'; } });
    root.addEventListener('dragleave', e => { const z = e.target.closest('#dhDrop'); if (z) z.style.borderColor = ''; });
    root.addEventListener('drop', e => {
      const z = e.target.closest('#dhDrop');
      if (!z) return;
      e.preventDefault();
      z.style.borderColor = '';
      if (e.dataTransfer.files.length) importFiles([...e.dataTransfer.files]);
    });
  }

  const PK = { q: '', free: true, sort: '', only: '', xf: DEF_GRP ? { grp: new Set([DEF_GRP, '(Chưa có nhóm)']) } : {} };
  try { const v = localStorage.getItem('dhPickOnly'); if (['root', 'sub'].includes(v)) PK.only = v; } catch (e) {}
  const PK_COLS = [['kind', 'URL'], ['dk', 'Loại domain'], ['price', 'Giá'], ['n', 'Số trang'], ['grp', 'Nhóm'], ['stt', 'Trạng thái'], ['buy', 'Ngày mua']];
  window.dhPick = async function (onPick, opt) {
    const old = document.getElementById('dhPickOv');
    if (old) old.remove();
    PK.q = '';
    const taken = (opt && opt.taken) || new Map();
    const multi = (opt && opt.multi) || 0, labs = (opt && opt.labels) || [], chosen = [];
    const live = new Map();
    if (typeof siteTracking !== 'undefined' && typeof websites !== 'undefined') (siteTracking || []).forEach(t => {
      const w = websites.find(x => x.id === t.wsId);
      (t.redirectCommands || []).forEach(c => { if (c && c.status === 'Đang 301' && c.type !== 'merge' && c.destUrl) live.set(hn(c.destUrl), (w && w.brand) || ''); });
    });
    const ov = document.createElement('div');
    ov.id = 'dhPickOv';
    ov.style.cssText = 'position:fixed;inset:0;z-index:100070;background:rgba(1,4,9,.65);display:flex;align-items:center;justify-content:center;padding:16px';
    const inp = 'background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:6px 8px;font-size:12px;font-family:inherit';
    ov.innerHTML = `<style>#dhPickOv tr[data-h]{cursor:pointer}#dhPickOv tr[data-h]:hover>td,#dhPickOv tr[data-h]:focus>td{background:color-mix(in srgb,var(--t-accent) 22%,var(--t-canvas))}#dhPickOv tr[data-h]:focus{outline:none}#dhPickOv .pk-fb{background:none;border:1px solid transparent;border-radius:4px;color:var(--t-fg-muted);cursor:pointer;padding:0 4px;margin-left:4px;font-size:11px;line-height:16px}#dhPickOv .pk-fb:hover{border-color:var(--t-border);color:var(--t-fg)}#dhPickOv .pk-fb.on{background:var(--t-accent);color:#fff}#dhPkPop label{display:flex;align-items:center;gap:6px;padding:2px 4px;border-radius:4px;cursor:pointer;white-space:nowrap}#dhPkPop label:hover{background:var(--t-muted)}</style>
      <div style="position:relative;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.45);width:980px;max-width:100%;height:min(740px,90vh);padding:14px 16px;display:flex;flex-direction:column;gap:10px;box-sizing:border-box">
        <div style="display:flex;align-items:center;gap:10px"><b style="font-size:15px;flex:1">✅ Kho của tôi · ${multi ? `chọn nhanh ${multi} URL đích` : 'chọn URL đích'}</b><button type="button" data-pk="x" title="Đóng" style="${btn('padding:4px 10px')}">✕</button></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:12px">
          <input id="dhPickQ" placeholder="Tìm domain / subdomain…" style="${inp};flex:1;min-width:180px">
          <span id="dhPickOnly" style="display:inline-flex;border:1px solid var(--t-border);border-radius:7px;overflow:hidden">${[['', '🌳 Gốc + sub'], ['root', '🏠 Chỉ gốc'], ['sub', '🔗 Chỉ sub']].map(([k, l]) => `<button type="button" data-only="${k}" style="${btn('border:0;border-radius:0;padding:5px 10px')}">${l}</button>`).join('')}</span>
          <select id="dhPickSort" style="${inp}"><option value="">Sắp xếp: mặc định</option><option value="new">Ngày mua: gần nhất trước</option><option value="old">Ngày mua: cũ nhất trước</option></select>
          <label style="display:inline-flex;gap:5px;align-items:center;cursor:pointer;white-space:nowrap"><input type="checkbox" id="dhPickFree"> Ẩn URL đang dùng / đang lên lệnh / đã chọn</label>
          <button type="button" id="dhPickClr" style="${btn('padding:4px 10px;font-size:12px;display:none')}">✕ Xoá mọi lọc</button>
        </div>
        <div id="dhPickInfo" style="font-size:12px;color:var(--t-fg-muted)">Đang tải Kho của tôi…</div>
        ${multi ? `<div style="display:flex;gap:8px;align-items:center;font-size:12px;padding:8px 10px;border:1px solid var(--t-border);border-radius:8px;background:var(--t-subtle)"><span id="dhPickMc" style="flex:1;line-height:1.5"></span><button type="button" id="dhPickNone" style="${btn('padding:4px 10px;font-size:12px')}">Bỏ chọn hết</button><button type="button" id="dhPickGo" style="${btn('padding:4px 14px;font-size:12px')}">✓ Áp dụng</button></div>` : ''}
        <div style="flex:1;overflow:auto;border:1px solid var(--t-border);border-radius:8px"><table style="width:100%;border-collapse:collapse;font-size:13px"><thead style="position:sticky;top:0;background:var(--t-subtle);z-index:1"><tr>${PK_COLS.map(([k, l]) => `<th style="padding:6px 8px;text-align:left;white-space:nowrap">${l}<button type="button" class="pk-fb" data-pkc="${k}" title="Lọc / sắp xếp cột ${l}">▾</button></th>`).join('')}</tr></thead><tbody id="dhPickBody"></tbody></table></div>
      </div>`;
    document.body.appendChild(ov);
    const $ = q => ov.querySelector(q);
    let items = [], rows = [];
    const popClose = () => { const p = document.getElementById('dhPkPop'); if (p) { p.remove(); return true; } return false; };
    const onKey = e => {
      if (!ov.isConnected) { document.removeEventListener('keydown', onKey, true); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!popClose()) close(); }
    };
    const close = () => { document.removeEventListener('keydown', onKey, true); ov.remove(); };
    let warnMsg = '';
    const pick = h => {
      if (!multi) { close(); onPick(h); return; }
      warnMsg = '';
      const i = chosen.indexOf(h);
      if (i >= 0) chosen.splice(i, 1);
      else {
        const r = rows.find(x => x.h === h);
        if (r && (flag(r) || sysKey(r.it, r.s) === 'pend')) warnMsg = h + ' đang lên lệnh / đã chọn ở dòng khác — chọn URL khác';
        else if (chosen.length >= multi) warnMsg = 'Đã chọn đủ ' + multi + ' URL — bỏ bớt 1 URL rồi mới chọn thêm';
        else chosen.push(h);
      }
      drawPick();
    };
    function paintMulti() {
      if (!multi) return;
      const n = chosen.length, ok = n === multi;
      $('#dhPickMc').innerHTML = (warnMsg ? `<div style="color:#f2a154">⚠️ ${esc(warnMsg)}</div>` : '') + `Đã chọn <b style="color:${ok ? '#3fb950' : '#f2a154'}">${n}/${multi}</b> URL${ok ? '' : ` · chọn đủ ${multi} URL mới áp được`} · điền theo thứ tự bấm: ${labs.map((l, i) => `<span style="white-space:nowrap">${esc(l)} ← <b>${esc(chosen[i] || '…')}</b></span>`).join(' · ')}`;
      const go = $('#dhPickGo');
      go.disabled = !ok;
      go.style.cssText = btn('padding:4px 14px;font-size:12px') + (ok ? ';background:#238636;color:#fff;border-color:#238636' : ';opacity:.5;cursor:not-allowed');
    }
    document.addEventListener('keydown', onKey, true);
    const tag = (f, v) => v ? `<span style="display:inline-block;max-width:150px;overflow:hidden;text-overflow:ellipsis;vertical-align:middle;border-radius:10px;padding:1px 8px;font-size:12px;font-weight:600;white-space:nowrap;border:1px solid ${tagLine(f, v)};background:${tagBg(f, v)}">${esc(v)}</span>` : '<span style="color:var(--t-fg-subtle)">—</span>';
    const pill = (col, ic, t, sub) => `<div style="line-height:1.35"><span style="display:inline-block;padding:1px 8px;border-radius:10px;border:1px solid ${col};background:color-mix(in srgb,${col} 20%,transparent);color:var(--t-fg);font-size:12px;font-weight:600;white-space:nowrap">${ic} ${esc(t)}</span>${sub ? `<div style="font-size:11px;color:var(--t-fg-muted);white-space:nowrap">${esc(sub)}</div>` : ''}</div>`;
    const stOf = r => hostName(r.it, r.s);
    const hk = r => hn(r.h);
    const flag = r => taken.has(hk(r)) ? 'taken' : (live.has(hk(r)) && !['used', 'pend'].includes(sysKey(r.it, r.s))) ? 'live' : '';
    const stLabel = r => { const f = flag(r); return f === 'taken' ? 'Đã chọn ở dòng khác' : f === 'live' ? S.sys.pend : stOf(r); };
    const sttHtml = r => {
      const f = flag(r);
      if (f === 'taken') return pill('#f2a154', '↩', 'Đã chọn ở dòng khác', 'cho ' + taken.get(hk(r)));
      if (f === 'live') return pill('#f2a154', '⏳', S.sys.pend, '→ ' + live.get(hk(r)) + ' · Đang 301');
      return sysBadge(r.it, r.s) || tag('stt', buyStt(r.it));
    };
    const buyIt = it => it.buy || it.take || 0;
    const buyAt = r => buyIt(r.it);
    const busy = r => ['used', 'pend'].includes(sysKey(r.it, r.s)) || !!flag(r);
    const val = (k, r) => k === 'kind' ? (r.s ? 'Subdomain' : 'Domain gốc') : k === 'dk' ? kindName(r.it) : k === 'price' ? (priceTxt(r.it) || '(Trống)') : k === 'n' ? (r.s ? (r.x.n ? r.x.n + ' trang' : '(Trống)') : 'domain gốc') : k === 'grp' ? (r.it.grp || '(Chưa có nhóm)') : k === 'stt' ? (stLabel(r) || '(Trống)') : (dm(buyAt(r)) || '(Trống)');
    const ord = (k, a, b) => k === 'price' || k === 'n' ? (parseFloat(a) || 0) - (parseFloat(b) || 0) : k === 'buy' ? (a.split('/').reverse().join('') > b.split('/').reverse().join('') ? 1 : -1) : a.localeCompare(b, 'vi');
    const allRows = () => items.flatMap(it => [{ h: it.d, it, s: '', x: null, kid: (it.subs || []).length > 0 }, ...(it.subs || []).map(x => ({ h: x.s + '.' + it.d, it, s: x.s, x }))]);
    const inOnly = r => !PK.only || (PK.only === 'sub' ? !!r.s : !r.s);
    const pass = (r, skip) => Object.entries(PK.xf).every(([k, set]) => k === skip || !set || set.has(val(k, r)));
    function list() {
      const q = PK.q.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
      const m = allRows().filter(r => inOnly(r) && (!q || r.h.includes(q)) && pass(r));
      const out = PK.free ? m.filter(r => !busy(r)) : m;
      let its = items.slice();
      if (PK.sort) {
        const dir = PK.sort === 'new' ? -1 : 1;
        its = its.map((it, i) => [it, i]).sort((a, b) => ((buyIt(a[0]) - buyIt(b[0])) * dir) || (a[1] - b[1])).map(x => x[0]);
      }
      const by = new Map();
      out.forEach(r => { if (!by.has(r.it)) by.set(r.it, []); by.get(r.it).push(r); });
      const view = [];
      its.forEach(it => { const L = by.get(it); if (!L) return; if (!PK.only && (it.subs || []).length) view.push({ hdr: true, it }); view.push(...L); });
      return { out: view.filter(r => !r.hdr), view, hid: m.length - out.length };
    }
    const hdrRow = it => {
      const hs = ['', ...(it.subs || []).map(x => x.s)], nu = hs.filter(h => sysKey(it, h)).length;
      return `<tr class="pk-hdr" title="${esc(it.d)} có ${hs.length - 1} sub — chọn gốc hoặc sub ở các dòng bên dưới" style="border-top:1px solid var(--t-border);background:var(--t-subtle);cursor:default">
        <td style="padding:6px 8px;white-space:nowrap;font-weight:700">${esc(it.d)}</td>
        <td style="padding:6px 8px">${kindTag(it)}</td>
        <td style="padding:6px 8px;white-space:nowrap">${esc(priceTxt(it))}</td>
        <td style="padding:6px 8px;white-space:nowrap;color:var(--t-fg-muted);font-size:12px">${hs.length - 1} sub</td>
        <td style="padding:6px 8px">${tag('grp', it.grp || '')}</td>
        <td style="padding:6px 8px">${tag('stt', domName(it))}${nu ? `<div style="font-size:11px;color:var(--t-fg-muted);margin-top:2px">${nu}/${hs.length} URL đã dùng</div>` : ''}</td>
        <td style="padding:6px 8px;white-space:nowrap;color:var(--t-fg-muted);font-size:11px">${esc(dm(buyIt(it)) || '—')}</td></tr>`;
    };
    function drawPick() {
      const { out, view, hid } = list();
      rows = out;
      const cap = 1000;
      const nf = Object.values(PK.xf).filter(Boolean).length;
      $('#dhPickInfo').textContent = `${out.length} URL${out.length > cap ? ` (hiện ${cap} dòng đầu)` : ''}${nf ? ` · đang lọc ${nf} cột` : ''}${hid ? ` · đang ẩn ${hid} URL đang dùng / đang lên lệnh / đã chọn` : ''} · ${multi ? 'bấm từng dòng để chọn / bỏ chọn' : 'bấm vào 1 dòng để chọn'}`;
      $('#dhPickClr').style.display = nf || PK.sort ? '' : 'none';
      ov.querySelectorAll('[data-only]').forEach(b => { const on = b.dataset.only === PK.only; b.style.cssText = btn('border:0;border-radius:0;padding:5px 10px;' + (on ? pri : '')); });
      ov.querySelectorAll('[data-pkc]').forEach(b => b.classList.toggle('on', !!PK.xf[b.dataset.pkc] || (b.dataset.pkc === 'buy' && !!PK.sort)));
      $('#dhPickBody').innerHTML = view.slice(0, cap).map(r => r.hdr ? hdrRow(r.it) : `<tr data-h="${esc(r.h)}" tabindex="0" title="${multi ? 'Chọn / bỏ chọn' : 'Chọn'} ${esc(r.h)}" style="border-top:1px solid var(--t-border)${busy(r) ? ';opacity:.6' : ''}${chosen.includes(r.h) ? ';background:color-mix(in srgb,#238636 24%,transparent)' : ''}">
        <td style="padding:6px 8px;white-space:nowrap;${PK.only ? (r.s ? '' : 'font-weight:600') : r.s || r.kid ? 'padding-left:24px' : 'font-weight:600'}">${r.s ? `<span style="color:var(--t-accent)">${esc(r.s)}</span><span style="color:var(--t-fg-muted)">.${esc(r.it.d)}</span>` : r.kid && !PK.only ? `${esc(r.h)}<span style="color:var(--t-fg-muted);font-size:11px"> · gốc</span>` : esc(r.h)}${chosen.includes(r.h) ? `<span style="margin-left:8px;padding:1px 7px;border-radius:10px;background:#238636;color:#fff;font-size:11px;font-weight:600">✓ ${chosen.indexOf(r.h) + 1} → ${esc(labs[chosen.indexOf(r.h)] || '')}</span>` : ''}</td>
        <td style="padding:6px 8px">${kindTag(r.it)}</td>
        <td style="padding:6px 8px;white-space:nowrap">${esc(priceTxt(r.it))}</td>
        <td style="padding:6px 8px;white-space:nowrap;color:var(--t-fg-muted);font-size:12px">${r.s ? (r.x.n ? r.x.n + ' trang' : '—') : 'domain gốc'}</td>
        <td style="padding:6px 8px">${tag('grp', r.it.grp || '')}</td>
        <td style="padding:6px 8px">${sttHtml(r)}${f301Note(r.it, r.s)}</td>
        <td style="padding:6px 8px;white-space:nowrap;color:var(--t-fg-muted);font-size:11px" title="Nhận lúc ${esc(when(r.it.take))}">${esc(dm(buyAt(r)) || '—')}</td></tr>`).join('') || `<tr><td colspan="7" style="padding:24px;text-align:center;color:var(--t-fg-muted)">${items.length ? 'Không có URL nào khớp' : 'Kho của tôi chưa có domain'}</td></tr>`;
      paintMulti();
    }
    function popOpen(k, b) {
      popClose();
      const q0 = PK.q.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
      const base = allRows().filter(r => inOnly(r) && (!q0 || r.h.includes(q0)) && pass(r, k) && (!PK.free || !busy(r)));
      const cnt = new Map();
      base.forEach(r => { const v = val(k, r); cnt.set(v, (cnt.get(v) || 0) + 1); });
      (PK.xf[k] ? [...PK.xf[k]] : []).forEach(v => { if (!cnt.has(v)) cnt.set(v, 0); });
      const vals = [...cnt.keys()].sort((a, c) => k === 'buy' ? -ord(k, a, c) : ord(k, a, c));
      const sel = new Set(PK.xf[k] ? [...PK.xf[k]] : vals);
      const p = document.createElement('div');
      p.id = 'dhPkPop';
      const box = ov.firstElementChild.nextElementSibling;
      const rb = b.getBoundingClientRect(), rx = box.getBoundingClientRect();
      p.style.cssText = `position:absolute;z-index:5;top:${rb.bottom - rx.top + 4}px;left:${Math.max(8, Math.min(rb.left - rx.left - 8, rx.width - 268))}px;width:260px;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,.5);padding:8px;font-size:12px;display:flex;flex-direction:column;gap:6px`;
      const sortBox = k === 'buy' ? `<div style="display:flex;flex-direction:column;gap:2px;border-bottom:1px solid var(--t-border);padding-bottom:6px"><label><input type="radio" name="pksort" value="new"${PK.sort === 'new' ? ' checked' : ''}> ↓ Ngày mua gần nhất trước</label><label><input type="radio" name="pksort" value="old"${PK.sort === 'old' ? ' checked' : ''}> ↑ Ngày mua cũ nhất trước</label><label><input type="radio" name="pksort" value=""${!PK.sort ? ' checked' : ''}> Không sắp xếp</label></div>` : '';
      p.innerHTML = sortBox + `<input data-pq placeholder="Tìm giá trị…" style="${inp}"><label style="font-weight:600"><input type="checkbox" data-pall> (Chọn tất cả)</label><div data-plist style="max-height:240px;overflow:auto;display:flex;flex-direction:column"></div><div style="display:flex;gap:6px;justify-content:flex-end"><button type="button" data-pclr style="${btn('padding:3px 10px;font-size:12px')}">Xoá lọc cột</button><button type="button" data-pok style="${btn('padding:3px 12px;font-size:12px;background:#1f6feb;color:#fff;border-color:#1f6feb')}">OK</button></div>`;
      box.appendChild(p);
      const lst = p.querySelector('[data-plist]'), all = p.querySelector('[data-pall]'), pq = p.querySelector('[data-pq]');
      const shown = () => { const s = pq.value.trim().toLowerCase(); return vals.filter(v => !s || v.toLowerCase().includes(s)); };
      const paint = () => {
        const sh = shown();
        lst.innerHTML = sh.map(v => `<label><input type="checkbox" data-pv="${esc(v)}"${sel.has(v) ? ' checked' : ''}> <span style="flex:1;overflow:hidden;text-overflow:ellipsis">${esc(v)}</span><span style="color:var(--t-fg-subtle)">${cnt.get(v)}</span></label>`).join('') || '<div style="color:var(--t-fg-muted);padding:4px">Không có giá trị</div>';
        all.checked = sh.length > 0 && sh.every(v => sel.has(v));
        all.indeterminate = !all.checked && sh.some(v => sel.has(v));
      };
      paint();
      pq.addEventListener('input', paint);
      all.addEventListener('change', () => { shown().forEach(v => { if (all.checked) sel.add(v); else sel.delete(v); }); paint(); });
      lst.addEventListener('change', e => { const c = e.target.closest('[data-pv]'); if (!c) return; if (c.checked) sel.add(c.dataset.pv); else sel.delete(c.dataset.pv); paint(); });
      p.querySelectorAll('[name="pksort"]').forEach(r => r.addEventListener('change', () => { PK.sort = r.value; $('#dhPickSort').value = PK.sort; drawPick(); }));
      p.querySelector('[data-pclr]').onclick = () => { delete PK.xf[k]; popClose(); drawPick(); };
      p.querySelector('[data-pok]').onclick = () => { if (vals.every(v => sel.has(v))) delete PK.xf[k]; else PK.xf[k] = new Set(sel); popClose(); drawPick(); };
      pq.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); p.querySelector('[data-pok]').click(); } });
      pq.focus();
    }
    ov.addEventListener('click', e => {
      if (e.target === ov || e.target.closest('[data-pk="x"]')) { close(); return; }
      const fb = e.target.closest('[data-pkc]');
      if (fb) { e.stopPropagation(); const p = document.getElementById('dhPkPop'); if (p && p.dataset.k === fb.dataset.pkc) { popClose(); return; } popOpen(fb.dataset.pkc, fb); const np = document.getElementById('dhPkPop'); if (np) np.dataset.k = fb.dataset.pkc; return; }
      if (e.target.closest('#dhPkPop')) return;
      if (popClose()) return;
      const tr = e.target.closest('tr[data-h]');
      if (tr) pick(tr.dataset.h);
    });
    ov.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.target.closest('#dhPkPop')) return;
      const tr = e.target.closest('tr[data-h]');
      if (tr) { e.preventDefault(); pick(tr.dataset.h); }
      else if (e.target.id === 'dhPickQ' && rows.length === 1) { e.preventDefault(); pick(rows[0].h); }
    });
    $('#dhPickQ').value = PK.q;
    $('#dhPickSort').value = PK.sort;
    $('#dhPickFree').checked = PK.free;
    $('#dhPickQ').addEventListener('input', e => { PK.q = e.target.value; drawPick(); });
    $('#dhPickSort').addEventListener('change', e => { PK.sort = e.target.value; drawPick(); });
    $('#dhPickOnly').addEventListener('click', e => { const b = e.target.closest('[data-only]'); if (!b) return; PK.only = b.dataset.only; try { localStorage.setItem('dhPickOnly', PK.only); } catch (er) {} popClose(); drawPick(); });
    $('#dhPickFree').addEventListener('change', e => { PK.free = e.target.checked; drawPick(); });
    if (multi) {
      $('#dhPickNone').addEventListener('click', () => { chosen.length = 0; warnMsg = ''; drawPick(); });
      $('#dhPickGo').addEventListener('click', () => { if (chosen.length !== multi) return; const v = chosen.slice(); close(); onPick(v); });
      paintMulti();
    }
    $('#dhPickClr').addEventListener('click', () => { PK.xf = {}; PK.sort = ''; $('#dhPickSort').value = ''; popClose(); drawPick(); });
    $('#dhPickQ').focus();
    try {
      const d = await api('state?view=mine');
      if (!ov.isConnected) return;
      items = d.items || [];
      S.labels = d.labels || S.labels;
      S.colors = d.colors || S.colors;
      if (d.sys) S.sys = Object.assign({ pend: SYS_PEND }, d.sys);
      S.auto = d.auto || S.auto;
      items.forEach(it => {
        const have = new Set((it.subs || []).map(x => x.s));
        const extra = Object.keys(it.use || {}).filter(s => s && !have.has(s));
        if (extra.length) it.subs = (it.subs || []).concat(extra.map(s => ({ s, n: 0 })));
      });
      drawPick();
    } catch (e) { if (ov.isConnected) { $('#dhPickInfo').textContent = '⚠️ Không tải được Kho của tôi: ' + e.message; $('#dhPickInfo').style.color = 'var(--t-danger)'; } }
  };
  window.dhPickTo = function (id, opt) {
    window.dhPick(u => {
      const el = document.getElementById(id);
      if (!el) return;
      el.value = u;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.focus();
    }, opt);
  };

  window.dhInit = function () {
    const page = document.getElementById('page-domainhunt');
    if (!page) return;
    if (!root) { root = page; bind(); }
    load();
    if (!S.timer) S.timer = setInterval(() => { if (!page.classList.contains('is-hidden') && !document.hidden && !S.busy) load(); }, 8000);
  };
  const hn = u => String(u || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/\.+$/, '').replace(/^www\./, '');
  function usageHosts(ws, trk) {
    const list = (Array.isArray(ws) ? ws : []).filter(w => w && w.url && !(w.cut301 && w.cut301.length && !(w.is301 && w.sourceUrl)));
    const byUrl = new Map(), byBrand = new Map();
    list.forEach(w => { const h = hn(w.url); if (h && !byUrl.has(h)) byUrl.set(h, w); if (!w.is301 && w.brand && !byBrand.has(w.brand)) byBrand.set(w.brand, w); });
    const parentOf = w => w.is301 && w.sourceUrl ? (byUrl.get(hn(w.sourceUrl)) || byBrand.get(w.sourceUrl) || null) : null;
    const hasKid = new Set();
    list.forEach(w => { const p = parentOf(w); if (p && p !== w) hasKid.add(p); });
    const out = [], seen = new Set();
    list.forEach(w => {
      let r = w;
      const vis = new Set();
      while (!vis.has(r)) { vis.add(r); const p = parentOf(r); if (!p || p === r) break; r = p; }
      const h = hn(w.url);
      if (!h || seen.has(h)) return;
      seen.add(h);
      out.push({ h, r: hn(r.is301 && r.sourceUrl ? r.sourceUrl : r.url), b: r.brand || w.brand || '' });
    });
    const byId = new Map(list.map(w => [w.id, w]));
    (Array.isArray(trk) ? trk : []).forEach(t => {
      const w = t && byId.get(t.wsId);
      if (!w) return;
      (t.redirectCommands || []).forEach(c => {
        if (!c || c.status !== 'Đang 301') return;
        const h = hn(c.destUrl);
        if (!h || seen.has(h)) return;
        let r = w;
        const vis = new Set();
        while (!vis.has(r)) { vis.add(r); const p = parentOf(r); if (!p || p === r) break; r = p; }
        seen.add(h);
        out.push({ h, r: hn(r.is301 && r.sourceUrl ? r.sourceUrl : r.url), b: r.brand || w.brand || '', p: 1 });
      });
    });
    return out;
  }
  function trackHosts(ws, trk) {
    const list = (Array.isArray(ws) ? ws : []).filter(w => w && w.url);
    const byUrl = new Map(), byBrand = new Map();
    list.forEach(w => { const h = hn(w.url); if (h && !byUrl.has(h)) byUrl.set(h, w); if (!w.is301 && w.brand && !byBrand.has(w.brand)) byBrand.set(w.brand, w); });
    const rootOf = w => {
      let r = w;
      const vis = new Set();
      while (r && r.is301 && r.sourceUrl && !vis.has(r)) { vis.add(r); const p = byUrl.get(hn(r.sourceUrl)) || byBrand.get(r.sourceUrl); if (!p || p === r) break; r = p; }
      return r || w;
    };
    const out = [], seen = new Set();
    const add = (h, w, k) => {
      if (!h || seen.has(h)) return;
      seen.add(h);
      const r = rootOf(w);
      out.push({ h, b: r.brand || w.brand || '', st: w.status || '', k, r: hn(r.url) });
    };
    list.forEach(w => add(hn(w.url), w, w.is301 ? '301' : 'goc'));
    const byId = new Map(list.map(w => [w.id, w]));
    (Array.isArray(trk) ? trk : []).forEach(t => {
      const w = t && byId.get(t.wsId);
      if (w) (t.redirectCommands || []).forEach(c => { if (c && (c.status === 'Đang 301' || c.status === 'Hoàn thành')) add(hn(c.destUrl), w, 'dich'); });
    });
    return out;
  }
  let trkSig = '';
  async function trackReport(ws, trk) {
    const hosts = trackHosts(ws, trk);
    const sig = JSON.stringify(hosts);
    if (!hosts.length || sig === trkSig) return;
    try {
      const r = await fetch('/api/track-hosts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hosts }) });
      if (r.ok) trkSig = sig;
    } catch (e) {}
  }
  function rptWebs(ws, trk) {
    const W = Array.isArray(ws) ? ws : [], seen = new Set();
    const cur = typeof wstCurrent301Site === 'function' ? wstCurrent301Site : (w => w);
    return (Array.isArray(trk) ? trk : []).map(t => t && W.find(w => w.id === t.wsId)).filter(w => w && !w.mergeInto && !seen.has(w.id) && seen.add(w.id)).map(w => {
      const c = cur(w) || w;
      return { k: String(w.id), root: hn(w.url), host: hn(c.url) || hn(w.url), brand: w.brand || '', status: w.status || '' };
    });
  }
  let rptSig = '';
  async function rptReport(ws, trk) {
    const webs = rptWebs(ws, trk);
    const sig = JSON.stringify(webs);
    if (!webs.length || sig === rptSig) return;
    try {
      const r = await fetch('/api/report/webs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ webs }) });
      if (r.ok) rptSig = sig;
    } catch (e) {}
  }
  let useT = null, useSig = '', useWs = null;
  window.dhUsageReport = function (ws) {
    useWs = ws;
    clearTimeout(useT);
    useT = setTimeout(async () => {
      trackReport(useWs, typeof siteTracking !== 'undefined' ? siteTracking : []);
      rptReport(useWs, typeof siteTracking !== 'undefined' ? siteTracking : []);
      const hosts = usageHosts(useWs, typeof siteTracking !== 'undefined' ? siteTracking : []);
      const sig = JSON.stringify(hosts);
      if (sig === useSig) return;
      try {
        const r = await fetch(API + 'usage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hosts }) });
        if (!r.ok) return;
        useSig = sig;
        const page = document.getElementById('page-domainhunt');
        if (root && page && !page.classList.contains('is-hidden') && !S.busy) load();
      } catch (e) {}
    }, 4000);
  };
  window.DHUI = { parseCsv, fromNamecheap, usageHosts, trackHosts, rptWebs };
})();
