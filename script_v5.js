function _tc(n){ try { return getComputedStyle(document.documentElement).getPropertyValue('--t-' + n).trim() || '#8b949e'; } catch(e){ return '#8b949e'; } }
function dashThemeSync(){
  var dark = document.documentElement.dataset.theme === 'dark';
  document.querySelectorAll('.theme-toggle').forEach(function(b){ b.innerHTML = dark ? '<i class="fa fa-sun-o"></i> <span>Giao diện sáng</span>' : '<i class="fa fa-moon-o"></i> <span>Giao diện tối</span>'; });
  document.querySelectorAll('.theme-toggle-mini').forEach(function(b){ b.textContent = dark ? '☀️' : '🌙'; b.title = dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'; });
}
function dashToggleTheme(){
  var d = document.documentElement, n = d.dataset.theme === 'dark' ? 'light' : 'dark';
  d.dataset.theme = n;
  try { localStorage.setItem('dash-theme', n); } catch(e){}
  dashThemeSync();
  try {
    if (window.Chart && Chart.instances) Object.values(Chart.instances).forEach(function(c){ if (c && c._dashTheme) { c._dashTheme(); c.update('none'); } });
  } catch(e){}
}
document.addEventListener('DOMContentLoaded', dashThemeSync);

// SAFEGUARD: Automatically clear removed feature data from browser storage
try { localStorage.removeItem('wt_giaoviec'); } catch(e) {}

// HÀM KHỞI CHẠY DIRECT GOOGLE OAUTH FLOW (CHỐNG CHẶN POPUP & COOP TRÊN ADSPOWER)
function wstInitiateDirectGoogleOAuth(scopes, pendingState) {
  const clientId = "938057045964-r7r5osdav10sgf6rhev3c8vri2qbal4r.apps.googleusercontent.com";
  const redirectUri = window.location.origin + window.location.pathname;
  
  if (pendingState) {
    sessionStorage.setItem('wst_oauth_pending_state', JSON.stringify(pendingState));
  }
  
  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` + 
    `client_id=${encodeURIComponent(clientId)}` + 
    `&redirect_uri=${encodeURIComponent(redirectUri)}` + 
    `&response_type=token` + 
    `&scope=${encodeURIComponent(scopes.join(' '))}` + 
    `&prompt=consent` +
    `&include_granted_scopes=true`;
    
  window.location.href = authUrl;
}

// Xử lý bắt Access Token từ URL Hash sau khi Google Redirect về
if (window.location.hash) {
  const params = new URLSearchParams(window.location.hash.substring(1));
  const accessToken = params.get('access_token');
  if (accessToken) {
    sessionStorage.setItem('gsc_access_token', accessToken);
    sessionStorage.removeItem('gsc_user_sites');   // có thể vừa đổi tài khoản Google -> bỏ danh sách property cũ

    // Xóa hash để giữ URL sạch và bảo mật
    window.history.replaceState(null, null, window.location.pathname + window.location.search);
    
    // Lấy email người dùng từ Google UserInfo API
    fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { 'Authorization': `Bearer ${accessToken}` }
    })
    .then(res => res.json())
    .then(data => {
      if (data && data.email) {
        sessionStorage.setItem('gsc_user_email', data.email);
      }
    })
    .catch(err => console.error('[OAuth UserInfo Error]', err));
    
    // Khôi phục trạng thái làm việc trước khi chuyển hướng
    try {
      const pendingStr = sessionStorage.getItem('wst_oauth_pending_state');
      if (pendingStr) {
        sessionStorage.removeItem('wst_oauth_pending_state');
        const state = JSON.parse(pendingStr);
        
        if (state.type === 'bulk_gsc') {
          _wstSelected = new Set(state.selectedIds);
          setTimeout(() => {
            wstSelectAddGscType(state.bulkType);
          }, 800);
        } else if (state.type === 'global_sync') {
          setTimeout(async () => {
            await wstSyncGscRealtime(accessToken);
          }, 1000);
        }
      }
    } catch (e) {
      console.error('[OAuth Restore Error]', e);
    }
  }
}


let currentMember = 'admin'; // declared first to avoid TDZ
let websites = [
  {id:1, brand:'Debet', url:'https://debets.sbs', admin:'wp-admin', account:'dybala5858585858@gmail.com', password:'Mktb2022@', status:'Tốt', note:''},
];
let wsNextId = 2;
let editingWsId = null;
let staffProfiles = [];

function hasPermission(permKey) {
  if (currentMember === 'admin') return true;
  const staff = staffProfiles.find(s => s.username === currentMember);
  if (!staff || staff.status !== 'Hoạt động') return false;
  return !!staff.permissions[permKey];
}

const WS_STATUS_COLOR = {'Tốt':'#27ae60','Chờ cấp lại mật khẩu':'#e67e22','Lỗi web':'#e74c3c','CMB':'#8250df'};
const WS_STATUS_ICON  = {'Tốt':'✅','Chờ cấp lại mật khẩu':'🔒','Lỗi web':'⚠️','CMB':'🤖'};
// CMB = website đang cấu hình bot Google thu thập dữ liệu, CHƯA vận hành -> tab Theo dõi web KHÔNG tốn API:
// rank ghi "CMB", index = ❌, GSC không đồng bộ, không check index bài. Xét trạng thái của bản ghi 301 HIỆN TẠI (site đang chạy).
function wstIsCMB(w){
  if (!w) return false;
  const cur = (typeof wstCurrent301Site === 'function') ? wstCurrent301Site(w) : w;
  return ((cur && cur.status) || w.status) === 'CMB';
}
const LOAI_CONFIG_DEFAULT = {
  'Tinh Gọn':      {price: 14000, color: 'red'},
  'Chỉ Viết':      {price:  4000, color: 'blue'},
  'Chỉ Đăng':      {price:  4000, color: 'blue'},
  'Tinh Gọn Nhanh':{price:  7000, color: 'green'},
};
let LOAI_CONFIG = Object.assign({}, LOAI_CONFIG_DEFAULT);

function _loadCustomLoai(){
  try{
    const s = localStorage.getItem('wt_loai_config');
    if(s){ const custom=JSON.parse(s); LOAI_CONFIG=Object.assign({},LOAI_CONFIG_DEFAULT,custom); }
  }catch(e){}
}
_loadCustomLoai();

// ===== SYSTEM MAPPING & LABELS =====
const SYSTEM_MAPPING = {
  teams: {
    'Team 01': 'Chaewon',
    'Team 02': 'M7'
  },
  websiteOwners: {
    'admin': 'Admin',
    'Công ty': 'Công ty'
  },
  taskOwners: {
    'admin': 'Chung (tất cả)',
    'Khác': 'Khác'
  }
};

// ===== NHÓM (TEAM) — quản lý trong ⚙ Cài đặt, lưu ở _settings.teams (đồng bộ Firebase) =====
// id là giá trị lưu trong dữ liệu (w.team, t.team...) -> KHÔNG đổi khi sửa tên; name = tên hiển thị;
// code = 2 số dùng trong mã task index (genIndexTaskId); color = màu badge.
// 'Team 01' là nhóm mặc định (mọi form mới mặc định Team 01) -> chỉ đổi tên, không xoá.
const TEAM_DEFAULTS = [
  { id: 'Team 01', name: 'Chaewon', code: '01', color: '#e74c3c' },
  { id: 'Team 02', name: 'M7',      code: '02', color: '#1d6fb8' }
];
const TEAM_PALETTE = ['#e74c3c', '#1d6fb8', '#27ae60', '#8e44ad', '#d35400', '#16a085', '#c0392b', '#2c3e50', '#b7950b', '#e84393'];

function getTeams() {
  const t = (typeof _settings !== 'undefined' && _settings && Array.isArray(_settings.teams) && _settings.teams.length) ? _settings.teams : TEAM_DEFAULTS;
  return t;
}
function getTeamById(id) { return getTeams().find(t => t.id === id) || null; }

function getTeamLabel(teamVal) {
  const t = getTeamById(teamVal);
  return t ? t.name : (SYSTEM_MAPPING.teams[teamVal] || teamVal || 'Chưa phân team');
}

// Nhận cả id ("Team 02") lẫn tên ("M7", không phân biệt hoa thường) -> id; không khớp -> giữ nguyên
function resolveTeamId(raw) {
  const s = String(raw || '').trim();
  if (!s) return s;
  const t = getTeams().find(x => x.id.toLowerCase() === s.toLowerCase() || x.name.toLowerCase() === s.toLowerCase());
  return t ? t.id : s;
}

function _teamEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }

// Badge team dùng chung mọi nơi (bảng Theo dõi web, Website, Công việc, Link index)
function teamBadgeHtml(teamVal, size) {
  const t = getTeamById(teamVal);
  if (!t && !teamVal) return '';
  const color = t ? t.color : 'var(--t-fg-muted)';
  const pad = size === 'lg' ? '2px 8px' : '1px 6px';
  return `<span style="font-size:10px;padding:${pad};border-radius:10px;background:color-mix(in srgb,${color} 13%,transparent);color:${color};font-weight:600;white-space:nowrap">${_teamEsc(t ? t.name : teamVal)}</span>`;
}

// <option> cho select team. first = nhãn option rỗng đầu tiên (vd "Tất cả team"), bỏ trống thì không có.
function teamOptionsHtml(selected, first) {
  return (first ? `<option value="">${_teamEsc(first)}</option>` : '')
    + getTeams().map(t => `<option value="${_teamEsc(t.id)}" ${t.id === selected ? 'selected' : ''}>${_teamEsc(t.name)}</option>`).join('');
}

// Dựng lại mọi select team tĩnh trong index.html + nút chọn team của popup Link index
function wstRefreshTeamUI() {
  const SELECTS = { ql_team: '', npm_team: '', wst_filter_team: 'Tất cả team', websiteFilterTeam: 'Tất cả team', wbe_team: '— Giữ nguyên —', wf_team: '', qi_team: '' };
  Object.keys(SELECTS).forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const cur = el.value;
    el.innerHTML = teamOptionsHtml(cur, SELECTS[id]);
    if ([...el.options].some(o => o.value === cur)) el.value = cur;
    else if (!SELECTS[id]) el.value = 'Team 01';
  });
  // try: có thể chạy trước khi khai báo let _aimTeam/_eimTeam (TDZ)
  try { aimSetTeam(_aimTeam, true); } catch (e) {}
  try { eimSetTeam(_eimTeam); } catch (e) {}
}

// Nút chọn team (thay cho 2 nút Team 01 / Team 02 cố định)
function teamButtonsHtml(active, fnName) {
  return getTeams().map(t => {
    const on = t.id === active;
    return `<button type="button" onclick="${fnName}('${_teamEsc(t.id)}')" class="btn ${on ? 'btn-primary' : 'btn-outline'}" style="flex:1${on ? ';background:' + t.color + ';border-color:' + t.color : ''}">${_teamEsc(t.name)}</button>`;
  }).join('');
}

// ---- Quản lý nhóm trong ⚙ Cài đặt ----
function _teamUsage(id) {
  const cnt = arr => (Array.isArray(arr) ? arr.filter(x => x && x.team === id).length : 0);
  return {
    websites: cnt(typeof websites !== 'undefined' ? websites : []),
    tasks: cnt(typeof tasks !== 'undefined' ? tasks : []),
    recurring: cnt(typeof recurringTasks !== 'undefined' ? recurringTasks : []),
    indexTasks: cnt(typeof indexTasks !== 'undefined' ? indexTasks : [])
  };
}

function _saveTeams(teams) {
  _settings.teams = teams;
  try { localStorage.setItem('wt_settings', JSON.stringify(_settings)); } catch (e) {}
  saveAppData();
  wstRefreshTeamUI();
  renderTeamSettings();
  if (typeof renderWsTrack === 'function') renderWsTrack();
  if (typeof renderWebsites === 'function' && document.getElementById('websiteFilterTeam')) renderWebsites();
}

function renderTeamSettings() {
  const box = document.getElementById('sett_teams');
  if (!box) return;
  box.innerHTML = getTeams().map(t => {
    const u = _teamUsage(t.id);
    const used = `${u.websites} web · ${u.tasks + u.recurring} việc · ${u.indexTasks} link index`;
    return `<div style="display:flex;align-items:center;gap:6px;padding:6px 0;border-bottom:1px solid var(--t-border)">
      <input type="color" value="${t.color}" onchange="teamSetColor('${_teamEsc(t.id)}', this.value)" title="Màu badge" style="width:26px;height:26px;padding:0;border:none;background:none;cursor:pointer">
      <input type="text" value="${_teamEsc(t.name)}" onchange="teamRename('${_teamEsc(t.id)}', this.value)" title="Sửa tên rồi bấm ra ngoài / Enter để lưu"
        style="flex:1;min-width:0;font-size:12px;padding:5px 7px;background:var(--t-muted);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px">
      <span style="font-size:10px;color:var(--t-fg-muted);white-space:nowrap" title="Mã trong ID task index: ${t.code}">${used}</span>
      ${t.id === 'Team 01'
        ? '<span style="font-size:10px;color:var(--t-fg-muted);width:34px;text-align:center" title="Nhóm mặc định — chỉ đổi tên">🔒</span>'
        : `<button onclick="teamDelete('${_teamEsc(t.id)}')" class="btn btn-outline btn-sm" style="font-size:11px;padding:3px 8px;color:var(--t-danger);border-color:#f8514960" title="Xoá nhóm">🗑</button>`}
    </div>`;
  }).join('');
}

function teamAdd() {
  const inp = document.getElementById('sett_team_new');
  const name = (inp && inp.value || '').trim();
  if (!name) { toast('Nhập tên nhóm trước', '#e74c3c'); return; }
  const teams = getTeams().map(t => Object.assign({}, t));
  if (teams.some(t => t.name.toLowerCase() === name.toLowerCase())) { toast('Đã có nhóm tên này', '#e74c3c'); return; }
  const codes = teams.map(t => parseInt(t.code, 10) || 0);
  const code = String(Math.max(0, ...codes) + 1).padStart(2, '0');
  teams.push({ id: 'Team ' + code, name: name, code: code, color: TEAM_PALETTE[teams.length % TEAM_PALETTE.length] });
  if (inp) inp.value = '';
  _saveTeams(teams);
  toast('✓ Đã thêm nhóm ' + name);
}

function teamRename(id, name) {
  name = String(name || '').trim();
  const teams = getTeams().map(t => Object.assign({}, t));
  const t = teams.find(x => x.id === id);
  if (!t) return;
  if (!name) { toast('Tên nhóm không được trống', '#e74c3c'); renderTeamSettings(); return; }
  if (teams.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) { toast('Đã có nhóm tên này', '#e74c3c'); renderTeamSettings(); return; }
  if (t.name === name) return;
  t.name = name;
  _saveTeams(teams);
  toast('✓ Đã đổi tên nhóm thành ' + name);
}

function teamSetColor(id, color) {
  const teams = getTeams().map(t => Object.assign({}, t));
  const t = teams.find(x => x.id === id);
  if (!t) return;
  t.color = color;
  _saveTeams(teams);
}

function teamDelete(id) {
  if (id === 'Team 01') { toast('Nhóm mặc định không xoá được, chỉ đổi tên', '#e74c3c'); return; }
  const teams = getTeams().map(t => Object.assign({}, t));
  const t = teams.find(x => x.id === id);
  if (!t) return;
  const u = _teamUsage(id);
  const total = u.websites + u.tasks + u.recurring + u.indexTasks;
  const rest = teams.filter(x => x.id !== id);
  let target = null;
  if (total) {
    const menu = rest.map((x, i) => `${i + 1}. ${x.name}`).join('\n');
    const ans = prompt(`Nhóm "${t.name}" đang có ${u.websites} website, ${u.tasks + u.recurring} công việc, ${u.indexTasks} link index.\n`
      + `Chuyển toàn bộ sang nhóm nào? Nhập số:\n${menu}`, '1');
    if (ans === null) return;
    target = rest[parseInt(ans, 10) - 1];
    if (!target) { toast('Số không hợp lệ — chưa xoá gì', '#e74c3c'); return; }
  }
  if (!confirm(`Xoá nhóm "${t.name}"?` + (target ? `\n${total} mục sẽ chuyển sang "${target.name}".` : ''))) return;
  if (target) {
    [typeof websites !== 'undefined' ? websites : [], typeof tasks !== 'undefined' ? tasks : [],
     typeof recurringTasks !== 'undefined' ? recurringTasks : [], typeof indexTasks !== 'undefined' ? indexTasks : []]
      .forEach(arr => arr.forEach(x => { if (x && x.team === id) x.team = target.id; }));
    try { localStorage.setItem('wt_index_tasks', JSON.stringify(indexTasks)); } catch (e) {}
  }
  _saveTeams(rest);
  toast('✓ Đã xoá nhóm ' + t.name + (target ? ' · chuyển sang ' + target.name : ''));
}

function getWebsiteOwnerLabel(ownerVal) {
  if (ownerVal === 'Hải' || ownerVal === 'Hiếu') return 'Admin';
  return SYSTEM_MAPPING.websiteOwners[ownerVal] || ownerVal || 'Chưa phân công';
}

function getTaskOwnerLabel(ownerVal) {
  if (ownerVal === 'Hải' || ownerVal === 'Hiếu') return 'Khác';
  return SYSTEM_MAPPING.taskOwners[ownerVal] || ownerVal || 'Chung (tất cả)';
}


function _saveCustomLoai(){
  try{ localStorage.setItem('wt_loai_config', JSON.stringify(LOAI_CONFIG)); }catch(e){}
  syncLoaiBaiDropdowns();
}

function syncLoaiBaiDropdowns(){
  const loais = Object.keys(LOAI_CONFIG);
  document.querySelectorAll('select').forEach(sel=>{
    const opts = [...sel.options].map(o=>o.value);
    if(opts.includes('Tinh Gọn') && opts.includes('Chỉ Viết')){
      const cur = sel.value;
      sel.innerHTML = loais.map(l=>`<option value="${l}">${l} — ${(LOAI_CONFIG[l].price/1000).toFixed(0)}k</option>`).join('');
      if(loais.includes(cur)) sel.value = cur;
    }
  });
}
function loaiPrice(loai){ return (LOAI_CONFIG[loai]||{price:14000}).price; }
function nghiemThuBadge(val){
  const v = (val===undefined||val===null) ? 100 : Number(val);
  const cfg = NT_CONFIG[v] || NT_CONFIG[100];
  return `<span style="display:inline-block;padding:2px 8px;border-radius:12px;font-size:11px;font-weight:700;color:${cfg.color};background:${cfg.bg};border:1px solid ${cfg.border};cursor:pointer">${cfg.label}</span>`;
}
function loaiBadge(loai){
  const cfg = LOAI_CONFIG[loai]||{color:'gray'};
  const cls = cfg.color==='red'?'badge-red':cfg.color==='blue'?'badge-blue':cfg.color==='green'?'badge-green':'badge-gray';
  return `<span class="badge ${cls}" style="font-size:11px">${loai}</span>`;
}

let billings = [];
let wtCloudflyToken = "";
let wtApiKey = localStorage.getItem('wt_valueserp_api_key') || '';
let wtSerperCredits = parseInt(localStorage.getItem('wt_serper_credits_left')) || 0;
let _serperShared = false, _serperSyncing = null, _serperCredT = null;
function _serperApply(d){
  _serperShared = true;
  wtApiKey = d.key || '';
  if (d.credits !== null && d.credits !== undefined) wtSerperCredits = d.credits;
  try { localStorage.setItem('wt_valueserp_api_key', wtApiKey); localStorage.setItem('wt_serper_credits_left', wtSerperCredits); } catch(e){}
  const bdg = document.getElementById('wstApiBadge');
  if (bdg && wtApiKey && wtSerperCredits > 0) { bdg.style.display = 'inline-block'; bdg.innerText = `💎 Tokens: ${wtSerperCredits}`; }
}
function _serperPost(body){
  return fetch('/api/shared/serper', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(r => r.ok ? r.json() : Promise.reject(r.status));
}
function wstSharedSerperSync(){
  if (_serperShared) return Promise.resolve(true);
  if (_serperSyncing) return _serperSyncing;
  _serperSyncing = (async () => {
    try {
      const r = await fetch('/api/shared/serper', { cache: 'no-store' });
      if (!r.ok) return false;
      let d = await r.json();
      if (!d.set && wtApiKey) d = await _serperPost({ key: wtApiKey, credits: wtSerperCredits, seed: true });
      if (d.set) _serperApply(d);
      return !!d.set;
    } catch(e){ return false; } finally { _serperSyncing = null; }
  })();
  return _serperSyncing;
}
function wstSharedSerperSave(){
  return _serperPost({ key: wtApiKey, credits: wtSerperCredits }).then(d => { _serperShared = !!d.set; return true; }).catch(() => false);
}
function wstSharedSerperCredits(){
  if (!_serperShared) return;
  clearTimeout(_serperCredT);
  _serperCredT = setTimeout(() => { _serperPost({ credits: wtSerperCredits }).catch(() => {}); }, 3000);
}

let data = { hai: [], hieu: [] };

let reportData = { hai: [], hieu: [] };

function calcMoney(bai, chiDang, loai){
  return bai * loaiPrice(loai||'Tinh Gọn') + (chiDang||0) * 4000;
}

function fmt(n){
  return new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND'}).format(n);
}

function fmtDate(d){
  if(!d) return '';
  let [y,m,dd] = d.split('-');
  return `${dd}/${m}`;
}

function _currentMonthYM(){
  const n=new Date(); return n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');
}
// ===== PERIOD START =====
let _periodStart = '2026-03-13';
(function loadPeriodStart(){
  try{ const s=localStorage.getItem('wt_period_start'); if(s && /^\d{4}-\d{2}-\d{2}$/.test(s)) _periodStart=s; }catch(e){}
})();
function getPeriodStart(){ return _periodStart; }
function _inCurrentPeriod(ngay){ return (ngay||'') >= _periodStart; }

// ===== PERIOD HISTORY =====
let _periodHistory = [];
(function loadPeriodHistory(){
  try{ const h=localStorage.getItem('wt_period_history'); if(h) _periodHistory=JSON.parse(h); }catch(e){}
})();
function _savePeriodHistory(){
  try{ localStorage.setItem('wt_period_history', JSON.stringify(_periodHistory)); }catch(e){}
}
function _savePeriodToHistory(start, endDate){
  if(!start) return;
  const exists=_periodHistory.find(h=>h.start===start);
  if(!exists){ _periodHistory.unshift({start, end: endDate||start}); _savePeriodHistory(); }
}
let _viewingPeriod = null;

// ===== SALARY CONFIG =====
let _salaryConfig = { hai: {chiPhi:[], phuCap:[]}, hieu: {chiPhi:[], phuCap:[]} };
(function loadSalaryConfig(){
  try{
    const s=localStorage.getItem('wt_salary_config'); if(s) _salaryConfig=JSON.parse(s);
    ['hai','hieu'].forEach(sh=>{
      if(!_salaryConfig[sh]) _salaryConfig[sh]={chiPhi:[],phuCap:[]};
      if(typeof _salaryConfig[sh].chiPhi==='number'){ const v=_salaryConfig[sh].chiPhi; _salaryConfig[sh].chiPhi=v?[{name:'Chi phí',amount:v}]:[]; }
      if(typeof _salaryConfig[sh].phuCap==='number'){ const v=_salaryConfig[sh].phuCap; _salaryConfig[sh].phuCap=v?[{name:'Phụ cấp',amount:v}]:[]; }
    });
  }catch(e){}
})();
function getSalaryConfig(sheet){ return _salaryConfig[sheet]||{chiPhi:[],phuCap:[]}; }
function getTotalChiPhi(sheet){ return (getSalaryConfig(sheet).chiPhi||[]).reduce((a,x)=>a+(x.amount||0),0); }
function getTotalPhuCap(sheet){ return (getSalaryConfig(sheet).phuCap||[]).reduce((a,x)=>a+(x.amount||0),0); }

// ===== SALARY RATES =====
let _salaryRates = { hai: {}, hieu: {} };
(function loadSalaryRates(){
  try{ const s=localStorage.getItem('wt_salary_rates'); if(s) _salaryRates=JSON.parse(s); ['hai','hieu'].forEach(sh=>{ if(!_salaryRates[sh]) _salaryRates[sh]={}; }); }catch(e){}
})();
function getLoaiPrice(loai, sheet, row){
  if(row && row.donGia > 0) return row.donGia;
  const custom = sheet && _salaryRates[sheet] && _salaryRates[sheet][loai];
  return custom || (LOAI_CONFIG[loai]||{price:14000}).price;
}

// ===== FLEX SALARY (THƯỞNG/PHẠT) =====
let _flexSalary = { hai: [], hieu: [] };
(function loadFlexSalary(){
  try{ const s=localStorage.getItem('wt_flex_salary'); if(s) _flexSalary=JSON.parse(s); ['hai','hieu'].forEach(sh=>{ if(!_flexSalary[sh]) _flexSalary[sh]=[]; }); }catch(e){}
})();
function getFlexSalary(sheet){ return _flexSalary[sheet]||[]; }
function getTotalPhat(sheet){ return getFlexSalary(sheet).filter(x=>x.loai==='phat').reduce((a,x)=>a+(x.amount||0),0); }
function getTotalThuong(sheet){ return getFlexSalary(sheet).filter(x=>x.loai==='thuong').reduce((a,x)=>a+(x.amount||0),0); }
let _flexNextId = { hai: 1, hieu: 1 };
(function initFlexIds(){ ['hai','hieu'].forEach(sh=>{ _flexNextId[sh]=Math.max(1,...getFlexSalary(sh).map(x=>x.id||0))+1; }); })();

// ===== NT_CONFIG =====
const NT_CONFIG = {
  100: {label:'100%', color:'#27ae60', bg:'#f0faf4', border:'#a8deba'},
  80:  {label:'80%',  color:'#2980b9', bg:'#f0f7fd', border:'#b8d4ea'},
  50:  {label:'50%',  color:'#e74c3c', bg:'#fdf2f2', border:'#f5c6c6'},
  0:   {label:'0%',   color:'#555',    bg:'#f0f0f0', border:'#ccc'},
};

// ===== TOTALS (period-based) =====
function totalHai(){
  return data.hai.filter(r=>_inCurrentPeriod(r.ngay)).reduce((a,r)=>a+getLoaiPrice(r.loai,'hai',r)*(r.nghiemThu===undefined?1:r.nghiemThu/100)+(r.chiDang||0)*4000,0);
}
function totalHieu(){
  return data.hieu.filter(r=>_inCurrentPeriod(r.ngay)).reduce((a,r)=>a+getLoaiPrice(r.loai,'hieu',r)*(r.nghiemThu===undefined?1:r.nghiemThu/100)+(r.chiDang||0)*4000,0);
}
function totalBaiHai(){ return data.hai.filter(r=>_inCurrentPeriod(r.ngay)).length; }
function totalBaiHieu(){ return data.hieu.filter(r=>_inCurrentPeriod(r.ngay)).length; }

function renderDashboard() {
  const container = document.getElementById('page-dashboard-content');
  if (!container) return;

  const activeTasks = (tasks || []).slice(0, 5);

  let tasksHtml = '';
  if (activeTasks.length === 0) {
    tasksHtml = `<div style="text-align:center;padding:40px;color:var(--text-muted);font-size:13px">Không có công việc nào đang hoạt động.</div>`;
  } else {
    tasksHtml = activeTasks.map(t => {
      const totalCards = (t.cards || []).length;
      const doneCards = (t.cards || []).filter(c => c.colId === 'done' || c.colId === 'pending').length;
      const pct = totalCards ? Math.round((doneCards / totalCards) * 100) : 0;
      
      return `
        <div style="background:#fff;border:1px solid var(--gray-border);border-radius:12px;padding:16px;box-shadow:0 2px 8px rgba(0,0,0,0.03);display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:12px">
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap">
              <span class="badge badge-blue" style="font-size:10px">${t.type || 'Công việc'}</span>
              <span style="font-size:11px;color:var(--text-muted)">Tạo từ: ${t.from || ''}</span>
            </div>
            <div style="font-size:14px;font-weight:700;color:var(--text-main);cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" onclick="showPage('tasks'); openTask(${t.id})">${t.name}</div>
          </div>
          <div style="text-align:right;flex-shrink:0">
            <div style="font-size:13px;font-weight:700;color:#c0392b">${pct}% Hoàn thành</div>
            <div style="font-size:11px;color:var(--text-muted)">${doneCards}/${totalCards} task con</div>
          </div>
        </div>
      `;
    }).join('');
  }

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--gray-border);padding-bottom:12px;margin-bottom:16px">
      <div>
        <h2 style="font-size:18px;font-weight:800;margin:0">Trung tâm Điều hành</h2>
        <p style="font-size:12px;color:var(--text-muted);margin:4px 0 0 0">Chào mừng bạn quay lại, ${currentMember === 'admin' ? 'Admin' : (staffProfiles.find(s=>s.username===currentMember)?.fullName || currentMember)}</p>
      </div>
      <button onclick="showPage('tasks')" class="btn btn-primary btn-sm">Xem tất cả công việc</button>
    </div>
    
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;margin-bottom:20px">
      <div class="db-card-glass">
        <div class="db-card-label">Tổng dự án</div>
        <div class="db-card-value">${(tasks || []).length}</div>
        <div class="db-card-desc">Đang được quản lý trên hệ thống</div>
      </div>
      <div class="db-card-glass">
        <div class="db-card-label">Tài khoản Web</div>
        <div class="db-card-value">${(websites || []).length}</div>
        <div class="db-card-desc">Tổng tài khoản quản trị website</div>
      </div>
    </div>
    
    <div style="margin-top:16px">
      <h3 style="font-size:14px;font-weight:700;margin-bottom:12px;color:var(--text-main)">Dự án hoạt động gần đây</h3>
      <div>
        ${tasksHtml}
      </div>
    </div>
  `;
}

function statusBadge(s){
  if(s==='Đã Gửi') return `<span class="badge badge-green">${s}</span>`;
  if(s==='Done') return `<span class="badge badge-blue">${s}</span>`;
  return `<span class="badge badge-gray">${s||'Chưa gửi'}</span>`;
}

let activeEditClose = null;

function editCell(sheet, id, field, el){
  if(activeEditClose){activeEditClose();activeEditClose=null;}

  const cur = data[sheet].find(r=>r.id===id);
  if(!cur) return;

  if(field==='status'){
    const orig=cur[field];
    const opts=['Chưa gửi','Đã Gửi','Done'];
    const sel=document.createElement('select');
    sel.style.cssText='font-size:12px;padding:2px 4px;border:1px solid var(--red);border-radius:4px;background:#fff;color:var(--text)';
    opts.forEach(o=>{const opt=document.createElement('option');opt.value=o;opt.textContent=o;if(o===orig)opt.selected=true;sel.appendChild(opt);});
    el.innerHTML='';el.appendChild(sel);sel.focus();
    sel.onclick=e=>e.stopPropagation();
    sel.onchange=()=>{cur[field]=sel.value;el.innerHTML=statusBadge(cur[field]);activeEditClose=null;};
    sel.onkeydown=e=>{if(e.key==='Escape'){cur[field]=orig;el.innerHTML=statusBadge(orig);activeEditClose=null;}};
    activeEditClose=()=>{cur[field]=sel.value;el.innerHTML=statusBadge(cur[field]);};
    return;
  }
  if(field==='loai'){
    const orig=cur[field];
    const opts=['Tinh Gọn','Chỉ Viết','Chỉ Đăng','Tinh Gọn Nhanh'];
    const sel=document.createElement('select');
    sel.style.cssText='font-size:12px;padding:2px 4px;border:1px solid var(--red);border-radius:4px;background:#fff;color:var(--text)';
    opts.forEach(o=>{const opt=document.createElement('option');opt.value=o;opt.textContent=o;if(o===orig)opt.selected=true;sel.appendChild(opt);});
    el.innerHTML='';el.appendChild(sel);sel.focus();
    sel.onclick=e=>e.stopPropagation();
    sel.onchange=()=>{cur[field]=sel.value;el.innerHTML=loaiBadge(cur[field]);activeEditClose=null;};
    sel.onkeydown=e=>{if(e.key==='Escape'){cur[field]=orig;el.innerHTML=loaiBadge(orig);activeEditClose=null;}};
    activeEditClose=()=>{cur[field]=sel.value;el.innerHTML=loaiBadge(cur[field]);};
    return;
  }

  const orig=cur[field]||'';
  const inp=document.createElement('input');
  inp.type='text';inp.value=orig;
  inp.style.cssText='width:100%;min-width:140px;font-size:12px;padding:2px 6px;border:1px solid var(--red);border-radius:4px;background:#fff;color:var(--text);outline:none';
  el.innerHTML='';el.appendChild(inp);inp.focus();inp.select();
  inp.onclick=e=>e.stopPropagation();

  const renderVal=()=>{
    const v=cur[field]||'';
    const isLink=['website','link','spin','index'].includes(field);
    if(isLink){
      el.innerHTML=v?`<span style="font-size:11px;color:var(--blue);max-width:140px;display:inline-block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:middle" title="${v}">${v}</span>`:'<span style="color:var(--text-muted)">—</span>';
    } else {
      el.innerHTML=v||'<span style="color:var(--text-muted)">—</span>';
      if(field==='keyword') el.style.fontWeight='500';
    }
    activeEditClose=null;
  };

  const save=()=>{
    const newVal = inp.value.trim();
    if(newVal !== orig){
      cur[field]=newVal;
      if(field==='anchor') cur._anchorManual = (newVal !== ''); // mark manual if non-empty
      saveAppData();
    } else { cur[field]=newVal; }
    renderVal();
    updateWsIcons();
  };
  activeEditClose=save;
  inp.onblur=save;
  inp.onkeydown=e=>{if(e.key==='Enter')inp.blur();if(e.key==='Escape'){cur[field]=orig;inp.value=orig;inp.blur();}};
}

function urlShort(u){
  if(!u) return '—';
  try{return new URL(u).hostname+(new URL(u).pathname.length>1?new URL(u).pathname:'');}catch(e){return u;}
}

function openLinkViewer(sheet, id){
  const r = data[sheet].find(x=>x.id===id);
  if(!r) return;
  const links = [];
  if(r.link) links.push({label:'&#128279; Link bài', url:r.link});
  if(r.website) links.push({label:'&#127760; Website', url:r.website});
  if(r.spin) links.push({label:'&#128257; Spin / Drive', url:r.spin});
  if(r.index) links.push({label:'&#128269; Index', url:r.index});

  const body = links.length ? links.map(l=>`
    <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--gray-border)">
      <span style="font-size:13px;min-width:130px;color:var(--text-muted)">${l.label}</span>
      <a href="${l.url}" target="_blank" style="color:var(--blue);font-size:12px;word-break:break-all;flex:1">${l.url}</a>
    </div>`).join('')
  : '<div style="color:var(--text-muted);text-align:center;padding:20px">Chưa có link nào</div>';

  document.getElementById('modalTitle').innerHTML = `&#128279; ${r.keyword}`;
  document.getElementById('modalBody').innerHTML = `<div style="font-size:13px">${body}</div>`;
  document.getElementById('modalOverlay').classList.add('open');
}

const sheetFilters = {
  hai:  {ngay:null,ngay_from:'',ngay_to:'',keyword:null,loai:null,website:null,anchor:null,chuyenMuc:null,link:null,status:null},
  hieu: {ngay:null,ngay_from:'',ngay_to:'',keyword:null,loai:null,website:null,anchor:null,chuyenMuc:null,link:null,spin:null,index:null,status:null}
};
const selected = {hai: new Set(), hieu: new Set()};

let activeDrop = null;
let dropState = {}; // {sheet, field, allVals, checked: Set, searchQ}

function getFieldVal(r, field){
  if(field==='ngay') return fmtDate(r.ngay)||'(trống)';
  return String(r[field]||'')||'(trống)';
}

function getUnique(sheet, field){
  return [...new Set(data[sheet].map(r=>getFieldVal(r,field)))].filter(v=>v).sort();
}

function openFilter(sheet, field, thEl){
  // toggle: click same header closes
  if(activeDrop){
    const same = activeDrop._sheet===sheet && activeDrop._field===field;
    closeDrop();
    if(same) return;
  }

  const f = sheetFilters[sheet];
  const allVals = getUnique(sheet, field);
  // current selection: null = all checked; Set = those checked
  const curSet = f[field]; // null means all selected
  const checkedSet = curSet===null ? new Set(allVals) : new Set(curSet);

  const drop = document.createElement('div');
  drop.className = 'fdrop';
  drop._sheet = sheet;
  drop._field = field;
  drop._allVals = allVals;
  drop._checked = checkedSet; // live reference updated by clicks
  activeDrop = drop;

  const isDate = field==='ngay';

  drop.innerHTML = `
    ${isDate ? `<div class="fdrop-date">
      <div><label>Từ ngày</label><input type="date" id="dp_from" value="${f.ngay_from||''}"></div>
      <div><label>Đến ngày</label><input type="date" id="dp_to" value="${f.ngay_to||''}"></div>
    </div>` : ''}
    <div class="fdrop-search">
      <input type="text" id="fdropSearch" placeholder="🔍 Tìm kiếm..." autocomplete="off" oninput="renderDropList()">
    </div>
    <div class="fdrop-list" id="fdropList"></div>
    <div class="fdrop-footer">
      <button class="btn btn-sm btn-outline" onclick="closeDrop()">Huỷ</button>
      <button class="btn btn-sm btn-primary" onclick="applyDrop()">&#10003; OK</button>
    </div>`;

  const rect = thEl.getBoundingClientRect();
  drop.style.cssText = `position:fixed;top:${rect.bottom+2}px;left:${Math.min(rect.left,window.innerWidth-300)}px`;
  document.body.appendChild(drop);

  renderDropList(); // append to DOM first, THEN render list

  setTimeout(()=>{
    const s = document.getElementById('fdropSearch');
    if(s) s.focus();
    document.addEventListener('mousedown', outsideClick);
  }, 30);
}

function renderDropList(){
  if(!activeDrop) return;
  const listEl = document.getElementById('fdropList');
  if(!listEl) return;
  const q = (document.getElementById('fdropSearch')||{}).value||'';
  const allVals = activeDrop._allVals;
  const checked = activeDrop._checked;
  const visible = q ? allVals.filter(v=>v.toLowerCase().includes(q.toLowerCase())) : allVals;
  const allChecked = checked.size === allVals.length;
  const someChecked = checked.size > 0 && !allChecked;

  listEl.innerHTML =
    `<label class="fdrop-item fdrop-selectall">
      <input type="checkbox" id="chkAllDrop" ${allChecked?'checked':''}>
      <span style="font-weight:500">${q?'Chọn kết quả tìm kiếm':'Chọn tất cả'}</span>
    </label>
    <div style="height:1px;background:var(--gray-border);margin:2px 0"></div>`
    + visible.map((v,i)=>`
    <label class="fdrop-item">
      <input type="checkbox" data-idx="${i}" ${checked.has(v)?'checked':''} class="dchk">
      <span style="font-size:12px;word-break:break-all">${v}</span>
    </label>`).join('');

  // store visible vals for delegation
  listEl._visible = visible;

  document.getElementById('chkAllDrop').onchange = function(){
    dropToggleAll(this);
  };
  listEl.querySelectorAll('.dchk').forEach((chk,i)=>{
    chk.onchange = function(){
      const val = listEl._visible[i];
      if(this.checked) activeDrop._checked.add(val);
      else activeDrop._checked.delete(val);
      const allChk = document.getElementById('chkAllDrop');
      if(allChk) allChk.checked = activeDrop._checked.size === activeDrop._allVals.length;
    };
  });
}

function dropToggleAll(chk){
  const q = (document.getElementById('fdropSearch')||{}).value||'';
  const allVals = activeDrop._allVals;
  const visible = q ? allVals.filter(v=>v.toLowerCase().includes(q.toLowerCase())) : allVals;
  if(chk.checked){
    visible.forEach(v=>activeDrop._checked.add(v));
    if(!q) allVals.forEach(v=>activeDrop._checked.add(v));
  } else {
    visible.forEach(v=>activeDrop._checked.delete(v));
    if(!q) activeDrop._checked.clear();
  }
  renderDropList();
}

function applyDrop(){
  if(!activeDrop) return;
  const {_sheet:sheet, _field:field, _allVals:allVals, _checked:checked} = activeDrop;
  const f = sheetFilters[sheet];

  if(field==='ngay'){
    f.ngay_from = (document.getElementById('dp_from')||{}).value||'';
    f.ngay_to = (document.getElementById('dp_to')||{}).value||'';
  }

  // if all checked = no filter (null), else store the set
  if(checked.size === allVals.length){
    f[field] = null;
  } else {
    f[field] = new Set(checked);
  }

  updateFilterHeaders(sheet);
  closeDrop();
  renderDashboard();
}

function updateFilterHeaders(sheet){
  const f = sheetFilters[sheet];
  const tbl = document.getElementById('table'+sheet.charAt(0).toUpperCase()+sheet.slice(1));
  if(!tbl) return;
  tbl.querySelectorAll('.fh').forEach(th=>{
    const m = th.getAttribute('onclick').match(/'([^']+)'/g);
    const field = m&&m[1] ? m[1].replace(/'/g,'') : null;
    if(!field) return;
    const hasFilter = f[field]!==null || (field==='ngay'&&(f.ngay_from||f.ngay_to));
    th.classList.toggle('active', !!hasFilter);
    th.querySelector('.fh-ic').textContent = hasFilter ? '▲' : '▼';
  });
}

function closeDrop(){
  if(activeDrop){ activeDrop.remove(); activeDrop=null; }
  document.removeEventListener('mousedown', outsideClick);
}

function outsideClick(e){
  if(activeDrop && !activeDrop.contains(e.target) && !e.target.closest('.fh')) closeDrop();
}

function applyFilters(sheet, rows){
  const f = sheetFilters[sheet];
  return rows.filter(r=>{
    if(f.ngay_from || f.ngay_to){
      const from=f.ngay_from, to=f.ngay_to;
      if(from && !to && r.ngay!==from) return false;
      if(from && to && !(r.ngay>=from && r.ngay<=to)) return false;
      if(!from && to && r.ngay>to) return false;
    }
    const fields=['ngay','keyword','loai','website','anchor','chuyenMuc','link','spin','index','status'];
    for(const field of fields){
      if(f[field]!==null && f[field]!==undefined){
        const v = getFieldVal(r,field);
        if(!f[field].has(v)) return false;
      }
    }
    return true;
  });
}

// Active date filter per sheet (null = show all, or 'YYYY-MM-DD')
// activeDate removed

function getSheetDates(sheet){
  const all = [...new Set(data[sheet].map(r=>r.ngay).filter(Boolean))].sort((a,b)=>b.localeCompare(a));
  return all;
}

function todayVN(){
  const now = new Date();
  const vn = new Date(now.getTime() + 7*60*60*1000);
  return vn.toISOString().split('T')[0];
}

function nowVN(){
  const now = new Date();
  const vn = new Date(now.getTime() + 7*60*60*1000);
  const iso = vn.toISOString();
  return iso.split('T')[0] + ' ' + iso.split('T')[1].split('.')[0];
}

function addDays(dateStr, n){
  if(!dateStr || dateStr.length!==10) dateStr = todayVN();
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().split('T')[0];
}

// Track which sheet's calendar is open
let _calSheet = null;

function renderDateNav(sheet){
  const nav = document.getElementById('dateNav'+sheet.charAt(0).toUpperCase()+sheet.slice(1));
  if(!nav) return;
  const todayStr = todayVN();
  const dates = getSheetDates(sheet);

  if(activeDate[sheet] === undefined){
    const hour = new Date().getHours();
    if(hour >= 12 && dates.includes(todayStr)) activeDate[sheet] = todayStr;
    else if(dates.length) activeDate[sheet] = dates[0];
    else activeDate[sheet] = todayStr;
  }

  const cur = activeDate[sheet];
  const displayDate = (cur && cur.length===10) ? cur : todayVN();
  const isAll = !cur || cur.length!==10;
  const isToday = displayDate === todayStr;
  const isTomorrow = displayDate === addDays(todayStr, 1);
  const isYesterday = displayDate === addDays(todayStr, -1);
  const parts = displayDate.split('-');
  let label = parseInt(parts[2]) + '/' + parseInt(parts[1]) + '/' + parts[0];
  if(isAll) label = 'Tất cả';
  else if(isToday) label = '📅 Hôm nay (' + parseInt(parts[2]) + '/' + parseInt(parts[1]) + ')';
  else if(isTomorrow) label = '⏭ Ngày mai (' + parseInt(parts[2]) + '/' + parseInt(parts[1]) + ')';
  else if(isYesterday) label = '⏮ Hôm qua (' + parseInt(parts[2]) + '/' + parseInt(parts[1]) + ')';

  const curCount = isAll ? data[sheet].length : data[sheet].filter(r=>r.ngay===displayDate).length;

  nav.innerHTML = `
    <div style="display:flex;align-items:center;gap:0;background:#fff;border:1px solid var(--gray-border);border-radius:8px;overflow:hidden">
      <button onclick="navDate('${sheet}',-1)" title="Ngày hôm trước"
        style="background:none;border:none;border-right:1px solid var(--gray-border);padding:6px 12px;cursor:pointer;font-size:14px;color:var(--text-muted);transition:all .15s"
        onmouseover="this.style.background='var(--gray-light)'" onmouseout="this.style.background='none'">&#8249;</button>
      <div style="padding:5px 14px;font-size:13px;font-weight:600;min-width:160px;text-align:center;display:flex;align-items:center;justify-content:center;gap:6px">
        ${label}
        ${curCount>0?`<span style="background:var(--red);color:#fff;border-radius:20px;font-size:10px;padding:1px 7px;font-weight:600">${curCount}</span>`:'<span style="color:var(--text-muted);font-size:11px;font-weight:400">trống</span>'}
      </div>
      <button onclick="navDate('${sheet}',1)" title="Ngày hôm sau"
        style="background:none;border:none;border-left:1px solid var(--gray-border);padding:6px 12px;cursor:pointer;font-size:14px;color:var(--text-muted);transition:all .15s"
        onmouseover="this.style.background='var(--gray-light)'" onmouseout="this.style.background='none'">&#8250;</button>
    </div>
    <button onclick="setActiveDate('${sheet}',null)" class="date-tab${isAll?' date-tab-active':''}">
      Tất cả ${isAll?'('+data[sheet].length+')':''}
    </button>
    <button onclick="openMiniCal('${sheet}',this)" class="date-tab" style="font-size:12px;padding:4px 10px;background:#fff;border:1px solid var(--gray-border);border-radius:8px;cursor:pointer;color:var(--text)">
      📅 ${isAll ? displayDate.slice(0,7).replace('-','/') : (parseInt(parts[2])+'/'+parseInt(parts[1]))}
    </button>`;
}

function openMiniCal(sheet, btn){
  // Close if same already open
  const existing = document.getElementById('miniCal');
  if(existing && _calSheet===sheet){ existing.remove(); _calSheet=null; return; }
  if(existing) existing.remove();
  _calSheet = sheet;

  const cur = activeDate[sheet];
  const refDate = (cur && cur.length===10) ? cur : todayVN();
  const [ry, rm] = refDate.split('-').map(Number);

  // Build day→count map
  const dayMap = {};
  data[sheet].forEach(r=>{ if(r.ngay) dayMap[r.ngay] = (dayMap[r.ngay]||0)+1; });

  const cal = document.createElement('div');
  cal.id = 'miniCal';
  cal.style.cssText = 'position:fixed;background:#fff;border:1px solid var(--gray-border);border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.18);z-index:9999;padding:12px;min-width:260px;user-select:none';

  function buildCal(year, month){
    const todayStr = todayVN();
    const firstDay = new Date(year, month-1, 1).getDay(); // 0=Sun
    const daysInMonth = new Date(year, month, 0).getDate();
    // shift: Mon=0
    const offset = (firstDay + 6) % 7;
    const monthNames = ['','Tháng 1','Tháng 2','Tháng 3','Tháng 4','Tháng 5','Tháng 6','Tháng 7','Tháng 8','Tháng 9','Tháng 10','Tháng 11','Tháng 12'];

    let cells = '';
    for(let i=0; i<offset; i++) cells += '<div></div>';
    for(let d=1; d<=daysInMonth; d++){
      const dateStr = year+'-'+(String(month).padStart(2,'0'))+'-'+(String(d).padStart(2,'0'));
      const count = dayMap[dateStr]||0;
      const isToday = dateStr===todayStr;
      const isActive = dateStr===activeDate[sheet];
      const hasData = count > 0;
      cells += `<div onclick="setActiveDate('${sheet}','${dateStr}');closeMiniCal()" style="
        width:34px;height:34px;border-radius:8px;display:flex;flex-direction:column;align-items:center;
        justify-content:center;cursor:pointer;position:relative;font-size:12px;font-weight:${hasData?'600':'400'};
        color:${isActive?'#fff':isToday?'var(--red)':hasData?'var(--text)':'var(--text-muted)'};
        background:${isActive?'var(--red)':isToday&&!isActive?'#fdf2f2':'transparent'};
        border:${isToday&&!isActive?'1px solid var(--red)':'1px solid transparent'};
        transition:background .1s"
        onmouseover="if(!${isActive}) this.style.background='var(--gray-light)'"
        onmouseout="if(!${isActive}) this.style.background='${isActive?'var(--red)':isToday&&!isActive?'#fdf2f2':'transparent'}'">
        <span>${d}</span>
        ${hasData&&!isActive?`<span style="width:5px;height:5px;background:var(--red);border-radius:50%;position:absolute;bottom:3px"></span>`:''}
        ${hasData&&isActive?`<span style="font-size:9px;line-height:1;opacity:.9">${count}</span>`:''}
      </div>`;
    }

    cal.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
        <button onclick="calNav(-1)" style="background:none;border:none;cursor:pointer;font-size:16px;padding:2px 8px;border-radius:6px;color:var(--text-muted)" onmouseover="this.style.background='var(--gray-light)'" onmouseout="this.style.background='none'">‹</button>
        <span style="font-weight:600;font-size:13px">${monthNames[month]} ${year}</span>
        <button onclick="calNav(1)" style="background:none;border:none;cursor:pointer;font-size:16px;padding:2px 8px;border-radius:6px;color:var(--text-muted)" onmouseover="this.style.background='var(--gray-light)'" onmouseout="this.style.background='none'">›</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(7,34px);gap:2px;margin-bottom:4px">
        ${['H','B','T','N','S','B','C'].map(d=>`<div style="text-align:center;font-size:10px;font-weight:600;color:var(--text-muted);padding:4px 0">${d}</div>`).join('')}
        ${cells}
      </div>
      <div style="display:flex;justify-content:space-between;border-top:1px solid var(--gray-border);padding-top:8px;margin-top:4px">
        <button onclick="setActiveDate('${sheet}',null);closeMiniCal()" style="background:none;border:none;cursor:pointer;font-size:12px;color:var(--text-muted)">Tất cả</button>
        <button onclick="setActiveDate('${sheet}','${todayStr}');closeMiniCal()" style="background:none;border:none;cursor:pointer;font-size:12px;color:var(--red);font-weight:600">Hôm nay</button>
      </div>`;
    cal._year = year; cal._month = month;
  }

  window.calNav = function(dir){
    let m = cal._month + dir, y = cal._year;
    if(m>12){m=1;y++;} if(m<1){m=12;y--;}
    buildCal(y, m);
  };

  buildCal(ry, rm);

  // Position below button
  document.body.appendChild(cal);
  const rect = btn.getBoundingClientRect();
  let left = rect.left;
  if(left + 270 > window.innerWidth) left = window.innerWidth - 278;
  cal.style.top = (rect.bottom + 4) + 'px';
  cal.style.left = left + 'px';

  // Close on outside click
  setTimeout(()=>{
    document.addEventListener('mousedown', function outsideCal(e){
      if(!cal.contains(e.target) && e.target !== btn){
        closeMiniCal(); document.removeEventListener('mousedown', outsideCal);
      }
    });
  }, 50);
}

function closeMiniCal(){
  const c = document.getElementById('miniCal');
  if(c) c.remove();
  _calSheet = null;
}

function navDate(sheet, dir){
  const today = todayVN();
  // If no active date, start from today before navigating
  const cur = activeDate[sheet] && activeDate[sheet].length===10 ? activeDate[sheet] : today;
  activeDate[sheet] = addDays(cur, dir);
  renderDashboard();
}

function setActiveDate(sheet, date){
  activeDate[sheet] = (date && date.length===10) ? date : null;
  renderDashboard();
}

// Delegated handler for website copy buttons
document.addEventListener('click', e=>{
  const btn = e.target.closest('.ws-copy-btn');
  if(!btn) return;
  // Support data-field (copy from input) or data-val (copy direct value)
  if(btn.dataset.field){
    const el = document.getElementById(btn.dataset.field);
    if(el) copyText(el.value, btn);
  } else if(btn.dataset.val){
    copyText(btn.dataset.val, btn);
  }
});

// Delegated handler for website lookup buttons (avoids inline onclick escaping issues)
document.addEventListener('click', e=>{
  const btn = e.target.closest('.ws-lookup-btn');
  if(!btn) return;
  e.stopPropagation();
  checkWebsiteInSheet(btn.dataset.url, btn);
});

function findBrandByUrl(url){
  if(!url) return '';
  const q=url.toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
  const ws=websites.find(w=>{
    const wu=(w.url||'').toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
    return wu===q||wu.includes(q)||q.includes(wu);
  });
  return ws ? ws.brand : '';
}

// Auto-fill anchor for rows where anchor is empty and not manually set
function autoFillAnchors(){
  let changed=false;
  ['hai','hieu'].forEach(sheet=>{
    data[sheet].forEach(r=>{
      if(r._anchorManual) return; // manually set
      if(r.anchor) return; // already filled (even if auto)
      const brand=findBrandByUrl(r.website);
      if(brand){ r.anchor=brand; changed=true; }
    });
  });
  if(changed) saveAppData();
}

function updateWsIcons(){
  document.querySelectorAll('.ws-lookup-btn').forEach(btn=>{
    const url = btn.dataset.url;
    if(!url) return;
    const q = url.toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
    const ws = websites.find(w=>{
      const wu=(w.url||'').toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
      return wu===q||wu.includes(q)||q.includes(wu);
    });
    btn.textContent = ws ? (WS_STATUS_ICON[ws.status]||'✅') : '🔍';
    btn.title = ws ? (ws.brand+' — '+ws.status) : 'Kiểm tra website';
    btn.style.opacity = ws ? '1' : '0.5';
  });
  autoFillAnchors();
}

function getWsIcon(url, rowId){
  if(!url) return '';
  try {
    const q = url.toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
    const ws = websites.find(w=>{
      const wu = (w.url||'').toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
      return wu===q || wu.includes(q) || q.includes(wu);
    });
    const icon  = ws ? (WS_STATUS_ICON[ws.status]||'✅') : '🔍';
    const title = ws ? (ws.brand+' — '+ws.status) : 'Chưa nhận diện';
    return `<button class="ws-lookup-btn" data-url="${url.replace(/"/g,'&quot;')}" data-rowid="${rowId}" title="${title.replace(/"/g,'&quot;')}" style="background:none;border:none;cursor:pointer;font-size:13px;padding:1px 3px;flex-shrink:0">${icon}</button>`;
  } catch(e){ return ''; }
}


function getIndexStatusBadge(r){
  if(!r.indexId) return '<span style="color:var(--red);font-size:11px;font-weight:500">Chưa gửi</span>';
  const task = indexTasks.find(t=>t.taskId===r.indexId);
  if(!task) return `<span style="font-size:10px;color:var(--text-muted);border:1px dashed var(--gray-border);padding:1px 5px;border-radius:4px">${r.indexId}</span>`;
  const st = task.status;
  if(st==='Done') return '<span style="font-size:10px;color:#27ae60;font-weight:600">Done</span>';
  if(st==='Pending') return '<span style="font-size:10px;color:#e67e22">Pending</span>';
  if(st==='Đã gửi index') return '<span style="font-size:10px;color:#2980b9">Đã gửi</span>';
  return '<span style="font-size:10px;color:var(--text-muted)">'+st+'</span>';
}
// [REMOVED: function renderHai\(\)] /* DEAD CODE ELIMINATED */
function _removed_placeholder_0f6d6bf5(){
  renderDateNav('hai');
  const rows = getVisibleRows('hai');
  const cnt=document.getElementById('haiCount');
  if(cnt) cnt.textContent=rows.length+'/'+data.hai.length+' dòng';
  const tbody=document.getElementById('tbodyHai');
  const empty=document.getElementById('emptyHai');
  if(!rows.length){tbody.innerHTML='';empty.style.display='block';updateBulkBar('hai');return;}
  empty.style.display='none';
  tbody.innerHTML=rows.map((r,i)=>{
    const sel=selected.hai.has(r.id);
    const bg=!sel&&r._color?'background:'+r._color:'';
    return `<tr class="${sel?'row-selected':''}" data-id="${r.id}" style="${bg}">
      <td style="width:32px;text-align:center"><input type="checkbox" ${sel?'checked':''} onchange="toggleRow('hai',${r.id},this.checked)" style="cursor:pointer;accent-color:var(--red)"></td>
      <td onclick="openAssignIndexId('hai',${r.id})" title="Click để gán / đổi ID Index" style="cursor:pointer;white-space:nowrap" onmouseover="this.style.background='#f0f7fd'" onmouseout="this.style.background=''">
        ${r.indexId ? `<span style="font-family:monospace;font-size:11px;background:#f0f7fd;color:#2980b9;padding:2px 7px;border-radius:4px;font-weight:600;border:1px solid #b8d4ea">${r.indexId}</span>` : '<span style="font-size:11px;color:var(--text-muted);border:1px dashed var(--gray-border);padding:2px 7px;border-radius:4px">+ Gán</span>'}
      </td>
      <td class="ec" onclick="editCell('hai',${r.id},'ngay',this)">${fmtDate(r.ngay)}</td>
      <td style="width:28px;text-align:center;padding:0 2px">
        <button onclick="copyText(this.dataset.kw,this)" data-kw="${r.keyword.replace(/\"/g,'&quot;')}"
          title="Copy keyword"
          style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:13px;padding:3px 5px;border-radius:3px;line-height:1;opacity:.45;transition:all .15s;display:block;margin:auto"
          onmouseover="this.style.opacity=1;this.style.color='var(--red)'" onmouseout="this.style.opacity=.45;this.style.color='var(--text-muted)'">&#128203;</button>
      </td>
      <td class="ec" onclick="editCell('hai',${r.id},'keyword',this)" style="font-weight:500;max-width:200px">${r.keyword}</td>
      <td class="ec" onclick="editCell('hai',${r.id},'loai',this)">${loaiBadge(r.loai)}</td>
      <td class="ec" onclick="editCell('hai',${r.id},'website',this)" style="max-width:130px">
        <span style="font-size:11px;color:var(--blue);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block" title="${r.website||''}">${r.website||'<span style=color:var(--text-muted)>—</span>'}</span>
      </td>
      <td style="width:28px;text-align:center;padding:0 2px">
        ${r.website ? getWsIcon(r.website, r.id) : ''}
      </td>
      <td class="ec" onclick="editCell('hai',${r.id},'anchor',this)" style="color:var(--text-muted);max-width:100px">${r.anchor||'—'}</td>
      <td class="ec" onclick="editCell('hai',${r.id},'chuyenMuc',this)">${r.chuyenMuc||'—'}</td>
      <td class="ec" onclick="editCell('hai',${r.id},'link',this)" style="max-width:140px"><span style="font-size:11px;color:var(--blue);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block" title="${r.link||''}">${r.link||'<span style=color:var(--text-muted)>—</span>'}</span></td>
      <td style="text-align:center;cursor:pointer" onclick="openNghiemThu('hai',${r.id})">${nghiemThuBadge(r.nghiemThu===undefined?100:r.nghiemThu)}</td>
      <td style="text-align:center">${getIndexStatusBadge(r)}</td>
      <td style="white-space:nowrap"><button class="btn btn-sm btn-outline" onclick="openLinkViewer('hai',${r.id})" style="font-size:11px;padding:3px 8px">&#128279; Xem</button> <button class="btn btn-sm btn-outline" onclick="copyExcelSingleRow('hai',${r.id})" style="font-size:11px;padding:3px 6px" title="Copy dòng này sang Excel">📊</button></td>
      <td><button class="btn btn-sm btn-danger" onclick="deleteEntry('hai',${r.id})">&#128465;</button></td>
    </tr>`;}).join('');
  updateBulkBar('hai');
  initDragSelect('hai');
  updateWsIcons();
  setTimeout(()=>updateStickyTops('hai'),0);
}

// [REMOVED: function renderHieu\(\)] /* DEAD CODE ELIMINATED */
function _removed_placeholder_1d36d5b3(){
  renderDateNav('hieu');
  const rows = getVisibleRows('hieu');
  const cnt=document.getElementById('hieuCount');
  if(cnt) cnt.textContent=rows.length+'/'+data.hieu.length+' dòng';
  const tbody=document.getElementById('tbodyHieu');
  const empty=document.getElementById('emptyHieu');
  if(!rows.length){tbody.innerHTML='';empty.style.display='block';updateBulkBar('hieu');return;}
  empty.style.display='none';
  tbody.innerHTML=rows.map((r,i)=>{
    const sel=selected.hieu.has(r.id);
    const bg=!sel&&r._color?'background:'+r._color:'';
    return `<tr class="${sel?'row-selected':''}" data-id="${r.id}" style="${bg}">
      <td style="width:32px;text-align:center"><input type="checkbox" ${sel?'checked':''} onchange="toggleRow('hieu',${r.id},this.checked)" style="cursor:pointer;accent-color:var(--red)"></td>
      <td onclick="openAssignIndexId('hieu',${r.id})" title="Click để gán / đổi ID Index" style="cursor:pointer;white-space:nowrap" onmouseover="this.style.background='#f0f7fd'" onmouseout="this.style.background=''">
        ${r.indexId ? `<span style="font-family:monospace;font-size:11px;background:#f0f7fd;color:#2980b9;padding:2px 7px;border-radius:4px;font-weight:600;border:1px solid #b8d4ea">${r.indexId}</span>` : '<span style="font-size:11px;color:var(--text-muted);border:1px dashed var(--gray-border);padding:2px 7px;border-radius:4px">+ Gán</span>'}
      </td>
      <td class="ec" onclick="editCell('hieu',${r.id},'ngay',this)">${fmtDate(r.ngay)}</td>
      <td style="width:28px;text-align:center;padding:0 2px">
        <button onclick="copyText(this.dataset.kw,this)" data-kw="${r.keyword.replace(/\"/g,'&quot;')}"
          title="Copy keyword"
          style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:13px;padding:3px 5px;border-radius:3px;line-height:1;opacity:.45;transition:all .15s;display:block;margin:auto"
          onmouseover="this.style.opacity=1;this.style.color='var(--red)'" onmouseout="this.style.opacity=.45;this.style.color='var(--text-muted)'">&#128203;</button>
      </td>
      <td class="ec" onclick="editCell('hieu',${r.id},'keyword',this)" style="font-weight:500;max-width:200px">${r.keyword}</td>
      <td class="ec" onclick="editCell('hieu',${r.id},'loai',this)">${loaiBadge(r.loai)}</td>
      <td class="ec" onclick="editCell('hieu',${r.id},'website',this)" style="max-width:130px">
        <span style="font-size:11px;color:var(--blue);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block" title="${r.website||''}">${r.website||'<span style=color:var(--text-muted)>—</span>'}</span>
      </td>
      <td style="width:28px;text-align:center;padding:0 2px">
        ${r.website ? getWsIcon(r.website, r.id) : ''}
      </td>
      <td class="ec" onclick="editCell('hieu',${r.id},'anchor',this)" style="color:var(--text-muted);max-width:100px">${r.anchor||'—'}</td>
      <td class="ec" onclick="editCell('hieu',${r.id},'chuyenMuc',this)">${r.chuyenMuc||'—'}</td>
      <td class="ec" onclick="editCell('hieu',${r.id},'link',this)" style="max-width:130px"><span style="font-size:11px;color:var(--blue);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block" title="${r.link||''}">${r.link||'<span style=color:var(--text-muted)>—</span>'}</span></td>
      <td class="ec" onclick="editCell('hieu',${r.id},'spin',this)" style="max-width:100px"><span style="font-size:11px;color:var(--blue);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block" title="${r.spin||''}">${r.spin||'<span style=color:var(--text-muted)>—</span>'}</span></td>
      <td style="text-align:center;min-width:80px;padding:4px 6px">${getIndexStatusBadge(r)}</td>
      <td style="text-align:center;cursor:pointer" onclick="openNghiemThu('hieu',${r.id})">${nghiemThuBadge(r.nghiemThu===undefined?100:r.nghiemThu)}</td>
      <td style="white-space:nowrap"><button class="btn btn-sm btn-outline" onclick="openLinkViewer('hieu',${r.id})" style="font-size:11px;padding:3px 8px">&#128279; Xem</button> <button class="btn btn-sm btn-outline" onclick="copyExcelSingleRow('hieu',${r.id})" style="font-size:11px;padding:3px 6px" title="Copy dòng này sang Excel">📊</button></td>
      <td><button class="btn btn-sm btn-danger" onclick="deleteEntry('hieu',${r.id})">&#128465;</button></td>
    </tr>`;}).join('');
  updateBulkBar('hieu');
  initDragSelect('hieu');
  updateWsIcons();
  setTimeout(()=>updateStickyTops('hieu'),0);
}

function toggleRow(sheet, id, checked){
  if(checked) selected[sheet].add(id); else selected[sheet].delete(id);
  updateBulkBar(sheet);
  const allChk=document.getElementById('chkAll'+sheet.charAt(0).toUpperCase()+sheet.slice(1));
  const visibleIds=getVisibleRows(sheet).map(r=>r.id);
  if(allChk) allChk.checked=visibleIds.length>0&&visibleIds.every(id=>selected[sheet].has(id));
}

function getVisibleRows(sheet){
  const idxQ = (document.getElementById('indexIdFilter'+sheet.charAt(0).toUpperCase()+sheet.slice(1))||{}).value?.trim().toLowerCase()||'';
  let rows = applyFilters(sheet, data[sheet]);
  // If indexId filter active → bypass date filter, only filter by indexId
  if(idxQ){
    rows = rows.filter(r=>(r.indexId||'').toLowerCase().includes(idxQ));
  } else {
    // Only filter by date if activeDate is a valid date string (not null/undefined = Tất cả)
    if(activeDate[sheet] && typeof activeDate[sheet]==='string' && activeDate[sheet].length===10){
      rows = rows.filter(r=>r.ngay===activeDate[sheet]);
    }
  }
  const kw = (document.getElementById('kwSearch'+sheet.charAt(0).toUpperCase()+sheet.slice(1))||{}).value?.toLowerCase()||'';
  if(kw) rows = rows.filter(r=>(r.keyword||'').toLowerCase().includes(kw));
  return rows;
}

function toggleAll(sheet, checked){
  const rows = getVisibleRows(sheet);
  rows.forEach(r=>{ if(checked) selected[sheet].add(r.id); else selected[sheet].delete(r.id); });
  renderDashboard();
}

function updateBulkBar(sheet){
  const bar=document.getElementById('bulkBar'+sheet.charAt(0).toUpperCase()+sheet.slice(1));
  const cnt=document.getElementById('bulkCount'+sheet.charAt(0).toUpperCase()+sheet.slice(1));
  const n=selected[sheet].size;
  if(bar){
    bar.classList.toggle('bulk-bar-inactive', n===0);
  }
  if(cnt){ cnt.textContent = n>0 ? 'Đã chọn '+n+' dòng' : 'Chưa chọn dòng nào'; }
}

function bulkOpenLinks(sheet, field){
  const ids = selected[sheet];
  if(!ids.size){ toast('Chưa chọn dòng nào!','#e74c3c'); return; }
  const rows = data[sheet].filter(r=>ids.has(r.id));
  const urls = rows.map(r=>r[field]).filter(u=>u&&u.startsWith('http'));
  if(!urls.length){ toast('Không có link nào để mở!','#e67e22'); return; }
  if(urls.length > 10){
    if(!confirm('Sắp mở '+urls.length+' tab cùng lúc. Tiếp tục?')) return;
  }
  urls.forEach(url=>window.open(url,'_blank'));
  toast('✓ Đã mở '+urls.length+' link', '#27ae60');
}

function bulkCopyField(sheet, field){
  const ids = selected[sheet];
  if(!ids.size){ toast('Chưa chọn dòng nào!','#e74c3c'); return; }
  const rows = data[sheet].filter(r=>ids.has(r.id));
  const vals = rows.map(r=>r[field]||'').join('\n');
  copyText(vals, null);
  const fieldLabel = {keyword:'từ khóa',link:'link bài',spin:'spin'}[field]||field;
  toast(`✓ Đã copy ${rows.length} ${fieldLabel}`,'#27ae60',2500);
}

// Excel column mapping:
// Deadline | Key chính | Key phụ | Loại bài | Người nhận | Website | Anchor | Link 2 | Anchor 2 | Chuyên Mục | Link bài | [3 trống] | Spin | Index
function rowToExcel(r, sheet){
  const person = sheet==='hai'?'Hải':'Hiếu';
  return [
    (r.ngay ? (()=>{ const p=r.ngay.split('-'); return p[2]+'/'+p[1]+'/'+p[0]; })() : ''),  // Deadline
    r.keyword||'',    // Key chính
    '',               // Key phụ
    r.loai||'',       // Loại bài
    person,           // Người nhận
    r.website||'',    // Website
    r.anchor||'',     // Anchor
    '',               // Link 2
    '',               // Anchor 2
    r.chuyenMuc||'',  // Chuyên Mục
    r.link||'',       // Link bài
    r.spin||'',       // Spin
    r.index||'',      // Index
  ].join('\t');
}

function bulkCopyExcel(sheet){
  const ids = selected[sheet];
  if(!ids.size){ toast('Chưa chọn dòng nào!','#e74c3c'); return; }
  const rows = data[sheet].filter(r=>ids.has(r.id));
  const text = rows.map(r=>rowToExcel(r,sheet)).join('\n');
  copyText(text, null);
  toast('✓ Đã copy '+rows.length+' dòng (định dạng Excel)', '#27ae60', 3000);
}

function copyExcelSingleRow(sheet, id){
  const r = data[sheet].find(x=>x.id===id);
  if(!r) return;
  copyText(rowToExcel(r,sheet), null);
  toast('✓ Đã copy dòng (định dạng Excel)', '#27ae60', 2500);
}

function bulkStatus(sheet, status){
  selected[sheet].forEach(id=>{
    const r=data[sheet].find(x=>x.id===id);
    if(r) r.status=status;
  });
  renderDashboard();
  saveAppData();
  toast(`&#10003; Đã cập nhật ${selected[sheet].size} dòng → ${status}`);
}

function bulkDelete(sheet){
  if(!confirm(`Xoá ${selected[sheet].size} dòng đã chọn?`)) return;
  const ids = new Set(selected[sheet]);
  data[sheet] = data[sheet].filter(r=>!ids.has(r.id));
  selected[sheet] = new Set(); // reset hẳn, không dùng .clear() để tránh stale ref
  saveAppData();
  renderDashboard();
  renderDashboard();
  toast('Đã xoá ' + ids.size + ' dòng.');
}

function clearSelection(sheet){
  selected[sheet] = new Set();
  const allChk=document.getElementById('chkAll'+sheet.charAt(0).toUpperCase()+sheet.slice(1));
  if(allChk) allChk.checked=false;
  renderDashboard();
}

function clearFilter(sheet){
  const f=sheetFilters[sheet];
  Object.keys(f).forEach(k=>{ f[k]=k==='ngay_from'||k==='ngay_to'?'':null; });
  updateFilterHeaders(sheet);
  renderDashboard();
}

function getF(id){return (document.getElementById(id)||{}).value||'';}
function inDateRange(ngay,from,to){
  if(!from&&!to) return true;
  if(!ngay) return false;
  if(from&&!to) return ngay>=from;
  if(from&&to) return ngay>=from&&ngay<=to;
  if(!from&&to) return ngay<=to;
  return true;
}

function addEntry(){ /* DEAD CODE ELIMINATED */ }
function deleteEntry(){ /* DEAD CODE ELIMINATED */ }
function clearForm(){ /* DEAD CODE ELIMINATED */ }
let _showPageRedirectCount = 0;
function showPage(name) {
  switchWorkspace('job', null);
  document.querySelectorAll('.page').forEach(page => {
    page.classList.add('is-hidden');
  });
  const target = document.getElementById('page-' + name);
  if (target) {
    target.classList.remove('is-hidden');
  } else {
    localStorage.setItem('wt_activePage', 'dashboard');
    const fallbackPage = document.getElementById('page-dashboard');
    if (fallbackPage) fallbackPage.classList.remove('is-hidden');
    return;
  }
  document.querySelectorAll('.sidebar-sub-item').forEach(item => item.classList.remove('active'));
  const currentSubItem = Array.from(document.querySelectorAll('.sidebar-sub-item')).find(item => {
    const attr = item.getAttribute('onclick');
    return attr && attr.includes("'" + name + "'");
  });
  if (currentSubItem) currentSubItem.classList.add('active');
  if (name === 'dashboard' && typeof renderDashboard === 'function') renderDashboard();
  if (name === 'staff' && typeof renderStaffList === 'function') renderStaffList();
  if (name === 'tasks' && typeof renderTasksOverview === 'function') renderTasksOverview(); checkAndResetRecurringTasks(); renderRecurringTasks();
  if (name === 'recurring' && typeof renderRecurringTasks === 'function') renderRecurringTasks();
  if (name === 'wstrack' && typeof renderWsTrack === 'function') { if (_wstMode === 'budget' && window.BUD) BUD.enter(); if (_wstMode === 'ga4' && window.G4) G4.enter(); renderWsTrack(); }
  if (name === 'seoaudit' && typeof saInit === 'function') saInit();
  if (name === 'kwbank' && typeof kbInit === 'function') kbInit();
  if (name === 'domainhunt' && typeof dhInit === 'function') dhInit();
  if (name === 'billing' && typeof renderBilling === 'function') {
    renderBilling();
    wstSyncBillingAll(); // Tự động sync khi người dùng click vào tab hóa đơn
  }
  if (name === 'links' && typeof renderLinks === 'function') { renderLinks(); renderWebsites(); }
  if (name === 'prompts' && typeof renderPrompts === 'function') renderPrompts();
  localStorage.setItem('wt_activePage', name);
  if (!['tasks', 'links', 'prompts'].includes(name)) {
    try {
      sessionStorage.removeItem('wt_activeSubPage');
      sessionStorage.removeItem('wt_activeProject');
    } catch(e){}
  }
}

function closeModal(e){
  if(!e||e.target===document.getElementById('modalOverlay')||!e.target.closest('.modal'))
    document.getElementById('modalOverlay').classList.remove('open');
  setTimeout(updateWsIcons, 50);
}

function toast(msg, bg='#27ae60', duration=2500){
  const t = document.getElementById('toast');
  t.innerHTML = msg; t.style.background = bg;
  t.classList.add('show');
  clearTimeout(t._toastTimer);
  t._toastTimer = setTimeout(()=>t.classList.remove('show'), duration);
}

document.getElementById('currentDate').textContent = new Date().toLocaleDateString('vi-VN',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'});
const fDateEl = document.getElementById('fDate');
if (fDateEl) fDateEl.value = todayVN();

// ===== LOCAL STORAGE PERSISTENCE =====
// Set sticky top values dynamically based on actual rendered heights
function updateStickyTops(sheet){} // no-op: sticky handled by CSS

function saveAppData(){
  if(window.dhUsageReport) window.dhUsageReport(websites);
  delete _settings.loginBg;
  const ts = saveToLocalStorage();
  const ind = document.getElementById('syncIndicator');
  if(ind){
    ind.textContent = '☁ Đang đồng bộ...';
    ind.style.opacity = '1';
    ind.style.color = '#ffaa00';
  }
  if(window._fbReady && window._fbDb){
    console.log('Pushing to Firebase, ts=', ts);
    // ══ CHỐT AN TOÀN ══
    // 1. Chặn ghi nếu Firebase chưa load xong lần đầu (trình duyệt mới / ẩn danh)
    if (!window._fbDataLoaded) {
      console.warn('[GUARD] Chặn ghi: Firebase chưa load xong lần đầu (_fbDataLoaded=false).');
      return Promise.reject('GUARD_BLOCKED_NOT_LOADED');
    }
    // 2. Chặn ghi khi local rỗng bất thường so với server
    try {
      var _guardLocal = (Array.isArray(websites) ? websites.length : 0)
                      + (Array.isArray(tasks) ? tasks.length : 0)
                      + (Array.isArray(links) ? links.length : 0);
      if (_guardLocal <= 3 && window._fbLastServerCount > 10) {
        console.error('[GUARD] CHAN GHI: local chi co', _guardLocal,
          'ban ghi nhung server dang co', window._fbLastServerCount, '- bo qua de tranh xoa du lieu.');
        if (typeof toast === 'function') toast('⛔ Đã chặn ghi dữ liệu rỗng lên Firebase (bảo vệ dữ liệu)', '#e74c3c');
        return Promise.reject('GUARD_BLOCKED_EMPTY_LOCAL');
      }
    } catch(e) { /* guard khong duoc lam vo luong chinh */ }

    const dbPath = currentMember === 'admin' ? 'appData' : 'appData_staff';
    return window._fbDb.ref(dbPath).set(fbPayload(ts)).then(()=>{
      console.log('Firebase push OK');
      if(ind){
        ind.textContent = '☁ Đã đồng bộ';
        ind.style.color = 'var(--t-fg3)';
        setTimeout(()=>ind.style.opacity='0', 1500);
      }
    }).catch(e=>{
      console.error('Firebase push FAILED:', e);
      if(ind){
        ind.textContent = '❌ Lỗi đồng bộ';
        ind.style.color = 'var(--t-danger)';
        setTimeout(()=>ind.style.opacity='0', 3000);
      }
      throw e;
    });
  } else {
    console.warn('Firebase not ready, _fbReady=', window._fbReady);
    if(ind){
      ind.textContent = '☁ Đã lưu (Local)';
      ind.style.color = 'var(--t-fg-muted)';
      setTimeout(()=>ind.style.opacity='0', 1500);
    }
    return Promise.resolve();
  }
}

function fbPayload(ts){
  wstIdxFixKeys();
  return {
    tasks, taskOrder: tasks.map(t=>t.id),
    deletedTasks, links, linkCategories,
    websites, wsGroups,
    assignees, prompts, recurringTasksV2: recurringTasks, khoId: khoIdList,
    staffProfiles: staffProfiles.map(s => { const o = Object.assign({}, s); delete o.password; return o; }),
    recurDoneToday: getRecurDoneToday(),
    siteTracking,
    billings, wtCloudflyToken,
    settings: _settings,
    _trash_ts: parseInt(localStorage.getItem('wt_trash_ts')||'0'),
    wtApiKey: wtApiKey,
    wtSerperCredits: wtSerperCredits,
    teleTokenRank: localStorage.getItem('tele_token_rank') || '',
    teleChatIdRank: localStorage.getItem('tele_chat_id_rank') || '',
    _ts: ts, _sid: _sessionId
  };
}

function saveToLocalStorage(){
  const ts = Date.now();
  try{
    localStorage.setItem('wt_tasks',           JSON.stringify(tasks));
    if(deletedTasks.length>50) deletedTasks=deletedTasks.slice(-50); // cap trash at 50
    localStorage.setItem('wt_deleted_tasks',   JSON.stringify(deletedTasks));
    localStorage.setItem('wt_links',           JSON.stringify(links));
    localStorage.setItem('wt_link_categories', JSON.stringify(linkCategories));
    localStorage.setItem('wt_websites',        JSON.stringify(websites));
    localStorage.setItem('wt_ws_groups',       JSON.stringify(wsGroups));
    localStorage.setItem('wt_assignees',       JSON.stringify(assignees));
    localStorage.setItem('wt_prompts',         JSON.stringify(prompts));
    localStorage.setItem('wt_recurring',       JSON.stringify(recurringTasks));
    localStorage.setItem('wt_kho_id',          JSON.stringify(khoIdList));
    localStorage.setItem('wt_staffProfiles',   JSON.stringify(staffProfiles.map(s => { const o = Object.assign({}, s); delete o.password; return o; })));
    localStorage.setItem('wt_passwords',       JSON.stringify((typeof getProfilePasswords === 'function') ? getProfilePasswords() : {}));
    localStorage.setItem('wt_settings', JSON.stringify(_settings));
    localStorage.setItem('wt_billings',        JSON.stringify(billings));
    localStorage.setItem('wt_cloudfly_token',  wtCloudflyToken);
    localStorage.setItem('wt_ts',              String(ts));
  }catch(e){}
  return ts;
}


// Unique session ID - avoid receiving own pushes
const _sessionId = Math.random().toString(36).slice(2);
const _pageLoadTime = Date.now();
// Flag: Firebase data đã được load lần đầu chưa?
// Chặn saveAppData ghi đè trước khi nhận dữ liệu từ server (bảo vệ trình duyệt mới/ẩn danh)
window._fbDataLoaded = false;

function initFirebaseListener(){
  if(!window._fbReady || !window._fbDb) return;

  // Detach previous listener to prevent stale writes when switching users
  if (window._fbActiveListenerPath) {
    window._fbDb.ref(window._fbActiveListenerPath).off('value');
  }

  // Fetch settings immediately on connect (for login screen bg/avatars on fresh devices)
  window._fbDb.ref('appData/settings').once('value').then(snap=>{
    const s = snap.val();
    if(s && typeof s==='object'){
      _settings = s;
      delete _settings.loginBg;
      applyAllAvatars();
        if (typeof wstRefreshTeamUI === 'function') wstRefreshTeamUI();
      localStorage.setItem('wt_settings', JSON.stringify(_settings));
    }
  }).catch(()=>{});

  // Đồng bộ trạng thái check index từ nhánh riêng contentIndex (tách khỏi appData)
  wstInitContentIndexSync();
  wstSharedSerperSync();

  const dbPath = currentMember === 'admin' ? 'appData' : 'appData_staff';
  window._fbActiveListenerPath = dbPath; // Track for cleanup
  console.log('[Firebase] Listening on path:', dbPath, 'currentMember:', currentMember);
  window._fbDb.ref(dbPath).on('value', (snapshot)=>{
    const r = snapshot.val();
    if(!r) {
      // Staff path is empty — just mark as loaded, do NOT push data
      // (pushing here would write stale admin data from memory to staff path)
      if (!window._fbDataLoaded) {
        window._fbDataLoaded = true;
      }
      return;
    }
    // mốc so sánh cho CHỐT AN TOÀN ở hàm ghi
    window._fbLastServerCount = (Array.isArray(r.websites) ? r.websites.length : 0)
                              + (Array.isArray(r.tasks) ? r.tasks.length : 0)
                              + (Array.isArray(r.links) ? r.links.length : 0);
    if (!data) data = { hai: [], hieu: [] };
    if (!data.hai) data.hai = [];
    if (!data.hieu) data.hieu = [];
    console.log('Firebase received, _sid=', r._sid, 'mySession=', _sessionId, 'tasks=', (r.tasks||[]).length);
    // Only skip pushes from THIS session (to avoid echo)
    if(r._sid && r._sid === _sessionId){
      // Own push — skip data reload but still update badges and active renders
      console.log('Skipped own push');
      updateNavBadges();
      renderTasksOverview(); renderRecurringTasks();
      if(document.querySelector('.page.active')?.id==='page-tasks'){
                      }
      // Update recurDoneToday even on own push
      if(Array.isArray(r.siteTracking) && r.siteTracking.length > 0){ 
        siteTracking=r.siteTracking; 
        localStorage.setItem('wt_site_tracking',JSON.stringify(siteTracking)); 
        if(document.querySelector('.page.active')?.id==='page-wstrack') renderWsTrack(); 
      } else if(Array.isArray(r.siteTracking) && siteTracking.length === 0) { 
        // Nếu cả 2 đều rỗng thì thôi, nhưng nếu local có mà server rỗng (do lỗi) thì giữ lại local
        siteTracking = r.siteTracking;
      }
      if(Array.isArray(r.recurDoneToday)){
        setRecurDoneToday(r.recurDoneToday.filter(d=>d.date===todayVN()));
      }
      if(Array.isArray(r.recurringTasksV2)) { recurringTasks = r.recurringTasksV2; } else { recurringTasks = []; }
      if(document.querySelector('.page.active')?.id==='page-recurring') renderRecurringTasks();
      return;
    }

    // Skip if Firebase data is OLDER than our local save — but ONLY within 5s of page load
    // After that, always accept Firebase to allow cross-device sync
    const localTs = parseInt(localStorage.getItem('wt_ts')||'0');
    const timeSinceLoad = Date.now() - _pageLoadTime;
    if(timeSinceLoad < 5000 && (r._ts||0) < localTs){
      console.log('Skipped stale Firebase data (within 5s of load): fb_ts=', r._ts, 'local_ts=', localTs);
      if (!window._fbDataLoaded) {
        window._fbDataLoaded = true;
      }
      return;
    }

    try{
      // Helper: Firebase stores empty arrays as null
      const arr = (v, fallback=[]) => Array.isArray(v) ? v : (v != null ? Object.values(v) : fallback);

      
      
      tasks = arr(r.tasks, tasks);
      deduplicateTasks();
      if(tasks.length) taskNextId = Math.max(taskNextId, ...tasks.map(x=>x.id||0)) + 1;
      tasks.forEach(task=>{ (task.cards||[]).forEach(c=>{ const n=parseInt((c.id||'').replace(/\D/g,''))||0; if(n>=cardNextId) cardNextId=n+1; }); });
      tasks.forEach(normalizeTaskCards);

      // Task order
      try{
        const fbOrder = Array.isArray(r.taskOrder) ? r.taskOrder : null;
        const lsOrder = JSON.parse(localStorage.getItem('wt_task_order')||'[]');
        const savedOrder = fbOrder || lsOrder;
        if(savedOrder.length){
          const taskMap = {}; tasks.forEach(t=>{ taskMap[t.id]=t; });
          const ordered = savedOrder.map(id=>taskMap[id]).filter(Boolean);
          const orderedIds = new Set(savedOrder);
          tasks = [...ordered, ...tasks.filter(t=>!orderedIds.has(t.id))];
        }
      } catch(e){}

      // deletedTasks — only accept if Firebase trash is NOT older than local permanent-delete
      const localTrashTs = parseInt(localStorage.getItem('wt_trash_ts')||'0');
      const fbTrashTs = r._trash_ts||0;
      if(Array.isArray(r.deletedTasks) && fbTrashTs >= localTrashTs){
        deletedTasks = r.deletedTasks;
      }
      // Update local trash_ts to whichever is newer
      if(fbTrashTs > localTrashTs) localStorage.setItem('wt_trash_ts', String(fbTrashTs));
      if(r._period_start&&typeof r._period_start==='string'){ _periodStart=r._period_start; try{localStorage.setItem('wt_period_start',_periodStart);}catch(e){} }
      if(Array.isArray(r._period_history)&&r._period_history.length>_periodHistory.length){ _periodHistory=r._period_history; try{localStorage.setItem('wt_period_history',JSON.stringify(_periodHistory));}catch(e){} }
      if(r._salary_config&&typeof r._salary_config==='object'){ _salaryConfig=r._salary_config; ['hai','hieu'].forEach(sh=>{if(!_salaryConfig[sh])_salaryConfig[sh]={chiPhi:[],phuCap:[]};}); try{localStorage.setItem('wt_salary_config',JSON.stringify(_salaryConfig));}catch(e){} }
      if(r._salary_rates&&typeof r._salary_rates==='object'){ _salaryRates=r._salary_rates; ['hai','hieu'].forEach(sh=>{if(!_salaryRates[sh])_salaryRates[sh]={};}); try{localStorage.setItem('wt_salary_rates',JSON.stringify(_salaryRates));}catch(e){} }
      if(r._flex_salary&&typeof r._flex_salary==='object'){ _flexSalary=r._flex_salary; ['hai','hieu'].forEach(sh=>{if(!_flexSalary[sh])_flexSalary[sh]=[];}); try{localStorage.setItem('wt_flex_salary',JSON.stringify(_flexSalary));}catch(e){} }
      if(r._loai_config&&typeof r._loai_config==='object'){ Object.assign(LOAI_CONFIG,r._loai_config); try{localStorage.setItem('wt_loai_config',JSON.stringify(LOAI_CONFIG));}catch(e){} syncLoaiBaiDropdowns(); }

      if(r.wtApiKey !== undefined && !_serperShared){ wtApiKey = r.wtApiKey; localStorage.setItem('wt_valueserp_api_key', wtApiKey); wstSharedSerperSync(); }
      if(r.wtSerperCredits !== undefined && !_serperShared){ wtSerperCredits = r.wtSerperCredits; localStorage.setItem('wt_serper_credits_left', wtSerperCredits); }
      if(r.wtCloudflyToken !== undefined){ wtCloudflyToken = r.wtCloudflyToken; localStorage.setItem('wt_cloudfly_token', wtCloudflyToken); }
      if(Array.isArray(r.billings)) { billings = r.billings; }
      else if(r.billings === null) { billings = []; }
      
      if(Array.isArray(r.staffProfiles)){ staffProfiles=r.staffProfiles; }
      else if(r.staffProfiles===null) staffProfiles=[];

      initDefaultBillingsIfNeeded();

      if(r.teleTokenRank !== undefined) localStorage.setItem('tele_token_rank', r.teleTokenRank);
      if(r.teleChatIdRank !== undefined) localStorage.setItem('tele_chat_id_rank', r.teleChatIdRank);

      links         = arr(r.links, links);
      linkCategories= r.linkCategories != null ? r.linkCategories : linkCategories;
      if(Array.isArray(r.websites) && r.websites.length){ websites=r.websites; wsNextId=Math.max(2,...websites.map(w=>w.id+1)); deduplicateWebsiteIds(); if(window.dhUsageReport) window.dhUsageReport(websites); }
      // KHÔNG gán websites=[] khi server trả về null — giữ nguyên local để tránh xóa data
      // else if(r.websites===null) websites=[];
      // Chỉ set rỗng nếu local cũng đang rỗng (chưa có dữ liệu lần nào)
      else if(r.websites===null && websites.length <= 1) websites=[];
      wsGroups      = Array.isArray(r.wsGroups)      ? r.wsGroups      : wsGroups;
      if(Array.isArray(r.siteTracking) && r.siteTracking.length > 0){ 
        siteTracking=r.siteTracking; 
        localStorage.setItem('wt_site_tracking',JSON.stringify(siteTracking)); 
        if(document.querySelector('.page.active')?.id==='page-wstrack') renderWsTrack(); 
      } else if(Array.isArray(r.siteTracking) && siteTracking.length === 0) { 
        // Nếu cả 2 đều rỗng thì thôi, nhưng nếu local có mà server rỗng (do lỗi) thì giữ lại local
        siteTracking = r.siteTracking;
      }
      if(Array.isArray(r.recurDoneToday)){ const _td=r.recurDoneToday.filter(d=>d.date===todayVN()); const _cur=localStorage.getItem('wt_recur_done_today'); if(JSON.stringify(_td)!==_cur){ setRecurDoneToday(_td); if(document.querySelector('.page.active')?.id==='page-recurring') renderRecurringTasks(); } }
      if(r.khoId && Array.isArray(r.khoId)){ khoIdList=r.khoId; localStorage.setItem('wt_kho_id',JSON.stringify(khoIdList)); if(document.querySelector('.page.active')?.id==='page-index') renderKhoId(); }
      
      if(Array.isArray(r.assignees) && r.assignees.length) assignees=r.assignees;
      if(Array.isArray(r.prompts)){      prompts=r.prompts;           promptNextId=Math.max(1,...prompts.map(p=>p.id||0))+1; }
      if(r.passwords && typeof r.passwords==='object') localStorage.setItem('wt_passwords', JSON.stringify(r.passwords));
      if(r.settings && typeof r.settings==='object'){
       _settings = r.settings;
       delete _settings.loginBg;
if(!_settings.avatars) _settings.avatars = {}; // local fills gaps, fb overrides
        applyAllAvatars();
        if (typeof wstRefreshTeamUI === 'function') wstRefreshTeamUI();
        localStorage.setItem('wt_settings', JSON.stringify(_settings));
      }

      // Mirror everything to localStorage
      localStorage.setItem('wt_tasks',           JSON.stringify(tasks));
      if(r.recurringTasksV2 && Array.isArray(r.recurringTasksV2)){ recurringTasks=r.recurringTasksV2; recurNextId=Math.max(1,...recurringTasks.map(x=>x.id||0))+1; localStorage.setItem('wt_recurring',JSON.stringify(recurringTasks)); if(document.querySelector('.page.active')?.id==='page-recurring') renderRecurringTasks(); } else { recurringTasks = []; recurNextId=1; localStorage.removeItem('wt_recurring'); if(document.querySelector('.page.active')?.id==='page-recurring') renderRecurringTasks(); }
      localStorage.setItem('wt_recurring',       JSON.stringify(recurringTasks));
      localStorage.setItem('wt_kho_id',          JSON.stringify(khoIdList));
      localStorage.setItem('wt_deleted_tasks',   JSON.stringify(deletedTasks));
      localStorage.setItem('wt_links',           JSON.stringify(links));
      localStorage.setItem('wt_link_categories', JSON.stringify(linkCategories));
      localStorage.setItem('wt_websites',        JSON.stringify(websites));
      localStorage.setItem('wt_ws_groups',       JSON.stringify(wsGroups));
      localStorage.setItem('wt_index_tasks',     JSON.stringify(indexTasks));
      localStorage.setItem('wt_assignees',       JSON.stringify(assignees));
      localStorage.setItem('wt_prompts',         JSON.stringify(prompts));
      localStorage.setItem('wt_recurring',       JSON.stringify(recurringTasks));
      localStorage.setItem('wt_kho_id',          JSON.stringify(khoIdList));
      localStorage.setItem('wt_billings',        JSON.stringify(billings));
      localStorage.setItem('wt_cloudfly_token',  wtCloudflyToken);
      if(document.querySelector('.page.active')?.id==='page-billing') renderBilling();
      if(r._ts) localStorage.setItem('wt_ts',    String(r._ts));

      if (isAdminLoggedIn()) {
        renderDashboard();
        renderTasksOverview(); renderRecurringTasks();
        // Fix: also re-render sub-board if currently open
        if(currentProjectId){
          const openTask = getCurrentProject();
          if(openTask){
            // Normalize cards array (Firebase may return object instead of array)
            normalizeTaskCards(openTask);
            renderSubBoard(openTask);
          }
        }
        // Normalize all tasks' cards arrays defensively
        tasks.forEach(normalizeTaskCards);
        const active=document.querySelector('.page.active')?.id?.replace('page-','');
        if(active==='links'){renderLinks();renderWebsites();}
        if(active==='index') renderIndexTasks();
        updateNavBadges();
      } else {
        tasks.forEach(normalizeTaskCards);
      }

      // Auto-clean trash only AFTER Firebase data is fully loaded
      if(!window._trashCleaned){ window._trashCleaned=true; autoCleanTrash(); autoBackupDaily(); migrateIndexTasksToKho(); }

      // ✅ Đánh dấu Firebase đã load xong — mở khóa cho saveAppData ghi lên server
      window._fbDataLoaded = true;

      const ind=document.getElementById('syncIndicator');
      if(ind){ind.textContent='🔄 Nhận dữ liệu mới';ind.style.opacity='1';ind.style.color='#fff';setTimeout(()=>ind.style.opacity='0',3000);}
    }catch(e){console.warn('Firebase receive error',e);}
  });
}

function loadAppData(){
  try{
    const hai = localStorage.getItem('wt_data_hai');
    const hieu = localStorage.getItem('wt_data_hieu');
    const t = localStorage.getItem('wt_tasks');
    const l = localStorage.getItem('wt_links');
    const lc = localStorage.getItem('wt_link_categories');
    if(hai) data.hai = JSON.parse(hai);
    if(hieu) data.hieu = JSON.parse(hieu);
    if(t){
      tasks = JSON.parse(t);
      deduplicateTasks();
      tasks.forEach(normalizeTaskCards);
      if(tasks.length) taskNextId = Math.max(taskNextId, ...tasks.map(x=>x.id||0)) + 1;
      // update cardNextId from all existing cards
      tasks.forEach(task=>{ (task.cards||[]).forEach(c=>{ const n=parseInt((c.id||'').replace(/\D/g,''))||0; if(n>=cardNextId) cardNextId=n+1; }); });
      try{
        const savedOrder = JSON.parse(localStorage.getItem('wt_task_order')||'[]');
        if(savedOrder.length){
          const taskMap = {}; tasks.forEach(task=>{ taskMap[task.id]=task; });
          const orderedIds = new Set(savedOrder);
          const ordered = savedOrder.map(id=>taskMap[id]).filter(Boolean);
          const rest = tasks.filter(task=>!orderedIds.has(task.id));
          tasks = [...ordered, ...rest];
        }
      } catch(e){}
    }
    const dt=localStorage.getItem('wt_deleted_tasks'); if(dt) deletedTasks=JSON.parse(dt);
    if(l) links = JSON.parse(l);
    if(lc) linkCategories = JSON.parse(lc);
    const ws = localStorage.getItem('wt_websites');
    if(ws){ websites=JSON.parse(ws); wsNextId=Math.max(1,...websites.map(w=>w.id+1)); }
    const _rec=localStorage.getItem('wt_recurring'); if(_rec){ recurringTasks=JSON.parse(_rec); recurNextId=Math.max(1,...recurringTasks.map(r=>r.id||0))+1; }
    const wsg=localStorage.getItem('wt_ws_groups'); if(wsg) wsGroups=JSON.parse(wsg);
    const it=localStorage.getItem('wt_index_tasks'); if(it){ indexTasks=JSON.parse(it); itNextId=Math.max(1,...indexTasks.map(t=>t._id||0))+1; }
        const ga=localStorage.getItem('wt_assignees'); if(ga) assignees=JSON.parse(ga);
    const pr=localStorage.getItem('wt_prompts'); if(pr){ prompts=JSON.parse(pr); promptNextId=Math.max(1,...prompts.map(p=>p.id||0))+1; }
    const strk=localStorage.getItem('wt_site_tracking'); if(strk){ try{ siteTracking=JSON.parse(strk); }catch(e){} }
    const staff=localStorage.getItem('wt_staffProfiles'); if(staff){ try{ staffProfiles=JSON.parse(staff); }catch(e){} }
    const st=localStorage.getItem('wt_settings');
    if(st){
      try{
        _settings=JSON.parse(st);
        delete _settings.loginBg;
       if(!_settings.avatars) _settings.avatars={};
        applyAllAvatars();
        try { wstRefreshTeamUI(); } catch(e){}
      }catch(e){}
    }
    const b = localStorage.getItem('wt_billings'); if(b) billings = JSON.parse(b);
    const tok = localStorage.getItem('wt_cloudfly_token'); if(tok) wtCloudflyToken = tok;
    initDefaultBillingsIfNeeded();
  }catch(e){ console.warn('localStorage load failed', e); }
}


// ===== CÔNG VIỆC KHÁC — PROJECT BOARDS =====
const DEFAULT_COLS = [
  {id:'todo',    label:'Cần làm',    color:'#6c757d'},
  {id:'doing',   label:'Đang làm',   color:'#2980b9'},
  {id:'done',    label:'Hoàn thành', color:'#27ae60'},
  {id:'pending', label:'Pending',    color:'#e67e22'},
];
const TASK_TYPE_COLORS = {'Nội dung':'badge-blue','SEO':'badge-green','Thiết kế':'badge-red','Kỹ thuật':'badge-gray','Marketing':'badge-red','Khác':'badge-gray'};

let tasks = [
  {id:1,name:'Viết 20 bài tk888.fit',person:'Hiếu',type:'Nội dung',desc:'Tinh gọn nhanh, tập trung từ khóa chính',from:'2026-03-18',deadline:'2026-03-25',cols:null,cards:[
    {id:'c1',colId:'todo',name:'Tìm keyword chính',desc:''},
    {id:'c2',colId:'doing',name:'Viết 10 bài đầu',desc:''},
  ]},
  {id:2,name:'Check backlink tháng 3',person:'Hải',type:'SEO',desc:'',from:'2026-03-18',deadline:'2026-03-30',cols:null,cards:[
    {id:'c3',colId:'todo',name:'Export backlink report',desc:''},
  ]},
];
let taskNextId = 10;
let deletedTasks = []; // trash bin
let cardNextId = 100;
let currentProjectId = null;
let isCurrentProjectRecurring = false;
function getCurrentProject() {
  if (!currentProjectId) return null;
  if (isCurrentProjectRecurring) return recurringTasks.find(x=>x.id===currentProjectId);
  return tasks.find(x=>x.id===currentProjectId);
}
function saveCurrentProject() {
  if (isCurrentProjectRecurring) { saveRecurring(); }
  else { saveAppData(); renderTasksOverview(); renderRecurringTasks(); }
}

let dragCardId = null;
let pendingDragCard = null;
let editingCardId = null;
let editingProjectId = null;

function patchLegacyTaskColumns(task) {
  if (task && task.cols && Array.isArray(task.cols)) {
    const hasDoing = task.cols.some(col => col.id === 'doing');
    if (!hasDoing) {
      console.log(`[V35 Guard] Phát hiện task lỗi thiếu cột doing: ${task.name}. Tiến hành cứu hộ.`);
      const updatedCols = [
        task.cols[0],
        { id: 'doing', label: 'Đang làm', color: '#2980b9' },
        ...task.cols.slice(1)
      ];
      task.cols = updatedCols;
    }
  }
}

function normalizeTaskCards(task){
  if(!task) return;
  // Firebase may return cols as object instead of array
  if(task.cols && !Array.isArray(task.cols) && typeof task.cols === 'object'){
    const colEntries = Object.entries(task.cols);
    // Sort by numeric key to preserve order
    colEntries.sort((a,b)=>parseInt(a[0])-parseInt(b[0]));
    task.cols = colEntries.map(e=>e[1]);
  }
  
  patchLegacyTaskColumns(task);

  // Firebase may return cards as object {0:{...},1:{...}} instead of array
  if(task.cards && !Array.isArray(task.cards) && typeof task.cards === 'object'){
    const cardEntries = Object.entries(task.cards);
    cardEntries.sort((a,b)=>parseInt(a[0])-parseInt(b[0]));
    task.cards = cardEntries.map(e=>e[1]);
  }
  if(!task.cards) task.cards = [];
  // Normalize each card's colId against the task's columns
  const cols = getProjectCols(task);
  const validColIds = new Set(cols.map(c=>c.id));
  // Add legacy colId aliases
  validColIds.add('todo'); validColIds.add('doing'); validColIds.add('pending'); validColIds.add('done');
  const firstColId = cols[0].id;
  task.cards.forEach(card=>{
    if(!card.colId || !validColIds.has(card.colId)){
      // Unknown colId — put back in first col
      console.warn(`Card ${card.id} has invalid colId "${card.colId}", resetting to "${firstColId}"`);
      card.colId = firstColId;
    }
  });
}

function getProjectCols(task){
  return task.cols || DEFAULT_COLS;
}

function calcProjectProgress(task){
  if(!task.cards||!task.cards.length) return 0;
  const done = task.cards.filter(c=>c.colId==='done').length;
  return Math.round(done/task.cards.length*100);
}

function daysLeft(deadline){
  if(!deadline) return '';
  // Compare as local date strings to avoid UTC offset issues
  const today = new Date(); today.setHours(0,0,0,0);
  const dl = new Date(deadline+'T00:00:00'); // force local midnight
  const diff = Math.round((dl-today)/(1000*60*60*24));
  if(diff<0) return `<span style="color:var(--red);font-size:11px;font-weight:600">Trễ ${Math.abs(diff)}n</span>`;
  if(diff===0) return `<span style="color:var(--red);font-size:11px;font-weight:600">Hôm nay!</span>`;
  if(diff<=3) return `<span style="color:#e67e22;font-size:11px">Còn ${diff}n</span>`;
  return `<span style="font-size:11px;color:var(--text-muted)">Còn ${diff}n</span>`;
}

function daysSince(from){
  if(!from) return 0;
  return Math.floor((new Date()-new Date(from))/(1000*60*60*24));
}

// ---- OVERVIEW as LIST ----
function taskMove(id, dir){
  const idx = tasks.findIndex(t=>t.id===id);
  if(idx<0) return;
  let ni;
  if(dir==='up') ni=Math.max(0,idx-1);
  else if(dir==='down') ni=Math.min(tasks.length-1,idx+1);
  else if(dir==='top') ni=0;
  else if(dir==='bottom') ni=tasks.length-1;
  else return;
  if(ni===idx) return;
  const [m]=tasks.splice(idx,1);
  tasks.splice(ni,0,m);
  _saveTaskOrder();
  renderTasksOverview(); renderRecurringTasks();
}

// Save order+tasks to localStorage AND Firebase
let _taskSyncTimer = null;
function _saveTaskOrder(){
  try{
    localStorage.setItem('wt_task_order', JSON.stringify(tasks.map(t=>t.id)));
    localStorage.setItem('wt_tasks', JSON.stringify(tasks));
  }catch(e){}
  // Debounce Firebase push to avoid echo-loop duplicate
  clearTimeout(_taskSyncTimer);
  _taskSyncTimer = setTimeout(()=>{ saveAppData(); }, 1500);
}


function initTaskGridDrag(){ /* no-op, drag replaced by buttons */ }


const _taskRowMap = {};


function deduplicateWebsiteIds(){
  const seen = new Set();
  let count = 0;
  websites.forEach(w=>{
    if(seen.has(w.id)){
      w.id = wsNextId++;
      count++;
    }
    seen.add(w.id);
  });
  if(count > 0){
    saveAppData();
    console.log('Fixed', count, 'dup website IDs');
  }
}

function deduplicateLinkIds(){
  const seen = new Set();
  let count = 0;
  links.forEach(l=>{
    if(seen.has(l.id)){
      l.id = linkNextId++;
      count++;
    }
    seen.add(l.id);
  });
  if(count > 0){
    saveAppData();
    console.log('Fixed', count, 'dup link IDs');
  }
}

function deduplicateTasks(){
  const seen = new Set();
  let maxId = tasks.reduce((m,t)=>Math.max(m,t.id||0),0);
  tasks = tasks.map(t=>{
    if(seen.has(t.id)){ t = {...t, id: ++maxId}; }
    seen.add(t.id);
    return t;
  });
}

function openTask(id){
  const numId = parseInt(id);
  const t = tasks.find(x=>x.id===numId);
  if(!t) return;
  openProjectBoard(t.id);
}

function createTaskCardHTML(t, mode) {
  const isRecur = mode === 'recurring';
  const pct = calcProjectProgress(t);
  const pcolor = pct>=100?'#27ae60':pct>=50?'#2980b9':'#e67e22';
  const age = daysSince(t.from || todayVN());
  const ageLabel = age===0?'Hôm nay':age===1?'Hôm qua':`${age} ngày trước`;
  const cols = getProjectCols(t);
  const lastCol = cols[cols.length-1];
  const doneCards = (t.cards||[]).filter(c=>c.colId===lastCol.id||c.colId==='done').length;
  const totalCards = (t.cards||[]).length;
  const isDone = pct>=100 || calcTaskAutoStatus(t)==='Hoàn thành';
  const isPendingTask = !!t.pendingReason;
  const priClass = t.priority==='Cao'?'priority-cao':t.priority==='Thấp'?'priority-thap':'priority-binh';
  const priBadge = t.priority==='Cao'
    ? '<span style="font-size:10px;padding:1px 7px;border-radius:10px;background:#fdf2f2;color:#e74c3c;border:1px solid #f5c6c6;font-weight:600">🔴 Cao</span>'
    : t.priority==='Thấp'
    ? '<span style="font-size:10px;padding:1px 7px;border-radius:10px;background:#f0faf4;color:#27ae60;border:1px solid #a8deba;font-weight:600">🟢 Thấp</span>'
    : '<span style="font-size:10px;padding:1px 7px;border-radius:10px;background:#fff4e5;color:#e67e22;border:1px solid #fce0b0;font-weight:600">🟠 Bình thường</span>';
  
  let recurBadge = '';
  if (isRecur) {
    const cycleNames = {daily:'Hàng ngày', weekly:'Hàng tuần', monthly:'Hàng tháng', custom:`Mỗi ${t.days} ngày`};
    recurBadge = `<span style="font-size:10px;padding:1px 6px;border-radius:10px;background:#eef0f4;color:#555;border:1px solid #ddd">🔁 ${cycleNames[t.type]||t.type}</span>`;
  }
  const typeValue = t.type_task || t.type;
  
  return `<div class="task-row ${isDone?'task-row-done':''} ${priClass}${isPendingTask?' task-row-pending':''}" style="display:flex;align-items:center;gap:0;${isPendingTask?'border-left:3px solid #e67e22 !important;':''}" data-tid="${t.id}" onclick="event.stopPropagation()">
    <div style="padding:0 6px;flex-shrink:0" onclick="event.stopPropagation()">
      <input type="checkbox" class="task-chk" data-tid="${t.id}" onchange="${isRecur ? `onRecurTaskCheck(${t.id},this)` : `onTaskCheck(${t.id},this)`}" style="width:16px;height:16px;cursor:pointer;accent-color:var(--red)" ${isDone ? 'checked' : ''}>
    </div>
    <div style="flex:1;min-width:0;cursor:pointer" onclick="event.stopPropagation();${isRecur ? `openRecurringTask(${t.id})` : `openTask(${t.id})`}">
      <div class="task-row-main">
        <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
          <span class="badge ${TASK_TYPE_COLORS[typeValue]||'badge-gray'}" style="font-size:10px">${typeValue}</span>
          ${priBadge}
          ${recurBadge}
          ${getTaskStatusBadge(t)}
          ${t.person?`<span class="tag-person" style="font-size:10px">${getTaskOwnerLabel(t.person)}</span>`:''}
          ${teamBadgeHtml(t.team)}
          <span style="font-weight:600;font-size:13px${isDone?';text-decoration:line-through;color:var(--text-muted)':''}">${wstColorizeDomainText(t.name)}</span>
        </div>
        ${isPendingTask?`<div style="font-size:11px;color:#e67e22;margin-top:3px">⏸ Pending: ${(t.pendingReason||'').slice(0,80)}</div>`:''}
        ${t.desc?`<div style="font-size:11px;color:var(--text-muted);margin-top:2px;line-height:1.4">${wstColorizeDomainText(t.desc.slice(0,100))}${t.desc.length>100?'…':''}</div>`:''}
      </div>
      <div class="task-row-meta">
        <span style="font-size:11px;color:var(--text-muted)" title="Nhận ${t.from?fmtDate(t.from):'?'}">📅 ${ageLabel}</span>
        ${!isRecur ? (t.deadline ? `<span style="font-size:11px">${daysLeft(t.deadline)||`<span style='color:var(--text-muted);font-size:11px'>DL: ${fmtDate(t.deadline)}</span>`}</span>` : '<span style="font-size:11px;color:var(--gray-border)">Không có deadline</span>') : `<span style="font-size:11px;color:var(--blue)">Làm mới: ${t.nextDate?fmtDate(t.nextDate):'-'}</span>`}
        ${totalCards?`<span style="font-size:11px;color:var(--text-muted)">${doneCards}/${totalCards} thẻ</span>`:''}
        <div style="display:flex;align-items:center;gap:5px;min-width:80px">
          <div style="flex:1;height:5px;background:var(--gray-border);border-radius:3px;overflow:hidden"><div style="width:${pct}%;height:100%;background:${pcolor};border-radius:3px"></div></div>
          <span style="font-size:11px;color:var(--text-muted);min-width:28px">${pct}%</span>
        </div>
      </div>
    </div>
    ${isRecur && isDone ? `<button onclick="event.stopPropagation();renewRecurringTask(${t.id})" title="Làm mới chu kỳ" style="cursor:pointer;font-size:11px;flex-shrink:0;background:#27ae60;color:#fff;border:none;border-radius:4px;padding:4px 8px;margin-right:4px">Làm mới</button>` : ''}
    <button onclick="event.stopPropagation();${isRecur ? `openRecurPendingModal(${t.id})` : `openTaskPendingModal(${t.id})`}" title="${isPendingTask?'Sửa / xoá pending':'Pending task này'}" class="${isPendingTask?'btn-pending-active':''}" style="cursor:pointer;font-size:11px;flex-shrink:0">⏸</button>
    ${(currentMember==='admin'||currentMember==='hieu')?``:''}
    <button onclick="event.stopPropagation();${isRecur ? `confirmDeleteRecurring(${t.id})` : `confirmDeleteTask(${t.id})`}" title="Xoá task" style="cursor:pointer;font-size:15px;flex-shrink:0">🗑</button>
  </div>`;
}

function renderTasksOverview(){
  updateTrashBadge();
  renderPendingSummary();
  const fp=(document.getElementById('tkFilterPerson')||{}).value||'';
  // Member filter: Hải/Hiếu only see their tasks
  const memberFilter = currentMember==='admin'?'':currentMember==='hai'?'Hải':currentMember==='hieu'?'Hiếu':'';
  // Populate type filter options
  const typeSelTk = document.getElementById('tkFilterType');
  if(typeSelTk){
    const types = [...new Set(tasks.map(t=>t.type).filter(Boolean))].sort();
    const curType = typeSelTk.value;
    typeSelTk.innerHTML = '<option value="">🏷️ Tất cả loại</option>' + types.map(t=>`<option value="${t}" ${t===curType?'selected':''}>${t}</option>`).join('');
  }
  const fType=(document.getElementById('tkFilterType')||{}).value||'';
  const fDate=(document.getElementById('tkFilterDate')||{}).value||'';
  const fPri=(document.getElementById('tkFilterPriority')||{}).value||'';
  const fStatus=(document.getElementById('tkFilterStatus')||{}).value||'';
  const today2=todayVN();
  let list = tasks.filter(t=>{
    if(memberFilter && t.person!==memberFilter) return false;
    if(fp && t.person!==fp) return false;
    if(currentMember==='hai' && t.team==='Team 02') return false;
    if(fType && (t.type||'')!==fType) return false;
    // Date filter
    if(fDate){
      if(fDate==='today' && t.deadline!==today2) return false;
      if(fDate==='week'){ if(!t.deadline||t.deadline<today2||t.deadline>addDays(today2,7)) return false; }
      if(fDate==='overdue'){ if(!t.deadline||t.deadline>=today2) return false; }
      if(fDate==='no_deadline' && t.deadline) return false;
    }
    // Priority filter
    if(fPri && (t.priority||'Bình thường')!==fPri) return false;
    // Status filter
    if(fStatus){
      const isDone2 = calcProjectProgress(t)>=100||calcTaskAutoStatus(t)==='Hoàn thành';
      const isPending2 = !!t.pendingReason;
      const isOverdue2 = !isDone2&&t.deadline&&t.deadline<today2;
      if(fStatus==='done' && !isDone2) return false;
      if(fStatus==='active' && (isDone2||isPending2)) return false;
      if(fStatus==='pending' && !isPending2) return false;
      if(fStatus==='overdue' && !isOverdue2) return false;
    }
    return true;
  });
  const grid = document.getElementById('projectGrid');
  const empty = document.getElementById('emptyProjects');
  if(!list.length){grid.innerHTML='';empty.style.display='block';return;}
  empty.style.display='none';

  // Group by: has deadline vs no deadline
  const withDeadline = list.filter(t=>t.deadline);
  const noDeadline   = list.filter(t=>!t.deadline);

  const sortVal=(document.getElementById('tkFilterSort')||{}).value||'time-desc';
  const getPri = (p) => p==='Cao'?3 : p==='Bình thường'?2 : p==='Thấp'?1 : 0;
  const sortFn = (a, b) => {
    if (sortVal === 'time-desc') return (b.id||0) - (a.id||0);
    if (sortVal === 'time-asc') return (a.id||0) - (b.id||0);
    if (sortVal === 'prio-desc') return getPri(b.priority) - getPri(a.priority) || ((b.id||0) - (a.id||0));
    if (sortVal === 'prio-asc') return getPri(a.priority) - getPri(b.priority) || ((a.id||0) - (b.id||0));
    return 0;
  };

  const renderRow = (t) => createTaskCardHTML(t, 'other');

  // Separate done vs active
  const isTaskDone = t => calcProjectProgress(t)>=100 || calcTaskAutoStatus(t)==='Hoàn thành';
  const activeList = list.filter(t=>!isTaskDone(t));
  const doneList   = list.filter(t=>isTaskDone(t));

  const withDeadlineActive = activeList.filter(t=>t.deadline);
  const noDeadlineActive   = activeList.filter(t=>!t.deadline);

  let html = '';
  if(withDeadlineActive.length){
    const sorted = [...withDeadlineActive].sort(sortFn);
    html += `<div class="task-group-label">&#128198; Có deadline <span style="font-size:11px;font-weight:400;color:var(--text-muted)">(${sorted.length})</span></div>`;
    html += sorted.map(renderRow).join('');
  }
  if(noDeadlineActive.length){
    const sorted = [...noDeadlineActive].sort(sortFn);
    html += `<div class="task-group-label" style="margin-top:${withDeadlineActive.length?16:0}px">&#8734; Không có deadline <span style="font-size:11px;font-weight:400;color:var(--text-muted)">(${noDeadlineActive.length})</span></div>`;
    html += sorted.map(renderRow).join('');
  }

  // Done section — collapsible
  if(doneList.length){
    const doneOpen = (localStorage.getItem('tk_done_open')||'0')==='1';
    html += `<div onclick="toggleTaskDoneSection()" style="display:flex;align-items:center;gap:8px;padding:10px 12px;cursor:pointer;background:#f0faf4;border-top:2px solid #a8deba;border-radius:6px;margin-top:16px;user-select:none">
      <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:#27ae60">✅ Đã hoàn thành (${doneList.length})</span>
      <span id="tkDoneChevron" style="font-size:11px;color:#27ae60;margin-left:auto;transition:transform .2s;display:inline-block;transform:${doneOpen?'rotate(180deg)':'rotate(0deg)'}">▼</span>
    </div>`;
    if(doneOpen){
      const sorted = [...doneList].sort(sortFn);
      html += `<div id="tkDoneList">${sorted.map(renderRow).join('')}</div>`;
    } else {
      html += `<div id="tkDoneList" style="display:none"></div>`;
    }
  }

  grid.innerHTML = html;
  initTaskGridDrag();
  updateNavBadges();
}

function toggleTaskDoneSection(){
  const cur = (localStorage.getItem('tk_done_open')||'0')==='1';
  localStorage.setItem('tk_done_open', cur?'0':'1');
  renderTasksOverview(); renderRecurringTasks();
}

function openProjectBoard(id, isRecur=false){
  currentProjectId = id;
  isCurrentProjectRecurring = isRecur;
  try{ sessionStorage.setItem('wt_activeProject', String(id)); } catch(e){}
  const t = getCurrentProject();
  if(!t) return;
  document.getElementById('tasksOverview').style.display='none';
  const recOv = document.getElementById('recurringOverview');
  if(recOv) recOv.style.display='none';
  
  document.getElementById('taskSubBoard').style.display='block';
  document.querySelector('main').classList.add('board-mode');
  document.getElementById('subBoardTitle').textContent = (isRecur?'🔁 ':'') + t.name;
  const pEl = document.getElementById('subBoardPerson');
  pEl.innerHTML = t.person?`<span class="tag-person ${t.person==='Hải'?'tag-hai':t.person==='Hiếu'?'tag-hieu':''}" style="font-size:12px">${t.person}</span>`:'';
  renderSubBoard(t);
}

function backToOverview(){
  const wasRecur = isCurrentProjectRecurring;
  currentProjectId=null;
  isCurrentProjectRecurring=false;
  _selectedCardIds.clear();
  try{ sessionStorage.removeItem('wt_activeProject'); } catch(e){}
  document.getElementById('taskSubBoard').style.display='none';
  
  if (wasRecur) {
    const recOv = document.getElementById('recurringOverview');
    if(recOv) recOv.style.display='block';
    renderRecurringTasks();
  } else {
    document.getElementById('tasksOverview').style.display='block';
    renderTasksOverview(); renderRecurringTasks();
  }
  document.querySelector('main').classList.remove('board-mode');
}

function openTask(id){ openProjectBoard(id, false); }
function openRecurringTask(id){ openProjectBoard(id, true); }

// ---- SUB KANBAN BOARD ----
function renderSubBoard(task){
  const board = document.getElementById('subKanbanBoard');
  const cols = getProjectCols(task);
  board.innerHTML='';
  cols.forEach(col=>{
    const cards = (task.cards||[]).filter(c=>{
      if(col.id==='col_new'){
        return c.colId==='col_new' || c.colId==='todo' || !c.colId;
      }
      return c.colId===col.id;
    });
    const colEl = document.createElement('div');
    colEl.style.cssText=`flex:0 0 220px;background:var(--gray-light);border-radius:10px;padding:10px;border-top:3px solid ${col.color};min-height:200px;max-height:calc(100vh - 180px);display:flex;flex-direction:column;overflow:hidden`;
    colEl.dataset.colId = col.id;

    const isPending = col.id==='pending' || col.id==='col_pending';
    colEl.innerHTML=`
      <div class="kb-col-header">
        <span class="kb-col-title" style="color:${col.color}">${col.label}</span>
        <span class="kb-col-count">${cards.length}</span>
      </div>
      <div class="kb-cards" id="subcards-${col.id}" style="overflow-y:auto;flex:1"></div>
      <button class="kb-add-btn" onclick="openAddCardModal('${col.id}')">&#43; Thêm thẻ</button>`;

    colEl.addEventListener('dragover',e=>{e.preventDefault();colEl.style.background='#fde8e8';});
    colEl.addEventListener('dragleave',()=>colEl.style.background='var(--gray-light)');
    colEl.addEventListener('drop',e=>{
      e.preventDefault();colEl.style.background='var(--gray-light)';
      if(!dragCardId) return;
      if(isPending){
        pendingDragCard={cardId:dragCardId,colId:col.id,taskId:task.id};
        const card = (task.cards||[]).find(c=>c.id===dragCardId);
        document.getElementById('pendingReason').value=card?.pendingReason||'';
        document.getElementById('pendingModal').classList.add('open');
      } else {
        const card=(task.cards||[]).find(c=>c.id===dragCardId);
        if(card){card.colId=col.id;delete card.pendingReason;}
        saveAppData();
        renderSubBoard(task);
        renderTasksOverview(); renderRecurringTasks();
        toast('Đã chuyển thẻ');
      }
      dragCardId=null;
    });
    board.appendChild(colEl);

    const cardsEl=document.getElementById('subcards-'+col.id);
    cards.forEach(card=>{
      const isLastCol = col.id===cols[cols.length-1].id || col.id==='done';
      const nextCol = !isLastCol ? cols[cols.findIndex(c=>c.id===col.id)+1] : null;
      // Wrapper row: [select] [card] [done tick]
      const rowEl = document.createElement('div');
      rowEl.style.cssText='display:flex;align-items:center;gap:5px;margin-bottom:8px';

      // Left: select checkbox
      const selWrap = document.createElement('div');
      selWrap.style.cssText='flex-shrink:0;width:18px;display:flex;align-items:center;justify-content:center';
      selWrap.innerHTML=`<input type="checkbox" class="card-chk" data-cardid="${card.id}" data-taskid="${task.id}"
        style="cursor:pointer;accent-color:var(--red);width:14px;height:14px"
        onchange="onCardCheck(event)">`;

      // Center: card body
      const cardEl=document.createElement('div');
      cardEl.className='kb-card';
      cardEl.style.cssText='margin-bottom:0;flex:1;min-width:0;position:relative';
      cardEl.draggable=true;
      cardEl.innerHTML=`
        <div style="display:flex;align-items:center;gap:6px">
          <div style="flex:1;min-width:0;overflow:hidden">
            <div style="font-size:13px;font-weight:500;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${isLastCol?'text-decoration:line-through;color:var(--text-muted)':''}">
              ${task.dang==='url' ? wsInlineIcon(card.name) : ''}<span class="kb-card-name" style="cursor:pointer" onclick="event.stopPropagation();openAddCardModal('${col.id}','${card.id}')" title="${(card.name||'').replace(/"/g,'&quot;')}">${wstColorizeDomainText(card.name)}</span>
            </div>
            ${card.desc?`<div style="font-size:11px;color:var(--text-muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer" onclick="event.stopPropagation();openAddCardModal('${col.id}','${card.id}')">${wstColorizeDomainText(card.desc)}</div>`:''}
            ${card.pendingReason?`<div class="kb-card-pending">\u2759\u2759 ${card.pendingReason}</div>`:''}
          </div>
          ${task.dang==='url'?`
            <button class="kb-ws-menu-btn" onclick="event.stopPropagation();toggleWsExpand('${card.id}',this)" title="Xem thêm">▼</button>
          `:''}
        </div>
        ${task.dang==='url'?`<div class="kb-ws-expand" id="wsexp-${card.id}">${wsCardExpandItems(card.name)}</div>`:''}
        <!-- Tooltip data only, rendered globally -->
        <span class="kb-card-tooltip-data" data-name="${(card.name||'').replace(/"/g,'&quot;').replace(/`/g,'&#96;')}" data-desc="${(card.desc||'').replace(/"/g,'&quot;').replace(/`/g,'&#96;')}" style="display:none"></span>`;

      // Right: done/next tick
      const tickWrap = document.createElement('label');
      tickWrap.title = nextCol ? '→ '+nextCol.label : 'Hoàn thành';
      tickWrap.style.cssText='flex-shrink:0;width:32px;display:flex;flex-direction:column;align-items:center;gap:1px;cursor:pointer;opacity:.5;transition:opacity .15s';
      tickWrap.onmouseover=()=>tickWrap.style.opacity='1';
      tickWrap.onmouseout=()=>tickWrap.style.opacity='.5';
      tickWrap.innerHTML=`
        <input type="checkbox" ${isLastCol?'checked':''} style="cursor:pointer;accent-color:var(--red);width:14px;height:14px"
          onchange="moveCardByCheck(event,${task.id},'${card.id}','${col.id}')" onclick="event.stopPropagation()">
        <span style="font-size:8px;color:var(--text-muted);line-height:1.1;text-align:center">${nextCol?nextCol.label.slice(0,5):'Done'}</span>`;

      rowEl.appendChild(selWrap);
      rowEl.appendChild(cardEl);
      rowEl.appendChild(tickWrap);

      cardEl.addEventListener('dragstart',e=>{e.stopPropagation();dragCardId=card.id;setTimeout(()=>cardEl.classList.add('dragging'),0);});
      cardEl.addEventListener('dragend',()=>cardEl.classList.remove('dragging'));
      cardEl.addEventListener('mouseenter',e=>{
        const data=cardEl.querySelector('.kb-card-tooltip-data');
        if(!data) return;
        const name=data.dataset.name, desc=data.dataset.desc;
        if(!name && !desc) return;
        showKbTooltip(e, name, desc);
      });
      cardEl.addEventListener('mousemove',e=>moveKbTooltip(e));
      cardEl.addEventListener('mouseleave',()=>hideKbTooltip());
      cardsEl.appendChild(rowEl);
    });
  });
}

function calcTaskAutoStatus(task){
  const cols = getProjectCols(task);
  const cards = task.cards || [];
  if(!cards.length) return task.status || 'Chưa làm';
  const firstColId = cols[0].id;
  // Done: all cards in 'done' column
  if(cards.every(c=>c.colId==='done')) return 'Hoàn thành';
  // Pending if task itself is pending
  if(task.pendingReason) return 'Pending';
  // Chưa làm: all cards still in first col (or todo)
  if(cards.every(c=>c.colId===firstColId||c.colId==='todo')) return 'Chưa làm';
  // At least 1 card moved out of first col
  return 'Đang làm';
}

function getTaskStatusBadge(t){
  const s = t.pendingReason ? 'Pending task' : calcTaskAutoStatus(t);
  if(s==='Hoàn thành') return '<span style="font-size:10px;padding:1px 7px;border-radius:10px;background:#f0faf4;color:#27ae60;border:1px solid #a8deba;font-weight:600">✅ Hoàn thành</span>';
  if(s==='Đang làm')  return '<span style="font-size:10px;padding:1px 7px;border-radius:10px;background:#f0f7fd;color:#2980b9;border:1px solid #b8d4ea;font-weight:600">🔄 Đang làm</span>';
  if(s==='Pending task') return '<span style="font-size:10px;padding:1px 7px;border-radius:10px;background:#fff8ee;color:#e67e22;border:1px solid #fce0b0;font-weight:600">⏸ Pending</span>';
  return '<span style="font-size:10px;padding:1px 7px;border-radius:10px;background:#f8f9fa;color:#6c757d;border:1px solid #dee2e6;font-weight:600">🕐 Chưa làm</span>';
}

function moveCardByCheck(event, taskId, cardId, currentColId){
  event.stopPropagation();
  const task = tasks.find(t=>t.id===taskId);
  if(!task) return;
  const cols = getProjectCols(task);
  const card = task.cards.find(c=>c.id===cardId);
  if(!card) return;
  const curIdx = cols.findIndex(c=>c.id===currentColId);
  const nextCol = cols[curIdx+1];
  if(!nextCol){
    // Already last col — uncheck moves back
    if(!event.target.checked && curIdx>0) card.colId=cols[curIdx-1].id;
    saveAppData();
    renderSubBoard(task); renderTasksOverview(); renderRecurringTasks(); return;
  }
  if(nextCol.id==='pending' || nextCol.id==='col_pending'){
    // Going to pending needs reason
    event.target.checked=false;
    pendingDragCard={cardId,colId:nextCol.id,taskId};
    document.getElementById('pendingReason').value=card.pendingReason||'';
    document.getElementById('pendingModal').classList.add('open');
  } else {
    card.colId=nextCol.id;
    if(card.pendingReason) delete card.pendingReason;
    saveAppData();
    renderSubBoard(task);
    renderTasksOverview(); renderRecurringTasks();
    toast(`→ ${nextCol.label}`);
  }
}


let isAddingRecurringTask = false;
function openNewProjectModal(isRecurring = false, id = null){
  isAddingRecurringTask = isRecurring;
  editingProjectId=id;
  document.getElementById('npmTitle').textContent= isRecurring ? (id ? '✎ Sửa task định kỳ' : '+ Thêm task định kỳ') : (id ? '✎ Sửa task' : '+ Thêm task mới');
  document.getElementById('npm_name').value='';
  populateTaskTypeSelect('npm_type', 'Nội dung');
  // Person: auto-fill from member
  const npmPerson=document.getElementById('npm_person');
  if(npmPerson){
    npmPerson.value = currentMember==='hai'?'Hải':currentMember==='hieu'?'Hiếu':'';
    npmPerson.disabled = currentMember!=='admin';
  }
  const pri=document.getElementById('npm_priority'); if(pri) pri.value='Bình thường';
  const dang0=document.getElementById('npm_dang'); if(dang0) dang0.value='url';
  document.getElementById('npm_from').value=todayVN();
  document.getElementById('npm_deadline').value='';
  document.getElementById('npm_desc').value='';
  document.getElementById('npm_steps').value='';
  
  // Recurring logic
  const _rec=document.getElementById('npm_recurring');
  if(_rec){
    _rec.checked = isRecurring;
    _rec.disabled = isRecurring; // Disable unchecking if launched from recurring tab
    _rec.parentElement.style.display = isRecurring ? 'none' : 'flex'; // Hide checkbox label if forced
  }
  
  // Reset recurring fields
  const recurType = document.getElementById('npm_recur_type');
  if(recurType) recurType.value = 'daily';
  const recurNext = document.getElementById('npm_recur_next');
  if(recurNext) recurNext.value = todayVN();
  
  // Render weekdays/monthdays
  const wdContainer = document.getElementById('npm_weekdays_container');
  if(wdContainer) {
    wdContainer.innerHTML = ['CN','T2','T3','T4','T5','T6','T7'].map((d,i)=>`<label style="display:flex;align-items:center;gap:3px;cursor:pointer;padding:3px 8px;border:1px solid var(--gray-border);border-radius:6px;font-size:12px;"><input type="checkbox" value="${i}" name="npm_weekday" style="cursor:pointer;accent-color:var(--red)">${d}</label>`).join('');
  }
  const mdContainer = document.getElementById('npm_monthdays_container');
  if(mdContainer) {
    mdContainer.innerHTML = Array.from({length:31},(_,i)=>`<label style="cursor:pointer;width:30px;height:28px;display:flex;align-items:center;justify-content:center;border:1px solid var(--gray-border);border-radius:4px;font-size:11px;"><input type="checkbox" value="${i+1}" name="npm_monthday" style="display:none">${i+1}</label>`).join('');
    setTimeout(() => {
      document.querySelectorAll('input[name="npm_monthday"]').forEach(chk=>{
        const lbl = chk.parentElement;
        lbl.onclick = ()=>{
          chk.checked = !chk.checked;
          lbl.style.background = chk.checked ? 'var(--red)' : '';
          lbl.style.color = chk.checked ? '#fff' : '';
          lbl.style.borderColor = chk.checked ? 'var(--red)' : 'var(--gray-border)';
        };
      });
    }, 50);
  }
  
  toggleRecurringFields();
  if (isRecurring) { npmToggleSchedule('daily'); }

  // Team
  const teamSel=document.getElementById('npm_team'); if(teamSel) teamSel.value='Team 01';
  const teamRow=document.getElementById('npm_team_row');
  if(teamRow) teamRow.style.display = currentMember==='hai'?'none':'block';
  document.getElementById('npm_delete_btn').style.display='none';
  
  if(id && isRecurring) {
    const r = recurringTasks.find(x=>x.id===id);
    if(r) {
      document.getElementById('npm_name').value = r.name;
      if(npmPerson) npmPerson.value = r.person || '';
      document.getElementById('npm_type').value = r.type_task || 'Nội dung';
      if(pri) pri.value = r.priority || 'Bình thường';
      if(dang0) dang0.value = r.dang || 'url';
      document.getElementById('npm_from').value = r.from || todayVN();
      document.getElementById('npm_deadline').value = r.deadline || '';
      document.getElementById('npm_desc').value = r.desc || '';
      if(teamSel) teamSel.value = r.team || 'Team 01';
      
      recurType.value = r.type || 'daily';
      document.getElementById('npm_recur_days').value = r.days || 7;
      if(recurNext) recurNext.value = r.nextDate || todayVN();
      
      setTimeout(() => {
        (r.weekdays || []).forEach(w => {
          const chk = document.querySelector(`input[name="npm_weekday"][value="${w}"]`);
          if(chk) chk.checked = true;
        });
        (r.monthdays || []).forEach(m => {
          const chk = document.querySelector(`input[name="npm_monthday"][value="${m}"]`);
          if(chk) { chk.checked = true; const l=chk.parentElement; l.style.background='var(--red)'; l.style.color='#fff'; l.style.borderColor='var(--red)'; }
        });
      }, 100);
      npmToggleSchedule(r.type || 'daily');
    }
  }
  
  document.getElementById('newProjectModal').classList.add('open');
  setTimeout(()=>document.getElementById('npm_name').focus(),100);
}

function openEditProjectModal(){
  const t=getCurrentProject();
  if(!t) return;
  editingProjectId=t.id;
  document.getElementById('npmTitle').textContent='✎ Sửa task';
  document.getElementById('npm_name').value=t.name;
  const npmPerson=document.getElementById('npm_person');
  if(npmPerson){ npmPerson.value=t.person||''; npmPerson.disabled=(currentMember!=='admin'); }
  populateTaskTypeSelect('npm_type', t.type||'Nội dung');
  const pri=document.getElementById('npm_priority'); if(pri) pri.value=t.priority||'Bình thường';
  const dang=document.getElementById('npm_dang'); if(dang) dang.value=t.dang||'text';
  document.getElementById('npm_from').value=t.from||'';
  document.getElementById('npm_deadline').value=t.deadline||'';
  document.getElementById('npm_desc').value=t.desc||'';
  const teamSel=document.getElementById('npm_team'); if(teamSel) teamSel.value=t.team||'Team 01';
  const teamRow=document.getElementById('npm_team_row'); if(teamRow) teamRow.style.display=currentMember==='hai'?'none':'block';
  const midSteps = t.cols&&t.cols!==DEFAULT_COLS ? t.cols.filter(c=>c.id!=='col_new'&&c.id!=='col_pending'&&c.id!=='done'&&c.id!=='todo') : [];
  document.getElementById('npm_steps').value=midSteps.map(c=>c.label).join('\n');
  // Recurring fields
  const recEl=document.getElementById('npm_recurring');
  if(recEl){ recEl.checked=!!t.recurring; document.getElementById('npm_recurring_fields').style.display=t.recurring?'grid':'none'; }
  if(t.recurring){ const rt=document.getElementById('npm_recur_type'); if(rt) rt.value=t.recurring.type||'weekly'; const rd=document.getElementById('npm_recur_days'); if(rd) rd.value=t.recurring.days||7; }
  document.getElementById('npm_delete_btn').style.display='inline-flex';
  document.getElementById('newProjectModal').classList.add('open');
  setTimeout(()=>document.getElementById('npm_name').focus(),100);
}

function closeNewProjectModal(){document.getElementById('newProjectModal').classList.remove('open');}

function parseSteps(stepsText) {
  if (!stepsText) stepsText = '';
  const systemLabels = ['chưa làm', 'đang làm', 'hoàn thành', 'pending', 'bước đang làm'];
  const lines = stepsText.trim().split('\n')
    .map(l => l.trim())
    .filter(l => l && !systemLabels.includes(l.toLowerCase()));

  const midCols = lines.map((l, i) => {
    const label = l.replace(/^(b.{0,4}c\s*\d+|step\s*\d+|\d+)\s*[:.)]\s*/i, '').trim() || l;
    return {
      id: 'col_s' + i,
      label: label || ('Bước ' + (i + 1)),
      color: ['#8e44ad', '#16a085', '#d35400', '#c0392b', '#2c3e50', '#2980b9'][i % 6]
    };
  });

  return [
    { id: 'col_new', label: 'Chưa làm', color: '#95a5a6' },
    { id: 'doing',   label: 'Đang làm',  color: '#2980b9' },
    ...midCols,
    { id: 'done',    label: 'Hoàn thành', color: '#27ae60' },
    { id: 'col_pending', label: 'Pending', color: '#e67e22' }
  ];
}



// ===== RECURRING TASKS =====
let recurringTasks = [];
let recurNextId = 1;

function saveRecurring(){
  saveAppData();
}


// ===== TASK TYPES MANAGEMENT =====
const DEFAULT_TASK_TYPES = ['Nội dung','SEO','Thiết kế','Kỹ thuật','Marketing','Khác'];
function getTaskTypes(){
  try{ return JSON.parse(localStorage.getItem('wt_task_types')||'null') || DEFAULT_TASK_TYPES; }catch(e){ return DEFAULT_TASK_TYPES; }
}
function saveTaskTypes(types){ localStorage.setItem('wt_task_types', JSON.stringify(types)); }

function populateTaskTypeSelect(selId, currentVal){
  const sel = document.getElementById(selId);
  if(!sel) return;
  const types = getTaskTypes();
  sel.innerHTML = types.map(t=>`<option ${t===currentVal?'selected':''}>${t}</option>`).join('');
}

function openTaskTypeManager(){
  const types = getTaskTypes();
  const overlay = document.createElement('div');
  overlay.id = 'taskTypeModal';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:9999;display:flex;align-items:center;justify-content:center';
  overlay.innerHTML = `<div class="modal" style="border-radius:12px;padding:24px;box-shadow:0 8px 32px rgba(0,0,0,.2);width:360px">
    <div style="font-weight:700;font-size:15px;margin-bottom:14px">⚙ Quản lý loại task</div>
    <div id="ttList" style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px">
      ${types.map((t,i)=>`<div style="display:flex;align-items:center;gap:8px">
        <input type="text" value="${t}" data-idx="${i}" class="tt-input" style="flex:1;border:1px solid var(--gray-border);border-radius:6px;padding:5px 8px;font-size:13px">
        <button onclick="this.parentElement.remove()" style="background:none;border:none;cursor:pointer;color:#e74c3c;font-size:16px">×</button>
      </div>`).join('')}
    </div>
    <button onclick="ttAddRow()" class="btn btn-sm btn-outline" style="width:100%;margin-bottom:12px">+ Thêm loại</button>
    <div style="display:flex;justify-content:space-between">
      <button onclick="document.getElementById('taskTypeModal').remove()" class="btn btn-outline">Huỷ</button>
      <button onclick="saveTaskTypeManager()" class="btn btn-primary">✓ Lưu</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
}

function ttAddRow(){
  const ttList = document.getElementById('ttList');
  if(!ttList) return;
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;align-items:center;gap:8px';
  row.innerHTML = '<input type="text" class="tt-input" style="flex:1;border:1px solid var(--gray-border);border-radius:6px;padding:5px 8px;font-size:13px" placeholder="Tên loại mới...">'
    + '<button onclick="this.parentElement.remove()" style="background:none;border:none;cursor:pointer;color:#e74c3c;font-size:16px">×</button>';
  ttList.appendChild(row);
  row.querySelector('input').focus();
}

function saveTaskTypeManager(){
  const inputs = document.querySelectorAll('#ttList .tt-input');
  const types = [...inputs].map(i=>(i.value||'').trim()).filter(Boolean);
  if(!types.length){ toast('Cần ít nhất 1 loại!','#e74c3c'); return; }
  saveTaskTypes(types);
  document.getElementById('taskTypeModal').remove();
  // Refresh selects
  const cur = document.getElementById('npm_type')?.value;
  populateTaskTypeSelect('npm_type', cur);
  const curRm = document.getElementById('rm_type')?.value;
  if(document.getElementById('rm_type')) populateTaskTypeSelect('rm_type', curRm);
  toast('✓ Đã lưu loại task');
}


// ===== WEBSITE TRACKING =====
let siteTracking = []; // [{wsId, entries:[{id,date,rank,backlinks,indexed,note}]}]

// ══ CHẾ ĐỘ HIỂN THỊ tab Theo dõi web: 'seo' (mặc định) | 'content' (quản lý nội dung) ══
// Chỉ đổi TOOLBAR PHẢI + CÁC CỘT PHẢI của bảng; phần trái (URL/Website/Team/Từ khóa) giữ nguyên.
// Chế độ "Quản lý nội dung" đã chuyển thành tab ✍️ trong Dashboard từng site -> bảng luôn ở chế độ SEO.
let _wstMode = 'seo';

function wstApplyModeUI(){
  var isC = _wstMode === 'content';
  var isB = _wstMode === 'budget' || _wstMode === 'ga4';
  var tSeo = document.getElementById('wstToolsSeo');
  var tCon = document.getElementById('wstToolsContent');
  if (tSeo) tSeo.style.display = (isC || isB) ? 'none' : 'flex';
  if (tCon) tCon.style.display = isC ? 'flex' : 'none';
  ['seo','content','budget','ga4'].forEach(function(k){
    var b = document.getElementById('wstModeBtn_'+k);
    if(!b) return;
    var on = (k === _wstMode);
    b.style.background   = on ? '#e74c3c' : 'var(--t-subtle)';
    b.style.color        = on ? '#ffffff' : 'var(--t-fg-muted)';
    b.style.fontWeight   = on ? '700' : '500';
    b.style.boxShadow    = on ? 'inset 0 -2px 0 rgba(0,0,0,.25)' : 'none';
    b.style.textShadow   = on ? '0 1px 1px rgba(0,0,0,.3)' : 'none';
    b.style.cursor       = on ? 'default' : 'pointer';
    b.style.opacity      = on ? '1' : '.75';
  });
  var adv = document.getElementById('wstAdvancedFilters');
  if (adv && (isC || isB)) adv.style.display = 'none';
  if (window.BUD) BUD.applyUI();
  if (window.G4) G4.applyUI();
}

function wstSetMode(m){
  _wstMode = (m === 'content') ? 'content' : (m === 'budget' && window.BUD) ? 'budget' : (m === 'ga4' && window.G4) ? 'ga4' : 'seo';
  localStorage.setItem('wst_mode', _wstMode);
  if (_wstMode === 'budget') BUD.enter();
  if (_wstMode === 'ga4') G4.enter();
  wstApplyModeUI();
  renderWsTrack();
}

// Đẩy danh sách website (đang theo dõi) sang SEO Writer để khỏi tạo hồ sơ site thủ công
// ══ Trạng thái index nội dung — check bằng SERPER (site: query) ══
// Lưu localStorage RIÊNG, KHÔNG đụng websites/Firebase (tránh rủi ro ghi đè dữ liệu).
var _wstContentStats = {};   // wsId -> {postCount, indexed, notIndexed, lastContentUpdate, checkedAt}
var _wstIndexCache   = {};   // "host/slug" -> {indexed:bool, reason, checkedAt}
(function wstLoadContentStats(){
  try { _wstContentStats = JSON.parse(localStorage.getItem('wt_content_stats') || '{}'); } catch(e){ _wstContentStats = {}; }
  try { _wstIndexCache   = JSON.parse(localStorage.getItem('wt_index_cache')   || '{}'); } catch(e){ _wstIndexCache   = {}; }
})();
var _wstFbSyncTimer = null;
function wstSaveContentStats(){
  try { localStorage.setItem('wt_content_stats', JSON.stringify(_wstContentStats)); } catch(e){}
  try { localStorage.setItem('wt_index_cache',   JSON.stringify(_wstIndexCache));   } catch(e){}
  // Đẩy lên Firebase nhánh RIÊNG, debounce 3s (tránh ghi liên tục khi đang check).
  if (_wstFbRef()){
    if (_wstFbSyncTimer) clearTimeout(_wstFbSyncTimer);
    _wstFbSyncTimer = setTimeout(wstPushContentIndexToFirebase, 3000);
  }
}

// Ref tới nhánh contentIndex (KHÔNG phải appData — tách biệt hoàn toàn, không đụng dữ liệu website).
function _wstFbRef(){
  if (window._fbDb && window._fbDb.ref) return window._fbDb.ref('contentIndex');
  if (typeof firebase !== 'undefined' && firebase.database) return firebase.database().ref('contentIndex');
  return null;
}

// Ghi toàn bộ cache+stats dạng JSON blob (key URL có ./ nên không làm key Firebase được).
function wstPushContentIndexToFirebase(){
  var ref = _wstFbRef(); if (!ref) return;
  // Không ghi đè remote bằng dữ liệu rỗng.
  if (!Object.keys(_wstIndexCache).length && !Object.keys(_wstContentStats).length) return;
  try {
    ref.set({
      cacheJson: JSON.stringify(_wstIndexCache),
      statsJson: JSON.stringify(_wstContentStats),
      updatedAt: Date.now()
    }).catch(function(){});
  } catch(e){}
}

// Đọc 1 lần lúc khởi động, MERGE vào local (ưu tiên bản checkedAt mới hơn) — đồng bộ qua thiết bị.
function wstInitContentIndexSync(){
  var ref = _wstFbRef(); if (!ref) return;
  try {
    ref.once('value').then(function(snap){
      var r = snap.val(); if (!r) return;
      var remoteCache = {}, remoteStats = {};
      try { remoteCache = r.cacheJson ? JSON.parse(r.cacheJson) : {}; } catch(e){}
      try { remoteStats = r.statsJson ? JSON.parse(r.statsJson) : {}; } catch(e){}
      var changed = false;
      Object.keys(remoteCache).forEach(function(k){
        var lo = _wstIndexCache[k], ro = remoteCache[k];
        if (!lo || (ro.checkedAt||0) > (lo.checkedAt||0)){ _wstIndexCache[k] = ro; changed = true; }
      });
      Object.keys(remoteStats).forEach(function(k){
        var lo = _wstContentStats[k], ro = remoteStats[k];
        if (!lo || (ro.checkedAt||0) > (lo.checkedAt||0)){ _wstContentStats[k] = ro; changed = true; }
      });
      if (changed){
        try { localStorage.setItem('wt_content_stats', JSON.stringify(_wstContentStats)); } catch(e){}
        try { localStorage.setItem('wt_index_cache',   JSON.stringify(_wstIndexCache));   } catch(e){}
        if (typeof renderWsTrack === 'function' && _wstMode === 'content') renderWsTrack();
        // nếu đang mở modal thì cập nhật luôn
        if (typeof wstRenderPosts === 'function' && document.getElementById('wstPostsOverlay') &&
            document.getElementById('wstPostsOverlay').classList.contains('open')) wstRenderPosts();
      }
    }).catch(function(){});
  } catch(e){}
}
function _wstUrlKey(u){ return (u||'').replace(/^https?:\/\//,'').replace(/\/$/,'').toLowerCase(); }
function _wstPageKey(u){
  var s = String(u || '').trim().replace(/#.*$/, '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  try { s = decodeURI(s); } catch(e){}
  return s.replace(/\/+$/, '').toLowerCase();
}
function wstGscHomeRegex(u){
  var s = String(u || '').trim().replace(/#.*$/, '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '');
  return '(?i)^https?://(www\\.)?' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/?$';
}
async function wstGscHomeImps(propertyUrl, homeUrl, startDate, endDate, token){
  if (!propertyUrl || !homeUrl || !token) return null;
  try {
    const res = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(propertyUrl)}/searchAnalytics/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ startDate, endDate, dimensions: ['page'], dimensionFilterGroups: [{ filters: [{ dimension: 'page', operator: 'includingRegex', expression: wstGscHomeRegex(homeUrl) }] }], dataState: 'all', rowLimit: 10 })
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data.rows || []).filter(r => _wstPageKey(r.keys && r.keys[0]) === _wstPageKey(homeUrl)).reduce((n, r) => n + (r.impressions || 0), 0);
  } catch(e){ return null; }
}
function wstIdxOld(e){ return !!(e && (e.idxBy === 'serper' || e.idxBy === 'ext')); }
function wstIdxGsc(e){ return !e || wstIdxOld(e) ? '' : (e.indexed || ''); }
function wstIdxSerper(e){ return !e ? '' : (e.idxSerper || (e.idxBy === 'serper' ? e.indexed || '' : '')); }
function wstIdxExt(e){ return !e ? '' : (e.idxExt || (e.idxBy === 'ext' ? e.indexed || '' : '')); }
function wstIdxNorm(e){
  if (!wstIdxOld(e)) return e;
  if (e.idxBy === 'serper') { if (!e.idxSerper) e.idxSerper = e.indexed; }
  else if (!e.idxExt) e.idxExt = e.indexed;
  e.indexed = '';
  delete e.idxBy;
  return e;
}
function wstIdxLast(site, fn){
  const e = ((site && site.entries) || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).find(x => fn(x));
  return e ? { v: fn(e), date: e.date } : { v: '', date: '' };
}
function wstIdxIcon(v, date, hint){
  const no = v && v.startsWith('Chưa index');
  const base = v === 'Đã index' ? '✅' : no ? '❌' : (v === 'Một phần' || v === 'Cần kiểm tra') ? '⚠️' : '—';
  return (v && date !== todayVN())
    ? `<span style="opacity:0.65;filter:grayscale(50%);display:inline-flex;align-items:center;gap:2px" title="Dữ liệu cũ ngày ${date}.${hint ? ' ' + hint : ''}">${base}<span style="font-size:10px;line-height:1">🕒</span></span>`
    : base;
}


var _wstScanAbort = false;

// Check index bằng SERPER — query "site:<url>" trên Google. Có organic khớp URL = đã index.
// Serper gọi trực tiếp từ browser (wtApiKey), không dính chặn request như GSC.
async function wstCheckIndexSerper(link){
  if (!wtApiKey) return { error: 'Chưa có Serper API Key' };
  var key = _wstUrlKey(link);
  var clean = (link || '').replace(/\/$/, '');
  try {
    var res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'X-API-KEY': wtApiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: 'site:' + clean, gl: 'vn', hl: 'vi', num: 10 })
    });
    var data = await res.json();
    if (data.message === 'Unauthorized.' || data.statusCode === 403) return { error: 'API Key sai hoặc hết lượt!' };
    // trừ credit như các chỗ Serper khác
    var cost = data.credits || 1;
    wtSerperCredits = Math.max(0, wtSerperCredits - cost);
    try { localStorage.setItem('wt_serper_credits_left', wtSerperCredits); } catch(e){}
    if (typeof wstUpdateAPIUsage === 'function') wstUpdateAPIUsage();
    var organic = data.organic || [];
    var pk = _wstPageKey(link);
    var indexed = organic.some(function(o){ return _wstPageKey(o.link) === pk; });
    _wstIndexCache[key] = { indexed: indexed, reason: indexed ? 'Đã index (Serper)' : 'Không thấy trên Google', checkedAt: Date.now() };
    wstSaveContentStats();
    return { indexed: indexed };
  } catch(e){ return { error: e.message }; }
}

// Check nhiều link song song (concurrency giới hạn) qua Serper.
async function wstCheckLinksIndex(links, opts){
  opts = opts || {};
  links = links.filter(Boolean);
  var CONC = 3, i = 0, done = 0, errMsg = '';
  async function worker(){
    while (i < links.length && !_wstScanAbort){
      var link = links[i++];
      var r = await wstCheckIndexSerper(link);
      if (r && r.error){ errMsg = r.error; if (opts.onError) opts.onError(r.error); if (r.error.indexOf('API Key') >= 0) { _wstScanAbort = true; } }
      done++;
      if (opts.onProgress) opts.onProgress(done, links.length);
    }
  }
  var ws = [];
  for (var k = 0; k < Math.min(CONC, links.length); k++) ws.push(worker());
  await Promise.all(ws);
  return { done: done, error: errMsg };
}

// Tính lại thống kê 1 site từ cache (đã index / chưa index dựa trên các bài ĐÃ CHECK).
function wstRecomputeSiteStats(w, posts){
  var total = posts.length, indexed = 0, notIndexed = 0, latestMod = '';
  posts.forEach(function(p){
    if (p.modified && p.modified > latestMod) latestMod = p.modified;
    var ic = _wstIndexCache[_wstUrlKey(p.link)];
    if (ic){ if (ic.indexed) indexed++; else notIndexed++; }
  });
  _wstContentStats[w.id] = {
    postCount: total, indexed: indexed, notIndexed: notIndexed,
    checked: indexed + notIndexed,
    lastContentUpdate: latestMod ? latestMod.slice(0,10) : '',
    checkedAt: Date.now()
  };
  wstSaveContentStats();
  return _wstContentStats[w.id];
}

// Lấy danh sách bài: ƯU TIÊN trình duyệt fetch THẲNG (IP user thường được whitelist +
// CORS site cho phép origin nthieucloud.shop) → fallback proxy VPS nếu trình duyệt fail
// (vd site chặn IP user) hoặc ngược lại (site chặn IP VPS như diamondair.uk.com).
// Fetch 1 đường dẫn wp-json bất kỳ: ƯU TIÊN trình duyệt thẳng -> fallback proxy VPS.
async function wstFetchWp(host, restPath){
  // 1) Trình duyệt fetch thẳng (IP user thường được whitelist + CORS mở origin)
  try {
    var r = await fetch('https://' + host + restPath, { headers: { 'Accept': 'application/json' } });
    if (r.ok) {
      var items = await r.json();
      if (Array.isArray(items)) return { ok: true, items: items, total: r.headers.get('x-wp-total') || items.length, via: 'browser' };
    }
  } catch(e){ /* CORS / IP user bị chặn -> thử VPS */ }
  // 2) Fallback proxy VPS (truyền path để lấy cả categories)
  try {
    var r2 = await fetch('/api/wp-posts?domain=' + encodeURIComponent(host) + '&path=' + encodeURIComponent(restPath));
    var d = await r2.json();
    if (d.ok && Array.isArray(d.items)) return { ok: true, items: d.items, total: d.total || d.items.length, via: 'vps' };
    return { ok: false, error: (d.error || 'Không lấy được') + ' — cả trình duyệt lẫn VPS đều không vào được ' + host + ' (IP có thể bị chặn ở bảo mật site)' };
  } catch(e){ return { ok: false, error: 'Không kết nối được ' + host + ': ' + e.message }; }
}

// Lấy TOÀN BỘ nội dung site = post + page gộp 1 danh sách, kèm tên danh mục.
// page -> danh mục 'Page'; post -> tên category thật (map từ /wp/v2/categories).
async function wstFetchAllContent(host){
  var F = '&_fields=id,title,link,date,modified,status,categories';
  var postPath = '/wp-json/wp/v2/posts?per_page=100&orderby=date&order=desc' + F;
  var pagePath = '/wp-json/wp/v2/pages?per_page=100&orderby=date&order=desc' + F;
  var catPath  = '/wp-json/wp/v2/categories?per_page=100&_fields=id,name';
  var results = await Promise.all([ wstFetchWp(host, postPath), wstFetchWp(host, pagePath), wstFetchWp(host, catPath) ]);
  var pr = results[0], gr = results[1], cr = results[2];
  if (!pr.ok && !gr.ok) return { ok: false, error: (pr.error || gr.error || 'Không lấy được nội dung') };
  var catMap = {};
  if (cr.ok) cr.items.forEach(function(c){ catMap[c.id] = c.name; });
  var items = [];
  if (pr.ok) pr.items.forEach(function(x){ x._type = 'post'; x._cats = (x.categories||[]).map(function(id){ return catMap[id] || ('#'+id); }); items.push(x); });
  if (gr.ok) gr.items.forEach(function(x){ x._type = 'page'; x._cats = ['Page']; items.push(x); });
  items.sort(function(a,b){ return (b.date||'').localeCompare(a.date||''); });
  return { ok: true, items: items, total: items.length, via: (pr.via || gr.via) };
}

// Quét index cho MỘT site: lấy bài -> check TẤT CẢ link bằng Serper.
async function wstScanSiteIndex(w, opts){
  opts = opts || {};
  var host = wstCurrentUrl(w);
  if (!host) return null;
  var res = await wstFetchAllContent(host);
  if (!res.ok){ if (opts.onError) opts.onError(w, res.error); return null; }
  var posts = res.items;

  var links = posts.map(function(p){ return p.link; });
  await wstCheckLinksIndex(links, {
    onProgress: function(cur, tot){ if (opts.onProgress) opts.onProgress(cur, tot, w); },
    onError: function(m){ if (opts.onError) opts.onError(w, m); }
  });
  return wstRecomputeSiteStats(w, posts);
}

function wstCheckSelectedSites(){
  var ids0 = Array.from(_wstSelected || []);
  var n0 = ids0.map(function(id){ return websites.find(function(w){ return w.id === id; }); }).filter(function(w){ return w && !w.is301 && !wstIsCMB(w) && getWstSite(w.id); });
  if (!n0.length){ if(typeof toast==='function') toast('Chưa tick site nào (site CMB được bỏ qua)','#e74c3c'); return; }
  var old = document.getElementById('wstIdxOptModal');
  if (old) old.remove();
  var m = document.createElement('div');
  m.id = 'wstIdxOptModal';
  m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9998;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
  m.innerHTML = '<div style="background:var(--card-bg,#1e2530);color:var(--text,#e6e6e6);border:1px solid var(--gray-border,#34495e);border-radius:10px;padding:18px 20px;width:100%;max-width:480px;box-shadow:0 10px 30px rgba(0,0,0,.5)">'
    + '<div style="font-size:15px;font-weight:700;margin-bottom:6px">Check index (site:domain)</div>'
    + '<div style="font-size:12px;color:var(--text-muted);margin-bottom:6px;line-height:1.5">' + n0.length + ' website 301 đang chạy:<br>' + n0.slice(0, 8).map(function(w){ return '• ' + escHtmlAttr(w.brand) + ' → ' + escHtmlAttr(wstCurrentUrl(w)); }).join('<br>') + (n0.length > 8 ? '<br>…' : '') + '<br>Chỉ tính đã index khi Google có đúng URL đó (không tính trang con).</div>'
    + NTH.srcBox('idx', 'Serper: mỗi site 1 credit, thêm 1 lượt nếu site nhiều trang (còn ' + wtSerperCredits + ' credit). Tiện ích: tìm Google thật trên máy đã chọn, tối đa 3 trang kết quả, không tốn credit.')
    + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px"><button id="wstIdxOptCancel" class="btn btn-sm btn-outline">Huỷ</button><button id="wstIdxOptGo" class="btn btn-sm" style="background:#3498db;color:#fff;border:none">Bắt đầu check</button></div></div>';
  document.body.appendChild(m);
  NTH.fillSrc('idx');
  var close = function(){ m.remove(); };
  m.addEventListener('click', function(e){ if (e.target === m) close(); });
  document.getElementById('wstIdxOptCancel').onclick = close;
  document.getElementById('wstIdxOptGo').onclick = function(){
    var src = NTH.readSrc('idx');
    if (src.mode === 'serper' && !wtApiKey){ if(typeof toast==='function') toast('Chưa có Serper API Key — thiết lập trước','#e74c3c'); return; }
    if (src.mode === 'ext' && !src.wid){ if(typeof toast==='function') toast('Chưa có máy nào chạy tiện ích — bấm 🤖 Tiện ích để kết nối','#e74c3c'); return; }
    close();
    wstRunCheckSelectedSites(src);
  };
}

async function wstRunCheckSelectedSites(src){
  var ext = src && src.mode === 'ext';
  var ids = Array.from(_wstSelected || []);
  var sites = ids.map(function(id){ return websites.find(function(w){ return w.id === id; }); })
                 .filter(function(w){ return w && !w.is301 && !wstIsCMB(w) && getWstSite(w.id); });
  if (!sites.length){ if(typeof toast==='function') toast('Chưa tick site nào (site CMB được bỏ qua)','#e74c3c'); return; }

  _wstScanAbort = false;
  var bar = wstShowScanProgress();
  var done = 0, yes = 0, no = 0, err = '', results = [];
  for (var i = 0; i < sites.length; i++){
    if (_wstScanAbort) break;
    var w = sites[i];
    var head = 'Check index ' + wstCurrentUrl(w) + ' (' + (i+1) + '/' + sites.length + ')';
    bar.set(head + (ext ? ' · tiện ích ' + src.label : ' · còn ' + wtSerperCredits + ' credit'), done/sites.length*100);
    var r = await wstDomainIndexSerper(w.id, ext ? { src: src, onProg: (function(h, d){ return function(t){ bar.set(h + ' · ' + t, d); }; })(head, done/sites.length*100), isCancel: function(){ return _wstScanAbort; } } : null);
    results.push({ brand: w.brand || '', domain: (r && r.domain) || wstCurrentUrl(w), indexed: !!(r && r.indexed), others: (r && r.others) || 0, error: r ? (r.error || '') : 'Không check được' });
    if (r && r.error){ err = r.error; if (/API Key/.test(r.error) || ext) break; }
    else if (r){ if (r.indexed) yes++; else no++; }
    done++;
  }
  if (yes + no) saveAppData();
  if (typeof renderWsTrack === 'function') renderWsTrack();
  bar.done((_wstScanAbort ? 'Đã dừng — ' : 'Xong! ') + 'Đã check ' + (yes + no) + '/' + sites.length + ' website 301: ' + yes + ' đã index · ' + no + ' chưa index' + (err ? ' · lỗi: ' + err : ''), results);
}

async function wstDomainIndexSerper(wsId, opt){
  const w = websites.find(x => x.id === wsId);
  const site0 = getWstSite(wsId);
  if (!w || !site0) return null;
  const ext = !!(opt && opt.src && opt.src.mode === 'ext');
  if (!ext && !wtApiKey) return { error: 'Chưa có Serper API Key' };
  const domain = wstCurrentUrl(w).toLowerCase();
  if (!domain) return null;
  const pk = _wstPageKey(domain);
  try {
    let organic = [], indexed = false;
    if (ext) {
      const r = await NTH.serp(opt.src.wid, { q: `site:${domain}`, pages: 3, stop: ['=' + pk] }, opt.onProg, opt.isCancel);
      if (r.error) return { error: r.error, domain };
      organic = r.items.map(x => ({ position: x.pos, link: x.url, title: x.title }));
      indexed = organic.some(o => _wstPageKey(o.link) === pk);
    }
    for (const num of (ext ? [] : [10, 100])) {
      const res = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'X-API-KEY': wtApiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: `site:${domain}`, gl: 'vn', hl: 'vi', num })
      });
      const data = await res.json();
      if (data.message === 'Unauthorized.' || data.statusCode === 403) return { error: 'API Key sai hoặc hết lượt!' };
      wtSerperCredits = Math.max(0, wtSerperCredits - (data.credits || 1));
      try { localStorage.setItem('wt_serper_credits_left', wtSerperCredits); } catch(e){}
      if (typeof wstUpdateAPIUsage === 'function') wstUpdateAPIUsage();
      organic = data.organic || [];
      indexed = organic.some(o => _wstPageKey(o.link) === pk);
      if (indexed || organic.length < 10) break;
    }
    const others = indexed ? 0 : organic.length;
    const finalStatus = indexed ? 'Đã index' : 'Chưa index';
    const tbDay = todayVN();
    const site = getWstSite(wsId) || site0;
    if (!site.entries) site.entries = [];
    const last = site.entries.slice().sort((a,b)=>b.date.localeCompare(a.date))[0];
    const fld = ext ? 'idxExt' : 'idxSerper';
    if (last && last.date === tbDay) { wstIdxNorm(last); last[fld] = finalStatus; }
    else site.entries.push({
      id: 'wste'+Date.now(), date: tbDay,
      rank: (last && last.rank !== undefined) ? last.rank : 'Out 100',
      backlinks: (last && last.backlinks !== undefined) ? last.backlinks : null,
      indexed: '', [fld]: finalStatus, moBot: site.moBot || 'Mở', note: ''
    });
    site.lastUpdatedAt = tbDay;
    wstAddChangelog(wsId, 'manual_entry', `Kiểm tra Index ${domain} bằng ${ext ? 'tiện ích (máy ' + opt.src.label + ')' : 'Serper'}: ${indexed ? 'Đã Index ✅ (đúng URL)' : 'Chưa Index ❌' + (others ? ` (Google có ${others} trang khác của site nhưng không có đúng URL này)` : '')}`);
    try{ localStorage.setItem('wt_site_tracking', JSON.stringify(siteTracking)); }catch(e){}
    return { indexed: indexed, domain: domain, others: others };
  } catch(e){ return { error: e.message }; }
}

// Quét TẤT CẢ site đang theo dõi (nút "🚫 Quét bài chưa index"). Tốn credit Serper.
async function wstScanNotIndexed(){
  if (!wtApiKey){ if(typeof toast==='function') toast('Chưa có Serper API Key — thiết lập trước','#e74c3c'); return; }
  var sites = siteTracking.map(function(st){ return websites.find(function(w){ return w.id === st.wsId; }); })
                          .filter(function(w){ return w && !w.is301 && !wstIsCMB(w); });   // bỏ site CMB
  if (!sites.length){ if(typeof toast==='function') toast('Chưa theo dõi website nào','#e74c3c'); return; }
  if (!confirm('Check index cho ' + sites.length + ' website bằng Serper?\nMỗi bài tốn ~1 credit. Còn ' + wtSerperCredits + ' credit. Kết quả cache 24h.')) return;

  _wstScanAbort = false;
  var bar = wstShowScanProgress();
  var doneSites = 0;
  for (var i = 0; i < sites.length; i++){
    if (_wstScanAbort) break;
    var w = sites[i];
    bar.set('Đang check ' + w.brand + ' (' + (i+1) + '/' + sites.length + ')...', doneSites/sites.length*100);
    await wstScanSiteIndex(w, {
      onProgress: function(cur, tot, ww){ bar.set('Check ' + ww.brand + ': bài ' + cur + '/' + tot + ' · còn ' + wtSerperCredits + ' credit', (doneSites + cur/Math.max(tot,1))/sites.length*100); },
      onError: function(ww, msg){ console.warn('[Check index]', ww.brand, msg); }
    });
    doneSites++;
    if (typeof renderWsTrack === 'function') renderWsTrack();
  }
  bar.done(_wstScanAbort ? ('Đã dừng — xong ' + doneSites + '/' + sites.length + ' site') : ('Xong! Đã check ' + doneSites + ' site'));
  if (typeof renderWsTrack === 'function') renderWsTrack();
}

// Thanh tiến trình (góc phải dưới, có nút Dừng).
function wstShowScanProgress(){
  var old = document.getElementById('wstScanBar'); if (old) old.remove();
  var box = document.createElement('div');
  box.id = 'wstScanBar';
  box.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:9999;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:10px;padding:12px 14px;width:320px;box-shadow:0 8px 28px rgba(0,0,0,.4);color:var(--t-fg2);font-size:12px';
  box.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">'
    + '<b>🔎 Check index</b>'
    + '<button id="wstScanStop" onclick="_wstScanAbort=true;this.textContent=\'Đang dừng...\'" style="background:#e74c3c;color:#fff;border:none;border-radius:5px;padding:3px 8px;cursor:pointer;font-size:11px">Dừng</button></div>'
    + '<div id="wstScanMsg" style="color:var(--t-fg-muted);margin-bottom:6px">Bắt đầu...</div>'
    + '<div style="height:6px;background:var(--t-canvas);border-radius:4px;overflow:hidden"><div id="wstScanFill" style="height:100%;width:0;background:var(--t-success);transition:width .3s"></div></div>';
  document.body.appendChild(box);
  return {
    set: function(msg, pct){
      var m = document.getElementById('wstScanMsg'); if (m) m.textContent = msg;
      var f = document.getElementById('wstScanFill'); if (f) f.style.width = Math.min(100, Math.max(0, pct)) + '%';
    },
    done: function(msg, results){
      var m = document.getElementById('wstScanMsg'); if (m) m.textContent = '✅ ' + msg;
      var f = document.getElementById('wstScanFill'); if (f) f.style.width = '100%';
      if(typeof toast==='function') toast(msg, '#27ae60');
      if (!results) { setTimeout(function(){ var b = document.getElementById('wstScanBar'); if (b) b.remove(); }, 4000); return; }
      var st = document.getElementById('wstScanStop');
      if (st) {
        var bs = 'border:none;border-radius:5px;padding:3px 9px;cursor:pointer;font-size:11px;margin-left:6px';
        st.outerHTML = '<span><button id="wstScanView" style="' + bs + ';background:var(--t-accent);color:#fff">👁 Xem</button>'
          + '<button id="wstScanClose" style="' + bs + ';background:var(--t-muted);color:var(--t-fg)">Đóng</button></span>';
      }
      var bx = document.getElementById('wstScanBar');
      var list = document.createElement('div');
      list.id = 'wstScanList';
      list.style.cssText = 'display:none;margin-top:10px;max-height:46vh;overflow:auto;border-top:1px solid var(--t-border);padding-top:6px';
      list.innerHTML = results.map(function(r){
        var tag = r.error ? '<span style="color:var(--t-warn)">⚠️ Lỗi</span>' : r.indexed ? '<span style="color:var(--t-success)">✅ Đã index</span>' : '<span style="color:var(--t-danger)">❌ Chưa index</span>' + (r.others ? '<span style="color:var(--t-fg-muted);font-size:11px"> · có ' + r.others + ' trang khác</span>' : '');
        return '<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px dashed var(--t-border)">'
          + '<span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + escHtml(r.domain + (r.error ? ' — ' + r.error : '') + (r.others ? ' — Google có ' + r.others + ' trang khác của site nhưng không có đúng URL này' : '')) + '"><b>' + escHtml(r.brand) + '</b> <span style="color:var(--t-fg-muted)">' + escHtml(r.domain) + '</span></span>'
          + '<span style="flex-shrink:0">' + tag + '</span></div>';
      }).join('') || '<div style="color:var(--t-fg-muted)">Không có site nào được check</div>';
      if (bx) bx.appendChild(list);
      var v = document.getElementById('wstScanView');
      if (v) v.onclick = function(){ var open = list.style.display === 'none'; list.style.display = open ? 'block' : 'none'; v.textContent = open ? '🙈 Ẩn' : '👁 Xem'; };
      var c = document.getElementById('wstScanClose');
      if (c) c.onclick = function(){ var b = document.getElementById('wstScanBar'); if (b) b.remove(); };
    }
  };
}

// Cố định bề rộng cột bằng <colgroup> (%). Cột TRÁI luôn 45% ở CẢ HAI chế độ
// => chuyển chế độ bảng không xê dịch. Tổng luôn = 100%.
function wstApplyColgroup(){
  var tbl = document.getElementById('wstTable');
  if (!tbl) return;
  var LEFT = (_wstMode === 'content')
    ? [2.5, 11, 11, 5, 7, 11]
    : [2.5, 9.5, 9.5, 4.5, 7, 11, 5];
  var RIGHT = (_wstMode === 'content')
    ? [8.4, 8.4, 8.4, 8.4, 7, 12]
    : [5.5, 5.5, 5.5, 5.5, 5.5, 5.5, 6, 12];
  if (_wstMode === 'budget' && window.BUD) { var cgB = BUD.colgroup(); LEFT = cgB.LEFT; RIGHT = cgB.RIGHT; }
  if (_wstMode === 'ga4' && window.G4) { var cgG = G4.colgroup(); LEFT = cgG.LEFT; RIGHT = cgG.RIGHT; }
  var cg = tbl.querySelector('colgroup');
  if (!cg) { cg = document.createElement('colgroup'); tbl.insertBefore(cg, tbl.firstChild); }
  cg.innerHTML = LEFT.concat(RIGHT).map(function(w){ return '<col style="width:' + w + '%">'; }).join('');
}

// Tiêu đề các cột PHẢI theo chế độ
function wstHeadRight(){
  if (_wstMode === 'budget' && window.BUD) return BUD.headRight();
  if (_wstMode === 'ga4' && window.G4) return G4.headRight();
  // Bề rộng CỐ ĐỊNH cho từng cột phải -> đổi chế độ bảng không thò thụt
  var th = function(label, w, title){   // w giữ lại cho dễ đọc, bề rộng thật do colgroup quyết định
    return '<th style="padding:8px 6px;text-align:center;font-size:11px;white-space:nowrap"'
      + (title ? ' title="'+title+'"' : '') + '>' + label + '</th>';
  };
  if (_wstMode === 'content') {
    // Chỉ số NỘI DUNG — có sort (click tiêu đề) giống bên Theo dõi web
    var cth = function(key, label, title){
      return '<th onclick="wstHandleSort(\'' + key + '\')" style="padding:8px 6px;text-align:center;font-size:11px;white-space:nowrap;cursor:pointer;user-select:none"'
        + (title ? ' title="'+title+'"' : '') + '>' + label + ' ' + wstGetSortIndicator(key) + '</th>';
    };
    return cth('ctotal',       '📝 Tổng bài',    'Tong so bai (post+page)')
      + cth('cindexed',    '✅ Đã index',    'So bai da index')
      + cth('cnotindexed', '🚫 Chưa index',  'Tong - da index (gom ca chua kiem tra)')
      + cth('crate',       '📊 Tỷ lệ index', 'Da index / Tong')
      + cth('cupdated',    '🕒 Cập nhật',    'Lan cap nhat noi dung gan nhat')
      + th('Thao tác', 0);
  }
  return '<th onclick="wstHandleSort(\'clicks\')" style="padding:8px 10px;text-align:center;font-size:11px;white-space:nowrap;cursor:pointer;user-select:none" title="Clicks (Giai doan va tang giam so voi giai doan truoc)">Clicks (' + _wstGscPeriod + ') ' + wstGetSortIndicator('clicks') + '</th>'
    + '<th onclick="wstHandleSort(\'imps\')" style="padding:8px 10px;text-align:center;font-size:11px;white-space:nowrap;cursor:pointer;user-select:none" title="Impressions (Giai doan va tang giam so voi giai doan truoc)">Imps (' + _wstGscPeriod + ') ' + wstGetSortIndicator('imps') + '</th>'
    + '<th onclick="wstHandleSort(\'idxs\')" style="padding:8px 4px;text-align:center;font-size:11px;line-height:1.3;cursor:pointer;user-select:none" title="Kết quả check index bằng Serper. Bấm ô để check lại">🔎 Index<br>tool ' + wstGetSortIndicator('idxs') + '</th>'
    + '<th onclick="wstHandleSort(\'idxe\')" style="padding:8px 4px;text-align:center;font-size:11px;line-height:1.3;cursor:pointer;user-select:none" title="Kết quả check index bằng tiện ích nthieu Agent. Bấm ô để check lại">🤖 Index<br>thủ công ' + wstGetSortIndicator('idxe') + '</th>'
    + '<th onclick="wstHandleSort(\'rank\')" style="padding:8px 10px;text-align:center;font-size:11px;cursor:pointer;user-select:none">🏆 Rank ' + wstGetSortIndicator('rank') + '</th>'
    + '<th onclick="wstHandleSort(\'index\')" style="padding:8px 4px;text-align:center;font-size:11px;line-height:1.3;cursor:pointer;user-select:none" title="Kết quả đồng bộ Google Search Console tự động">🔍 Index<br>GSC ' + wstGetSortIndicator('index') + '</th>'
    + '<th onclick="wstHandleSort(\'updated\')" style="padding:8px 10px;text-align:left;font-size:11px;cursor:pointer;user-select:none">Cập nhật ' + wstGetSortIndicator('updated') + '</th>'
    + '<th style="padding:8px 4px;text-align:center;font-size:11px">Thao tác</th>';
}

// Các ô PHẢI cho 1 dòng ở chế độ QUẢN LÝ NỘI DUNG
function wstRowRightContent(w, site){
  var c = _wstContentStats[w.id] || {};   // thống kê index từ GSC (lưu localStorage riêng)
  var num = function(v){ return (v === 0 || v > 0) ? String(v) : '—'; };
  var total = (c.postCount === 0 || c.postCount > 0) ? c.postCount : null;
  var idx   = (c.indexed === 0 || c.indexed > 0) ? c.indexed : null;
  // Chưa index = Tổng − Đã index (gồm cả bài chưa kiểm tra) -> luôn cộng khớp Tổng.
  var noIdx = (total !== null && idx !== null) ? Math.max(0, total - idx) : null;
  var checked = (c.checked === 0 || c.checked > 0) ? c.checked : ((idx||0) + ((c.notIndexed)||0));
  // Tỷ lệ index = Đã index / Tổng, màu theo mức
  var rateCell = '—';
  if (total && idx !== null) {
    var pct = Math.round(idx / total * 100);
    var col = pct >= 80 ? 'var(--t-success)' : (pct >= 50 ? 'var(--t-warn)' : 'var(--t-danger)');
    rateCell = '<span style="font-weight:700;color:' + col + '" title="Đã kiểm tra ' + checked + '/' + total + ' bài">' + pct + '%</span>';
  }
  var dom = wstCurrentUrl(w);   // site WordPress thật để viết/đăng bài
  return ''
    + '<td style="padding:8px 6px;text-align:center;font-weight:600;color:var(--t-accent)">' + num(total) + '</td>'
    + '<td style="padding:8px 6px;text-align:center;font-weight:600;color:' + (idx ? 'var(--t-success)' : 'var(--t-fg-muted)') + '">' + num(idx) + '</td>'
    + '<td style="padding:8px 6px;text-align:center;font-weight:600;color:' + (noIdx ? 'var(--t-danger)' : 'var(--t-fg-muted)') + '" title="Gồm cả bài chưa kiểm tra (Tổng − Đã index)">' + num(noIdx) + '</td>'
    + '<td style="padding:8px 6px;text-align:center">' + rateCell + '</td>'
    + '<td style="padding:8px 6px;text-align:center;font-size:11px;color:var(--text-muted);white-space:nowrap">' + (c.lastContentUpdate || '—') + '</td>'
    + '<td style="padding:8px 6px;text-align:center;white-space:nowrap">'
      + '<button onclick="wstWriteForSite(' + w.id + ')" class="btn btn-sm" style="font-size:10px;padding:3px 7px;background:#7c5cff;color:#fff;border:none;border-radius:4px;vertical-align:middle" title="Mo SEO Writer: site 301 (' + dom + ') + WP key de dang bai cho ' + w.brand + '">✍️ Viết bài</button> '
      + '<button onclick="wstOpenContentConfig(' + w.id + ')" class="btn btn-sm btn-outline" style="font-size:11px;padding:2px 6px;vertical-align:middle" title="Cau hinh noi dung">⚙️</button> '
      + '<button onclick="wstOpenPostsModal(' + w.id + ')" class="btn btn-sm btn-outline" style="font-size:11px;padding:2px 6px;vertical-align:middle" title="Xem tat ca bai viet tren website">📋</button>'
    + '</td>';
}

// Bản ghi 301 HIỆN TẠI (child 301 mới nhất) = nguồn DUY NHẤT cho mọi thao tác nội dung.
// Gốc chỉ để hiển thị tên dự án. Đọc LIVE từ mảng websites -> user đổi 301 thì tool theo ngay.
// Nếu w chính là bản ghi 301 (is301) hoặc chưa có child -> dùng chính w.
function wst301DoneRec(w) {
  if (!w || w.is301 || !w.url) return null;
  try {
    const site = getWstSite(w.id);
    const done = wst301Items(site, w).filter(c => c.status === 'Hoàn thành' && c.destUrl);
    const last = done[done.length - 1];
    if (!last || last.type === 'merge') return null;
    const k = wst301Key(last.destUrl);
    return wst301Kids(w).filter(x => wst301Key(x.url) === k).pop() || null;
  } catch (e) { return null; }
}
function wstCurrent301Site(w){
  if (!w) return w;
  const done = wst301DoneRec(w);
  if (done) return done;
  let current = w;
  let visited = new Set();
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    const kids = websites.filter(x => x.is301 && x.sourceUrl && wstNormalizeUrl(x.sourceUrl) === wstNormalizeUrl(current.url));
    if (!kids.length) break;
    current = kids[kids.length - 1];
  }
  return current;
}

// URL hiện tại (site WordPress thật) = url của bản ghi 301.
function wstCurrentUrl(w){
  var site = wstCurrent301Site(w);
  var u = (site && site.url) || (w && w.url) || '';
  return u.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

// ══ POPUP: danh sách tất cả bài viết trên website ══
var _wstPosts = { wsId: null, domain: '', items: [], sel: {} };   // sel: {urlKey:true}

function wstOpenPostsModal(wsId){
  var w = websites.find(function(x){ return x.id === wsId; });
  if (!w) return;
  wstRestorePostsBody();
  _wstPosts.wsId = wsId;
  _wstPosts.domain = wstCurrentUrl(w);   // site WordPress thật, không phải domain gốc
  _wstPosts.items = [];
  _wstPosts.sel = {};
  ['wstFltType','wstFltIndex','wstFltCat'].forEach(function(id){ var e=document.getElementById(id); if(e) e.value=''; });
  document.getElementById('wstPostsSite').textContent = w.brand + ' (' + _wstPosts.domain + ')';
  document.getElementById('wstPostsSearch').value = '';
  document.getElementById('wstPostsOverlay').classList.add('open');
  wstLoadPosts();
}

function wstTogglePostSel(key, on){ if (on) _wstPosts.sel[key] = true; else delete _wstPosts.sel[key]; wstUpdateSelInfo(); }
function wstToggleAllPosts(on){
  wstFilteredPosts().forEach(function(p){ var k = _wstUrlKey(p.link); if (on) _wstPosts.sel[k] = true; else delete _wstPosts.sel[k]; });
  wstRenderPosts();
}
function wstUpdateSelInfo(){
  var n = Object.keys(_wstPosts.sel).length;
  var b = document.getElementById('wstPostsScanBtn');
  if (b) b.innerHTML = n ? ('✅ Check ' + n + ' link (Serper)') : '✅ Check index (Serper)';
  var cb = document.getElementById('wstPostsCopyBtn');
  if (cb) cb.innerHTML = n ? ('📋 Copy ' + n + ' URL') : '📋 Copy URL đã chọn';
}

// Copy URL các bài ĐÃ CHỌN trong popup danh sách bài viết (không chọn gì -> copy toàn bộ đang hiển thị).
function wstCopySelectedPostUrls(){
  var selKeys = Object.keys(_wstPosts.sel);
  var urls = (selKeys.length
    ? _wstPosts.items.filter(function(p){ return _wstPosts.sel[_wstUrlKey(p.link)]; })
    : wstFilteredPosts()
  ).map(function(p){ return p.link; }).filter(Boolean);
  if (!urls.length){ if (typeof toast === 'function') toast('Không có URL nào để copy', '#e74c3c'); return; }
  var text = urls.join('\n');
  var done = function(){ if (typeof toast === 'function') toast('📋 Đã copy ' + urls.length + ' URL', 'var(--t-success)'); };
  var fallback = function(){
    try {
      var ta = document.createElement('textarea'); ta.value = text;
      ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.focus(); ta.select();
      var ok = document.execCommand('copy'); document.body.removeChild(ta);
      if (ok) done(); else if (typeof toast === 'function') toast('❌ Không copy được', '#e74c3c');
    } catch(e){ if (typeof toast === 'function') toast('❌ Không copy được', '#e74c3c'); }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(fallback);
  else fallback();
}

// Check index các link ĐÃ CHỌN (không chọn gì thì check toàn bộ đang hiển thị) bằng Serper.
async function wstCheckSelectedIndex(){
  if (!wtApiKey){ if(typeof toast==='function') toast('Chưa có Serper API Key — thiết lập trước','#e74c3c'); return; }
  var w = websites.find(function(x){ return x.id === _wstPosts.wsId; });
  if (!w) return;

  var visible = wstFilteredPosts();
  var selKeys = Object.keys(_wstPosts.sel);
  var targets = selKeys.length
    ? visible.filter(function(p){ return _wstPosts.sel[_wstUrlKey(p.link)]; })
    : visible;
  if (!targets.length){ if(typeof toast==='function') toast('Không có link nào để check','#e74c3c'); return; }
  if (!selKeys.length && !confirm('Chưa chọn link nào — check TẤT CẢ ' + targets.length + ' bài đang hiển thị?\n(~' + targets.length + ' credit, còn ' + wtSerperCredits + ')')) return;

  var btn = document.getElementById('wstPostsScanBtn');
  var info = document.getElementById('wstPostsInfo');
  if (btn){ btn.disabled = true; btn.dataset.old = btn.innerHTML; }
  _wstScanAbort = false;

  await wstCheckLinksIndex(targets.map(function(p){ return p.link; }), {
    onProgress: function(cur, tot){
      if (info) info.textContent = '🔎 Đang check ' + cur + '/' + tot + ' · còn ' + wtSerperCredits + ' credit';
      if (btn) btn.innerHTML = '⏳ ' + cur + '/' + tot;
      if (cur % 3 === 0) wstRenderPosts();   // cập nhật dần
    },
    onError: function(m){ if (info) info.textContent = '❌ ' + m; }
  });

  // tính lại thống kê site từ TOÀN BỘ bài (cache)
  wstRecomputeSiteStats(w, _wstPosts.items);
  wstRenderPosts();
  if (typeof renderWsTrack === 'function') renderWsTrack();
  wstRenderContentCards();
  var st = _wstContentStats[w.id];
  if (info && st) info.textContent = 'Đã check ' + (st.checked||0) + '/' + st.postCount + ' bài · index ' + st.indexed + ' · chưa index ' + st.notIndexed;
  if (btn){ btn.disabled = false; btn.innerHTML = btn.dataset.old || '✅ Check index (Serper)'; wstUpdateSelInfo(); }
}

function wstClosePostsModal(){
  document.getElementById('wstPostsOverlay').classList.remove('open');
}

async function wstLoadPosts(){
  var info = document.getElementById('wstPostsInfo');
  var body = document.getElementById('wstPostsBody');
  info.textContent = '⏳ Đang tải bài viết + trang từ ' + _wstPosts.domain + '...';
  body.innerHTML = '';
  try {
    var res = await wstFetchAllContent(_wstPosts.domain);
    if (!res.ok) { info.innerHTML = '❌ ' + res.error; return; }
    _wstPosts.items = Array.isArray(res.items) ? res.items : [];
    wstFillCatFilter();
    // Tính lại thống kê NGAY từ danh sách hiện tại ∩ cache -> gộp bài mới + bài đã check trước đó,
    // báo cáo ngoài đúng tổng thực tế dù chưa bấm check lại.
    var _w = websites.find(function(x){ return x.id === _wstPosts.wsId; });
    if (_w){ wstRecomputeSiteStats(_w, _wstPosts.items); if (typeof renderWsTrack === 'function') renderWsTrack(); }
    var nPost = _wstPosts.items.filter(function(x){ return x._type === 'post'; }).length;
    var nPage = _wstPosts.items.length - nPost;
    info.textContent = 'Tổng ' + _wstPosts.items.length + ' (' + nPost + ' bài viết · ' + nPage + ' trang)' + (res.via === 'browser' ? ' · trực tiếp' : ' · qua VPS');
    wstRenderPosts();
  } catch(e) {
    info.textContent = '❌ Lỗi: ' + e.message;
  }
}

// Đổ danh sách danh mục (unique) vào select lọc, giữ lựa chọn hiện tại nếu còn.
function wstFillCatFilter(){
  var sel = document.getElementById('wstFltCat'); if (!sel) return;
  var cur = sel.value;
  var set = {};
  _wstPosts.items.forEach(function(p){ (p._cats||[]).forEach(function(c){ set[c] = true; }); });
  var cats = Object.keys(set).sort();
  sel.innerHTML = '<option value="">Tất cả danh mục</option>' + cats.map(function(c){ return '<option value="' + c.replace(/"/g,'&quot;') + '">' + c + '</option>'; }).join('');
  if (cats.indexOf(cur) >= 0) sel.value = cur;
}

// Lọc danh sách bài theo tất cả điều khiển trong popup (tiêu đề + loại + index + danh mục).
function wstFilteredPosts(){
  var q  = (document.getElementById('wstPostsSearch').value || '').toLowerCase();
  var ft = (document.getElementById('wstFltType')  || {}).value || '';
  var fi = (document.getElementById('wstFltIndex') || {}).value || '';
  var fc = (document.getElementById('wstFltCat')   || {}).value || '';
  return _wstPosts.items.filter(function(p){
    var t = ((p.title && p.title.rendered) || '').toLowerCase();
    if (q && t.indexOf(q) < 0) return false;
    if (ft && (p._type || 'post') !== ft) return false;
    if (fc && !((p._cats || []).indexOf(fc) >= 0)) return false;
    if (fi){
      var ic = _wstIndexCache[_wstUrlKey(p.link)];
      if (fi === 'unchecked'  && ic) return false;
      if (fi === 'indexed'    && !(ic && ic.indexed)) return false;
      if (fi === 'notindexed' && !(ic && !ic.indexed)) return false;
    }
    return true;
  });
}

function wstRenderPosts(){
  var body = document.getElementById('wstPostsBody');
  var list = wstFilteredPosts();
  if (!list.length) { body.innerHTML = '<tr><td colspan="9" style="padding:18px;text-align:center;color:var(--t-fg-muted)">Không có bài/trang nào</td></tr>'; return; }
  var selHdr = document.getElementById('wstPostsSelAll'); if (selHdr) selHdr.checked = list.length>0 && list.every(function(p){ return _wstPosts.sel[_wstUrlKey(p.link)]; });
  var fInfo = document.getElementById('wstPostsFilterInfo'); if (fInfo) fInfo.textContent = 'Hiện ' + list.length + '/' + _wstPosts.items.length;
  var d10 = function(s){ return s ? String(s).slice(0, 10) : '—'; };
  body.innerHTML = list.map(function(p, i){
    var title = (p.title && p.title.rendered) || '(không tiêu đề)';
    var stColor = p.status === 'publish' ? 'var(--t-success)' : (p.status === 'draft' ? 'var(--t-warn)' : 'var(--t-fg-muted)');
    // Trạng thái index từ cache (đã check Serper chưa)
    var ic = _wstIndexCache[_wstUrlKey(p.link)];
    var idxCell;
    if (!ic) idxCell = '<span style="color:var(--t-fg-muted);font-size:10px">— chưa quét</span>';
    else if (ic.indexed) idxCell = '<span style="color:var(--t-success);font-weight:700;font-size:11px" title="' + (ic.reason||'') + '">✅ Index</span>';
    else idxCell = '<span style="color:var(--t-danger);font-weight:600;font-size:10px" title="' + (ic.reason||'') + '">🚫 ' + (ic.reason||'Chưa index') + '</span>';
    var _k = _wstUrlKey(p.link);
    var isPage = p._type === 'page';
    var catCell = isPage
      ? '<span style="font-size:10px;padding:2px 8px;border-radius:10px;background:rgba(88,166,255,.15);color:var(--t-accent);font-weight:600">📄 Page</span>'
      : ((p._cats && p._cats.length) ? p._cats.join(', ') : '<span style="color:var(--t-fg-muted)">—</span>');
    return '<tr style="border-top:1px solid var(--t-muted)">'
      + '<td style="padding:7px 6px;text-align:center"><input type="checkbox" ' + (_wstPosts.sel[_k] ? 'checked' : '') + ' onchange="wstTogglePostSel(&quot;' + _k + '&quot;, this.checked)"></td>'
      + '<td style="padding:7px 6px;color:var(--t-fg-muted)">' + (i + 1) + '</td>'
      + '<td style="padding:7px 6px"><div style="font-weight:600">' + title + '</div>'
        + '<div style="font-size:10px;color:var(--t-fg-muted);word-break:break-all">' + (p.link || '') + '</div></td>'
      + '<td style="padding:7px 6px;font-size:11px;color:var(--text-muted)">' + catCell + '</td>'
      + '<td style="padding:7px 6px;text-align:center">' + idxCell + '</td>'
      + '<td style="padding:7px 6px;text-align:center;color:var(--t-fg-muted)">' + d10(p.date) + '</td>'
      + '<td style="padding:7px 6px;text-align:center;color:var(--t-fg-muted)">' + d10(p.modified) + '</td>'
      + '<td style="padding:7px 6px;text-align:center"><span style="font-size:10px;padding:2px 7px;border-radius:10px;background:rgba(139,148,158,.15);color:' + stColor + ';font-weight:600">' + (p.status || '?') + '</span></td>'
      + '<td style="padding:7px 6px;text-align:center">'
        + '<a href="' + (p.link || '#') + '" target="_blank" class="btn btn-sm btn-outline" style="font-size:10px;padding:2px 6px">Xem</a></td>'
      + '</tr>';
  }).join('');
}

// Handoff sang SEO Writer: lấy site 301 (url + account + appwppass) từ bản ghi 301.
// Gốc (w.brand) = tên dự án để hiển thị. Credential qua FRAGMENT (#) -> VPS không log.
function wstWriteForSite(wsId){
  var w = websites.find(function(x){ return x.id === wsId; });
  if (!w) return;
  var s301 = wstCurrent301Site(w);           // bản ghi 301: nguồn duy nhất cho url + WP key
  var url = wstCurrentUrl(w);
  var st = (typeof getWstSite === 'function') ? getWstSite(wsId) : null;
  var brand = (st && st.mainKeyword) ? st.mainKeyword : w.brand;   // Từ khóa SEO = thương hiệu (bản sạch); fallback w.brand
  var base = 'https://seo-writer-tool.nthieucloud.shop';
  var qs = [];
  if (url)   qs.push('site='  + encodeURIComponent(url));
  if (brand) qs.push('brand=' + encodeURIComponent(brand));
  var frag = [];
  if (s301 && s301.account)   frag.push('wpu=' + encodeURIComponent(s301.account));
  if (s301 && s301.appwppass) frag.push('wpp=' + encodeURIComponent(s301.appwppass));
  if (!(s301 && s301.appwppass) && typeof toast === 'function')
    toast('⚠️ Site ' + brand + ' chưa có WP App Password (appwppass) — mở nhưng phải nhập tay để đăng', '#e67e22');
  var full = base + (qs.length ? ('/?' + qs.join('&')) : '/') + (frag.length ? ('#' + frag.join('&')) : '');
  wstOpenWriterModal(full, brand + ' (' + url + ')');
}

function wstOpenWriter(domain, brand){
  var base = 'https://seo-writer-tool.nthieucloud.shop';
  var qs = [];
  if (domain) qs.push('site=' + encodeURIComponent(domain));
  if (brand)  qs.push('brand=' + encodeURIComponent(brand));
  wstOpenWriterModal(qs.length ? (base + '/?' + qs.join('&')) : base, brand || 'SEO Writer');
}

// SEO Writer nhúng ngay trong dashboard (iframe popup) — không mở tab riêng nữa.
function wstOpenWriterModal(src, label){
  try{
    var _sp = localStorage.getItem('nt_space') || 'main';
    var _h = src.indexOf('#'), _p = _h < 0 ? src : src.slice(0, _h), _f = _h < 0 ? '' : src.slice(_h);
    if (_p.indexOf('?sp=') < 0 && _p.indexOf('&sp=') < 0) src = _p + (_p.indexOf('?') < 0 ? '?' : '&') + 'sp=' + _sp + _f;
  }catch(e){}
  var ov = document.getElementById('wstWriterOverlay');
  if (!ov) { window.open(src, '_blank'); return; }   // fallback nếu chưa có modal
  var fr = document.getElementById('wstWriterFrame');
  if (fr && fr.src !== src) fr.src = src;
  var nt = document.getElementById('wstWriterNewTab'); if (nt) nt.href = src;
  var lb = document.getElementById('wstWriterSite'); if (lb) lb.textContent = label || 'SEO Writer';
  ov.classList.add('open');
}
function wstCloseWriterModal(){
  var ov = document.getElementById('wstWriterOverlay'); if (ov) ov.classList.remove('open');
  var fr = document.getElementById('wstWriterFrame'); if (fr) fr.src = 'about:blank';   // dừng iframe khi đóng
}

// ══ Tiến trình viết hàng loạt (SEO Writer): 🔄 đang chạy · 🔔 xong ══
var _swProc = { processes: [], running: 0, unseen: 0 };
var _procPopupMode = null;
async function wstPollProcesses(){
  try {
    var r = await fetch('/api/sw-processes');
    _swProc = (await r.json()) || { processes: [], running: 0, unseen: 0 };
  } catch(e){ return; }
  // Icon LUÔN hiển thị; chỉ badge (số) mới bật/tắt theo running / chưa xem
  var cb = document.getElementById('procCircleBadge');
  var nRun = (_swProc.running||0) + (_swProc.img_running||0);
  if (cb){ if (nRun > 0){ cb.style.display='inline-block'; cb.textContent=nRun; } else cb.style.display='none'; }
  var bb = document.getElementById('procBellBadge');
  
  let gscReports = [];
  try { gscReports = JSON.parse(localStorage.getItem('wst_gsc_reports')||'[]'); } catch(e){}
  if (gscReports.length > 3) {
    gscReports = gscReports.slice(0, 3);
    localStorage.setItem('wst_gsc_reports', JSON.stringify(gscReports));
  }
  var gscUnseen = gscReports.filter(rep => !rep.seen).length;
  var totalUnseen = (_swProc.unseen||0) + gscUnseen;
  
  if (bb){ if (totalUnseen > 0){ bb.style.display='inline-block'; bb.textContent=totalUnseen; } else bb.style.display='none'; }
  if (_procPopupMode) wstRenderProcPopup();
}
function wstToggleProcPopup(mode){
  var pop = document.getElementById('procPopup');
  if (_procPopupMode === mode){ pop.style.display='none'; _procPopupMode=null; return; }
  _procPopupMode = mode;
  wstRenderProcPopup();
  pop.style.display = 'block';
  if (mode === 'bell'){   // xem chuông = đánh dấu đã xem -> xóa badge
    fetch('/api/sw-processes-seen', { method:'POST' }).then(function(){ setTimeout(wstPollProcesses, 300); }).catch(function(){});
    // Mark GSC reports as seen
    let gscReports = [];
    try { gscReports = JSON.parse(localStorage.getItem('wst_gsc_reports')||'[]'); } catch(e){}
    gscReports.forEach(r => r.seen = true);
    localStorage.setItem('wst_gsc_reports', JSON.stringify(gscReports));
  }
}
function _wstEsc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
var _WST_IMG_ST = {
  done: { icon: '✅', bd: '#2ea043', tip: 'đủ ảnh' },
  running: { icon: '🎨', bd: 'var(--t-warn)', tip: 'đang vẽ ảnh' },
  waiting: { icon: '⏳', bd: 'var(--t-border)', tip: 'chờ làm ảnh' },
  failed: { icon: '❌', bd: 'var(--t-danger)', tip: 'làm ảnh lỗi 3 lần' }
};
function _wstKwChips(p){
  var kws = (p.keywords||[]).filter(Boolean);
  if (!kws.length) return '';
  var per = (p.img && p.img.per) || {};
  var chips = kws.map(function(k){
    var im = per[k], st = im && _WST_IMG_ST[im.state];
    var tip = st ? ' title="' + st.tip + ' · ' + im.done + '/' + im.total + ' ảnh"' : '';
    return '<span' + tip + ' style="display:inline-block;background:var(--t-subtle3);border:1px solid ' + (st ? st.bd : 'var(--t-border)') + ';border-radius:10px;padding:1px 7px;margin:2px 3px 0 0;font-size:10.5px;color:var(--t-fg)">' + (st ? st.icon + ' ' : '') + _wstEsc(k) + (im && im.state !== 'done' && im.total ? ' <span style="color:var(--t-fg-muted)">' + im.done + '/' + im.total + '</span>' : '') + '</span>';
  }).join('');
  return '<div style="margin-top:5px;line-height:1.5">' + chips + '</div>';
}
function _wstImgLine(p){
  var im = p.img; if (!im) return '';
  if (!im.pending) return '<div style="font-size:11px;color:var(--t-success);margin-top:2px">🖼️ Đủ ảnh ' + im.done + '/' + im.articles + ' bài</div>';
  var st = im.paused ? '⏸ đang tạm dừng'
    : (!im.available && im.resume_at ? '⏳ mọi hồ sơ hết lượt — chạy lại ' + new Date(im.resume_at*1000).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'})
    : (!im.available ? '⚪ chưa có hồ sơ Chạy nền' : '🎨 đang làm'));
  return '<div style="font-size:11px;color:var(--t-warn);margin-top:2px">🖼️ Làm ảnh: ' + im.done + '/' + im.articles + ' bài đủ ảnh · ' + st + '</div>';
}
function wstRenderProcPopup(){
  var pop = document.getElementById('procPopup'); if (!pop || !_procPopupMode) return;
  var running = _procPopupMode === 'running';
  var list = (_swProc.processes||[]).filter(function(p){
    if (running) return p.status==='running' || (p.status==='done' && p.img && p.img.pending > 0);
    return p.status==='done'||p.status==='cancelled';
  });
  var head = running ? ('🔄 Đang chạy ngầm (' + list.length + ')') : ('🔔 Tiến trình & Báo cáo');
  var rows = list.length ? list.map(function(p){
    var prog = (p.done||0) + '/' + (p.total||0) + ' bài';
    var site = _wstEsc(p.site || '');
    var siteLine = site ? '<div style="font-size:11px;color:var(--t-accent);font-weight:600;margin-bottom:1px">🌐 ' + site + '</div>' : '';
    var kwLine = _wstKwChips(p);
    if (running && p.status !== 'running')
      return '<div onclick="wstOpenBatchHistory()" style="padding:9px 12px;border-top:1px solid var(--t-muted);cursor:pointer" onmouseover="this.style.background=&quot;var(--t-subtle3)&quot;" onmouseout="this.style.background=&quot;&quot;">' + siteLine + '<div style="font-size:11px;color:var(--t-fg-muted)">✅ Viết xong ' + prog + '</div>' + _wstImgLine(p) + kwLine + '</div>';
    if (running)
      return '<div style="padding:9px 12px;border-top:1px solid var(--t-muted)">' + siteLine + '<div style="font-size:11px;color:var(--t-fg-muted);display:flex;justify-content:space-between;align-items:center;gap:8px"><span>⏳ ' + prog + ' · bắt đầu ' + (p.created_at||'').slice(5,16) + '</span><button onclick="event.stopPropagation();wstCancelProcess(&quot;' + p.id + '&quot;)" style="background:var(--t-danger-bg);color:var(--t-danger);border:1px solid var(--t-danger);border-radius:6px;padding:2px 8px;font-size:11px;cursor:pointer;white-space:nowrap">⏸ Tạm ngưng</button></div>' + kwLine + '</div>';
    if (p.status === 'cancelled')
      return '<div style="padding:9px 12px;border-top:1px solid var(--t-muted)">' + siteLine + '<div style="font-size:11px;color:var(--t-danger)">🚫 Đã hủy · ' + prog + ' xong trước khi dừng</div>' + kwLine + '</div>';
    return '<div onclick="wstOpenBatchHistory()" style="padding:9px 12px;border-top:1px solid var(--t-muted);cursor:pointer" onmouseover="this.style.background=&quot;var(--t-subtle3)&quot;" onmouseout="this.style.background=&quot;&quot;">' + siteLine + '<div style="font-size:11px;color:#7c5cff">✅ ' + prog + ' xong · bấm mở Lịch sử thêm ảnh →</div>' + _wstImgLine(p) + kwLine + '</div>';
  }).join('') : '<div style="padding:16px;text-align:center;color:var(--t-fg-muted)">Không có</div>';
  
  if (!running) {
    let gscReports = [];
    try { gscReports = JSON.parse(localStorage.getItem('wst_gsc_reports')||'[]'); } catch(e){}
    if (gscReports.length > 3) {
      gscReports = gscReports.slice(0, 3);
      localStorage.setItem('wst_gsc_reports', JSON.stringify(gscReports));
    }
    if (gscReports.length > 0) {
       var gscRows = gscReports.map(function(r, idx){
         var time = new Date(r.date).toLocaleString('vi-VN');
         var shortText = 'Đồng bộ GSC: ' + r.totalSuccess + '/' + r.totalScanned + ' web thành công';
         return '<div onclick="wstShowGscReportDetails(' + idx + ')" style="padding:9px 12px;border-top:1px solid var(--t-muted);cursor:pointer" onmouseover="this.style.background=&quot;var(--t-subtle3)&quot;" onmouseout="this.style.background=&quot;&quot;">' +
           '<div style="font-size:12px;color:var(--t-success);font-weight:600">📊 ' + shortText + '</div>' +
           '<div style="font-size:11px;color:var(--t-fg-muted)">' + time + ' · Bấm để xem chi tiết →</div>' +
           '</div>';
       }).join('');
       rows = '<div style="padding:6px 12px;font-size:11px;color:var(--t-fg-muted);background:var(--t-subtle)">BÁO CÁO GSC</div>' + gscRows + 
              '<div style="padding:6px 12px;font-size:11px;color:var(--t-fg-muted);background:var(--t-subtle)">TIẾN TRÌNH SEO WRITER</div>' + rows;
    }
  }
  
  pop.innerHTML = '<div style="padding:10px 12px;font-weight:700;border-bottom:1px solid var(--t-border);display:flex;justify-content:space-between">'
    + '<span>' + head + '</span><span onclick="wstToggleProcPopup(&quot;' + _procPopupMode + '&quot;)" style="cursor:pointer;color:var(--t-fg-muted)">✕</span></div>' + rows;
}

async function wstCancelProcess(pid){
  if(!confirm('Hủy các bài CÒN LẠI (chưa chạy) của tiến trình này?\nBài ĐÃ XONG giữ nguyên, không mất gì.\nKhông thể hoàn tác. Tiếp tục?')) return;
  try{
    var r = await fetch('/api/sw-cancel-process/'+encodeURIComponent(pid), {method:'POST'});
    await r.json();
  }catch(e){}
  wstPollProcesses();
}

function wstShowGscReportDetails(idx) {
  let gscReports = [];
  try { gscReports = JSON.parse(localStorage.getItem('wst_gsc_reports')||'[]'); } catch(e){}
  const r = gscReports[idx];
  if (!r) return;
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px)';
  overlay.onclick = e=>{ if(e.target===overlay) overlay.remove(); };
  
  let html = `<div style="background:var(--bg-secondary);color:var(--text-color);border:1px solid var(--border-color);border-radius:12px;padding:24px;width:600px;max-width:95vw;max-height:85vh;overflow-y:auto;box-shadow:0 8px 32px rgba(0,0,0,.5);font-size:13px">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;border-bottom:1px solid var(--border-color);padding-bottom:10px">
      <div style="font-weight:700;font-size:16px">📊 Báo cáo đồng bộ GSC</div>
      <button onclick="this.parentElement.parentElement.parentElement.remove()" style="background:none;border:none;cursor:pointer;font-size:20px;color:var(--text-muted)">×</button>
    </div>
    
    <div style="margin-bottom:15px;font-size:14px">
      <b>Tổng quan:</b> Đã quét thành công <span style="color:var(--t-success);font-weight:bold">${r.totalSuccess}/${r.totalScanned}</span> website.
      <br><span style="font-size:11px;color:var(--text-muted)">Thời gian: ${new Date(r.date).toLocaleString('vi-VN')}</span>
    </div>`;
    
    if (r.notOnGsc && r.notOnGsc.length > 0) {
      html += `<div style="margin-bottom:15px">
        <b style="color:#e67e22">1. Web có trên Tool nhưng KHÔNG CÓ trên GSC (${r.notOnGsc.length}):</b>
        <ul style="margin-top:5px;padding-left:20px;color:var(--text-muted);max-height:100px;overflow-y:auto">
          ${r.notOnGsc.map(w => `<li>${w.url || w.id}</li>`).join('')}
        </ul>
      </div>`;
    }
    
    if (r.rateLimitAnalytics && r.rateLimitAnalytics.length > 0) {
      html += `<div style="margin-bottom:15px">
        <b style="color:#e74c3c">2. Lỗi Rate Limit (429) khi kéo Analytics (${r.rateLimitAnalytics.length}):</b>
        <ul style="margin-top:5px;padding-left:20px;color:var(--text-muted);max-height:100px;overflow-y:auto">
          ${r.rateLimitAnalytics.map(url => `<li>${url}</li>`).join('')}
        </ul>
      </div>`;
    }

    if (r.rateLimitInspect && r.rateLimitInspect.length > 0) {
      html += `<div style="margin-bottom:15px">
        <b style="color:#e74c3c">3. Lỗi Rate Limit (429) khi Inspect URL (${r.rateLimitInspect.length}):</b>
        <ul style="margin-top:5px;padding-left:20px;color:var(--text-muted);max-height:100px;overflow-y:auto">
          ${r.rateLimitInspect.map(url => `<li>${url}</li>`).join('')}
        </ul>
      </div>`;
    }

    if (r.onGscNotOnTool && r.onGscNotOnTool.length > 0) {
      html += `<div style="margin-bottom:15px">
        <b style="color:#3498db">4. Web có trên GSC nhưng CHƯA THÊM vào Tool (${r.onGscNotOnTool.length}):</b>
        <div style="font-size:11px;color:var(--text-muted);margin-bottom:4px">Bao gồm cả các http, https, url-prefix, domain properties...</div>
        <ul style="margin-top:5px;padding-left:20px;color:var(--text-muted);max-height:150px;overflow-y:auto;background:rgba(0,0,0,0.2);padding:10px 10px 10px 30px;border-radius:6px">
          ${r.onGscNotOnTool.map(url => `<li style="margin-bottom:3px">${url}</li>`).join('')}
        </ul>
      </div>`;
    }
    
  html += `</div>`;
  overlay.innerHTML = html;
  document.body.appendChild(overlay);
}
function wstOpenBatchHistory(){
  var pop = document.getElementById('procPopup'); if (pop) pop.style.display='none';
  _procPopupMode = null;
  wstOpenWriterModal('https://seo-writer-tool.nthieucloud.shop/?history=1', 'Lịch sử bài viết');
}
setInterval(wstPollProcesses, 7000);
setTimeout(wstPollProcesses, 1500);

function wstOpenContentConfig(wsId){
  var w = websites.find(function(x){ return x.id === wsId; });
  if (typeof toast === 'function') toast('Cau hinh noi dung cho ' + (w ? w.brand : '') + ' — mo o buoc tich hop WP key', '#e67e22');
}

let _wstSelectedWsId = null;

// wtApiKey and wtSerperCredits declared at the top of the file
function openWstApiSettings() {
  const overlay = document.createElement('div');
  overlay.id = 'wstApiModal';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:9999;display:flex;align-items:center;justify-content:center';
  overlay.innerHTML = `<div class="modal" style="border-radius:12px;padding:24px;width:400px;max-width:95vw;box-shadow:0 8px 32px rgba(0,0,0,.2)">
    <div style="font-weight:700;font-size:15px;margin-bottom:8px">🔑 Thiết lập API Serper.dev</div>
    <div style="font-size:12px;color:var(--text-muted);margin-bottom:12px;line-height:1.5">Nhập API Key cung cấp bởi <a href="https://serper.dev" target="_blank" style="color:var(--blue)">Serper.dev</a>. Đăng ký mới sẽ được tặng ngay 2.500 lượt miễn phí.</div>
    <div id="wstApiShared" style="font-size:12px;margin-bottom:12px;line-height:1.5;padding:8px 10px;border-radius:8px;background:rgba(52,152,219,.12);color:var(--text)">🔗 Key Serper và số dư token <b>dùng chung cho mọi tài khoản</b> Dashboard — lưu ở đây là tài khoản khác cũng dùng key này.</div>
    <div class="form-group" style="margin-bottom:12px"><label>Serper.dev API Key</label>
      <input type="text" id="wstApiInput" value="${wtApiKey}" style="width:100%" placeholder="Nhập API Key...">
    </div>
    <div class="form-group" style="margin-bottom:16px"><label>Số dư Token hiện hành</label>
      <div style="font-size:11px;color:#aaa;margin-bottom:4px">Nhập "Credits left" trên web Serper để bảng đếm ngược trừ lùi giúp bạn mỗi khi quét.</div>
      <input type="number" id="wstApiCreditsInput" value="${wtSerperCredits}" style="width:100%" placeholder="Vd: 2500">
    </div>
    <hr style="border:0; border-top:1px solid var(--gray-border); margin:15px 0;">
    <div style="font-weight:700;font-size:14px;margin-bottom:8px;color:#2980b9">🤖 Báo cáo Telegram (Auto Check Rank)</div>
    <div class="form-group" style="margin-bottom:12px"><label>Bot Token</label>
      <input type="password" id="wstTeleToken" value="${localStorage.getItem('tele_token_rank') || ''}" style="width:100%" placeholder="Nhập Bot Token...">
    </div>
    <div class="form-group" style="margin-bottom:16px"><label>Chat ID</label>
      <div style="display:flex;gap:6px">
        <input type="text" id="wstTeleChatId" value="${localStorage.getItem('tele_chat_id_rank') || ''}" style="flex:1" placeholder="Nhập Chat ID...">
        <button onclick="testTeleRank()" class="btn btn-sm btn-outline" style="border-color:var(--success);color:var(--success)">🔔 Test</button>
      </div>
    </div>
    <div style="display:flex;justify-content:space-between">
      <button onclick="document.getElementById('wstApiModal').remove()" class="btn btn-outline">Huỷ</button>
      <button onclick="saveWstApiSettings()" class="btn btn-primary">✓ Lưu</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
}

async function sendToTelegramRank(msg) {
    const t = localStorage.getItem('tele_token_rank'), c = localStorage.getItem('tele_chat_id_rank');
    if(!t || !c) return false;
    try {
        const res = await fetch(`https://api.telegram.org/bot${t}/sendMessage`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: c, text: msg, parse_mode: 'HTML', disable_web_page_preview: true })
        });
        return res.ok;
    } catch(e) { return false; }
}

async function testTeleRank() {
    const tInput = document.getElementById('wstTeleToken').value.trim();
    const cInput = document.getElementById('wstTeleChatId').value.trim();
    if(!tInput || !cInput) { alert("Vui lòng điền đủ Token và Chat ID trước khi test!"); return; }
    
    // Tạm thời lưu để test
    const oldT = localStorage.getItem('tele_token_rank'), oldC = localStorage.getItem('tele_chat_id_rank');
    localStorage.setItem('tele_token_rank', tInput);
    localStorage.setItem('tele_chat_id_rank', cInput);
    
    const ok = await sendToTelegramRank('<b>🔔 Test thành công!</b>\nTool Quản lý công việc đã kết nối được với Telegram của sếp.');
    if(ok) alert("✅ Bot đã gửi tin nhắn test thành công! Sếp kiểm tra Telegram nhé.");
    else {
        alert("❌ Lỗi! Sếp kiểm tra lại Token hoặc Chat ID xem đúng chưa nhé.");
        // Khôi phục nếu lỗi
        if(oldT) localStorage.setItem('tele_token_rank', oldT); else localStorage.removeItem('tele_token_rank');
        if(oldC) localStorage.setItem('tele_chat_id_rank', oldC); else localStorage.removeItem('tele_chat_id_rank');
    }
}
function saveWstApiSettings() {
  wtApiKey = document.getElementById('wstApiInput').value.trim();
  wtSerperCredits = parseInt(document.getElementById('wstApiCreditsInput').value) || 0;
  localStorage.setItem('wt_valueserp_api_key', wtApiKey);
  localStorage.setItem('wt_serper_credits_left', wtSerperCredits);
  
  localStorage.setItem('tele_token_rank', document.getElementById('wstTeleToken').value.trim());
  localStorage.setItem('tele_chat_id_rank', document.getElementById('wstTeleChatId').value.trim());
  
  document.getElementById('wstApiModal').remove();
  toast('✓ Đã lưu cấu hình API & Telegram');
  wstSharedSerperSave().then(ok => { toast(ok ? '🔗 Đã lưu key Serper dùng chung cho mọi tài khoản' : '⚠ Chưa lưu được key Serper dùng chung lên máy chủ — bấm Lưu lại', ok ? '#27ae60' : '#e74c3c'); });
  wstUpdateAPIUsage();
}

async function wstUpdateAPIUsage() {
    if(!wtApiKey) return;
    wstSharedSerperCredits();
    try {
        const bdg = document.getElementById('wstApiBadge');
        if(!bdg) return;
        bdg.style.display='inline-block';
        if(wtSerperCredits > 0) bdg.innerText = `💎 Tokens: ${wtSerperCredits}`;
        else bdg.innerText = `💎 Serper: Đang kiểm tra...`;

        const urls = ['https://google.serper.dev/account', 'https://api.serper.dev/account'];
        for(let u of urls) {
            try {
                const res = await fetch(u, { headers: { 'X-API-KEY': wtApiKey } });
                if(res.ok) {
                    const data = await res.json();
                    let bestVal = data.credits_remaining || data.creditsLeft || data.available || data.remaining || data.creditsRemaining || data.balance;
                    if(bestVal !== undefined) {
                        wtSerperCredits = parseInt(bestVal);
                        localStorage.setItem('wt_serper_credits_left', wtSerperCredits);
                        wstSharedSerperCredits();
                        bdg.innerText = `💎 Tokens: ${wtSerperCredits}`;
                        break;
                    }
                }
            } catch(e2) {}
        }
    }catch(e){}
}

function wstSaveKeyword(wsId, kw) {
  let site = getWstSite(wsId);
  if(!site){ siteTracking.push({wsId,entries:[]}); site=getWstSite(wsId); }
  site.mainKeyword = kw;
  saveWsTrack(wsId);
  renderWsTrack();
}

function wstRankChainDomains(w) {
  const cur = wstCurrent301Site(w) || w;
  const out = [];
  const add = (u) => {
    const d = wstNormalizeUrl(u).replace(/\/.*$/, '').replace(/^www\./, '');
    if (d && d.includes('.') && !out.includes(d)) out.push(d);
  };
  const chain = getWstRedirectChainBackward(cur);
  chain.forEach(x => add(x.url));
  const tail = chain[chain.length - 1];
  if (tail && tail.is301 && tail.sourceUrl) add(tail.sourceUrl);
  add(w.url);
  return out;
}

function wstRankHostOf(link) {
  try { return new URL(link).hostname.toLowerCase().replace(/^www\./, ''); }
  catch (e) { return String(link || '').toLowerCase().replace(/^https?:\/\//, '').replace(/[\/?#].*$/, '').replace(/^www\./, ''); }
}

function wstRankChainHits(domains, organicD, organicM) {
  const hits = domains.map(d => ({ d, pc: null, mb: null }));
  const scan = (list, key) => (list || []).forEach(r => {
    const h = wstRankHostOf(r.link);
    let m = null;
    hits.forEach(x => { if ((h === x.d || h.endsWith('.' + x.d)) && (!m || x.d.length > m.d.length)) m = x; });
    if (m && m[key] == null) m[key] = r.position;
  });
  scan(organicD, 'pc');
  scan(organicM, 'mb');
  return hits.filter(x => x.pc != null || x.mb != null);
}

async function wstFetchRank(wsId, opt) {
  const useChain = !!(opt && opt.chain);
  const w = websites.find(x => x.id === wsId);
  let site = getWstSite(wsId);
  
  // Từ khóa tìm kiếm mặc định lấy theo w.brand (của web gốc)
  const keyword = (site && site.mainKeyword) ? site.mainKeyword : (w ? w.brand : '');
  
  if(w && wstIsCMB(w)) return {cmb: true, keyword, rank: 'CMB'};   // đang cấu hình bot -> không tốn API
  if(!w || !keyword) return {error: "Chua c\u00f3 t\u1eeb kh\u00f3a", keyword: ''};
  const ext = !!(opt && opt.src && opt.src.mode === 'ext');
  const OUT = ext ? 'Out 30' : 'Out 100';
  if(!ext && !wtApiKey) return {error: "Chua c\u00f3 API Key", keyword};

  const url = 'https://google.serper.dev/search';
  const headers = { 'X-API-KEY': wtApiKey, 'Content-Type': 'application/json' };
  
  const bodyD = JSON.stringify({ q: keyword, gl: 'vn', hl: 'vi', location: 'Vietnam', device: 'desktop', num: 100 });
  const bodyM = JSON.stringify({ q: keyword, gl: 'vn', hl: 'vi', location: 'Vietnam', device: 'mobile', num: 100 });
  
  try {
    let dataD, dataM;
    if (ext) {
      let tu = w.url;
      if (!w.is301) { const k = websites.filter(x=>x.is301&&x.sourceUrl&&((x.sourceUrl===w.url||x.sourceUrl===(w.url||'').replace(/\/$/,'')) || (x.sourceUrl===w.brand))); if (k.length) tu = k[k.length-1].url || k[k.length-1].sourceUrl || w.url; }
      const stop = useChain ? [] : [(tu||'').replace(/^https?:\/\//,'').replace(/\/(.*)$/,'').toLowerCase().replace(/^www\./,'')];
      const r = await NTH.serp(opt.src.wid, { q: keyword, pages: 3, stop }, opt.onProg, opt.isCancel);
      if (r.error) return { error: r.error, keyword, ext: true, cancelled: !!r.cancelled };
      dataD = { organic: r.items.map(x => ({ position: x.pos, link: x.url, title: x.title })) };
      dataM = { organic: [] };
    } else {
    const [resD, resM] = await Promise.all([
        fetch(url, { method: 'POST', headers, body: bodyD }),
        fetch(url, { method: 'POST', headers, body: bodyM })
    ]);
    dataD = await resD.json();
    dataM = await resM.json();
    
    if(dataD.message === "Unauthorized." || dataD.statusCode === 403) {
        return {error: "API Key bị sai hoặc đã hết lượt!"};
    }
    }
    
    let costD = ext ? 0 : (dataD.credits || 0);
    let costM = ext ? 0 : (dataM.credits || 0);
    if(!ext && dataD.organic && !costD) costD = 1;
    if(!ext && dataM.organic && !costM) costM = 1;
    
    let totalCost = costD + costM;
    if(totalCost > 0) {
        wtSerperCredits = Math.max(0, wtSerperCredits - totalCost);
        localStorage.setItem('wt_serper_credits_left', wtSerperCredits);
        wstUpdateAPIUsage();
    }
    
    // Find rank by matching url domain (or its latest 301 target)
    // If w.is301=true, w.url is already the 301 target URL - use it directly
    // Otherwise find child 301 websites whose sourceUrl = w.url
    let targetUrl = w.url;
    if(!w.is301) {
      const kids = websites.filter(x=>x.is301&&x.sourceUrl&&((x.sourceUrl===w.url||x.sourceUrl===(w.url||'').replace(/\/$/,'')) || (x.sourceUrl===w.brand)));
      const latest301 = kids.length ? kids[kids.length-1] : null;
      if(latest301) targetUrl = latest301.url || latest301.sourceUrl || w.url;
    }
    const cleanMainDom = (targetUrl||'').replace(/^https?:\/\//,'').replace(/\/(.*)$/,'').toLowerCase();
    
    let rankD = null;
    if(dataD.organic) {
      for(let res of dataD.organic) {
        if((res.link||'').toLowerCase().includes(cleanMainDom)) {
          rankD = res.position;
          break;
        }
      }
    }
    
    let rankM = null;
    if(dataM.organic) {
      for(let res of dataM.organic) {
        if((res.link||'').toLowerCase().includes(cleanMainDom)) {
          rankM = res.position;
          break;
        }
      }
    }
    
    let chainDomains = null, chainHits = null, rankVia = '';
    if (useChain) {
      chainDomains = wstRankChainDomains(w);
      chainHits = wstRankChainHits(chainDomains, dataD.organic, dataM.organic);
      rankD = null; rankM = null;
      let best = null;
      chainHits.forEach(x => {
        if (x.pc != null && (rankD == null || x.pc < rankD)) rankD = x.pc;
        if (x.mb != null && (rankM == null || x.mb < rankM)) rankM = x.mb;
        const b = Math.min(x.pc == null ? 999 : x.pc, x.mb == null ? 999 : x.mb);
        if (!best || b < best.b) best = { b, d: x.d };
      });
      rankVia = best ? best.d : '';
    }

    let finalRankStr = null;
    if(rankD && rankM) {
        if(rankD <= rankM) finalRankStr = rankD + " <span style='font-size:9px;color:var(--text-muted)'>(PC)</span>";
        else finalRankStr = rankM + " <span style='font-size:9px;color:var(--text-muted)'>(MB)</span>";
    } else if(rankD) {
        finalRankStr = rankD + " <span style='font-size:9px;color:var(--text-muted)'>(PC)</span>";
    } else if(rankM) {
        finalRankStr = rankM + " <span style='font-size:9px;color:var(--text-muted)'>(MB)</span>";
    }
    
    // auto save to latest entry or new entry for today
    const tbDay = todayVN();
    site = getWstSite(wsId) || site;
    if(!site.entries) site.entries = [];
    const entries = site.entries.slice().sort((a,b)=>b.date.localeCompare(a.date));
    let last = entries[0];
    
    if(!(last && last.date === tbDay)) {
      last = {id:'wste'+Date.now(), date:tbDay, rank: '', indexed: wstIdxGsc(last), moBot:site.moBot||'Mở', note:''};
      site.entries.push(last);
    }
    last.rank = finalRankStr || OUT;
    if (useChain) { last.rankChain = chainHits; last.rankChainAll = chainDomains; last.rankVia = rankVia; }
    else { delete last.rankChain; delete last.rankChainAll; delete last.rankVia; }
    saveWsTrack(wsId);
    const chainLog = useChain ? ` · chuỗi 301 (${chainDomains.length} domain): ${chainHits.length ? chainHits.map(x => x.d + ' PC ' + (x.pc || '-') + '/MB ' + (x.mb || '-')).join(', ') : 'không domain nào lọt top ' + (ext ? 30 : 100)}` : '';
    wstAddChangelog(wsId, 'rank_check', `Check rank ${ext ? 'tiện ích (máy ' + opt.src.label + ', top 30 desktop)' : 'Serper'} từ khóa: "${keyword}" - Hạng: ${finalRankStr || OUT}${chainLog}`);
    return {success: true, rank: finalRankStr || OUT, rankD, rankM, keyword, chain: useChain, chainDomains, chainHits, rankVia, ext};
  } catch(e) {
    return {error: "Lỗi kết nối API"};
  }
}

function wstFormatRankUI(rankStr) {
    if(!rankStr) return '<span style="color:var(--text-muted)">N/A</span>';
    if(typeof rankStr !== 'string') rankStr = rankStr.toString();
    if(/^Out \d+$/.test(rankStr)) return '<span style="color:#7f8c8d;background:#f1f2f6;padding:2px 6px;border-radius:4px;font-size:11px">' + rankStr + '</span>';
    
    let isError = rankStr.includes('Lỗi') || rankStr.includes('API');
    if(isError) return rankStr; 

    let rawNum = parseInt(rankStr.replace(/<[^>]*>?/gm, ''));
    if(isNaN(rawNum)) return rankStr; 
    
    let deviceSuffix = rankStr.includes('MB') ? '(MB)' : rankStr.includes('PC') ? '(PC)' : rankStr.includes('GSC') ? '(GSC)' : '';
    let isGsc = rankStr.includes('GSC');
    if (isGsc) {
      let gscVal = parseFloat(rankStr.replace(/<[^>]*>?/gm, ''));
      let displayVal = isNaN(gscVal) ? rankStr.replace(' (GSC)', '') : gscVal.toFixed(1);
      return `<span style="border:1px solid rgba(41, 128, 185, 0.4);color:#2980b9;background:rgba(41, 128, 185, 0.1);padding:1px 5px;border-radius:4px;font-weight:600;display:inline-block;font-size:11px" title="Thứ hạng từ GSC (không tốn token)">${displayVal} <span style="font-size:8px;font-style:italic;opacity:0.8">GSC</span></span>`;
    }
    
    let color = "#fff";
    let bg = "#95a5a6";
    if(rawNum >= 1 && rawNum <= 10) bg = "#27ae60"; // Green
    else if(rawNum >= 11 && rawNum <= 20) bg = "#2980b9"; // Blue
    else if(rawNum >= 21 && rawNum <= 50) bg = "#e67e22"; // Orange
    else if(rawNum >= 51 && rawNum <= 100) bg = "#7f8c8d"; // Gray

    return `<span style="background:${bg};color:${color};padding:2px 6px;border-radius:4px;font-weight:700;display:inline-block">${rawNum} <span style="font-size:9px;opacity:0.8">${deviceSuffix}</span></span>`;
}

function wstRankChainPref() { try { return localStorage.getItem('wt_rank_chain') === '1'; } catch (e) { return false; } }

function wstRankChainCellHtml(last, w) {
  if (!last || !Array.isArray(last.rankChainAll) || /Lỗi/.test(String(last.rank || ''))) return '';
  const hits = Array.isArray(last.rankChain) ? last.rankChain : [];
  const tip = 'Check cả chuỗi 301 (' + last.rankChainAll.length + ' domain): ' + last.rankChainAll.join(' → ') + '\n' +
    (hits.length ? hits.map(x => x.d + ': PC ' + (x.pc || '—') + ' · MB ' + (x.mb || '—')).join('\n') : 'Không domain nào lọt top 100');
  const cur = wstCurrentUrl(w).replace(/^www\./, '');
  const via = last.rankVia && last.rankVia !== cur ? last.rankVia : '';
  const txt = via ? '🔗 ' + via : ('🔗 chuỗi ' + last.rankChainAll.length + (hits.length > 1 ? ' · ' + hits.length + ' lọt top' : ''));
  return `<div style="font-size:9px;font-weight:500;color:${via ? '#f39c12' : 'var(--text-muted)'};margin-top:2px;max-width:110px;margin-left:auto;margin-right:auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:help" title="${escHtmlAttr(tip)}">${escHtmlAttr(txt)}</div>`;
}

function escHtmlAttr(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function wstBulkCheckRank() {
  if(!_wstSelected || !_wstSelected.size) { toast("Vui lòng tick chọn website cần check rank!", "#e67e22"); return; }
  const old = document.getElementById('wstRankOptModal');
  if (old) old.remove();
  const n = _wstSelected.size;
  const m = document.createElement('div');
  m.id = 'wstRankOptModal';
  m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9998;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
  m.innerHTML = `
    <div style="background:var(--card-bg,#1e2530);color:var(--text,#e6e6e6);border:1px solid var(--gray-border,#34495e);border-radius:10px;padding:18px 20px;width:100%;max-width:440px;box-shadow:0 10px 30px rgba(0,0,0,.5)">
      <div style="font-size:15px;font-weight:700;margin-bottom:6px">Check Rank</div>
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:14px">${n} web đã chọn</div>
      <label style="display:flex;gap:10px;align-items:flex-start;cursor:pointer;font-size:13px;line-height:1.45;padding:10px;border:1px solid var(--gray-border,#34495e);border-radius:8px">
        <input type="checkbox" id="wstRankChainChk" ${wstRankChainPref() ? 'checked' : ''} style="margin-top:3px;width:16px;height:16px;flex-shrink:0">
        <span><b>Check cả chuỗi 301</b><br><span style="font-size:11px;color:var(--text-muted)">Domain nào trong chuỗi 301 hiện tại (web gốc → các domain 301) xuất hiện trong top 100 cũng được tính hạng, kèm báo cụ thể domain nào ở vị trí nào. Không tốn thêm lượt.</span></span>
      </label>
      ${NTH.srcBox('rank', 'Serper: mỗi web 2 lượt (PC + Mobile), top 100. Tiện ích: tìm Google thật trên máy đã chọn, top 30, chỉ desktop, không tốn credit.')}
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
        <button id="wstRankOptCancel" class="btn btn-sm btn-outline">Huỷ</button>
        <button id="wstRankOptGo" class="btn btn-sm" style="background:#e67e22;color:#fff;border:none">Bắt đầu check</button>
      </div>
    </div>`;
  document.body.appendChild(m);
  NTH.fillSrc('rank');
  const close = () => m.remove();
  m.addEventListener('click', (e) => { if (e.target === m) close(); });
  document.getElementById('wstRankOptCancel').onclick = close;
  document.getElementById('wstRankOptGo').onclick = () => {
    const chain = document.getElementById('wstRankChainChk').checked;
    const src = NTH.readSrc('rank');
    if (src.mode === 'serper' && !wtApiKey) { toast("Vui lòng thiết lập ValueSERP API Key trước!", "#e74c3c"); openWstApiSettings(); return; }
    if (src.mode === 'ext' && !src.wid) { toast("Chưa có máy nào chạy tiện ích — bấm 🤖 Tiện ích để kết nối", "#e74c3c"); return; }
    try { localStorage.setItem('wt_rank_chain', chain ? '1' : '0'); } catch (e) {}
    close();
    wstRunBulkCheckRank({ chain, src });
  };
  document.getElementById('wstRankOptGo').focus();
}

async function wstRunBulkCheckRank(opt) {
  const useChain = !!(opt && opt.chain);
  const src = (opt && opt.src) || { mode: 'serper' };
  const ext = src.mode === 'ext';
  const OUT = ext ? 'Out 30' : 'Out 100';
  if(!_wstSelected || !_wstSelected.size) { toast("Vui lòng tick chọn website cần check rank!", "#e67e22"); return; }
    
  const selectedWsIds = Array.from(_wstSelected);
  const allTrackedWs = selectedWsIds.map(id => websites.find(w => w.id === id)).filter(Boolean);
  
  if(!ext && !wtApiKey) { toast("Vui lòng thiết lập ValueSERP API Key trước!", "#e74c3c"); openWstApiSettings(); return; }

  // Auto-init siteTracking entry for any newly tracked website
  allTrackedWs.forEach(w => {
    if(!getWstSite(w.id)) siteTracking.push({wsId: w.id, entries: []});
  });
  const targets = allTrackedWs.filter(w => !wstIsCMB(w)).filter(w => {   // bỏ site CMB: không tốn API check rank
    let targetW = w;
    if(!w.is301) {
      const kids = websites.filter(x=>x.is301&&x.sourceUrl&&((x.sourceUrl===w.url||x.sourceUrl===(w.url||'').replace(/\/$/,'')) || (x.sourceUrl===w.brand)));
      if(kids.length) targetW = kids[kids.length-1];
    }
    return (getWstSite(w.id)?.mainKeyword) || targetW.brand;
  });
  if(!targets.length) { toast("Không có web nào có Từ khóa (hoặc tên mặc định)!", "#e74c3c"); return; }
  
  window.wstCancelBulkCheck = false;
  const overlay = document.createElement('div');
  overlay.id = 'wstBulkOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;backdrop-filter:blur(4px);padding:20px;box-sizing:border-box';
  overlay.innerHTML = `
    <div style="font-size:24px;margin-bottom:12px;font-weight:700">🔄 Đang kiểm tra Rank ${ext ? 'bằng tiện ích (' + escHtmlAttr(src.label) + ') · top 30 desktop' : 'phân luồng PC & Mobile'}${useChain ? ' · cả chuỗi 301' : ''}...</div>
    <div id="wstBulkProgress" style="font-size:16px;margin-bottom:16px;font-weight:600;color:#f39c12">Đang khởi động hệ thống...</div>
    
    <div style="width:100%;max-width:900px;max-height:60vh;overflow-y:auto;background:#2c3e50;border-radius:8px;padding:0;margin-bottom:20px;box-shadow:0 10px 25px rgba(0,0,0,0.5);border:1px solid #34495e">
      <table style="width:100%;border-collapse:collapse;font-size:13px;text-align:left">
        <thead style="position:sticky;top:0;background:#1a252f;z-index:10">
          <tr style="color:#bdc3c7">
            <th style="padding:12px;border-bottom:2px solid #34495e">Website</th>
            <th style="padding:12px;border-bottom:2px solid #34495e">Từ khóa chính</th>
            <th style="padding:12px;border-bottom:2px solid #34495e;text-align:center">Rank PC</th>
            <th style="padding:12px;border-bottom:2px solid #34495e;text-align:center">Rank Mobile</th>
            <th style="padding:12px;border-bottom:2px solid #34495e;text-align:center">Kết luận</th>
            <th style="padding:12px;border-bottom:2px solid #34495e;text-align:center">T.Thái</th>
          </tr>
        </thead>
        <tbody id="wstBulkTableBody">
        </tbody>
      </table>
    </div>
    
    <button id="wstBulkStopBtn" onclick="window.wstCancelBulkCheck=true" class="btn"  style="background:#e74c3c;color:#fff;border:none;padding:10px 20px;font-size:14px;border-radius:8px;font-weight:600;cursor:pointer;box-shadow:0 4px 6px rgba(0,0,0,.2)">🛑 Dừng thao tác & Đóng lại</button>
  `;
  document.body.appendChild(overlay);

  let successCount = 0;
  let reportLines = [];
  for(let i=0; i<targets.length; i++) {
    if(window.wstCancelBulkCheck) {
        toast("🛑 Đã ngắt thao tác check rank!", "#e74c3c", 3000);
        break;
    }
    
    const w = targets[i];
    // Dò xem web này có URL 301 không
    let targetUrl = w.url || w.brand;
    if(!w.is301) {
      const kids = websites.filter(x=>x.is301&&x.sourceUrl&&((x.sourceUrl===w.url||x.sourceUrl===(w.url||'').replace(/\/$/,'')) || (x.sourceUrl===w.brand)));
      const latest301 = kids.length ? kids[kids.length-1] : null;
      if(latest301) targetUrl = latest301.url || latest301.sourceUrl || targetUrl;
    }
    
    const progHead = `👉 Đang check: ${targetUrl} (${i+1}/${targets.length})`;
    document.getElementById('wstBulkProgress').innerText = progHead;
    
    // Thêm dòng mới vào UI bảng
    const tbodyBulk = document.getElementById('wstBulkTableBody');
    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid #34495e';
    const tkId = `br_tk_${w.id}`;
    const pcId = `br_pc_${w.id}`;
    const mbId = `br_mb_${w.id}`;
    const fnId = `br_fn_${w.id}`;
    const stId = `br_st_${w.id}`;
    
    // Từ khóa hiển thị tạm trước khi fetch
    const site = getWstSite(w.id);
    const tempKw = (site && site.mainKeyword) ? site.mainKeyword : w.brand;
    
    tr.innerHTML = `
      <td style="padding:12px">${targetUrl}</td>
      <td style="padding:12px;color:#f1c40f" id="${tkId}">${tempKw}</td>
      <td style="padding:12px;text-align:center" id="${pcId}">-</td>
      <td style="padding:12px;text-align:center" id="${mbId}">-</td>
      <td style="padding:12px;text-align:center" id="${fnId}">-</td>
      <td style="padding:12px;text-align:center" id="${stId}">⏳</td>
    `;
    if(tbodyBulk) {
        tbodyBulk.appendChild(tr);
        tr.scrollIntoView({behavior: 'smooth', block: 'end'});
    }
    
    const rankTd = document.getElementById('rank_td_' + w.id);
    if(rankTd) rankTd.innerHTML = '<span style="font-size:11px">⏳ Đang lấy...</span>';
    
    const res = await wstFetchRank(w.id, { chain: useChain, src, onProg: (t) => { const pg = document.getElementById('wstBulkProgress'); if (pg) pg.innerText = progHead + ' · ' + t; }, isCancel: () => window.wstCancelBulkCheck });
    let rankText = "N/A";
    
    // Update bảng sau khi fetch xong
    const tdKw = document.getElementById(tkId);
    const tdPc = document.getElementById(pcId);
    const tdMb = document.getElementById(mbId);
    const tdFn = document.getElementById(fnId);
    const tdSt = document.getElementById(stId);
    
    if(res.keyword && tdKw) tdKw.innerText = res.keyword;
    
    if(res.error) {
       if(tdPc) tdPc.innerText = "Lỗi";
       if(tdMb) tdMb.innerText = "Lỗi";
       if(tdFn) tdFn.innerHTML = ext ? `<span style="color:#e74c3c">${escHtmlAttr(res.error)}</span>` : `<span style="color:#e74c3c">Lỗi API</span>`;
       if(tdSt) tdSt.innerText = "❌";
       if (ext) {
         if (!res.cancelled) toast("🛑 Dừng: " + res.error, "#e74c3c", 6000);
         break;
       }
       
       // Cập nhật state thành lỗi để renderWsTrack giữ lại nội dung lỗi
       const tbDay = todayVN();
       let site = getWstSite(w.id);
       if(!site.entries) site.entries = [];
       const entries = site.entries.slice().sort((a,b)=>b.date.localeCompare(a.date));
       let last = entries[0];
       let errMsg = res.error.includes("lỗi") ? "Lỗi mạng" : "Lỗi API/Hết lượt";
       if(last && last.date === tbDay) {
         last.rank = `<span style="color:#e74c3c">${errMsg}</span>`;
       } else {
         site.entries.push({id:'wste'+Date.now(), date:tbDay, rank: `<span style="color:#e74c3c">${errMsg}</span>`, indexed:'', moBot:site.moBot||'Mở', note:''});
       }
       saveWsTrack();
       
       rankText = "Lỗi API";
       
       if(!res.error.includes("Lỗi kết nối API")) {
           toast("🛑 Dừng do lỗi: " + res.error, "#e74c3c", 5000);
           break;
       }
    } else {
       successCount++;
       if(tdPc) tdPc.innerText = res.rankD || OUT;
       if(tdMb) tdMb.innerText = ext ? '—' : (res.rankM || OUT);
       if(tdFn) tdFn.innerHTML = res.rank || OUT;
       if(tdSt) tdSt.innerText = "✅";
       
       rankText = res.rank || "N/A";
       rankText = rankText.replace(/<[^>]*>?/gm, ''); // Xóa thẻ HTML (PC/MB)
       if(/Out \d+/.test(rankText)) rankText = "N/A";
       if (res.chain) {
         const hits = res.chainHits || [];
         if (tdFn) tdFn.innerHTML = (res.rank || OUT) + `<div style="font-size:11px;font-weight:400;text-align:left;margin-top:6px;line-height:1.5">` +
           (res.chainDomains || []).map(d => {
             const h = hits.find(x => x.d === d);
             return h ? `<div style="color:#2ecc71">✔ ${escHtmlAttr(d)}: PC ${h.pc || '—'} · MB ${h.mb || '—'}${d === res.rankVia ? ' ★' : ''}</div>`
                      : `<div style="color:#7f8c8d">· ${escHtmlAttr(d)}: ngoài top ${ext ? 30 : 100}</div>`;
           }).join('') + `</div>`;
         if (rankText !== 'N/A' && res.rankVia) rankText += ' (' + res.rankVia + ')';
         if (hits.length > 1) rankText += ' [' + hits.map(x => x.d + ' PC ' + (x.pc || '-') + '/MB ' + (x.mb || '-')).join('; ') + ']';
       }
    }
    
    let siteGoc = w.brand || w.url;
    let site301 = targetUrl; // targetUrl đã được tính toán ở trên (là link 301 nếu có)
    reportLines.push(`${siteGoc} -> ${site301} -> ${rankText.trim()}`);
    
    renderWsTrack();
    
    if(i < targets.length - 1 && !window.wstCancelBulkCheck) {
       await new Promise(r => setTimeout(r, 1000));
    }
  }
  
  if (useChain && !window.wstCancelBulkCheck && document.getElementById('wstBulkOverlay')) {
    const pg = document.getElementById('wstBulkProgress');
    if (pg) pg.innerText = `✅ Xong ${successCount}/${targets.length} web (cả chuỗi 301)`;
    const sb = document.getElementById('wstBulkStopBtn');
    if (sb) { sb.innerText = 'Đóng'; sb.style.background = '#27ae60'; sb.onclick = () => { const o = document.getElementById('wstBulkOverlay'); if (o) o.remove(); }; }
  } else if(document.getElementById('wstBulkOverlay')) document.getElementById('wstBulkOverlay').remove();

  if(!window.wstCancelBulkCheck) {
      toast(`Hoàn thành check tự động! Thành công ${successCount}/${targets.length}`, "#27ae60", 4000);
      
      // Send Telegram Report
      if (reportLines.length > 0 && localStorage.getItem('tele_token_rank') && localStorage.getItem('tele_chat_id_rank')) {
          let teleMsg = `<b>📊 BÁO CÁO RANK WEBSITE</b>\n\n`;
          teleMsg += reportLines.join('\n');
          await sendToTelegramRank(teleMsg);
      }
  }
}

// Ghim / bỏ ghim 1 web (lưu trong siteTracking -> đồng bộ Firebase, mọi máy đều thấy).
// Không gọi saveWsTrack để khỏi đổi "Cập nhật" (lastUpdatedAt) của site.
function wstTogglePin(wsId){
  const site = getWstSite(wsId);
  if (!site) return;
  if (site.pinned) { delete site.pinned; delete site.pinnedAt; }
  else { site.pinned = true; site.pinnedAt = Date.now(); }
  try{ localStorage.setItem('wt_site_tracking', JSON.stringify(siteTracking)); }catch(e){}
  saveAppData();
  renderWsTrack();
}

function saveWsTrack(wsId){
  const targetId = wsId || _wstActiveSiteId;
  if (targetId) {
    const site = getWstSite(targetId);
    if (site) {
      site.lastUpdatedAt = new Date().toISOString().split('T')[0];
    }
  }
  try{ localStorage.setItem('wt_site_tracking', JSON.stringify(siteTracking)); }catch(e){}
  // Push to Firebase in fbPayload via saveAppData
  saveAppData();
}




function getWstSite(wsId){
  return siteTracking.find(s=>s.wsId===wsId);
}


let _wstSelected = new Set();

function wstToggleSelect(wsId, cb){
  if(cb.checked) _wstSelected.add(wsId);
  else _wstSelected.delete(wsId);
  wstRenderBulkBar();
  const allCk = document.getElementById('wstSelectAll');
  if(allCk){
    const all = document.querySelectorAll('.wst-chk');
    allCk.checked = all.length && [...all].every(c=>c.checked);
  }
}

function wstToggleSelectAll(cb){
  document.querySelectorAll('.wst-chk').forEach(c=>{
    c.checked = cb.checked;
    const id = parseInt(c.dataset.id);
    if(cb.checked) _wstSelected.add(id); else _wstSelected.delete(id);
  });
  wstRenderBulkBar();
}

const WSTT_PAL = [210, 135, 28, 280, 350, 175, 50, 315, 95, 0, 240, 195];
function wsttCfg() {
  if (!_settings.wstStt || typeof _settings.wstStt !== 'object') _settings.wstStt = {};
  const c = _settings.wstStt;
  if (!Array.isArray(c.list)) c.list = [];
  if (!c.colors || typeof c.colors !== 'object') c.colors = {};
  return c;
}
function wsttHex(v) {
  const c = wsttCfg();
  if (c.colors[v]) return c.colors[v];
  const i = c.list.indexOf(v);
  let h = 0;
  if (i < 0) { for (const ch of String(v)) h = (h * 31 + ch.charCodeAt(0)) % 360; }
  else h = WSTT_PAL[(i + 3) % WSTT_PAL.length] + 15 * Math.floor(i / WSTT_PAL.length);
  h = ((h % 360) + 360) % 360;
  const sa = .7, l = .52, a = sa * Math.min(l, 1 - l), k = n => (n + h / 30) % 12, f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}
function wsttCss(v) {
  return `max-width:100%;font-size:11px;font-family:inherit;border-radius:10px;padding:2px 6px;cursor:pointer;font-weight:${v ? 600 : 400};border:1px solid ${v ? wsttHex(v) : 'var(--t-border)'} !important;background:${v ? `color-mix(in srgb,${wsttHex(v)} 34%,transparent)` : 'var(--t-canvas)'} !important;color:${v ? 'var(--t-fg)' : 'var(--t-fg-muted)'} !important`;
}
function wsttOpts(cur, head, extra) {
  const list = wsttCfg().list;
  return `<option value="" ${cur ? '' : 'selected'}>${head}</option>` + list.map(v => `<option value="${escHtmlAttr(v)}" ${v === cur ? 'selected' : ''} style="background:color-mix(in srgb,${wsttHex(v)} 34%,var(--t-canvas))">${escHtmlAttr(v)}</option>`).join('') + (extra || '') + `<option value="__new">＋ Tạo trạng thái mới…</option><option value="__mgr">⚙ Quản lý trạng thái…</option>`;
}
function wsttCell(w) {
  const cur = (getWstSite(w.id) || {}).wstt || '';
  return `<td style="padding:8px 6px;overflow:hidden"><select class="wstt-sel" data-id="${w.id}" onchange="wsttSet([${w.id}], this.value)" style="${wsttCss(cur)}">${wsttOpts(cur, '—')}</select></td>`;
}
function wsttSave() {
  try { localStorage.setItem('wt_site_tracking', JSON.stringify(siteTracking)); } catch (e) {}
  saveAppData();
}
function wsttCleanName(v) { return String(v || '').trim().replace(/\s+/g, ' ').slice(0, 60); }
function wsttAdd(name, color) {
  const c = wsttCfg();
  const v = wsttCleanName(name);
  if (!v) return '';
  if (/^__/.test(v)) { toast('Tên trạng thái không hợp lệ', '#e74c3c'); return ''; }
  if (!c.list.includes(v)) c.list.push(v);
  if (color && /^#[0-9a-f]{6}$/i.test(color)) c.colors[v] = color.toLowerCase();
  return v;
}
function wsttSet(ids, v) {
  if (v === '__mgr') { renderWsTrack(); wsttOpenMgr(); return; }
  if (v === '__new') {
    v = wsttAdd(prompt('Tên trạng thái mới:') || '');
    if (!v) { renderWsTrack(); return; }
  }
  if (v === '__none') v = '';
  if (v && !wsttCfg().list.includes(v)) { renderWsTrack(); return; }
  let n = 0;
  ids.forEach(id => {
    let site = getWstSite(id);
    if (!site) { site = { wsId: id, entries: [] }; siteTracking.push(site); }
    if (v) site.wstt = v; else delete site.wstt;
    n++;
  });
  wsttSave();
  renderWsTrack();
  if (ids.length > 1) toast(v ? `Đã gán trạng thái "${v}" cho ${n} web` : `Đã bỏ trạng thái của ${n} web`, '#27ae60');
  return n;
}
function wsttCount(v) { return siteTracking.filter(s => s.wstt === v && websites.some(w => w.id === s.wsId)).length; }
function wsttOpenMgr() {
  const old = document.getElementById('wsttMgr');
  if (old) old.remove();
  const m = document.createElement('div');
  m.id = 'wsttMgr';
  m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9998;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
  document.body.appendChild(m);
  m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
  wsttDrawMgr();
}
function wsttDrawMgr() {
  const m = document.getElementById('wsttMgr');
  if (!m) return;
  const c = wsttCfg();
  const b = (x) => `background:var(--t-muted);color:var(--t-fg);border:1px solid var(--t-border);border-radius:5px;cursor:pointer;font-size:12px;${x || ''}`;
  const sw = 'width:26px;height:22px;padding:0;border:1px solid var(--t-border);border-radius:5px;cursor:pointer;flex:none;background:none';
  const rows = c.list.map((v, i) => `<div style="display:flex;align-items:center;gap:6px;padding:3px 0">
      <input type="color" data-wsc="${i}" value="${wsttHex(v)}" title="${c.colors[v] ? 'Màu tự chọn · bấm để đổi' : 'Màu tự động · bấm để chọn màu'}" style="${sw}">
      <span style="${wsttCss(v)};cursor:default;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtmlAttr(v)}</span>
      ${c.colors[v] ? `<button data-wsr="${i}" title="Về màu tự động" style="${b('padding:2px 6px')}">↺</button>` : '<span style="color:var(--t-fg-subtle);font-size:11px">tự động</span>'}
      <span style="color:var(--t-fg-muted);min-width:18px;text-align:right" title="Số web đang gán">${wsttCount(v)}</span>
      <button data-wsu="${i}" title="Lên" style="${b('padding:2px 5px')}" ${i ? '' : 'disabled'}>↑</button>
      <button data-wse="${i}" title="Đổi tên" style="${b('padding:2px 6px')}">✎</button>
      <button data-wsd="${i}" title="Xoá" style="${b('padding:2px 6px;color:var(--t-danger)')}">✕</button>
    </div>`).join('') || '<div style="color:var(--t-fg-muted);padding:3px 0">Chưa có trạng thái nào</div>';
  m.innerHTML = `<div style="background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:10px;padding:16px 18px;width:100%;max-width:460px;max-height:85vh;overflow:auto;box-shadow:0 10px 30px rgba(0,0,0,.5);font-size:13px">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b>⚙ Trạng thái (Theo dõi web)</b><button data-wsx style="${b('padding:2px 8px')}">✕</button></div>
    ${rows}
    <div style="display:flex;gap:6px;margin-top:10px;align-items:center">
      <input type="color" id="wsttNewCol" value="#3b82f6" title="Màu cho trạng thái mới · không chọn thì tự động" style="${sw}">
      <span id="wsttNewColL" style="color:var(--t-fg-subtle);font-size:11px;white-space:nowrap">tự động</span>
      <input id="wsttNewName" placeholder="Tên trạng thái mới" style="flex:1;min-width:0;background:var(--t-muted);color:var(--t-fg);border:1px solid var(--t-border);border-radius:5px;padding:4px 7px;font-size:12px">
      <button data-wsa style="${b('padding:4px 10px;background:var(--t-success);color:#fff;border:none')}">Thêm</button>
    </div>
  </div>`;
  const nc = m.querySelector('#wsttNewCol');
  nc.addEventListener('input', () => { nc.dataset.set = '1'; m.querySelector('#wsttNewColL').innerHTML = nc.value + ' <span data-wsnc style="cursor:pointer;color:var(--t-danger)" title="Bỏ màu tự chọn">✕</span>'; });
  const add = () => {
    const name = m.querySelector('#wsttNewName').value;
    const v = wsttCleanName(name);
    if (!v) return;
    if (wsttCfg().list.includes(v)) { toast('Trạng thái này đã có', '#e67e22'); return; }
    if (wsttAdd(v, nc.dataset.set ? nc.value : '')) { wsttSave(); renderWsTrack(); wsttDrawMgr(); const ni = document.getElementById('wsttNewName'); if (ni) ni.focus(); }
  };
  m.querySelector('#wsttNewName').addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  m.querySelectorAll('input[data-wsc]').forEach(inp => inp.addEventListener('change', () => {
    const v = c.list[+inp.dataset.wsc];
    if (!v) return;
    c.colors[v] = inp.value.toLowerCase();
    wsttSave(); renderWsTrack(); wsttDrawMgr();
  }));
  m.onclick = (e) => {
    const t = e.target.closest('button,[data-wsnc]');
    if (!t || !m.contains(t)) return;
    if (t.hasAttribute('data-wsx')) { m.remove(); return; }
    if (t.hasAttribute('data-wsnc')) { delete nc.dataset.set; nc.value = '#3b82f6'; m.querySelector('#wsttNewColL').textContent = 'tự động'; return; }
    if (t.hasAttribute('data-wsa')) { add(); return; }
    const pick = (k) => { const i = t.getAttribute(k); return i == null ? null : c.list[+i]; };
    let v;
    if ((v = pick('data-wsr')) != null) { delete c.colors[v]; }
    else if ((v = pick('data-wsu')) != null) { const i = c.list.indexOf(v); if (i > 0) { c.list.splice(i, 1); c.list.splice(i - 1, 0, v); } }
    else if ((v = pick('data-wse')) != null) {
      const to = wsttCleanName(prompt('Đổi tên trạng thái:', v) || '');
      if (!to || to === v) return;
      if (/^__/.test(to)) { toast('Tên trạng thái không hợp lệ', '#e74c3c'); return; }
      if (c.list.includes(to)) { toast('Tên này đã có', '#e67e22'); return; }
      c.list[c.list.indexOf(v)] = to;
      if (c.colors[v]) { c.colors[to] = c.colors[v]; delete c.colors[v]; }
      siteTracking.forEach(s => { if (s.wstt === v) s.wstt = to; });
    }
    else if ((v = pick('data-wsd')) != null) {
      const n = wsttCount(v);
      if (!confirm(`Xoá trạng thái "${v}"?` + (n ? `\n${n} web đang gán sẽ về trống.` : ''))) return;
      c.list.splice(c.list.indexOf(v), 1);
      delete c.colors[v];
      siteTracking.forEach(s => { if (s.wstt === v) delete s.wstt; });
      const fs = document.getElementById('wst_filter_wstt');
      if (fs && fs.value === v) fs.value = '';
    }
    else return;
    wsttSave(); renderWsTrack(); wsttDrawMgr();
  };
}
function wsttFillFilter() {
  const sel = document.getElementById('wst_filter_wstt');
  if (!sel) return;
  const cur = sel.value;
  const list = wsttCfg().list;
  sel.innerHTML = '<option value="">Tất cả trạng thái</option>' + list.map(v => `<option value="${escHtmlAttr(v)}">${escHtmlAttr(v)}</option>`).join('') + '<option value="__none">(Chưa có trạng thái)</option>';
  sel.value = (cur === '__none' || list.includes(cur)) ? cur : '';
  sel.style.borderColor = sel.value && sel.value !== '__none' ? wsttHex(sel.value) : 'var(--t-border)';
}

function wstRenderBulkBar(){
  let bar = document.getElementById('wstBulkBar');
  if(!bar){
    bar = document.createElement('div');
    bar.id = 'wstBulkBar';
    bar.style.cssText='position:sticky;top:0;z-index:20;background:#fff8e1;border-bottom:2px solid #ffe082;padding:8px 14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap';
    const tbl = document.getElementById('wstTable');
    if(tbl) tbl.parentElement.insertBefore(bar, tbl);
  }
  if(!_wstSelected.size){ bar.style.display='none'; return; }
  bar.style.display='flex';
  bar.innerHTML = `<span style="font-weight:600;font-size:13px">${_wstSelected.size} web đã chọn</span>
    <div style="display:flex;align-items:center;gap:6px">
      <select id="wstBulkCopySelect" style="height:26px;font-size:11px;background:var(--t-muted);color:var(--t-fg);border:1px solid var(--t-border);border-radius:4px;outline:none;cursor:pointer;padding:0 6px">
        <option value="source">Copy URL gốc</option>
        <option value="301">Copy URL 301</option>
        <option value="both">Copy cả hai</option>
        <option value="seo_kw">Copy từ khóa SEO</option>
        <option value="src_brand">Copy URL gốc + brand</option>
        <option value="url_brand">Copy URL 301 + brand</option>
      </select>
      <button onclick="wstExecuteBulkCopy()" class="btn btn-sm btn-outline" style="font-size:11px">Thực hiện Copy</button>
    </div>
    <div style="display:flex;align-items:center;gap:6px">
      <select id="wstBulk301Select" style="height:26px;font-size:11px;background:var(--t-muted);color:var(--t-fg);border:1px solid var(--t-border);border-radius:4px;outline:none;cursor:pointer;padding:0 6px">
        <option value="create">Tạo lệnh 301 hàng loạt</option>
        <option value="complete">Hoàn thành lệnh 301 hàng loạt</option>
        <option value="cancel">Hủy lệnh 301 hàng loạt</option>
        <option value="check">🔍 Check lệnh 301 hàng loạt</option>
      </select>
      <button onclick="wstExecuteBulk301()" class="btn btn-sm btn-outline" style="font-size:11px;color:#10b981;border-color:#10b981">Thực hiện 301</button>
    </div>
    <select id="wsttBulkSel" onchange="wsttSet(Array.from(_wstSelected), this.value)" style="height:26px;font-size:11px;background:var(--t-muted);color:var(--t-fg);border:1px solid var(--t-border);border-radius:4px;outline:none;cursor:pointer;padding:0 6px;max-width:190px">${wsttOpts('', '📌 Gán trạng thái cho ' + _wstSelected.size + ' web…', '<option value="__none">— Bỏ trạng thái</option>')}</select>
    <button onclick="wstTriggerAddGscBulk()" class="btn btn-sm btn-outline" style="font-size:11px;color:#f2a154;border-color:#e5893c">Thêm GSC</button>
    <button onclick="wstCheckSelectedSites()" class="btn btn-sm" style="font-size:11px;background:var(--t-success);color:#fff;border:none">🔎 Check index</button>
    <button onclick="_wstSelected.clear();renderWsTrack()" style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:18px;margin-left:auto">×</button>`;
}

function wstCopySelected(mode){
  const lines = [];
  const onPage = [...document.querySelectorAll('.wst-chk')].map(c=>parseInt(c.dataset.id)).filter(id=>_wstSelected.has(id));
  const ids = [...new Set([...onPage, ..._wstSelected])];
  ids.forEach(wsId=>{
    const w = websites.find(x=>x.id===wsId);
    if(!w) return;
    const cur = wstCurrent301Site(w);
    const latest301 = cur && cur !== w ? cur : null;
    if(mode==='source') lines.push(w.url||'');
    else if(mode==='301') lines.push(latest301?.url||w.url||'');
    else if(mode==='seo_kw') {
      const site = getWstSite(wsId);
      lines.push(site?.mainKeyword || w.brand || '');
    }
    else if(mode==='src_brand') lines.push((w.url||'')+'\t'+(w.brand||''));
    else if(mode==='url_brand') lines.push((latest301?.url||w.url||'')+'\t'+(w.brand||''));
    else lines.push((w.url||'')+'\t'+(latest301?.url||''));
  });
  copyText(lines.join('\n'), null);
  if(mode==='seo_kw') {
    toast('✓ Đã copy '+lines.length+' từ khóa SEO','#27ae60',2000);
  } else if(mode==='url_brand'||mode==='src_brand') {
    toast('✓ Đã copy '+lines.length+' URL + brand','#27ae60',2000);
  } else {
    toast('✓ Đã copy '+lines.length+' URL','#27ae60',2000);
  }
}

let _wstSortCol = null;
let _wstSortDir = 'none'; // 'asc' | 'desc' | 'none'
let _wstGscPeriod = '24h';

function wstGetGscPeriodData(siteId, period) {
  const redirectChain = getWstRedirectChainBackward(websites.find(w => w.id === siteId));
  const combinedHistory = {};
  redirectChain.forEach(s => {
    const cache = (typeof _gscCache !== 'undefined' ? _gscCache[s.id] : null) || {};
    const hist = cache.performanceHistory || [];
    hist.forEach(h => {
      if (!combinedHistory[h.date]) {
        combinedHistory[h.date] = { clicks: 0, impressions: 0, weightedPosition: 0 };
      }
      combinedHistory[h.date].clicks += h.clicks || 0;
      combinedHistory[h.date].impressions += h.impressions || 0;
      combinedHistory[h.date].weightedPosition += (h.position || 0) * (h.impressions || 0);
    });
  });
  
  const sortedDates = Object.keys(combinedHistory).sort((a, b) => b.localeCompare(a));
  
  let clicksLatest = 0, impsLatest = 0, ctrLatest = 0, posLatest = 0;
  let clicksPrev = 0, impsPrev = 0, ctrPrev = 0, posPrev = 0;
  let latestDate = 'N/A';

  if (sortedDates.length > 0) {
    latestDate = sortedDates[0];
    let days = 1;
    if (period === '7d') days = 7;
    else if (period === '28d') days = 28;
    else if (period === '3m') days = 90;

    const currentDates = sortedDates.slice(0, days);
    const prevDates = sortedDates.slice(days, days * 2);

    let totalImps = 0;
    let totalClicks = 0;
    let totalWeightedPos = 0;
    currentDates.forEach(d => {
      const h = combinedHistory[d];
      totalClicks += h.clicks || 0;
      totalImps += h.impressions || 0;
      totalWeightedPos += (h.weightedPosition || 0);
    });
    clicksLatest = totalClicks;
    impsLatest = totalImps;
    ctrLatest = totalImps > 0 ? (totalClicks / totalImps) * 100 : 0;
    posLatest = totalImps > 0 ? (totalWeightedPos / totalImps) : 0;

    let totalImpsPrev = 0;
    let totalClicksPrev = 0;
    let totalWeightedPosPrev = 0;
    prevDates.forEach(d => {
      const h = combinedHistory[d];
      totalClicksPrev += h.clicks || 0;
      totalImpsPrev += h.impressions || 0;
      totalWeightedPosPrev += (h.weightedPosition || 0);
    });
    clicksPrev = totalClicksPrev;
    impsPrev = totalImpsPrev;
    ctrPrev = totalImpsPrev > 0 ? (totalClicksPrev / totalImpsPrev) * 100 : 0;
    posPrev = totalImpsPrev > 0 ? (totalWeightedPosPrev / totalImpsPrev) : 0;
  }

  return {
    clicks: clicksLatest,
    imps: impsLatest,
    ctr: ctrLatest,
    pos: posLatest,
    clicksPrev,
    impsPrev,
    ctrPrev,
    posPrev,
    latestDate
  };
}

function wstChangeGscPeriod(val) {
  _wstGscPeriod = val;
  renderWsTrack();
}

function wstGetSortIndicator(colName) {
  if (_wstSortCol !== colName || _wstSortDir === 'none') {
    return `<span style="font-size:9px;color:var(--t-fg-muted);margin-left:4px">⇅</span>`;
  }
  return `<span style="font-size:9px;color:var(--t-accent);margin-left:4px">${_wstSortDir === 'asc' ? '▲' : '▼'}</span>`;
}

function wstHandleSort(colName) {
  if (_wstSortCol !== colName) {
    _wstSortCol = colName;
    _wstSortDir = 'asc';
  } else {
    if (_wstSortDir === 'asc') _wstSortDir = 'desc';
    else if (_wstSortDir === 'desc') _wstSortDir = 'none';
    else _wstSortDir = 'asc';
  }
  renderWsTrack();
}

function wstGetDiffColor(diff) {
  if (!diff) return '';
  diff = String(diff).toLowerCase();
  if (diff.includes('kh') && diff.includes('r')) return '#ff4d4f'; // Rất Khó
  if (diff.includes('kh')) return '#fa8c16'; // Khó
  if (diff.includes('trung')) return '#1890ff'; // Trung Bình
  if (diff.includes('d') && diff.includes('r')) return '#ffffff'; // Rất Dễ
  if (diff.includes('d')) return '#52c41a'; // Dễ
  return '';
}

function wstBrandHtml(w) {
  return w?.brand || '';
}

// ══ TÍCH XANH XÁC MINH (như Facebook) ══ — w.gscVerified = true khi tool ghi nhận xác minh GSC thành công.
// Web gốc mới / web 301 mới: chưa có tích cho tới khi xác minh GSC thành công qua tool (Thêm GSC).
function wstVerifiedBadge(w) {
  if (!w || !w.gscVerified) return '';
  return `<span title="Đã xác minh Google Search Console${w.gscVerifiedAt ? ' · ' + w.gscVerifiedAt : ''}" style="display:inline-flex;vertical-align:-2px;margin-left:4px">` +
    `<svg width="13" height="13" viewBox="0 0 24 24" aria-label="Đã xác minh"><circle cx="12" cy="12" r="12" fill="#1877f2"/>` +
    `<path d="M7 12.5l3.2 3.2L17.2 8.7" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
}
const wstRootHost = u => wstNormalizeUrl(String(u || '').replace(/\s*\(Không có 301\)\s*$/i, '').trim().split(/\s+/)[0]).replace(/^www\./, '').replace(/\/.*$/, '');
// Web 301 mới nhất theo CHUỖI chuyển hướng (A -> B -> C trả C) — cùng cách bảng Theo dõi web hiển thị.
function wstLatest301(w) {
  const done = wst301DoneRec(w);
  if (done) return done;
  let cur = w; const seen = new Set();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    const kids = websites.filter(x => x.is301 && x.sourceUrl && wstNormalizeUrl(x.sourceUrl) === wstNormalizeUrl(cur.url));
    if (!kids.length) break;
    cur = kids[kids.length - 1];
  }
  return (cur && cur.id !== w.id) ? cur : null;
}
// Gắn tích cho mọi bản ghi website có domain này. Trả về số bản ghi vừa được gắn.
function wstMarkGscVerified(domain, save = true) {
  const d = wstRootHost(domain);
  if (!d) return 0;
  if (typeof _settings === 'object' && _settings) {
    const hs = Array.isArray(_settings.gscVerifiedHosts) ? _settings.gscVerifiedHosts : (_settings.gscVerifiedHosts = []);
    if (!hs.includes(d)) { hs.push(d); try { localStorage.setItem('wt_settings', JSON.stringify(_settings)); } catch (e) {} if (save) saveAppData(); }
  }
  let n = 0;
  websites.forEach(x => {
    if (!x.gscVerified && wstRootHost(x.url) === d) { x.gscVerified = true; x.gscVerifiedAt = todayVN(); n++; }
  });
  if (n && save) { saveAppData(); if (typeof renderWsTrack === 'function') renderWsTrack(); }
  return n;
}

// Dữ liệu cũ (chạy 1 lần, chủ site chốt 30/9/2026): mọi web 301 hiện có = đã xác minh;
// web gốc = đối chiếu danh sách property ĐÃ xác minh trong tài khoản GSC đang đăng nhập (cần token).
async function wstGscVerifiedBackfill() {
  if (typeof _settings === 'undefined' || !Array.isArray(websites) || !websites.length) return;
  let changed = false;
  if (!_settings.gscTick301Done) {
    websites.forEach(x => { if (x.is301 && !x.gscVerified) { x.gscVerified = true; x.gscVerifiedAt = todayVN(); } });
    _settings.gscTick301Done = todayVN();
    changed = true;
  }
  const hs = Array.isArray(_settings.gscVerifiedHosts) ? _settings.gscVerifiedHosts : [];
  websites.forEach(x => {
    if (!x.gscVerified && hs.includes(wstRootHost(x.url))) { x.gscVerified = true; x.gscVerifiedAt = todayVN(); changed = true; }
  });
  const token = sessionStorage.getItem('gsc_access_token');
  if (!sessionStorage.getItem('wst_tick_sync') && token) {
    try {
      const r = await fetch('https://www.googleapis.com/webmasters/v3/sites', { headers: { Authorization: 'Bearer ' + token } });
      if (r.ok) {
        const entries = ((await r.json()).siteEntry || []).filter(e => e.permissionLevel && e.permissionLevel !== 'siteUnverifiedUser');
        const prefix = new Set(), domainProps = [];
        entries.forEach(e => { const h = wstRootHost(e.siteUrl); if (/^sc-domain:/i.test(e.siteUrl)) domainProps.push(h); else prefix.add(h); });
        websites.forEach(x => {
          if (x.gscVerified) return;
          const h = wstRootHost(x.url);
          if (h && (prefix.has(h) || domainProps.some(dp => h === dp || h.endsWith('.' + dp)))) { x.gscVerified = true; x.gscVerifiedAt = todayVN(); changed = true; }
        });
        _settings.gscTickRootDone = todayVN() + ' · ' + (sessionStorage.getItem('gsc_user_email') || '');
        sessionStorage.setItem('wst_tick_sync', '1');
      }
    } catch (e) { console.warn('[tích xanh] không đọc được danh sách GSC', e); }
  }
  if (changed) {
    try { localStorage.setItem('wt_settings', JSON.stringify(_settings)); } catch (e) {}
    saveAppData();
    if (typeof renderWsTrack === 'function') renderWsTrack();
  }
}
// chạy sau khi dữ liệu Firebase về (tránh ghi đè dữ liệu cũ lên Firebase)
(async () => {
  for (let i = 0; i < 240 && !window._fbDataLoaded; i++) await new Promise(r => setTimeout(r, 500));
  if (window._fbDataLoaded) setTimeout(wstGscVerifiedBackfill, 3000);
})();

function wstUrlHtml(w, fallbackColor) {
  if (!w) return '';
  const url = w.url || '';
  const color = wstGetDiffColor(w.difficulty);
  if (color) return `<span style="color:${color}">${url}</span>`;
  return fallbackColor ? `<span style="color:${fallbackColor}">${url}</span>` : url;
}

function wstColorizeDomainText(text) {
  if (!text) return text;
  let res = String(text);
  const sorted = websites
    .filter(w => w.url && w.difficulty && w.difficulty !== 'Chưa xác định')
    .sort((a,b) => (b.url||'').length - (a.url||'').length);
  
  let colored = false;
  sorted.forEach(w => {
    let url = (w.url||'').replace(/^https?:\/\//i,'').replace(/^www\./i,'').replace(/\/$/,'');
    if (!url) return;
    const safeUrl = url.replace(/[\-\[\]\/\{\}\(\)\*\+\?\.\\\^\$\|]/g, "\\$&");
    const regex = new RegExp(`(${safeUrl})`, 'gi');
    const color = wstGetDiffColor(w.difficulty);
    if(color && regex.test(res)) {
      res = res.replace(regex, match => `<span style="color:${color} !important; font-weight:bold">${match}</span>`);
      colored = true;
    }
  });

  if (!colored) {
    const q = text.toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'').trim();
    if (q.length >= 4) {
      const ws = sorted.find(w => {
        const wu = (w.url||'').toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
        return wu === q || wu.includes(q) || q.includes(wu);
      });
      if (ws) {
        const color = wstGetDiffColor(ws.difficulty);
        if (color) {
          res = `<span style="color:${color} !important; font-weight:bold">${text}</span>`;
        }
      }
    }
  }

  return res;
}

function wst301LabHost(l, p) { return String(l || '').slice(p.length).split(' + ')[0].trim(); }

function wst301UndoCancelled(site) {
  const D = 'Hoàn thành lệnh 301 tới ', C = 'Hủy lệnh 301 tới ';
  let stack = [], todo = [];
  (site.cmdHistory || []).forEach(s => {
    const l = String(s.label || '');
    if (l.indexOf(D) === 0) { stack.push({ s, k: wst301Key(wst301LabHost(l, D)) }); todo = []; return; }
    if (l.indexOf(C) === 0) {
      const k = wst301Key(wst301LabHost(l, C));
      if (!(s.cmds || []).some(c => wst301Key(c.destUrl) === k && c.status === 'Hoàn thành' && c.type !== 'merge')) return;
      const top = stack[stack.length - 1];
      if (!top || top.k !== k) { stack = []; todo = []; return; }
      stack.pop();
      if (!s.undone) todo.push({ c: s, d: top.s });
      return;
    }
    if (l.indexOf('Lên lệnh') === 0 || l.indexOf('Hủy lệnh') === 0) return;
    stack = []; todo = [];
  });
  let n = 0;
  for (const t of todo) {
    if (t.d.wsId && t.d.wsId !== site.wsId) break;
    const had = new Set((t.c.ws || []).map(e => e.id));
    t.c.ws = t.c.ws || [];
    (t.d.ws || []).forEach(e => { const rec = websites.find(x => x.id === e.id); if (rec && !had.has(rec.id)) { had.add(rec.id); t.c.ws.push(wst301SnapRec(rec)); } });
    const atC = new Set((t.c.cmds || []).map(c => c.id));
    (t.d.cmds || []).forEach(m => {
      if (atC.has(m.id) || (site.redirectCommands || []).some(x => x.id === m.id) || wst301Key(m.destUrl) === wst301Key(wst301LabHost(t.c.label, C))) return;
      const list = site.redirectCommands = site.redirectCommands || [];
      const at = list.findIndex(x => wst301CmdAt(x) > wst301CmdAt(m));
      list.splice(at < 0 ? list.length : at, 0, JSON.parse(JSON.stringify(m)));
    });
    (t.d.ws || []).forEach(e => {
      const rec = websites.find(x => x.id === e.id);
      if (!rec) return;
      ['is301', 'sourceUrl', 'c301At', 'cut301', 'prevRoots', 'mergeInto'].forEach(k => { if (k in e) rec[k] = JSON.parse(JSON.stringify(e[k])); else delete rec[k]; });
    });
    if (t.d.created) {
      const i = websites.findIndex(x => x.id === t.d.created);
      if (i >= 0) { t.c.gone = (t.c.gone || []).concat(JSON.parse(JSON.stringify(websites[i]))); websites.splice(i, 1); }
    }
    t.c.undone = true;
    n++;
  }
  return n;
}

function wst301PinLast(site, w) {
  if (!site || !w || w.is301 || !w.url) return '';
  const done = (site.redirectCommands || []).filter(c => c.status === 'Hoàn thành' && c.type !== 'merge' && c.destUrl);
  const last = done[done.length - 1];
  if (!last) return '';
  const root = wstNormalizeUrl(w.url), k = wst301Key(last.destUrl), t = wst301CmdAt(last);
  const kids = websites.filter(x => x && x.is301 && x.sourceUrl && wstNormalizeUrl(x.sourceUrl) === root);
  const rec = kids.find(x => wst301Key(x.url) === k);
  if (!rec) return '';
  if (kids[kids.length - 1] !== rec) {
    if (kids.slice(kids.indexOf(rec) + 1).some(x => (x.c301At || 0) > t)) return '';
    websites.splice(websites.indexOf(rec), 1);
    websites.push(rec);
  }
  return wst301Host(rec.url);
}

function wst301HealOrder() {
  const moved = [];
  (siteTracking || []).forEach(s => {
    if (s.cmdHistory && s.cmdHistory.length && wst301UndoCancelled(s)) {
      const w0 = websites.find(x => x.id === s.wsId);
      moved.push((w0 && w0.brand || '') + ' → ' + (wst301PinLast(s, w0) || wst301Host(w0 && w0.url)) + ' (hoàn tác lệnh đã hủy)');
      return;
    }
    const w = websites.find(x => x.id === s.wsId), cmds = s.redirectCommands || [];
    if (!w || w.is301 || !w.url || !cmds.length) return;
    const done = cmds.filter(c => c.status === 'Hoàn thành' && c.type !== 'merge' && c.destUrl);
    const last = done[done.length - 1];
    if (!last) return;
    const root = wstNormalizeUrl(w.url), k = wst301Key(last.destUrl);
    const kids = websites.filter(x => x && x.is301 && x.sourceUrl && wstNormalizeUrl(x.sourceUrl) === root);
    const rec = kids.find(x => wst301Key(x.url) === k);
    if (!rec || kids[kids.length - 1] === rec) return;
    const before = new Set(cmds.slice(0, cmds.indexOf(last)).map(c => wst301Key(c.destUrl)));
    const t = wst301CmdAt(last), later = new Set(cmds.slice(cmds.indexOf(last) + 1).map(c => wst301Key(c.destUrl)));
    if (!kids.slice(kids.indexOf(rec) + 1).every(x => { const kk = wst301Key(x.url); return !later.has(kk) && (before.has(kk) || !(x.c301At > t)); })) return;
    websites.splice(websites.indexOf(rec), 1);
    websites.push(rec);
    moved.push((w.brand || '') + ' → ' + wst301Host(rec.url));
  });
  if (!moved.length) return;
  saveAppData();
  toast('✓ Đã cập nhật URL 301 hiện tại: ' + moved.join(', '), '#27ae60', 6000);
}

function renderWsTrack(){
  if (window._fbDataLoaded) wst301HealOrder();
  const tbody = document.getElementById('wstTbody');
  const thead = document.getElementById('wstThead');
  const empty = document.getElementById('wstEmpty');
  if(!tbody) return;
  if (typeof wstApplyModeUI === 'function') wstApplyModeUI();
  if (typeof wstApplyColgroup === 'function') wstApplyColgroup();

  const allTrackedWs = siteTracking.map(s=>websites.find(w=>w.id===s.wsId)).filter(w => w && !w.mergeInto);

  if(wtApiKey && !window._wstApiLoaded) {
      window._wstApiLoaded = true;
      wstUpdateAPIUsage();
  }

  const tagSel = document.getElementById('wst_filter_tag');
  if(tagSel) {
    const curTag = tagSel.value;
    const allTags = new Set();
    const curTeam = document.getElementById('wst_filter_team')?.value || '';
    websites.forEach(w => { if(!curTeam || w.team === curTeam) (w.tags || []).forEach(t => allTags.add(t)); });
    const tagsArr = Array.from(allTags).sort();
    tagSel.innerHTML = '<option value="">Tất cả tag</option>' + tagsArr.map(t => `<option value="${t.replace(/"/g, '&quot;')}">${t}</option>`).join('');
    if (tagsArr.includes(curTag)) tagSel.value = curTag;
  }

  wsttFillFilter();
  const fWstt = document.getElementById('wst_filter_wstt')?.value || '';
  const q=(document.getElementById('wst_search')?.value||'').toLowerCase();
  const fTeam = document.getElementById('wst_filter_team')?.value || '';
  const fStatus = document.getElementById('wst_filter_status')?.value || '';
  const fDifficulty = document.getElementById('wst_filter_difficulty')?.value || '';
  const fTag = document.getElementById('wst_filter_tag')?.value || '';
  const sortDifficulty = document.getElementById('wst_sort_difficulty')?.value || '';
  const fRedirect301 = document.getElementById('wst_filter_redirect301')?.value || '';
  const fGsc = document.getElementById('wst_filter_gsc')?.value || '';
  const fClicks = document.getElementById('wst_filter_clicks')?.value || '';
  const fImps = document.getElementById('wst_filter_imps')?.value || '';
  const fPos = document.getElementById('wst_filter_pos')?.value || '';

  // Get 301 children helper
  function getW301Children(w){
    return websites.filter(x=>x.is301&&x.sourceUrl&&(x.sourceUrl===w.url||x.sourceUrl===(w.url||'').replace(/\/$/,'')));
  }

  let list = allTrackedWs.filter(w=>{
    if (_wstMode === 'ga4' && window.G4 && !G4.keep(w)) return false;
    let kids301 = getW301Children(w);
    let match301 = kids301.some(k => k.brand.toLowerCase().includes(q) || (k.url||'').toLowerCase().includes(q));
    if(q && !w.brand.toLowerCase().includes(q) && !(w.url||'').toLowerCase().includes(q) && !match301) return false;
    if(fTeam && w.team !== fTeam) return false;
    if(fDifficulty && w.difficulty !== fDifficulty) return false;
    if(fTag && !(w.tags || []).includes(fTag)) return false;

    const site = getWstSite(w.id);
    if (fWstt && (fWstt === '__none' ? !!site?.wstt : site?.wstt !== fWstt)) return false;

    // Advanced Filter: Redirect 301
    if (fRedirect301) {
      const redirectCmds = site?.redirectCommands || [];
      const hasActive = redirectCmds.some(cmd => cmd.status === 'Đang 301');
      if (fRedirect301 === 'active' && !hasActive) return false;
      if (fRedirect301 === 'none' && hasActive) return false;
    }

    // Advanced Filter: Status of web
    if(fStatus === 'CMB' ? !wstIsCMB(w) : (fStatus && w.status !== fStatus)) return false;

    // Advanced Filter: GSC Connection Status
    if(fGsc) {
      const gscStatus = site?.gscConnectionStatus || 'not_connected';
      if(gscStatus !== fGsc) return false;
    }

    // Advanced Filters: Performance metrics (need history calculation)
    if(fClicks || fImps || fPos) {
      const redirectChain = getWstRedirectChainBackward(w);
      const combinedHistory = {};
      
      redirectChain.forEach(s => {
        const cache = (typeof _gscCache !== 'undefined' ? _gscCache[s.id] : null) || {};
        const hist = cache.performanceHistory || [];
        hist.forEach(h => {
          if (!combinedHistory[h.date]) {
            combinedHistory[h.date] = { clicks: 0, impressions: 0, weightedPosition: 0 };
          }
          combinedHistory[h.date].clicks += h.clicks || 0;
          combinedHistory[h.date].impressions += h.impressions || 0;
          combinedHistory[h.date].weightedPosition += (h.position || 0) * (h.impressions || 0);
        });
      });
      
      const sortedDates = Object.keys(combinedHistory).sort((a, b) => b.localeCompare(a));
      let clicksLatest = 0, impsLatest = 0, posLatest = 0;
      if (sortedDates.length > 0) {
        const latest = combinedHistory[sortedDates[0]];
        clicksLatest = latest.clicks;
        impsLatest = latest.impressions;
        posLatest = impsLatest > 0 ? (latest.weightedPosition / impsLatest) : 0;
      }

      if(fClicks === 'has_clicks' && clicksLatest <= 0) return false;
      if(fClicks === 'no_clicks' && clicksLatest > 0) return false;

      if(fImps === 'has_imps' && impsLatest <= 0) return false;
      if(fImps === 'no_imps' && impsLatest > 0) return false;

      if(fPos) {
        if(fPos === 'top10') {
          if(posLatest <= 0 || posLatest > 10) return false;
        } else if(fPos === 'top11_50') {
          if(posLatest <= 10 || posLatest > 50) return false;
        } else if(fPos === 'low') {
          if(posLatest > 0 && posLatest <= 50) return false; // N/A (posLatest is 0) or > 50 is allowed
        }
      }
    }

    return true;
  });

  // Web đã ghim 📌: luôn hiện, KHÔNG bị bộ lọc / tìm kiếm ẩn đi (ghép lên đầu bảng sau bước sắp xếp)
  const pinnedWs = allTrackedWs.filter(w => getWstSite(w.id)?.pinned)
    .sort((a, b) => (getWstSite(a.id).pinnedAt || 0) - (getWstSite(b.id).pinnedAt || 0));

  if(!list.length && !pinnedWs.length){
    tbody.innerHTML=''; if(thead) thead.innerHTML=''; empty.style.display='block';
    return;
  }
  empty.style.display='none';

  // Filter: index
  const fIndex = document.getElementById('wst_filter_index')?.value||'';
  if(fIndex){
    list = list.filter(w=>{
      const site=getWstSite(w.id);
      const entries=(site?.entries||[]).slice().sort((a,b)=>b.date.localeCompare(a.date));
      return wstIdxLast(site, wstIdxGsc).v===fIndex;
    });
  }

  if(!list.length && !pinnedWs.length){ tbody.innerHTML=''; if(thead) thead.innerHTML=''; empty.style.display='block'; return; }
  empty.style.display='none';

  // Sort logic
  if (_wstSortCol && _wstSortDir !== 'none') {
    list.sort((a, b) => {
      let valA, valB;
      const siteA = getWstSite(a.id);
      const siteB = getWstSite(b.id);
      const entriesA = (siteA?.entries || []).slice().sort((x, y) => y.date.localeCompare(x.date));
      const entriesB = (siteB?.entries || []).slice().sort((x, y) => y.date.localeCompare(x.date));
      
      if (_wstSortCol === 'url301') {
        const kidsA = getW301Children(a);
        const latest301A = kidsA.length ? kidsA[kidsA.length-1] : null;
        valA = latest301A ? (latest301A.url || latest301A.sourceUrl || '') : (a.url || '');
        
        const kidsB = getW301Children(b);
        const latest301B = kidsB.length ? kidsB[kidsB.length-1] : null;
        valB = latest301B ? (latest301B.url || latest301B.sourceUrl || '') : (b.url || '');
      } 
      else if (_wstSortCol === 'brand') {
        valA = a.brand || '';
        valB = b.brand || '';
      } 
      else if (_wstSortCol === 'team') {
        valA = a.team || '';
        valB = b.team || '';
      } 
      else if (_wstSortCol === 'keyword') {
        valA = siteA?.mainKeyword || a.brand || '';
        valB = siteB?.mainKeyword || b.brand || '';
      } 
      else if (_wstSortCol === 'clicks' || _wstSortCol === 'imps' || _wstSortCol === 'ctr' || _wstSortCol === 'pos') {
        const gscA = wstGetGscPeriodData(a.id, _wstGscPeriod);
        const gscB = wstGetGscPeriodData(b.id, _wstGscPeriod);
        if (_wstSortCol === 'clicks') { valA = gscA.clicks; valB = gscB.clicks; }
        else if (_wstSortCol === 'imps') { valA = gscA.imps; valB = gscB.imps; }
        else if (_wstSortCol === 'ctr') { valA = gscA.ctr; valB = gscB.ctr; }
        else { valA = gscA.pos || 999; valB = gscB.pos || 999; }
      } 
      else if (_wstSortCol === 'rank') {
        const parseRank = (rankStr) => {
          if (!rankStr) return 999;
          if (/Out \d+/.test(rankStr) || rankStr.includes('Lỗi') || rankStr.includes('API')) return 999;
          const rawNum = parseInt(rankStr.replace(/<[^>]*>?/gm, ''));
          return isNaN(rawNum) ? 999 : rawNum;
        };
        valA = parseRank(entriesA[0]?.rank);
        valB = parseRank(entriesB[0]?.rank);
      } 
      else if (_wstSortCol === 'index' || _wstSortCol === 'idxs' || _wstSortCol === 'idxe') {
        const fn = _wstSortCol === 'idxs' ? wstIdxSerper : _wstSortCol === 'idxe' ? wstIdxExt : wstIdxGsc;
        valA = entriesA.find(e => fn(e)) ? fn(entriesA.find(e => fn(e))) : '';
        valB = entriesB.find(e => fn(e)) ? fn(entriesB.find(e => fn(e))) : '';
      } 
      else if (_wstSortCol === 'updated') {
        valA = a.lastUpdatedAt || '';
        valB = b.lastUpdatedAt || '';
      }
      else if (_wstSortCol === 'wstt') {
        const L = wsttCfg().list;
        const ix = (st) => { const i = st && st.wstt ? L.indexOf(st.wstt) : -1; return i < 0 ? 9999 : i; };
        valA = ix(siteA);
        valB = ix(siteB);
      }
      else if (String(_wstSortCol).startsWith('g_') && window.G4) {
        valA = G4.sortVal(a, _wstSortCol);
        valB = G4.sortVal(b, _wstSortCol);
      }
      else if (String(_wstSortCol).startsWith('b_') && window.BUD) {
        valA = BUD.sortVal(a, _wstSortCol);
        valB = BUD.sortVal(b, _wstSortCol);
      }
      else if (_wstSortCol === 'ctotal' || _wstSortCol === 'cindexed' || _wstSortCol === 'cnotindexed' || _wstSortCol === 'crate' || _wstSortCol === 'cupdated') {
        var csA = _wstContentStats[a.id] || {}, csB = _wstContentStats[b.id] || {};
        var totA = (csA.postCount === 0 || csA.postCount > 0) ? csA.postCount : null;
        var totB = (csB.postCount === 0 || csB.postCount > 0) ? csB.postCount : null;
        var idxA = csA.indexed || 0, idxB = csB.indexed || 0;
        // site chưa quét (null) đẩy xuống cuối bằng -1
        if (_wstSortCol === 'ctotal')         { valA = (totA==null?-1:totA);   valB = (totB==null?-1:totB); }
        else if (_wstSortCol === 'cindexed')  { valA = (totA==null?-1:idxA);   valB = (totB==null?-1:idxB); }
        else if (_wstSortCol === 'cnotindexed'){ valA = (totA==null?-1:Math.max(0,totA-idxA)); valB = (totB==null?-1:Math.max(0,totB-idxB)); }
        else if (_wstSortCol === 'crate')     { valA = (totA?idxA/totA:-1);    valB = (totB?idxB/totB:-1); }
        else if (_wstSortCol === 'cupdated')  { valA = csA.lastContentUpdate || ''; valB = csB.lastContentUpdate || ''; }
        else if (_wstSortCol === 'redirect301') {
          const getLatestTime = (wsId) => {
            const site = getWstSite(wsId);
            const cmds = site?.redirectCommands || [];
            if (cmds.length === 0) return 0;
            const latest = cmds[cmds.length - 1];
            try {
              const parts = latest.createdAt.split(' ');
              if (parts.length === 2) {
                const hms = parts[0].split(':');
                const dmy = parts[1].split('/');
                return new Date(dmy[2], dmy[1]-1, dmy[0], hms[0], hms[1], hms[2]).getTime();
              }
            } catch(e){}
            return 1;
          };
          valA = getLatestTime(a.id);
          valB = getLatestTime(b.id);
        }
      }

      let comp = 0;
      if (typeof valA === 'number' && typeof valB === 'number') {
        comp = valA - valB;
      } else {
        comp = String(valA).localeCompare(String(valB), 'vi', { sensitivity: 'base' });
      }
      return _wstSortDir === 'asc' ? comp : -comp;
    });
  }

  if (sortDifficulty) {
    list.sort((a, b) => {
      const diffScores = { 'Rất Khó': 5, 'Khó': 4, 'Trung Bình': 3, 'Dễ': 2, 'Rất Dễ': 1 };
      const scoreA = diffScores[a.difficulty] || 0;
      const scoreB = diffScores[b.difficulty] || 0;
      if (sortDifficulty === 'hard_to_easy') {
        return scoreB - scoreA;
      } else {
        return scoreA - scoreB;
      }
    });
  }

  // Ghép web đã ghim lên đầu (thứ tự theo lúc ghim), phần còn lại giữ nguyên lọc + sắp xếp
  if (pinnedWs.length) {
    const pinIds = new Set(pinnedWs.map(w => w.id));
    list = pinnedWs.concat(list.filter(w => !pinIds.has(w.id)));
  }

  // Build table header
  if(thead){
    thead.innerHTML = `<tr style="background:#f8f9fa;border-bottom:2px solid var(--gray-border)">
      <th style="padding:8px 6px;text-align:center"><input type="checkbox" id="wstSelectAll" onchange="wstToggleSelectAll(this)" style="cursor:pointer;accent-color:var(--red)"></th>
      <th onclick="wstHandleSort('url301')" style="padding:8px 10px;text-align:left;font-size:11px;cursor:pointer;user-select:none">URL hiện tại (301) ${wstGetSortIndicator('url301')}</th>
      <th onclick="wstHandleSort('brand')" style="padding:8px 10px;text-align:left;font-size:11px;cursor:pointer;user-select:none">Website (gốc) ${wstGetSortIndicator('brand')}</th>
      <th onclick="wstHandleSort('team')" style="padding:8px 10px;text-align:left;font-size:11px;cursor:pointer;user-select:none">Team ${wstGetSortIndicator('team')}</th>
      <th onclick="wstHandleSort('wstt')" style="padding:8px 6px;text-align:left;font-size:11px;cursor:pointer;user-select:none;white-space:nowrap">Trạng thái ${wstGetSortIndicator('wstt')} <span id="wsttMgrBtn" onclick="event.stopPropagation();wsttOpenMgr()" title="Thêm / đổi màu / đổi tên / xoá trạng thái" style="cursor:pointer;padding:0 3px">⚙</span></th>
      ${(_wstMode === 'budget' || _wstMode === 'ga4') ? '' : `<th onclick="wstHandleSort('keyword')" style="padding:8px 10px;text-align:left;font-size:11px;cursor:pointer;user-select:none">Từ khóa SEO ${wstGetSortIndicator('keyword')}</th>`}
      ${_wstMode !== 'content' && _wstMode !== 'budget' && _wstMode !== 'ga4' ? '<th onclick="wstHandleSort(\'redirect301\')" style="padding:8px 10px;text-align:center;font-size:11px;cursor:pointer;user-select:none">Lệnh 301 ' + wstGetSortIndicator('redirect301') + '</th>' : ''}
      ${wstHeadRight()}
    </tr>`;
  }



  tbody.innerHTML = list.map(w=>{
    const site = getWstSite(w.id);
    const entries = (site?.entries||[]).slice().sort((a,b)=>b.date.localeCompare(a.date));
    const last = entries[0];
    // FIX: Sửa lỗi hiển thị URL 301 bằng cách duyệt qua toàn bộ chuỗi 301 (forward chain) và chuẩn hóa URL
    const latest301 = wstLatest301(w);
    const display301Url = latest301 ? (latest301.url||latest301.sourceUrl||'—') : (w.url||'—');
    const isSameAsSource = !latest301;
    const isSelected = _wstSelected.has(w.id);
    const ixG = wstIdxLast(site, wstIdxGsc), ixS = wstIdxLast(site, wstIdxSerper), ixE = wstIdxLast(site, wstIdxExt);
    const inGsc = site?.gscConnectionStatus === 'connected';

    const isPinned = !!site?.pinned;
    return `<tr style="border-bottom:1px solid #f0f0f0;${isSelected?'background:#fdf2f2;':''}${isPinned?'box-shadow:inset 3px 0 0 var(--t-warn);':''}" onmouseover="if(!${isSelected})this.style.background='#fafafa'" onmouseout="if(!${isSelected})this.style.background=''">
      <td style="padding:6px;text-align:center">
        <input type="checkbox" class="wst-chk" data-id="${w.id}" onchange="wstToggleSelect(${w.id},this)" ${isSelected?'checked':''} style="cursor:pointer;accent-color:var(--red)">
      </td>
      <td style="padding:8px 6px;overflow:hidden">
        ${(()=>{
          const dW = isSameAsSource ? w : latest301;
          const dColor = isSameAsSource ? 'var(--blue)' : '#6c5ce7';
          const sc = WS_STATUS_COLOR[dW.status]||'#999';
          return `<div style="display:flex;align-items:center;gap:6px">
            <button onclick="wstShowWebInfo(${dW.id})" style="font-size:16px;flex-shrink:0;background:none;border:none;cursor:pointer;padding:0;line-height:1" title="Xem thông tin ${dW.brand}">${WS_STATUS_ICON[dW.status]||'🌐'}</button>
            <div style="min-width:0">
              <div style="font-weight:600;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${wstBrandHtml(dW)}${wstVerifiedBadge(dW)}</div>
              <div style="font-size:10px;color:${dColor};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:130px">${wstUrlHtml(dW)}</div>
              <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:2px">
                <span style="font-size:10px;padding:0 5px;border-radius:8px;background:${sc}18;color:${sc}">${dW.status||''}</span>
                ${(dW.tags?.length ? dW.tags : w.tags || []).map(t => `<span style="font-size:9px;padding:1px 4px;border-radius:4px;background:#1f6feb20;color:var(--t-accent);border:1px solid #1f6feb40;white-space:nowrap;">${t}</span>`).join('')}
              </div>
            </div>
          </div>`;
        })()}
      </td>
      <td style="padding:8px 6px;overflow:hidden">
        ${(()=>{
          const sc = WS_STATUS_COLOR[w.status]||'#999';
          return `<div style="display:flex;align-items:center;gap:6px">
            <button onclick="wstShowWebInfo(${w.id})" style="font-size:16px;flex-shrink:0;background:none;border:none;cursor:pointer;padding:0;line-height:1" title="Xem thông tin ${w.brand}">${WS_STATUS_ICON[w.status]||'🌐'}</button>
            <div style="min-width:0">
              <div style="font-weight:600;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${wstBrandHtml(w)}${wstVerifiedBadge(w)}</div>
              <div style="font-size:10px;color:var(--blue);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:130px">${wstUrlHtml(w)}</div>
              <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:2px">
                <span style="font-size:10px;padding:0 5px;border-radius:8px;background:${sc}18;color:${sc}">${w.status||''}</span>
                ${(w.tags||[]).map(t => `<span style="font-size:9px;padding:1px 4px;border-radius:4px;background:#1f6feb20;color:var(--t-accent);border:1px solid #1f6feb40;white-space:nowrap;">${t}</span>`).join('')}
              </div>
            </div>
          </div>`;
        })()}
      </td>
      <td style="padding:8px 10px;font-size:11px">
        ${teamBadgeHtml(w.team || 'Team 01', 'lg')}
      </td>
      ${wsttCell(w)}
      ${(_wstMode === 'budget' || _wstMode === 'ga4') ? '' : `<td style="padding:8px 10px;font-size:11px;">
        <div style="display:flex;align-items:center;gap:4px">
          <input type="text" placeholder="${w.brand||'Nhập từ khóa...'}" value="${site?.mainKeyword || w.brand || ''}" onchange="wstSaveKeyword(${w.id}, this.value)" style="width:100px;font-size:11px;padding:2px 4px;height:24px">
          <button id="wstRk_${w.id}" onclick="wstQueueRank(${w.id})" style="background:none;border:1px solid var(--gray-border);border-radius:4px;cursor:pointer;padding:2px 4px;font-size:10px" title="Kiểm tra rank ngay">↺</button>
        </div>
      </td>`}
      ${wstRender301Cell(w, site)}
      
      
      ${_wstMode==='budget' ? BUD.rowRight(w, site) : _wstMode==='ga4' ? G4.rowRight(w, site) : _wstMode==='content' ? wstRowRightContent(w, site) : `
      ${(()=>{
        const gscData = wstGetGscPeriodData(w.id, _wstGscPeriod);
        
        const renderTrend = (latestVal, prevVal, isLowerBetter = false, formatFn) => {
          if (latestVal === 0) return '—';
          const diff = latestVal - prevVal;
          let icon = '';
          let color = '';
          if (prevVal > 0 && diff !== 0) {
            if (diff > 0) {
              icon = '▲';
              color = isLowerBetter ? '#e74c3c' : '#27ae60';
            } else {
              icon = '▼';
              color = isLowerBetter ? '#27ae60' : '#e74c3c';
            }
          }
          const changeVal = isLowerBetter ? -diff : diff;
          const changeText = (prevVal > 0 && diff !== 0) ? ` (So với giai đoạn trước: ${changeVal > 0 ? '+' : ''}${formatFn(changeVal)})` : '';
          const iconHtml = icon ? `<span style="color:${color};font-size:9px;margin-left:3px;font-weight:bold" title="${changeText}">${icon}</span>` : '';
          return `<span title="Giai đoạn này: ${formatFn(latestVal)}${changeText}">${formatFn(latestVal)}${iconHtml}</span>`;
        };
        
        const clicksHtml = renderTrend(gscData.clicks, gscData.clicksPrev, false, (val) => val.toLocaleString());
        const impsHtml = renderTrend(gscData.imps, gscData.impsPrev, false, (val) => {
          return val >= 1000 ? (val / 1000).toFixed(1) + 'k' : val.toLocaleString();
        });
        
        return `
          <td style="padding:8px 10px;text-align:center;font-weight:600;color:var(--t-accent);cursor:pointer" onclick="wstOpenGscModal(${w.id})">${clicksHtml}</td>
          <td style="padding:8px 10px;text-align:center;color:#88d49e;cursor:pointer" onclick="wstOpenGscModal(${w.id})">${impsHtml}</td>
        `;
      })()}
      <td id="idxs_td_${w.id}" style="padding:8px 4px;text-align:center;font-size:16px;cursor:pointer" onclick="wstCheckIndexStatusSerper(${w.id})" title="${wstIsCMB(w) ? 'CMB — đang cấu hình bot, chưa vận hành: index mặc định ❌, không check' : `Serper: ${ixS.v || 'Chưa kiểm tra'}${ixS.date ? `\nNgày check: ${ixS.date}` : ''}\n(Bấm để check ngay bằng Serper, 1 credit)`}">${wstIsCMB(w) ? '❌' : wstIdxIcon(ixS.v, ixS.date, 'Bấm để check lại bằng Serper.')}</td>
      <td id="idxe_td_${w.id}" style="padding:8px 4px;text-align:center;font-size:16px;cursor:pointer" onclick="wstCheckIndexStatusExt(${w.id})" title="${wstIsCMB(w) ? 'CMB — đang cấu hình bot, chưa vận hành: index mặc định ❌, không check' : `Tiện ích nthieu Agent: ${ixE.v || 'Chưa kiểm tra'}${ixE.date ? `\nNgày check: ${ixE.date}` : ''}\n(Bấm để check ngay bằng tiện ích trên máy mặc định)`}">${wstIsCMB(w) ? '❌' : wstIdxIcon(ixE.v, ixE.date, 'Bấm để check lại bằng tiện ích.')}</td>
      <td id="rank_td_${w.id}" style="padding:8px 10px;text-align:center;font-size:12px;font-weight:600">
        ${wstIsCMB(w) ? '<span style="font-size:10px;padding:2px 8px;border-radius:10px;background:rgba(130,80,223,.15);color:var(--t-done2);font-weight:700" title="Đang cấu hình bot Google thu thập dữ liệu — chưa vận hành, không check rank">CMB</span>'
          : !last?'<span style="color:var(--text-muted)">N/A</span>':wstFormatRankUI(last.rank) + wstRankChainCellHtml(last, w)}
      </td>
      <td id="index_td_${w.id}" style="padding:8px 4px;text-align:center;font-size:16px" title="${wstIsCMB(w) ? 'CMB — đang cấu hình bot, chưa vận hành: index mặc định ❌, không check' : !inGsc ? `Web chưa có trong Google Search Console${ixG.v ? `\nKết quả GSC cũ: ${ixG.v} (${ixG.date})` : ''}` : `GSC: ${ixG.v || 'Chưa có kết quả'}${ixG.date ? `\nNgày đồng bộ: ${ixG.date}` : ''}\n(Tự cập nhật khi đồng bộ GSC)`}">${wstIsCMB(w) ? '❌' : !inGsc ? '<span style="color:var(--t-warn)">⚠️</span>' : wstIdxIcon(ixG.v, ixG.date, 'Chờ lần đồng bộ GSC sau.')}</td>
      ${(() => {
        const cache = (typeof _gscCache !== 'undefined' ? _gscCache[w.id] : null) || {};
        const gscDate = cache.syncedAt || '';
        const rankDate = last?.date || '';
        const manualDate = site?.lastUpdatedAt || '';
        let finalDate = '—';
        
        const dates = [manualDate, gscDate, rankDate].filter(Boolean);
        if (dates.length > 0) {
          dates.sort();
          finalDate = dates[dates.length - 1];
        }
        const formatShortDate = (dStr) => {
    if (!dStr || dStr === '—') return '—';
    try {
      const parts = dStr.split(' ');
      if (parts.length === 2) {
        const ymd = parts[0].split('-');
        const hms = parts[1].split(':');
        if (ymd.length === 3 && hms.length >= 2) {
          return `${ymd[2]}/${ymd[1]} ${hms[0]}:${hms[1]}`;
        }
      } else {
        const ymd = dStr.split('-');
        if (ymd.length === 3) return `${ymd[2]}/${ymd[1]}`;
      }
    } catch(e){}
    return dStr;
  };
  const shortFinalDate = formatShortDate(finalDate);
  return `<td style="padding:8px 6px;font-size:11px;color:var(--text-muted);white-space:nowrap;text-align:center;" title="Bất kỳ thay đổi nào: ${finalDate}\nCheck Rank: ${rankDate || 'Chưa rõ'}\nĐồng bộ GSC: ${gscDate || 'Chưa rõ'}\nNhập thủ công/Note: ${manualDate || 'Chưa rõ'}">${shortFinalDate}</td>`;
      })()}
      <td style="padding:8px 10px;text-align:center;white-space:nowrap">
        ${(() => {
          let targetWs = w;
          if (w.is301) {
            const chain = getWstRedirectChainBackward(w);
            const parent = chain.find(x => !x.is301) || chain[chain.length - 1];
            if (parent) targetWs = parent;
          }
          const siteTarget = getWstSite(targetWs.id);
          const gscStatus = siteTarget?.gscConnectionStatus || 'not_connected';
          const gscEmail = siteTarget?.gscEmail || '';
          if (gscStatus === 'connected') {
            return `<span class="wst-gsc-badge" style="font-size:9px;padding:2px 5px;background:rgba(46,160,67,0.15);color:var(--t-success);border:1px solid rgba(46,160,67,0.4);border-radius:4px;font-weight:700;margin-right:4px;display:inline-block;vertical-align:middle" title="website thuộc tài sản gsc email: ${gscEmail}">GSC</span>`;
          } else if (gscStatus === 'disconnected') {
            return `<span class="wst-gsc-badge" style="font-size:9px;padding:2px 5px;background:rgba(248,81,73,0.15);color:var(--t-danger);border:1px solid rgba(248,81,73,0.4);border-radius:4px;font-weight:700;margin-right:4px;display:inline-block;vertical-align:middle" title="mất kết nối tài khoản gsc email: ${gscEmail}">GSC</span>`;
          } else {
            return `<span class="wst-gsc-badge" style="font-size:9px;padding:2px 5px;background:var(--t-muted);color:var(--t-fg-muted);border:1px solid var(--t-border);border-radius:4px;margin-right:4px;display:inline-block;vertical-align:middle" title="chưa ghi nhận email sở hữu">GSC</span>`;
          }
        })()}
        <button onclick="wstOpenDashboard(${w.id})" class="btn btn-sm btn-outline" style="font-size:11px;padding:2px 6px;vertical-align:middle" title="Xem Dashboard">📊</button>
        <button onclick="wstWriteForSite(${w.id})" class="btn btn-sm" style="font-size:11px;padding:2px 6px;background:#7c5cff;color:#fff;border:none;border-radius:4px;vertical-align:middle" title="Viết bài cho ${w.brand} (không cần mở Dashboard)">✍️</button>
        <button onclick="wstTogglePin(${w.id})" class="btn btn-sm btn-outline" style="font-size:11px;padding:2px 6px;vertical-align:middle;${isPinned ? 'background:rgba(210,153,34,0.18);border-color:var(--t-warn)' : 'opacity:.45;filter:grayscale(1)'}" title="${isPinned ? 'Bỏ ghim' : 'Ghim lên đầu — luôn hiện, không bị bộ lọc ẩn'}">📌</button>
        <button onclick="wstRemoveTracking(${w.id})" class="btn btn-sm btn-outline" style="font-size:11px;padding:2px 5px;color:#e74c3c;border-color:#e74c3c;vertical-align:middle" title="Bỏ theo dõi">×</button>
      </td>`}
    </tr>`;
  }).join('');

  wstQPaint();
  if (_wstMode === 'ga4' && window.G4) G4.afterRender();
  // Render bulk bar
  wstRenderBulkBar();
}

function wstToggleAdvancedFilters() {
  const panel = document.getElementById('wstAdvancedFilters');
  if (!panel) return;
  if (panel.style.display === 'none') {
    panel.style.display = 'flex';
  } else {
    // Reset all advanced filter values when closing
    const fRedirect301 = document.getElementById('wst_filter_redirect301');
    if (fRedirect301) fRedirect301.value = '';
    const fStatus = document.getElementById('wst_filter_status');
    const fGsc = document.getElementById('wst_filter_gsc');
    const fClicks = document.getElementById('wst_filter_clicks');
    const fImps = document.getElementById('wst_filter_imps');
    const fPos = document.getElementById('wst_filter_pos');
    
    if(fStatus) fStatus.value = '';
    if(fGsc) fGsc.value = '';
    if(fClicks) fClicks.value = '';
    if(fImps) fImps.value = '';
    if(fPos) fPos.value = '';
    
    panel.style.display = 'none';
    renderWsTrack();
  }
}


function wsQuickAddTracking(wsId){
  const w = websites.find(x=>x.id===wsId);
  if(!w) return;
  if(w.is301){
    toast('Web 301 tự động theo dõi theo web gốc','#e67e22',3000);
    return;
  }
  if(siteTracking.some(s=>s.wsId===wsId)){
    // Đã có trong danh sách -> Xóa bỏ (Bỏ theo dõi)
    siteTracking = siteTracking.filter(s=>s.wsId!==wsId);
    saveWsTrack();
    renderWebsites();
    toast('📉 Đã bỏ theo dõi '+w.brand,'#e74c3c',2500);
    return;
  }
  // Chưa có -> Thêm mới
  siteTracking.push({wsId,entries:[]});
  saveWsTrack();
  renderWebsites();
  toast('📈 Đã thêm '+w.brand+' vào theo dõi','#27ae60',2500);
}

function wsBulkAddToTracking(){
  const sel = _wsSelected;
  if(!sel||!sel.size){ toast('Chưa chọn website nào','#e74c3c'); return; }
  let added=0, skipped=0, is301=0;
  sel.forEach(wsId=>{
    const id=typeof wsId==='number'?wsId:parseInt(wsId);
    const w=websites.find(x=>x.id===id);
    if(!w) return;
    if(w.is301){ is301++; return; }
    if(siteTracking.some(s=>s.wsId===id)){ skipped++; return; }
    siteTracking.push({wsId:id,entries:[]});
    added++;
  });
  if(added) saveWsTrack();
  renderWebsites();
  let msg = added?`✅ Đã thêm ${added} web vào theo dõi`:'';
  if(skipped) msg += (msg?', ':'')+`${skipped} web đã có`;
  if(is301) msg += (msg?', ':'')+`${is301} web 301 bỏ qua`;
  toast(msg||'Không có web nào được thêm','#27ae60',3500);
}

function wstShowWebInfo(wsId){
  const w = websites.find(x=>x.id===wsId);
  if(!w) return;
  websiteInfoTarget = w;
  showWebsiteInfo(w, true);
}



function wstAddEntry(wsId){
  _wstSelectedWsId = wsId;
  openWstAddModal();
}

function wstRemoveTracking(wsId){
  const w = websites.find(x=>x.id===wsId);
  if(!confirm('Bỏ theo dõi '+w?.brand+'?')) return;
  siteTracking = siteTracking.filter(s=>s.wsId!==wsId);
  saveWsTrack();
  renderWsTrack();
}

function wstOpenDetail(wsId){
  const w = websites.find(x=>x.id===wsId);
  const site = getWstSite(wsId);
  if(!w||!site) return;
  const entries = (site.entries||[]).slice().sort((a,b)=>b.date.localeCompare(a.date));
  const indexBadge = v => wstGetIndexBadgeHTML(v, true);
  const ov = document.createElement('div');
  ov.id='wstDetailOv';
  ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:center;justify-content:center';
  ov.onclick=e=>{if(e.target===ov)ov.remove()};
  ov.innerHTML=`<div style="background:#fff;border-radius:12px;padding:22px;width:620px;max-width:95vw;max-height:85vh;overflow-y:auto;box-shadow:0 8px 32px rgba(0,0,0,.2)">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
      <div><div style="font-weight:700;font-size:15px">💼 ${wstBrandHtml(w)}</div><div style="font-size:11px;color:var(--blue)">${wstUrlHtml(w)}</div></div>
      <div style="display:flex;gap:6px">
        <button onclick="wstAddEntry(${wsId});document.getElementById('wstDetailOv').remove()" class="btn btn-primary btn-sm">+ Thêm dữ liệu</button>
        <button onclick="document.getElementById('wstDetailOv').remove()" style="background:none;border:none;cursor:pointer;font-size:20px;color:var(--text-muted)">×</button>
      </div>
    </div>
    ${!entries.length?'<div style="text-align:center;padding:24px;color:var(--text-muted)">Chưa có dữ liệu</div>':`
    <table style="width:100%;border-collapse:collapse;font-size:12px">
      <thead><tr style="background:#f8f9fa;border-bottom:2px solid var(--gray-border)">
        <th style="padding:7px 8px;text-align:left">Ngày</th>
        <th style="padding:7px 8px;text-align:center">🏆 Rank</th>
        <th style="padding:7px 8px;text-align:center">🔗 BL</th>
        <th style="padding:7px 8px;text-align:center">🔍 Index</th>
        <th style="padding:7px 8px;text-align:left">Ghi chú</th>
        <th style="padding:7px 8px;width:30px"></th>
      </tr></thead>
      <tbody>${entries.map((e,i)=>{
        const prev=entries[i+1];
        const rD=prev&&prev.rank&&e.rank?e.rank-prev.rank:null;
        const bD=prev&&prev.backlinks&&e.backlinks?e.backlinks-prev.backlinks:null;
        return `<tr style="border-bottom:1px solid #f0f0f0">
          <td style="padding:7px 8px;font-weight:${i===0?'600':'400'}">${e.date}</td>
          <td style="padding:7px 8px;text-align:center">${e.rank||'—'}${rD!==null?` <span style="font-size:10px;color:${rD<0?'#27ae60':'#e74c3c'}">${rD<0?'▲'+Math.abs(rD):'▼'+rD}</span>`:''}</td>
          <td style="padding:7px 8px;text-align:center">${e.backlinks||'—'}${bD!==null?` <span style="font-size:10px;color:${bD>0?'#27ae60':'#e74c3c'}">${bD>0?'+'+bD:bD}</span>`:''}</td>
          <td style="padding:7px 8px;text-align:center">${indexBadge(wstIdxGsc(e))}</td>
          <td style="padding:7px 8px;color:var(--text-muted);max-width:160px">${e.note||'—'}</td>
          <td style="padding:7px 8px"><button onclick="wstDeleteEntry(${wsId},'${e.id}')" style="background:none;border:none;cursor:pointer;color:var(--text-muted);opacity:.4;font-size:13px" onmouseover="this.style.opacity=1;this.style.color='#e74c3c'" onmouseout="this.style.opacity=.4;this.style.color='var(--text-muted)'">🗑</button></td>
        </tr>`}).join('')}</tbody>
    </table>`}
  </div>`;
  document.body.appendChild(ov);
}


function wstSelectWeb(wsId){
  _wstSelectedWsId = wsId;
  const sel = document.getElementById('wst_filter_ws');
  if(sel) sel.value = wsId;
  renderWsTrack();
}

function renderWstContent(wsId){
  const content = document.getElementById('wstContent');
  if(!content) return;
  const w = websites.find(x=>x.id===wsId);
  const site = getWstSite(wsId);
  if(!w||!site){ content.innerHTML='<div style="padding:20px;color:var(--text-muted)">Không tìm thấy dữ liệu.</div>'; return; }

  const entries = (site.entries||[]).slice().sort((a,b)=>b.date.localeCompare(a.date));

  const indexBadge = v => wstGetIndexBadgeHTML(v, false);

  content.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap">
      <div style="font-weight:700;font-size:15px">📈 ${wstBrandHtml(w)}</div>
      <div style="font-size:11px;color:var(--blue)">${wstUrlHtml(w)}</div>
      <button onclick="openWstAddModal()" class="btn btn-primary btn-sm" style="margin-left:auto">+ Thêm dữ liệu</button>
    </div>

    ${!entries.length ? '<div style="text-align:center;padding:32px;color:var(--text-muted)">Chưa có dữ liệu nào. Bấm "+ Thêm dữ liệu" để bắt đầu.</div>' : `
    <table style="width:100%;border-collapse:collapse;font-size:12px">
      <thead><tr style="background:#f8f9fa;border-bottom:2px solid var(--gray-border)">
        <th style="padding:8px 10px;text-align:left">Ngày</th>
        <th style="padding:8px 10px;text-align:center">🏆 Rank TB</th>
        <th style="padding:8px 10px;text-align:center">🔗 Backlink</th>
        <th style="padding:8px 10px;text-align:center">🔍 Index</th>
        <th style="padding:8px 10px;text-align:left">📝 Ghi chú</th>
        <th style="padding:8px 10px;width:60px"></th>
      </tr></thead>
      <tbody>
        ${entries.map((e,i)=>{
          // Compare with previous entry (older)
          const prev = entries[i+1];
          const rankDiff = prev&&prev.rank&&e.rank ? e.rank-prev.rank : null;
          const blDiff = prev&&prev.backlinks&&e.backlinks ? e.backlinks-prev.backlinks : null;
          const rankArrow = rankDiff===null?'':(rankDiff<0?'<span style="color:#27ae60;font-size:10px">▲'+Math.abs(rankDiff)+'</span>':(rankDiff>0?'<span style="color:#e74c3c;font-size:10px">▼'+rankDiff+'</span>':''));
          const blArrow = blDiff===null?'':(blDiff>0?'<span style="color:#27ae60;font-size:10px">+'+blDiff+'</span>':(blDiff<0?'<span style="color:#e74c3c;font-size:10px">'+blDiff+'</span>':''));
          return `<tr style="border-bottom:1px solid #f0f0f0;${i===0?'background:#f9f9f9':''}">
            <td style="padding:8px 10px;font-weight:${i===0?'600':'400'}">${e.date}</td>
            <td style="padding:8px 10px;text-align:center">${e.rank||'—'} ${rankArrow}</td>
            <td style="padding:8px 10px;text-align:center">${e.backlinks||'—'} ${blArrow}</td>
            <td style="padding:8px 10px;text-align:center">${indexBadge(wstIdxGsc(e))}</td>
            <td style="padding:8px 10px;color:var(--text-muted);max-width:200px">${e.note||'—'}</td>
            <td style="padding:8px 10px;text-align:right">
              <button onclick="wstDeleteEntry(${wsId},'${e.id}')" style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:13px;opacity:.4" onmouseover="this.style.opacity=1;this.style.color='#e74c3c'" onmouseout="this.style.opacity=.4;this.style.color='var(--text-muted)'">🗑</button>
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`}`;
}

function openWstPickModal(){
  const old = document.getElementById('wstPickOverlay');
  if (old) old.remove();
  const fold = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const host = u => String(u || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
  const tracked = new Set(siteTracking.map(s => s.wsId));
  const roots = websites.filter(w => !w.is301 && w.url && !(w.cut301 && w.cut301.length));
  const kidsOf = w => {
    const out = [], seen = new Set([w.id]);
    let front = [w];
    while (front.length) {
      const urls = new Set(front.map(x => host(x.url)));
      const next = websites.filter(x => x.is301 && x.sourceUrl && !seen.has(x.id) && urls.has(host(x.sourceUrl)));
      next.forEach(x => { seen.add(x.id); out.push(x); });
      front = next;
    }
    return out;
  };
  const items = roots.map(w => {
    const kids = kidsOf(w);
    return { w, h: host(w.url), kids: kids.map(k => host(k.url)), cur: host(wstCurrentUrl(w)), team: getTeamLabel(w.team || ''), on: tracked.has(w.id) };
  }).sort((a, b) => (a.on - b.on) || String(a.w.brand || '').localeCompare(String(b.w.brand || ''), 'vi'));
  const S = { q: '', f: '', pick: new Set(), act: 0 };
  const ov = document.createElement('div');
  ov.id = 'wstPickOverlay';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(1,4,9,.6);z-index:10050;display:flex;align-items:flex-start;justify-content:center;padding:60px 16px';
  ov.innerHTML = `<style>
    #wstPickOverlay .wpk{background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:12px;width:560px;max-width:100%;box-shadow:0 16px 48px rgba(0,0,0,.45);display:flex;flex-direction:column;max-height:calc(100vh - 120px)}
    #wstPickOverlay .wpk-h{padding:14px 16px 10px;display:flex;align-items:center;gap:8px}
    #wstPickOverlay .wpk-h b{font-size:15px;color:var(--t-fg2);flex:1}
    #wstPickOverlay .wpk-x{background:none!important;border:0!important;color:var(--t-fg-muted)!important;font-size:18px;cursor:pointer;padding:0 4px!important}
    #wstPickOverlay .wpk-q{margin:0 16px;padding:9px 12px;border:1px solid var(--t-accent)!important;border-radius:8px;background:var(--t-subtle)!important;color:var(--t-fg)!important;font-size:13px;outline:none}
    #wstPickOverlay .wpk-chips{display:flex;gap:6px;padding:10px 16px 8px;flex-wrap:wrap}
    #wstPickOverlay .wpk-chips button{border:1px solid var(--t-border)!important;background:var(--t-subtle)!important;color:var(--t-fg-muted)!important;border-radius:14px!important;padding:3px 12px!important;font-size:12px;cursor:pointer}
    #wstPickOverlay .wpk-chips button.on{background:var(--t-accent)!important;border-color:var(--t-accent)!important;color:#fff!important}
    #wstPickOverlay .wpk-list{overflow:auto;border-top:1px solid var(--t-border);border-bottom:1px solid var(--t-border);min-height:120px}
    #wstPickOverlay .wpk-it{display:flex;align-items:center;gap:10px;padding:9px 16px;border-bottom:1px solid var(--t-muted);cursor:pointer}
    #wstPickOverlay .wpk-it:hover,#wstPickOverlay .wpk-it.act{background:color-mix(in srgb,var(--t-accent) 12%,transparent)}
    #wstPickOverlay .wpk-it.on{cursor:default;opacity:.55}
    #wstPickOverlay .wpk-it.on:hover{background:none}
    #wstPickOverlay .wpk-it input{width:16px;height:16px;accent-color:var(--t-accent);margin:0;flex-shrink:0;cursor:pointer}
    #wstPickOverlay .wpk-m{flex:1;min-width:0}
    #wstPickOverlay .wpk-b{font-size:13px;font-weight:600;color:var(--t-fg2);display:flex;gap:6px;align-items:center;flex-wrap:wrap}
    #wstPickOverlay .wpk-u{font-size:12px;color:var(--t-accent);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #wstPickOverlay .wpk-s{font-size:11px;color:var(--t-fg-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #wstPickOverlay .wpk-tag{font-size:10.5px;font-weight:600;padding:1px 7px;border-radius:9px;background:var(--t-muted);color:var(--t-fg-muted);white-space:nowrap}
    #wstPickOverlay .wpk-ok{font-size:11px;font-weight:600;color:var(--t-success);white-space:nowrap}
    #wstPickOverlay mark{background:color-mix(in srgb,var(--t-warn) 40%,transparent);color:inherit;border-radius:2px;padding:0 1px}
    #wstPickOverlay .wpk-f{padding:10px 16px;display:flex;align-items:center;gap:8px}
    #wstPickOverlay .wpk-f span{flex:1;font-size:12px;color:var(--t-fg-muted)}
    #wstPickOverlay .wpk-btn{border:1px solid var(--t-border)!important;background:var(--t-subtle)!important;color:var(--t-fg)!important;border-radius:6px!important;padding:6px 14px!important;font-size:13px;cursor:pointer}
    #wstPickOverlay .wpk-btn.pri{background:var(--t-accent)!important;border-color:var(--t-accent)!important;color:#fff!important}
    #wstPickOverlay .wpk-btn:disabled{opacity:.45;cursor:default}
  </style><div class="wpk">
    <div class="wpk-h"><b>＋ Chọn website để theo dõi</b><button type="button" class="wpk-x" data-x="close" title="Đóng (Esc)">✕</button></div>
    <input class="wpk-q" data-k="q" placeholder="🔍 Gõ brand / domain / web 301 / team… (không cần dấu)" autocomplete="off">
    <div class="wpk-chips" data-k="chips"></div>
    <div class="wpk-list" data-k="list"></div>
    <div class="wpk-f"><span data-k="foot"></span><button type="button" class="wpk-btn" data-x="close">Đóng</button><button type="button" class="wpk-btn pri" data-x="add" disabled>＋ Theo dõi</button></div>
  </div>`;
  document.body.appendChild(ov);
  const $ = k => ov.querySelector('[data-k="' + k + '"]');
  const qi = $('q'), list = $('list');
  const mark = (t, toks) => {
      const chars = [...String(t == null ? '' : t)], map = [];
      let f = '';
      chars.forEach((c, i) => { for (const y of fold(c)) { f += y; map.push(i); } });
      const on = chars.map(() => false);
      toks.forEach(k => { if (!k) return; let i = f.indexOf(k); while (i >= 0) { for (let j = i; j < i + k.length; j++) on[map[j]] = true; i = f.indexOf(k, i + k.length); } });
      chars.forEach((c, i) => { if (i && !fold(c) && on[i - 1]) on[i] = true; });
      let out = '', open = false;
      chars.forEach((c, i) => { if (on[i] !== open) { out += on[i] ? '<mark>' : '</mark>'; open = on[i]; } out += esc(c); });
      return open ? out + '</mark>' : out;
    };
  let vis = [];
  const paint = () => {
    const toks = fold(S.q).split(/\s+/).filter(Boolean);
    const nOn = items.filter(x => x.on).length;
    $('chips').innerHTML = [['', 'Tất cả', items.length], ['new', 'Chưa theo dõi', items.length - nOn], ['on', 'Đang theo dõi', nOn]].map(c => `<button type="button" data-f="${c[0]}" class="${S.f === c[0] ? 'on' : ''}">${c[1]} · ${c[2]}</button>`).join('');
    vis = items.filter(x => (!S.f || (S.f === 'on') === x.on) && toks.every(k => fold(x.w.brand + ' ' + x.h + ' ' + x.team).includes(k) || x.kids.some(h => fold(h).includes(k))));
    if (S.act >= vis.length) S.act = Math.max(0, vis.length - 1);
    list.innerHTML = vis.length ? vis.map((x, i) => {
      const via = toks.length && !toks.every(k => fold(x.w.brand + ' ' + x.h + ' ' + x.team).includes(k)) ? x.kids.filter(h => toks.some(k => fold(h).includes(k))) : [];
      const sub = via.length ? 'khớp web 301: ' + via.map(h => mark(h, toks)).join(', ') : (x.kids.length ? x.kids.length + ' web 301' + (x.cur && x.cur !== x.h ? ' · đang chạy ' + esc(x.cur) : '') : 'chưa có web 301');
      return `<div class="wpk-it${x.on ? ' on' : ''}${i === S.act ? ' act' : ''}" data-i="${i}">
        ${x.on ? '<span style="width:16px;text-align:center;color:var(--t-success)">✓</span>' : `<input type="checkbox" data-c="${x.w.id}"${S.pick.has(x.w.id) ? ' checked' : ''}>`}
        <div class="wpk-m"><div class="wpk-b">${mark(x.w.brand || '', toks)}${x.team ? `<span class="wpk-tag">${mark(x.team, toks)}</span>` : ''}</div><div class="wpk-u">${mark(x.h, toks)}</div><div class="wpk-s">${sub}</div></div>
        ${x.on ? '<span class="wpk-ok">Đang theo dõi</span>' : ''}
      </div>`;
    }).join('') : `<div style="padding:30px;text-align:center;color:var(--t-fg-muted)">Không có website nào khớp "${esc(S.q)}"</div>`;
    $('foot').textContent = vis.length + ' website' + (S.pick.size ? ' · đã chọn ' + S.pick.size : '') + ' · bấm để tick nhiều web · ↑↓ + Enter thêm nhanh web đang trỏ · Esc đóng';
    const add = ov.querySelector('[data-x="add"]');
    add.disabled = !S.pick.size;
    add.textContent = S.pick.size ? '＋ Theo dõi ' + S.pick.size + ' web' : '＋ Theo dõi';
    const a = list.querySelector('.wpk-it.act');
    if (a) a.scrollIntoView({ block: 'nearest' });
  };
  const toggle = x => { if (!x || x.on) return; if (S.pick.has(x.w.id)) S.pick.delete(x.w.id); else S.pick.add(x.w.id); paint(); };
  const close = () => ov.remove();
  const commit = () => {
    if (!S.pick.size) return;
    const ids = [...S.pick];
    ids.forEach(id => { if (!siteTracking.find(t => t.wsId === id)) siteTracking.push({ wsId: id, entries: [] }); });
    _wstSelectedWsId = ids[ids.length - 1];
    saveWsTrack();
    close();
    renderWsTrack();
    toast('✓ Đã thêm ' + ids.length + ' website vào Theo dõi web', '#238636');
  };
  qi.oninput = () => { S.q = qi.value; S.act = 0; paint(); };
  ov.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); S.act = Math.min(vis.length - 1, S.act + 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); S.act = Math.max(0, S.act - 1); paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (!S.pick.size && vis[S.act] && !vis[S.act].on) S.pick.add(vis[S.act].w.id); commit(); }
  });
  ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
  ov.addEventListener('click', e => {
    const x = e.target.closest('[data-x]');
    if (x) { if (x.dataset.x === 'close') close(); else commit(); return; }
    const f = e.target.closest('[data-f]');
    if (f) { S.f = f.dataset.f; S.act = 0; paint(); qi.focus(); return; }
    const it = e.target.closest('.wpk-it');
    if (it) { S.act = Number(it.dataset.i); toggle(vis[S.act]); qi.focus(); }
  });
  paint();
  qi.focus();
}

function wstPickFilter(q){
  const ov = document.getElementById('wstPickOverlay');
  const qi = ov && ov.querySelector('[data-k="q"]');
  if (qi) { qi.value = q || ''; qi.dispatchEvent(new Event('input')); }
}

function wstAddTracking(wsId){
  if(!siteTracking.find(s=>s.wsId===wsId)){
    siteTracking.push({wsId, entries:[]});
    saveWsTrack();
  }
  _wstSelectedWsId = wsId;
  const ov = document.getElementById('wstPickOverlay');
  if(ov) ov.remove();
  renderWsTrack();
}

function openWstAddModal(){
  const wsId = _wstSelectedWsId;
  if(!wsId){ toast('Chọn website trước!','#e74c3c'); return; }
  const w = websites.find(x=>x.id===wsId);
  const site = getWstSite(wsId);
  if(!site) return;
  const entries = site.entries || [];

  const overlay = document.createElement('div');
  overlay.id = 'wstAddOverlay';
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:9999;display:flex;align-items:center;justify-content:center';
  
  // Tạo dropdown chọn ngày
  let dayOptions = `<option value="new">— Thêm ngày mới... —</option>`;
  entries.slice().sort((a,b)=>b.date.localeCompare(a.date)).forEach(e => {
    dayOptions += `<option value="${e.id}">Ngày ${e.date} (Rank: ${e.rank || '—'}, Backlinks: ${e.backlinks || '—'})</option>`;
  });

  overlay.innerHTML = `<div class="modal" style="border-radius:12px;padding:24px;width:420px;max-width:95vw;box-shadow:0 8px 32px rgba(0,0,0,.2);background:#1a202c;color:#f8fafc">
    <div style="font-weight:700;font-size:15px;margin-bottom:14px;display:flex;align-items:center;gap:8px">✏️ Điều chỉnh & Thêm dữ liệu lịch sử</div>
    
    <div style="display:flex;flex-direction:column;gap:12px">
      <div class="form-group">
        <label style="font-size:12px;font-weight:600;margin-bottom:4px;display:block;color:#a0aec0">Chọn ngày cần điều chỉnh</label>
        <select id="wst_select_entry" onchange="wstPopulateAddFormFields(this.value)" style="width:100%;padding:6px;border-radius:6px;background:#2d3748;color:#fff;border:1px solid #4a5568">
          ${dayOptions}
        </select>
      </div>

      <div class="form-group" id="wst_date_group">
        <label style="font-size:12px;font-weight:600;margin-bottom:4px;display:block;color:#a0aec0">Ngày ghi nhận</label>
        <input type="date" id="wst_date" style="width:100%;padding:6px;border-radius:6px;background:#2d3748;color:#fff;border:1px solid #4a5568" value="${todayVN()}">
      </div>

      <div class="form-group">
        <label style="font-size:12px;font-weight:600;margin-bottom:4px;display:block;color:#a0aec0">🏆 Rank Google</label>
        <input type="text" id="wst_rank" style="width:100%;padding:6px;border-radius:6px;background:#2d3748;color:#fff;border:1px solid #4a5568" placeholder="Nhập số (VD: 15) hoặc Out 100">
      </div>

      <div class="form-group">
        <label style="font-size:12px;font-weight:600;margin-bottom:4px;display:block;color:#a0aec0">🔗 Số lượng Backlinks</label>
        <input type="text" id="wst_backlinks" style="width:100%;padding:6px;border-radius:6px;background:#2d3748;color:#fff;border:1px solid #4a5568" placeholder="VD: 1520">
      </div>

      

      <div class="form-group">
        <label style="font-size:12px;font-weight:600;margin-bottom:4px;display:block;color:#a0aec0">📝 Ghi chú</label>
        <textarea id="wst_note" rows="2" style="width:100%;padding:6px;border-radius:6px;background:#2d3748;color:#fff;border:1px solid #4a5568" placeholder="Ghi chú tình trạng, thay đổi..."></textarea>
      </div>
    </div>

    <div style="display:flex;justify-content:space-between;margin-top:20px">
      <button onclick="document.getElementById('wstAddOverlay').remove()" class="btn btn-outline" style="padding:6px 14px">Huỷ</button>
      <button onclick="wstSaveEntry()" class="btn btn-primary" style="padding:6px 16px">✓ Lưu thay đổi</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  
  // Tạo hàm global tạm thời để populate dữ liệu khi chọn ngày khác nhau
  window.wstPopulateAddFormFields = function(entryId) {
    const wsId = _wstSelectedWsId;
    const site = getWstSite(wsId);
    if(!site) return;
    
    const dateInput = document.getElementById('wst_date');
    const dateGroup = document.getElementById('wst_date_group');
    const rankInput = document.getElementById('wst_rank');
    const backlinksInput = document.getElementById('wst_backlinks');
    const noteTextarea = document.getElementById('wst_note');

    if(entryId === 'new') {
      dateInput.value = todayVN();
      dateInput.disabled = false;
      dateGroup.style.opacity = '1';
      rankInput.value = '';
      backlinksInput.value = '';
      noteTextarea.value = '';
    } else {
      const entry = site.entries.find(e => e.id === entryId);
      if(entry) {
        dateInput.value = entry.date;
        dateInput.disabled = true; 
        dateGroup.style.opacity = '0.7';
        rankInput.value = entry.rank || '';
        backlinksInput.value = entry.backlinks || '';
        noteTextarea.value = entry.note || '';
      }
    }
  };
}

function wstSaveEntry(){
  const wsId = _wstSelectedWsId;
  if(!wsId) return;
  let site = getWstSite(wsId);
  if(!site){ siteTracking.push({wsId,entries:[]}); site=getWstSite(wsId); }
  if(!site.entries) site.entries = [];

  const entrySelect = document.getElementById('wst_select_entry');
  const selectedValue = entrySelect.value;

  const dateVal = document.getElementById('wst_date').value || todayVN();
  const rankValRaw = document.getElementById('wst_rank').value.trim();
  const rankVal = rankValRaw === 'Out 100' ? 'Out 100' : (parseInt(rankValRaw) || rankValRaw || null);
  const backlinksVal = document.getElementById('wst_backlinks').value.trim() || null;
  const noteVal = document.getElementById('wst_note').value.trim();

  if(selectedValue === 'new') {
    // Check trùng ngày
    const duplicate = site.entries.find(e => e.date === dateVal);
    if(duplicate) {
      if(!confirm(`Ngày ${dateVal} đã có dữ liệu. Bạn có muốn ghi đè lên ngày này không?`)) {
        return;
      }
      duplicate.rank = rankVal;
      duplicate.backlinks = backlinksVal;
      duplicate.note = noteVal;
    } else {
      site.entries.push({
        id: 'wste'+Date.now(),
        date: dateVal,
        rank: rankVal,
        backlinks: backlinksVal,
        indexed: '',
        note: noteVal
      });
    }
  } else {
    // Cập nhật ngày cũ
    const entry = site.entries.find(e => e.id === selectedValue);
    if(entry) {
      entry.rank = rankVal;
      entry.backlinks = backlinksVal;
      entry.note = noteVal;
    }
  }

  saveWsTrack(wsId);
  wstAddChangelog(wsId, 'manual_entry', `Nhập dữ liệu Rank: ${rankVal || '—'}, Backlinks: ${backlinksVal || '—'}, Note: ${noteVal || '—'}`);
  document.getElementById('wstAddOverlay').remove();
  
  renderWsTrack();
  wstOpenDashboardUI(wsId);
  toast('✓ Đã lưu và cập nhật dữ liệu lịch sử');
}



function wstDeleteEntry(wsId, entryId){
  if(!confirm('Xoá mục này?')) return;
  const site = getWstSite(wsId);
  if(!site) return;
  site.entries = site.entries.filter(e=>e.id!==entryId);
  saveWsTrack(wsId);
  wstAddChangelog(wsId, 'manual_entry', 'Xóa một dòng dữ liệu lịch sử');
  renderWsTrack();
}


function checkAndResetRecurringTasks() {
  let changed = false;
  const today = todayVN();
  recurringTasks.forEach(r => {
    const isDone = calcProjectProgress(r) >= 100 || calcTaskAutoStatus(r) === 'Hoàn thành';
    if (isDone && r.nextDate && r.nextDate <= today) {
       r.lastDone = today;
       r.nextDate = calcNextDate(today, r);
       const cols = getProjectCols(r);
       const firstColId = cols && cols.length ? cols[0].id : 'todo';
       if(r.cards) r.cards.forEach(c => { if(c.colId !== 'col_new') c.colId = firstColId; });
       delete r.pendingReason; delete r.pendingNote; delete r.pendingDate; delete r.pendingStatus;
       changed = true;
       toast(`🔁 Auto-renewed: ${r.name}`);
    }
  });
  if (changed) { saveRecurring(); renderRecurringTasks(); }
}

function renderRecurringTasks(){
  renderRecurPendingSummary();
  const list = document.getElementById('recurringList');
  const empty = document.getElementById('recurringEmpty');
  if(!list) return;
  if(!recurringTasks.length){ list.innerHTML=''; empty.style.display='block'; return; }
  empty.style.display='none';
  const today = todayVN();

  const sortVal=(document.getElementById('tkRecurFilterSort')||{}).value||'time-desc';
  const fType=(document.getElementById('tkRecurFilterType')||{}).value||'';
  const fPri=(document.getElementById('tkRecurFilterPriority')||{}).value||'';
  const fStatus=(document.getElementById('tkRecurFilterStatus')||{}).value||'';

  const typeSel = document.getElementById('tkRecurFilterType');
  if(typeSel){
    const types = [...new Set(recurringTasks.map(t=>t.type_task||t.type).filter(Boolean))].sort();
    const curType = typeSel.value;
    typeSel.innerHTML = '<option value="">🏷️ Tất cả loại</option>' + types.map(t=>`<option value="${t}" ${t===curType?'selected':''}>${t}</option>`).join('');
  }

  let filtered = recurringTasks.filter(t=>{
    if(currentMember!=='admin' && t.person!==('')) return false;
    if(fType && (t.type_task||t.type||'')!==fType) return false;
    if(fPri && (t.priority||'Bình thường')!==fPri) return false;
    if(fStatus){
      const isDone = calcProjectProgress(t)>=100 || calcTaskAutoStatus(t)==='Hoàn thành';
      const isPending = !!t.pendingReason;
      if(fStatus==='done' && !isDone) return false;
      if(fStatus==='active' && (isDone||isPending)) return false;
      if(fStatus==='pending' && !isPending) return false;
    }
    return true;
  });

  if(!filtered.length){ list.innerHTML=''; empty.style.display='block'; return; }
  empty.style.display='none';

  const getPri = (p) => p==='Cao'?3 : p==='Bình thường'?2 : p==='Thấp'?1 : 0;
  const sortFn = (a, b) => {
    if (sortVal === 'time-desc') return (b.id||0) - (a.id||0);
    if (sortVal === 'time-asc') return (a.id||0) - (b.id||0);
    if (sortVal === 'prio-desc') return getPri(b.priority) - getPri(a.priority) || ((b.id||0) - (a.id||0));
    if (sortVal === 'prio-asc') return getPri(a.priority) - getPri(b.priority) || ((a.id||0) - (b.id||0));
    return 0;
  };

  const isTaskDone = t => calcProjectProgress(t)>=100 || calcTaskAutoStatus(t)==='Hoàn thành';
  const activeList = filtered.filter(t=>!isTaskDone(t));
  const doneList   = filtered.filter(t=>isTaskDone(t));

  let html = '';
  if(activeList.length){
    const sorted = [...activeList].sort(sortFn);
    html += sorted.map(r => createTaskCardHTML(r, 'recurring')).join('');
  }

  if(doneList.length){
    const doneOpen = (localStorage.getItem('recur_done_open')||'0')==='1';
    html += `<div onclick="toggleRecurDoneSection()" style="display:flex;align-items:center;gap:8px;padding:10px 12px;cursor:pointer;background:#f0faf4;border-top:2px solid #a8deba;border-radius:6px;margin-top:16px;user-select:none">
      <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:#27ae60">✅ Đã hoàn thành (${doneList.length})</span>
      <span id="recurDoneChevron" style="margin-left:auto;font-size:11px;color:#27ae60;transform:${doneOpen?'rotate(180deg)':'rotate(0deg)'};transition:transform .2s;display:inline-block">▼</span>
    </div>`;
    if(doneOpen){
      const sorted = [...doneList].sort(sortFn);
      html += `<div id="recurDoneList">${sorted.map(r => createTaskCardHTML(r, 'recurring')).join('')}</div>`;
    } else {
      html += `<div id="recurDoneList" style="display:none"></div>`;
    }
  }
  
  list.innerHTML = html;
  updateNavBadges();
}

function renderRecurPendingSummary(){
  const summaryPanel = document.getElementById('recurPendingSummaryPanel');
  const summaryTable = document.getElementById('recurPendingSummaryTable');
  const countEl = document.getElementById('recurPendingCount');
  if(!summaryPanel || !summaryTable) return;
  
  const pendingTasks = recurringTasks.filter(t=>!!t.pendingReason && (currentMember==='admin'||t.person===('')));
  if(pendingTasks.length === 0){
    summaryPanel.style.display = 'none';
    return;
  }
  
  summaryPanel.style.display = 'block';
  countEl.textContent = pendingTasks.length;
  const tbody = summaryTable.querySelector('tbody');
  tbody.innerHTML = pendingTasks.map(t=>`
    <tr style="border-bottom:1px solid #fce0b0;background:#fffaf0">
      <td style="padding:8px 12px;font-weight:600">${t.name}</td>
      <td style="padding:8px 12px;color:var(--text-muted)">-</td>
      <td style="padding:8px 12px;color:var(--text-muted)">${t.pendingDate||''}</td>
      <td style="padding:8px 12px;color:#e67e22;font-weight:500">${t.pendingReason||''}</td>
      <td style="padding:8px 12px;font-size:11px">
        <select onchange="updateTaskPendingStatus(${t.id}, this.value, true)" style="border:1px solid #fce0b0;background:#fff;border-radius:4px;padding:2px">
          <option value="Chờ xử lý" ${t.pendingStatus==='Chờ xử lý'||!t.pendingStatus?'selected':''}>Chờ xử lý</option>
          <option value="Đang giải quyết" ${t.pendingStatus==='Đang giải quyết'?'selected':''}>Đang giải quyết</option>
          <option value="Cần Admin confirm" ${t.pendingStatus==='Cần Admin confirm'?'selected':''}>Cần Admin confirm</option>
        </select>
      </td>
      <td style="padding:8px 12px;text-align:center">
        <button onclick="openRecurPendingModal(${t.id})" class="btn-sm" style="background:#e67e22;color:#fff;border:none;border-radius:4px;cursor:pointer">Sửa</button>
        <button onclick="resolveTaskPending(${t.id}, true)" class="btn-sm" style="background:#27ae60;color:#fff;border:none;border-radius:4px;cursor:pointer;margin-left:4px">Xong</button>
      </td>
    </tr>
  `).join('');
}








function doneRecurringToday(id){
  const r = recurringTasks.find(x=>x.id===id);
  if(!r) return;
  const today = todayVN();
  // Save to done list
  let doneList = getRecurDoneToday();
  doneList = doneList.filter(d=>d.date===today); // keep only today
  if(!doneList.find(d=>d.id===id)){
    doneList.push({id, name:r.name, date:today, doneAt:today, person:r.person||''});
    saveRecurDoneToday(doneList);
  }
  // Advance next date THEN save once
  r.lastDone = today;
  r.nextDate = calcNextDate(today, r);
  saveRecurring(); // saves recurringTasks + recurDoneToday together
  setTimeout(()=>renderRecurringTasks(), 50);
  toast(`✅ Done: ${r.name} — lần tới: ${r.nextDate}`, '#27ae60', 4000);
}

function toggleRecurDoneSection(){
  const cur = (localStorage.getItem('recur_done_open')||'0')==='1';
  localStorage.setItem('recur_done_open', cur?'0':'1');
  renderRecurringTasks();
}

function undoDoneRecurring(id){
  const r = recurringTasks.find(x=>x.id===id);
  if(!r) return;
  const today = todayVN();
  // Restore nextDate FIRST before any save
  r.nextDate = today;
  r.lastDone = '';
  // Remove from done list
  let doneList = getRecurDoneToday();
  doneList = doneList.filter(d=>!(d.id===id && d.date===today));
  setRecurDoneToday(doneList);
  // Single save with both updated
  saveRecurring(); // includes recurDoneToday via getRecurDoneToday()
  setTimeout(()=>renderRecurringTasks(), 50);
  toast('↩ Đã hoàn tác — task trở lại chưa done', '#e67e22', 3000);
}

function editRecurring(id){ openNewProjectModal(true, id); }



function confirmDeleteRecurring(id){
  const found = recurringTasks.find(x=>x.id===id);
  if(!found) return;
  window._lastDeletedRecurring = found;
  recurringTasks = recurringTasks.filter(x=>x.id!==id);
  saveRecurring();
  renderRecurringTasks();
  toast('🗑 Đã xoá task định kỳ. <a onclick="undoDeleteRecurring('+id+')" style="color:#fff;text-decoration:underline;cursor:pointer;font-weight:600">Hoàn tác</a>', '#2c3e50', 6000);
}

function undoDeleteRecurring(id){
  const t = window._lastDeletedRecurring;
  if(!t || t.id!==id) return;
  window._lastDeletedRecurring = null;
  recurringTasks.unshift(t);
  saveRecurring();
  renderRecurringTasks();
  toast('✓ Đã khôi phục task định kỳ!');
}

function deleteRecurring(id){
  if(!confirm('Xoá task định kỳ này?')) return;
  recurringTasks = recurringTasks.filter(x=>x.id!==id);
  saveRecurring();
  renderRecurringTasks();
  toast('Đã xoá');
}

function createRecurringNow(id, silent){
  // Không còn tạo task trong Công việc khác nữa
  // Chỉ cập nhật nextDate trong kho task định kỳ
  return null;
}



function updateRecurringBadge(){
  const today = todayVN();
  const due = recurringTasks.filter(r=>r.nextDate&&r.nextDate<=today).length;
  const badge = document.getElementById('navBadgeRecurring');
  if(badge){ badge.textContent=due; badge.style.display=due?'':'none'; }
}

function toggleRecurringFields(){
  const checked = document.getElementById('npm_recurring')?.checked;
  const el = document.getElementById('npm_recurring_fields');
  if(el) el.style.display = checked ? 'grid' : 'none';
  if(checked) {
    npmToggleSchedule(document.getElementById('npm_recur_type')?.value || 'daily');
  }
}

function npmToggleSchedule(type){
  const d = document.getElementById('npm_recur_custom_wrap');
  const w = document.getElementById('npm_weekdays_wrap');
  const m = document.getElementById('npm_monthdays_wrap');
  if(d) d.style.display = type==='custom'?'block':'none';
  if(w) w.style.display = type==='weekly'?'block':'none';
  if(m) m.style.display = type==='monthly'?'block':'none';
}

function calcNextDate(fromDate, recurring){
  const d = new Date(fromDate+'T12:00:00');
  if(!d || isNaN(d)) return todayVN();
  const type = recurring.type;
  const days = parseInt(recurring.days)||7;
  if(type==='weekly' && recurring.weekdays && recurring.weekdays.length){
    // Find next weekday after fromDate
    for(let i=1;i<=7;i++){
      const next = new Date(d); next.setDate(d.getDate()+i);
      if(recurring.weekdays.includes(next.getDay())) return next.toISOString().split('T')[0];
    }
    d.setDate(d.getDate()+7); // fallback
  } else if(type==='monthly' && recurring.monthdays && recurring.monthdays.length){
    // Find next monthday after fromDate
    const sortedDays = [...recurring.monthdays].sort((a,b)=>a-b);
    const curDay = d.getDate();
    const curMonth = d.getMonth(), curYear = d.getFullYear();
    // Check remaining days this month
    const nextThisMonth = sortedDays.find(day=>day>curDay);
    if(nextThisMonth) return new Date(curYear, curMonth, nextThisMonth).toISOString().split('T')[0].split('T')[0];
    // Otherwise first day next month
    return new Date(curYear, curMonth+1, sortedDays[0]).toISOString().split('T')[0];
  } else if(type==='daily')  d.setDate(d.getDate()+1);
  else if(type==='weekly') d.setDate(d.getDate()+7);
  else if(type==='monthly') d.setMonth(d.getMonth()+1);
  else d.setDate(d.getDate()+days);
  return d.toISOString().split('T')[0];
}



function saveProject(){
  if (window._fbDb && !window._fbDataLoaded) {
    toast('Đang đồng bộ dữ liệu với máy chủ, vui lòng đợi vài giây rồi bấm Lưu lại!', '#e74c3c');
    return;
  }
  const name=(document.getElementById('npm_name').value||'').trim();
  if(!name){toast('Nhập tên task!','#e74c3c');return;}
  const stepsText=document.getElementById('npm_steps').value||'';
  const cols=parseSteps(stepsText);
  if(editingProjectId && !isAddingRecurringTask){
    const t=tasks.find(x=>x.id===editingProjectId);
    if(t){
      t.name=name;t.person=currentMember==='hai'?'Hải':currentMember==='hieu'?'Hiếu':(document.getElementById('npm_person').value||t.person||'');
      t.type=document.getElementById('npm_type').value;
      t.priority=document.getElementById('npm_priority')?.value||t.priority||'Bình thường';
      t.dang=document.getElementById('npm_dang')?.value||t.dang||'text';
      t.from=document.getElementById('npm_from').value;
      t.deadline=document.getElementById('npm_deadline').value;
      t.desc=document.getElementById('npm_desc').value.trim();
      if(cols!==null) t.cols=cols;
      t.team=document.getElementById('npm_team')?.value||t.team||'Team 01';
      t.recurring=document.getElementById('npm_recurring')?.checked?{type:document.getElementById('npm_recur_type')?.value||'weekly',days:parseInt(document.getElementById('npm_recur_days')?.value||7)}:null;

      // === BẮT ĐẦU LUỒNG APPEND-ONLY SYNC CHO DẠNG TASK URL ===
      if (t.dang === 'url') {
        if (!t.cards) t.cards = [];
        const lines = t.desc.split('\n').map(l => l.trim()).filter(Boolean);
        const urls = [...new Set(lines.map(extractUrlFromLine).filter(Boolean))];
        const firstColId = (t.cols && t.cols.length > 0) ? t.cols[0].id : 'col_new';

        urls.forEach(url => {
          const hasCard = t.cards.some(c => (c.name || '').toLowerCase().trim() === url.toLowerCase().trim());
          if (!hasCard) {
            t.cards.push({
              id: 'c' + cardNextId++,
              colId: firstColId,
              name: url,
              desc: ''
            });
          }
        });
      }
      // === KẾT THÚC LUỒNG APPEND-ONLY SYNC ===

      if(currentProjectId===editingProjectId){
        document.getElementById('subBoardTitle').textContent=t.name;
        renderSubBoard(t);
      }
    }
  } else {
    const recurOn=document.getElementById('npm_recurring')?.checked;
    const _personVal = currentMember==='hai'?'Hải':currentMember==='hieu'?'Hiếu':(document.getElementById('npm_person').value||'');
    const _taskCols = cols || DEFAULT_COLS;
    const _dang = document.getElementById('npm_dang')?.value || 'url';
    const _desc = document.getElementById('npm_desc').value.trim();
    
    let _cards = [];
    if (_dang === 'url') {
      const lines = _desc.split('\n').map(l => l.trim()).filter(Boolean);
      const urls = [...new Set(lines.map(extractUrlFromLine).filter(Boolean))];
      if (urls.length > 0) {
        urls.forEach(url => {
          _cards.push({
            id: 'c' + cardNextId++,
            colId: _taskCols[0].id,
            name: url,
            title: url,
            desc: ''
          });
        });
      } else {
        _cards = [{ id: 'card_' + Date.now(), title: name, name: name, colId: _taskCols[0].id, note: '', deadline: '', link: '' }];
      }
    } else {
      _cards = [{ id: 'card_' + Date.now(), title: name, name: name, colId: _taskCols[0].id, note: '', deadline: '', link: '' }];
    }

    const t={id:isAddingRecurringTask ? recurNextId++ : taskNextId++,name,person:_personVal,
      type:document.getElementById('npm_type').value,from:document.getElementById('npm_from').value,
      deadline:document.getElementById('npm_deadline').value,desc:_desc,
      cols,cards:_cards,priority:document.getElementById('npm_priority')?.value||'Bình thường',dang:_dang,team:document.getElementById('npm_team')?.value||'Team 01',
      recurring:recurOn?{type:document.getElementById('npm_recur_type')?.value||'weekly',days:parseInt(document.getElementById('npm_recur_days')?.value||7)}:null};
    
    if (isAddingRecurringTask) {
      t.type_task = t.type;
      t.type = document.getElementById('npm_recur_type').value;
      t.days = parseInt(document.getElementById('npm_recur_days').value||7);
      t.nextDate = document.getElementById('npm_recur_next').value || todayVN();
      t.weekdays = [...document.querySelectorAll('input[name="npm_weekday"]:checked')].map(x=>parseInt(x.value));
      t.monthdays = [...document.querySelectorAll('input[name="npm_monthday"]:checked')].map(x=>parseInt(x.value));
      delete t.recurring;
      if(editingProjectId) {
         const idx = recurringTasks.findIndex(x=>x.id===editingProjectId);
         if(idx>=0) recurringTasks[idx] = t;
      } else {
         recurringTasks.push(t);
      }
      saveRecurring();
      renderRecurringTasks();
      toast('✅ Đã lưu task định kỳ');
    } else {
      tasks.push(t);
    }
  }
  closeNewProjectModal();
  if (!isAddingRecurringTask) {
    if(currentProjectId){
      const t=getCurrentProject();
      if(t) renderSubBoard(t);
    }
    renderTasksOverview(); renderRecurringTasks();
    saveAppData();
    toast('&#10003; Đã lưu!');
  }
}

function deleteProject(){
  if(!editingProjectId) return;
  const found=tasks.find(x=>x.id===editingProjectId);
  if(found) deletedTasks.unshift({...found,_deletedAt:Date.now()});
  tasks=tasks.filter(t=>t.id!==editingProjectId);
  closeNewProjectModal();
  backToOverview();
  saveAppData();
  toast('🗑 Đã xoá task.','#2c3e50',4000);
}

// ---- CARD MODAL ----
function openAddCardModal(defaultColId, cardId=null){ try {
  const task=getCurrentProject();
  if(!task) return;
  editingCardId=cardId;
  const cols=getProjectCols(task);
  document.getElementById('acTitle').textContent=cardId?'✎ Sửa thẻ':'Thêm thẻ';
  const sel=document.getElementById('ac_col');
  sel.innerHTML=cols.map(c=>`<option value="${c.id}" ${c.id===defaultColId?'selected':''}>${c.label}</option>`).join('');
  if(cardId){
    const card=task.cards.find(c=>c.id===cardId);
    document.getElementById('ac_name').value=card?.name||'';
    document.getElementById('ac_desc').value=card?.desc||'';
    document.getElementById('ac_delete_btn').style.display='inline-flex';
  } else {
    document.getElementById('ac_name').value='';
    document.getElementById('ac_desc').value='';
    document.getElementById('ac_delete_btn').style.display='none';
  }
  document.getElementById('addCardModal').classList.add('open');
  setTimeout(()=>document.getElementById('ac_name').focus(),100); } catch(e) { alert('L?i openAddCardModal: ' + e.message); console.error(e); }
}

function closeAddCardModal(){document.getElementById('addCardModal').classList.remove('open');editingCardId=null;}

function saveCard(){
  const name=(document.getElementById('ac_name').value||'').trim();
  if(!name){toast('Nhập tên thẻ!','#e74c3c');return;}
  const task=getCurrentProject();
  if(!task) return;
  if(!task.cards) task.cards = [];
  const colId=document.getElementById('ac_col').value;
  const desc=document.getElementById('ac_desc').value.trim();

  // Ép phẳng tên thẻ về dạng URL sạch nếu là task dạng URL
  let finalName = name;
  if (task.dang === 'url') {
    finalName = extractUrlFromLine(name) || name;
  }

  if(editingCardId){
    const card=task.cards.find(c=>c.id===editingCardId);
    if(card){card.name=finalName;card.colId=colId;card.desc=desc;}
  } else {
    task.cards.push({id:'c'+cardNextId++,colId,name:finalName,desc});
  }
  closeAddCardModal();
  renderSubBoard(task);
  renderTasksOverview(); renderRecurringTasks();
  saveAppData();
  toast('&#10003; Đã lưu thẻ!');
}

function deleteCard(){
  const task=getCurrentProject();
  if(!task||!editingCardId) return;
  if(!confirm('Xoá thẻ này?')) return;
  task.cards=task.cards.filter(c=>c.id!==editingCardId);
  closeAddCardModal();
  renderSubBoard(task);
  saveAppData();
  toast('Đã xoá thẻ.');
}

// ---- PENDING ----
function confirmPending(){
  const reason=document.getElementById('pendingReason').value.trim();
  if(pendingDragCard){
    if(pendingDragCard.gvId!=null){
      // Card in a GV board
      const g=giaoViecList.find(x=>x.id===pendingDragCard.gvId);
      const card=(g?.taskCards||[]).find(c=>c.id===pendingDragCard.cardId);
      if(card){
        card.colId=pendingDragCard.colId;
        card.pendingReason=reason;
        card.pendingDate=todayVN();
        card.pendingStatus='Chờ xử lý';
      }
      pendingDragCard=null;
      if(g) renderGvKanban({id:g.id,name:g.taskName,cols:g.taskCols,cards:g.taskCards});
      renderGiaoViec();
      saveAppData();
    } else {
      const _tid = pendingDragCard.taskId || currentProjectId;
      const task=tasks.find(t=>t.id===_tid);
      // Bulk pending support
      const idsToMove = pendingDragCard.bulkIds || [pendingDragCard.cardId];
      (task?.cards||[]).forEach(c=>{
        if(!idsToMove.includes(c.id)) return;
        c.colId = pendingDragCard.colId;
        c.pendingReason = reason;
        c.pendingDate = todayVN();
        c.pendingStatus = 'Chờ xử lý';
      });
      pendingDragCard=null;
      clearCardSelection();
      if(task) renderSubBoard(task);
      renderTasksOverview(); renderRecurringTasks();
      saveAppData();
    }
    toast('❙❙ Đã chuyển sang Pending');
  }
  closePendingModal();
}
function closePendingModal(){document.getElementById('pendingModal').classList.remove('open');pendingDragCard=null;}

function renderPendingSummary(){
  const panel = document.getElementById('pendingSummaryPanel');
  if(!panel) return;

  // Collect pending cards
  const allPendingCards=[];
  // Filter tasks by current member
  const myTasks = currentMember==='admin' ? tasks
    : tasks.filter(t=>{
        const p = (t.person||'').trim();
        return !p || p===('');
      });
  myTasks.forEach(task=>{
    const cols=getProjectCols(task);
    const pendingColIds=new Set(cols.filter(c=>c.id==='pending'||c.id==='col_pending'||c.label.toLowerCase().includes('pending')).map(c=>c.id));
    (task.cards||[]).forEach(card=>{
      if(pendingColIds.has(card.colId)) allPendingCards.push({task,card});
    });
  });

  // Collect pending parent tasks
  const allPendingTasks = myTasks.filter(t=>t.pendingReason);

  const body=document.getElementById('pendingSummaryBody');
  const cnt=document.getElementById('pendingCount');
  if(!body || !cnt) return;
  const total = allPendingCards.length + allPendingTasks.length;
  if(!total){panel.style.display='none';return;}
  panel.style.display='block';
  cnt.textContent=total;

  const STATUSES=['Chờ xử lý','Đang xử lý','Đã xử lý xong'];
  const sColor={'Chờ xử lý':'#e67e22','Đang xử lý':'#2980b9','Đã xử lý xong':'#27ae60'};

  // Render pending parent tasks first
  const parentRows = allPendingTasks.map(t=>{
    const age=t.pendingDate?daysSince(t.pendingDate):0;
    const ageStr=age===0?'Hôm nay':age===1?'Hôm qua':`${age} ngày`;
    const st=t.pendingStatus||'Chờ xử lý';
    return `<tr style="border-bottom:1px solid #fce0b0;background:#fff3e6">
      <td style="padding:8px 12px">
        <span onclick="openProjectBoard(${t.id})" style="color:var(--blue);cursor:pointer;font-weight:600;font-size:12px">⏸ ${t.name}</span>
        <span style="font-size:10px;background:#e67e22;color:#fff;border-radius:10px;padding:1px 6px;margin-left:4px">Task cha</span>
      </td>
      <td style="padding:8px 12px;font-size:12px;color:var(--text-muted)">— Cả task —</td>
      <td style="padding:8px 12px;white-space:nowrap;font-size:12px">
        ${t.pendingDate?fmtDate(t.pendingDate):'?'}
        <span style="color:var(--text-muted);font-size:11px">(${ageStr})</span>
      </td>
      <td style="padding:8px 12px;max-width:200px;color:var(--text-muted);font-size:12px">${t.pendingReason||'—'}</td>
      <td style="padding:8px 12px">
        <select onchange="updateTaskPendingStatus(${t.id},this.value)"
          style="font-size:11px;padding:2px 6px;border:1px solid #fce0b0;border-radius:4px;background:#fff;color:${sColor[st]};font-weight:500;cursor:pointer">
          ${STATUSES.map(s=>`<option value="${s}" ${st===s?'selected':''}>${s}</option>`).join('')}
        </select>
      </td>
      <td style="padding:8px 8px;white-space:nowrap">
        <button class="btn btn-sm btn-outline" onclick="resolveTaskPending(${t.id})"
          style="font-size:11px;padding:3px 8px;color:#27ae60;border-color:#27ae60" title="Xoá pending task">
          ✓ Bỏ pending
        </button>
      </td>
    </tr>`;
  }).join('');

  // Render pending cards
  const firstColOf = task => getProjectCols(task)[0];
  const cardRows = allPendingCards.map(({task,card})=>{
    const age=card.pendingDate?daysSince(card.pendingDate):0;
    const ageStr=age===0?'Hôm nay':age===1?'Hôm qua':`${age} ngày`;
    const firstCol=firstColOf(task);
    const st=card.pendingStatus||'Chờ xử lý';
    return `<tr style="border-bottom:1px solid #fce0b0">
      <td style="padding:8px 12px">
        <span onclick="openProjectBoard(${task.id})" style="color:var(--blue);cursor:pointer;font-weight:500;font-size:12px">${task.name}</span>
      </td>
      <td style="padding:8px 12px;font-weight:500;font-size:12px">${card.name}</td>
      <td style="padding:8px 12px;white-space:nowrap;font-size:12px">
        ${card.pendingDate?fmtDate(card.pendingDate):'?'}
        <span style="color:var(--text-muted);font-size:11px">(${ageStr})</span>
      </td>
      <td style="padding:8px 12px;max-width:200px;color:var(--text-muted);font-size:12px">${card.pendingReason||'—'}</td>
      <td style="padding:8px 12px">
        <select onchange="updatePendingStatus(${task.id},'${card.id}',this.value)"
          style="font-size:11px;padding:2px 6px;border:1px solid #fce0b0;border-radius:4px;background:#fff;color:${sColor[st]};font-weight:500;cursor:pointer">
          ${STATUSES.map(s=>`<option value="${s}" ${st===s?'selected':''}>${s}</option>`).join('')}
        </select>
      </td>
      <td style="padding:8px 8px;white-space:nowrap">
        <button class="btn btn-sm btn-primary" onclick="resolvePending(${task.id},'${card.id}')"
          style="font-size:11px;padding:3px 8px" title="Done → về cột đầu (${firstCol.label})">
          &#10003; Done
        </button>
      </td>
    </tr>`;
  }).join('');

  body.innerHTML = parentRows + cardRows;
}

function updatePendingStatus(taskId,cardId,status){
  const task=tasks.find(t=>t.id===taskId);
  const card=task?.cards.find(c=>c.id===cardId);
  if(card){card.pendingStatus=status;}
}

function resolvePending(taskId,cardId){
  const task=tasks.find(t=>t.id===taskId);
  const card=task?.cards.find(c=>c.id===cardId);
  if(!card) return;
  const firstCol=getProjectCols(task)[0];
  card.colId=firstCol.id;
  delete card.pendingReason; delete card.pendingDate; delete card.pendingStatus;
  renderTasksOverview(); renderRecurringTasks();
  if(currentProjectId===taskId) renderSubBoard(task);
  saveAppData();
  toast(`&#10003; Đã resolve → "${firstCol.label}"`);
}



// [REMOVED: QUICK IMPORT] // ===== MEMBER SWITCHER =====
const MEMBER_CONFIG = { admin: {label:'Admin', avatar:'A', pages:['dashboard','recurring','tasks','links','prompts','wstrack','ecosystem']} };

function toggleMemberDropdown(){
  document.getElementById('memberDropdown').classList.toggle('open');
  // close on outside click
  setTimeout(()=>document.addEventListener('click', closeMemberDropdownOutside, {once:true}), 10);
}
function closeMemberDropdownOutside(e){
  if(!e.target.closest('#memberPicker'))
    document.getElementById('memberDropdown').classList.remove('open');
}



// Patch renders to respect member filter
const _origRenderTasksOverview = renderTasksOverview;
renderTasksOverview = function(){
  if(currentMember!=='admin'){
    const el=document.getElementById('tkFilterPerson');
    if(el) el.value = '';
  }
  _origRenderTasksOverview();
};

function isAdminLoggedIn() {
  try {
    const session = sessionStorage.getItem('wt_session_member');
    return !!session; // Any logged-in user (admin or staff) is "logged in"
  } catch(e) {
    return false;
  }
}

// ===== LOGIN / LOGOUT =====
function showLoginScreen(){
  const ls = document.getElementById('loginScreen');
  if(ls) ls.style.display='flex';
}

function hideLoginScreen(){
  const ls = document.getElementById('loginScreen');
  if(ls) ls.style.display='none';
  document.body.classList.remove('login-mode');
  // Show app version after login
  const ver = document.getElementById('appVersion');
  if(ver) ver.style.display = 'block';
}

// ===== AVATAR =====
let _pendingAvatar = undefined;
function applyAllAvatars(){
  const avs = _settings.avatars || {};
  ['admin'].forEach(m=>{
    const src = avs[m] || null;
    const icon = MEMBER_CONFIG[m]?.avatar || 'H';
    const loginEl = document.getElementById('loginAv_'+m);
    if(loginEl) loginEl.innerHTML = src ? `<img src="${src}" style="width:100%;height:100%;object-fit:cover;display:block">` : icon;
    const mdEl = document.getElementById('md-avatar-'+m);
    if(mdEl) mdEl.innerHTML = src ? `<img src="${src}" style="width:100%;height:100%;object-fit:cover;display:block">` : icon;
  });
  const hdrEl = document.getElementById('memberAvatar');
  if(hdrEl){
    const src = avs[currentMember] || null;
    hdrEl.innerHTML = src ? `<img src="${src}" style="width:100%;height:100%;object-fit:cover;display:block">` : (MEMBER_CONFIG[currentMember]?.avatar||'H');
  }
}

// ===== SETTINGS =====
let _settings = {};
function openSettings(){
  document.getElementById('settingsModal').classList.add('open');
}
function closeSettings(){ document.getElementById('settingsModal').classList.remove('open'); }

function saveSettings(){
  const btn = document.getElementById('settingsSaveBtn');
  if (btn) {
    btn.textContent='Đang lưu...'; btn.disabled=true;
  }
  saveAppData();
  setTimeout(()=>{
    if (btn) {
      btn.textContent='✓ Lưu'; btn.disabled=false;
    }
    closeSettings();
    toast('✓ Đã lưu cài đặt giao diện');
  }, 500);
}

// ===== UNIFIED SEARCH =====
let _uniMode = 'link'; // 'link' | 'prompt'
const UNI_MODES = {
  link:   { icon:'🔗', placeholder:'Tìm link / website...', addColor:'#e74c3c' },
  prompt: { icon:'✍️', placeholder:'Tìm prompt...',         addColor:'#8e44ad' },
};

function uniToggleMode(){
  _uniMode = _uniMode==='link' ? 'prompt' : 'link';
  const m = UNI_MODES[_uniMode];
  document.getElementById('uniModeBtn').textContent = m.icon;
  document.getElementById('uniInput').placeholder = m.placeholder;
  document.getElementById('uniAddBtn').style.color = m.addColor;
  document.getElementById('uniInput').value = '';
  uniClose();
}

function uniSearch(){
  if(_uniMode==='link') qlSearch();
  else pqSearch();
}

function uniClose(){
  qlClose();
  pqClose();
}

function uniAdd(){
  if(_uniMode==='link') qlOpenAdd();
  else pqOpenAdd();
}

function uniKeydown(e){
  if(_uniMode==='link') qlKeydown(e);
  else if(e.key==='Escape'){ pqClose(); e.target.blur(); }
}

// Patch ql/pq to read from uniInput
function qlGetInput(){ return document.getElementById('uniInput')?.value||''; }
function pqGetInput(){ return document.getElementById('uniInput')?.value||''; }

// ===== PROFILE AVATARS =====
function getProfileAvatars(){
  try{ const s=JSON.parse(localStorage.getItem('wt_settings')||'{}'); return s.avatars||{}; }catch(e){ return {}; }
}

// ===== GLOBAL KB CARD TOOLTIP =====
function showKbTooltip(e, name, desc){
  const tip=document.getElementById('kbTooltip');
  if(!tip) return;
  tip.innerHTML=`<div style="font-weight:600;margin-bottom:${desc?'6px':'0'}">${name}</div>${desc?`<div style="color:rgba(255,255,255,.75)">${desc}</div>`:''}`;
  tip.style.display='block';
  moveKbTooltip(e);
}
function moveKbTooltip(e){
  const tip=document.getElementById('kbTooltip');
  if(!tip||tip.style.display==='none') return;
  const x=e.clientX+14, y=e.clientY+14;
  const w=tip.offsetWidth, h=tip.offsetHeight;
  tip.style.left=(x+w>window.innerWidth ? x-w-20 : x)+'px';
  tip.style.top=(y+h>window.innerHeight ? y-h-20 : y)+'px';
}
function hideKbTooltip(){
  const tip=document.getElementById('kbTooltip');
  if(tip) tip.style.display='none';
}

// ===== ADMIN AUTHENTICATION SUCCESS CALLBACK (V48 Isolation) =====
function onAdminLoginSuccess() {
  currentMember = 'admin';
  try { localStorage.setItem('wt_activeMember', 'admin'); } catch(e) {}
  switchWorkspace('job', document.querySelector('.sidebar-nav-item'));
  restorePosition();
  renderDashboard();
  renderTasksOverview(); renderRecurringTasks();
}

// ===== CHANGE PASSWORD =====
function openChangePassword(){
  const title = document.getElementById('cpwTitle');
  if (title) title.textContent = `🔑 Đổi mật khẩu - Admin`;
  const cpwOld = document.getElementById('cpwOld');
  if (cpwOld) cpwOld.value='';
  const cpwNew = document.getElementById('cpwNew');
  if (cpwNew) cpwNew.value='';
  const cpwConfirm = document.getElementById('cpwConfirm');
  if (cpwConfirm) cpwConfirm.value='';
  const cpwErr = document.getElementById('cpwErr');
  if (cpwErr) cpwErr.style.display='none';
  const modal = document.getElementById('changePwModal');
  if (modal) modal.classList.add('open');
  if (cpwOld) setTimeout(()=>cpwOld.focus(),100);
}
function closeChangePassword(){ const modal = document.getElementById('changePwModal'); if (modal) modal.classList.remove('open'); }
function saveChangePassword(){
  const old = document.getElementById('cpwOld')?.value || '';
  const nw = document.getElementById('cpwNew')?.value || '';
  const cf = document.getElementById('cpwConfirm')?.value || '';
  const err = document.getElementById('cpwErr');

  if (!old || !nw || !cf) {
    if (err) { err.textContent = 'Vui lòng nhập đầy đủ các trường!'; err.style.display = 'block'; }
    return;
  }

  if (nw !== cf) {
    if (err) { err.textContent = 'Mật khẩu mới và xác nhận mật khẩu không khớp!'; err.style.display = 'block'; }
    return;
  }

  fetch('/api/auth/admin-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ old, new: nw }) })
    .then(r => r.json().catch(() => ({})).then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
      if (!ok) {
        const m = String((d && d.error) || 'lỗi');
        if (err) { err.textContent = /sai mật khẩu/.test(m) ? 'Mật khẩu hiện tại không chính xác!' : 'Không đổi được: ' + m; err.style.display = 'block'; }
        return;
      }
      closeChangePassword();
      if (typeof toast === 'function') toast('✅ Đã đổi mật khẩu admin. Nhớ đổi luôn mật khẩu user admin@nthieucloud.shop trong Firebase của konheodat2001 và nguyenhieu7406.', '#27ae60', 8000);
    })
    .catch(e => { if (err) { err.textContent = 'Lỗi mạng: ' + e.message; err.style.display = 'block'; } });
  return;
  let currentRealPassword = "";
  try {
    const localData = localStorage.getItem('wt_passwords');
    if (localData) {
      const parsed = JSON.parse(localData);
      if (parsed && parsed.admin) currentRealPassword = parsed.admin;
    }
  } catch(e) {
    console.error("[V57] Lỗi đọc mật khẩu cục bộ:", e);
  }

  // So khớp mật khẩu hiện tại
  if (old !== currentRealPassword) {
    if (err) { err.textContent = 'Mật khẩu hiện tại không chính xác!'; err.style.display = 'block'; }
    return;
  }

  // ĐỒNG BỘ MẬT KHẨU MỚI LÊN THẲNG FIREBASE VÀ LOCAL STORAGE
  if (window.firebase) {
    firebase.database().ref('passwords/admin').set(nw).then(() => {
      // Cập nhật lại Local Storage để đồng bộ ngay lập tức
      try {
        const pws = JSON.parse(localStorage.getItem('wt_passwords') || '{}');
        pws['admin'] = nw;
        localStorage.setItem('wt_passwords', JSON.stringify(pws));
      } catch (e) {}
      
      closeChangePassword();
      if (typeof toast === 'function') toast('✅ Đổi mật khẩu thành công! Mật khẩu mới đã được cập nhật.');
    }).catch(errFirebase => {
      console.error("[V57 Firebase Error] Không thể ghi đè mật khẩu mới:", errFirebase);
      if (err) { err.textContent = 'Lỗi kết nối mạng, không thể lưu mật khẩu mới lên đám mây.'; err.style.display = 'block'; }
    });
  } else {
    // Fallback nếu không tải được Firebase SDK
    try {
      const pws = JSON.parse(localStorage.getItem('wt_passwords') || '{}');
      pws['admin'] = nw;
      localStorage.setItem('wt_passwords', JSON.stringify(pws));
      closeChangePassword();
      if (typeof toast === 'function') toast('✅ Đổi mật khẩu cục bộ thành công!');
    } catch (e) {}
  }
}

function openResetPwModal(){}
function closeResetPwModal(){}
function selectResetTarget(){}
function cancelResetProfile(){}
function confirmResetProfile(){}

// Restore member first (before restorePosition so page filter is correct)
// ===== EARLY DECLARATIONS (needed before setMember/updateNavBadges) =====
let indexTasks = [];
let itNextId = 1;
let selectedTaskIds = new Set();
let assignees = ['Hải', 'Hiếu']; // default, customizable
let prompts = [];
let promptNextId = 1;

(function restoreMember(){
  try{
    const session = sessionStorage.getItem('wt_session_member');
    if(!session) return; // No session — login screen will handle, don't set member
    currentMember = session; // Restore actual logged-in user (admin or staff username)
    
    // Auto-login: hide login screen and show dashboard after DOM is ready
    document.addEventListener('DOMContentLoaded', function(){
      hideLoginScreen();
      // Load staff profiles for permission checks (if staff user)
      if (currentMember !== 'admin') {
        firebase.database().ref('appData/staffProfiles').once('value').then(snap => {
          const profiles = snap.val() || [];
          if (Array.isArray(profiles)) staffProfiles = profiles;
          // Re-render UI with correct permissions
          if (typeof updateNavBadges === 'function') updateNavBadges();
        }).catch(()=>{});
      }
      // Render dashboard
      if (typeof switchWorkspace === 'function') {
        switchWorkspace('job', document.querySelector('.sidebar-nav-item'));
      }
      if (typeof restorePosition === 'function') restorePosition();
      if (typeof renderDashboard === 'function') renderDashboard();
      if (typeof renderTasksOverview === 'function') renderTasksOverview(); renderRecurringTasks();
      // NOTE: initFirebaseListener is called by autoStartFirebase() — no need to call here
    });
  }catch(e){ console.error('restoreMember error:', e); }
})();
// ===== LINK QUAN TRỌNG =====
let links = [
  {id:1, name:'Admin WordPress Debet', url:'https://debets.sbs/wp-admin', desc:'Đăng nhập quản trị WordPress Debet', group:'WordPress', type:'work', owner:'Hiếu'},
  {id:2, name:'CafeLegend Admin', url:'https://cafelegend.vn/wp-admin', desc:'Quản trị CafeLegend.vn', group:'WordPress', type:'work', owner:'admin'},
  {id:3, name:'Qyazo Spin Tool', url:'https://qyazo.com', desc:'Tool tạo spin link cho index', group:'SEO', type:'work', owner:'admin'},
  {id:4, name:'Google Search Console', url:'https://search.google.com/search-console', desc:'Kiểm tra index, lỗi crawl', group:'SEO', type:'work', owner:'admin'},
  {id:5, name:'debets.sbs', url:'https://debets.sbs', desc:'Website Debet', group:'Client', type:'web', owner:'admin'},
  {id:6, name:'cafelegend.vn', url:'https://cafelegend.vn', desc:'Website Cafe Legend', group:'Client', type:'web', owner:'admin'},
];
let linkNextId = 10;
let editingLinkId = null;


// ===== LINK CÔNG VIỆC =====
let _lkEditIdx = -1;

function getOwnerBadge(owner){
  if(owner==='Hải') return '<span class="owner-badge-hai">Hải</span>';
  if(owner==='Hiếu') return '<span class="owner-badge-hieu">Hiếu</span>';
  return '<span class="owner-badge-admin">Chung</span>';
}

function copyFieldVal(id, btn){
  const val = document.getElementById(id)?.value||'';
  copyText(val, btn);
}

function lkGetVisible(){
  return links.map((l,i)=>({...l,_idx:i})).filter(l=>{
    if(l.type!=='work') return false;
    if(currentMember==='hai' && l.owner!=='admin' && l.owner!=='Hải') return false;
    if(currentMember==='hieu' && l.owner!=='admin' && l.owner!=='Hiếu') return false;
    return true;
  });
}

function renderLinks(){
  const q=(document.getElementById('linkSearch')||{}).value?.toLowerCase()||'';
  const fg=(document.getElementById('linkFilterGroup')||{}).value||'';
  const fo=(document.getElementById('linkFilterOwner')||{}).value||'';
  const fa=(document.getElementById('linkFilterAccount')||{}).value||'';

  const gSel=document.getElementById('linkFilterGroup');
  if(gSel){
    const all=lkGetVisible();
    const groups=[...new Set(all.map(l=>l.group||'Khác'))].sort();
    const cur=gSel.value;
    gSel.innerHTML='<option value="">Tất cả nhóm</option>'+groups.map(g=>`<option value="${g}" ${g===cur?'selected':''}>${g}</option>`).join('');
  }

  let list=lkGetVisible().filter(l=>{
    if(q && !l.name.toLowerCase().includes(q) && !(l.url||'').toLowerCase().includes(q) && !(l.desc||'').toLowerCase().includes(q)) return false;
    if(fg && (l.group||'Khác')!==fg) return false;
    if(fo && l.owner!==fo) return false;
    if(fa==='has_account' && !l.account) return false;
    if(fa==='no_account' && l.account) return false;
    return true;
  });

  const grid=document.getElementById('workLinksGrid');
  const empty=document.getElementById('emptyWorkLinks');
  const cnt=document.getElementById('lkCount');
  if(cnt) cnt.textContent=list.length+' link';
  if(!list.length){if(grid)grid.innerHTML='';if(empty)empty.style.display='block';return;}
  if(empty)empty.style.display='none';

  grid.innerHTML=list.map(l=>{
    const grpTag=l.group&&l.group!=='Khác'?`<span style="font-size:10px;padding:1px 6px;border-radius:10px;background:#fff3cd;color:#856404">${l.group}</span>`:'';
    const isActive=_lkEditIdx===l._idx;
    const acc=(l.account||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'");
    const pwd=(l.password||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'");
    return `<div onclick="lkSelectByIdx(${l._idx})"
      style="background:${isActive?'#fdf2f2':'#fff'};border:1px solid ${isActive?'var(--red)':'var(--gray-border)'};border-radius:8px;padding:10px 14px;cursor:pointer;margin-bottom:4px;display:flex;align-items:center;gap:10px">
      <div style="flex:1;min-width:0">
        <div style="font-size:13px;font-weight:600;display:flex;align-items:center;gap:5px;flex-wrap:wrap">
          🔗 ${l.name} ${grpTag} ${getOwnerBadge(l.owner)}
        </div>
        <div style="font-size:11px;color:var(--blue);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px">${l.url||''}</div>
        ${l.desc?`<div style="font-size:11px;color:var(--text-muted);margin-top:2px">${l.desc}</div>`:''}
        ${l.note?`<div style="font-size:11px;color:var(--blue);margin-top:2px">📝 ${l.note}</div>`:''}
      </div>
      <div style="display:flex;gap:4px;flex-shrink:0" onclick="event.stopPropagation()">
        ${l.account?`<button onclick="copyText('${acc}',this)" style="background:none;border:1px solid var(--gray-border);border-radius:4px;padding:2px 6px;font-size:11px;cursor:pointer" title="Copy TK">👤</button>`:''}
        ${l.password?`<button onclick="copyText('${pwd}',this)" style="background:none;border:1px solid var(--gray-border);border-radius:4px;padding:2px 6px;font-size:11px;cursor:pointer" title="Copy MK">🔑</button>`:''}
        <a href="${l.url}" target="_blank" onclick="event.stopPropagation()" class="btn btn-sm btn-outline" style="font-size:11px;padding:2px 8px">Mở</a>
      </div>
    </div>`;
  }).join('');
}

function lkSelectByIdx(idx){
  const l=links[idx];
  if(!l) return;
  _lkEditIdx=idx;
  document.getElementById('lf_name').value=l.name||'';
  document.getElementById('lf_url').value=l.url||'';
  document.getElementById('lf_desc').value=l.desc||'';
  document.getElementById('lf_note').value=l.note||'';
  document.getElementById('lf_type').value=l.type||'work';
  populateGroupSelect(l.type||'work');
  setTimeout(()=>{ const g=document.getElementById('lf_group'); if(g) g.value=l.group||''; },20);
  const ownerEl=document.getElementById('lf_owner');
  if(ownerEl) ownerEl.value=l.owner||'admin';
  const hasAuth=!!(l.account||l.password);
  const chk=document.getElementById('lf_has_auth');
  if(chk){chk.checked=hasAuth;toggleLfAuth();}
  document.getElementById('lf_account').value=l.account||'';
  document.getElementById('lf_password').value=l.password||'';
  document.getElementById('lf_delete_btn').style.display='inline-flex';
  document.getElementById('linkAddPanelTitle').textContent='✎ Sửa link';
  renderLinks();
}

function lkNewLink(){
  _lkEditIdx=-1;
  document.getElementById('lf_name').value='';
  document.getElementById('lf_url').value='';
  document.getElementById('lf_desc').value='';
  document.getElementById('lf_note').value='';
  document.getElementById('lf_type').value='work';
  populateGroupSelect('work');
  const ownerEl=document.getElementById('lf_owner'); if(ownerEl) ownerEl.value='admin';
  const chk=document.getElementById('lf_has_auth'); if(chk){chk.checked=false;toggleLfAuth();}
  document.getElementById('lf_account').value='';
  document.getElementById('lf_password').value='';
  document.getElementById('lf_delete_btn').style.display='none';
  document.getElementById('linkAddPanelTitle').textContent='+ Thêm link';
  document.getElementById('lf_name').focus();
  renderLinks();
}

function lkClearForm(){ lkNewLink(); }

function lkSaveLink(){
  const name=(document.getElementById('lf_name').value||'').trim();
  const url=(document.getElementById('lf_url').value||'').trim();
  if(!name){toast('Nhập tên link!','#e74c3c');return;}
  if(!url){toast('Nhập URL!','#e74c3c');return;}
  const hasAuth=document.getElementById('lf_has_auth')?.checked;
  const obj={
    id:_lkEditIdx>=0?links[_lkEditIdx].id:linkNextId++,
    name,url,
    desc:(document.getElementById('lf_desc').value||'').trim(),
    note:(document.getElementById('lf_note').value||'').trim(),
    group:(document.getElementById('lf_group').value||'Khác').trim(),
    type:'work',
    owner:document.getElementById('lf_owner').value||'admin',
    account:hasAuth?(document.getElementById('lf_account').value||'').trim():'',
    password:hasAuth?(document.getElementById('lf_password').value||''):'',
  };
  if(_lkEditIdx>=0){
    links[_lkEditIdx]=obj;
  } else {
    links.unshift(obj);
    _lkEditIdx=0;
  }
  saveAppData();
  renderLinks();
  toast('✓ Đã lưu link!');
}

function lkDeleteLink(){
  if(_lkEditIdx<0||!confirm('Xoá link này?')) return;
  links.splice(_lkEditIdx,1);
  _lkEditIdx=-1;
  saveAppData();
  lkNewLink();
}

function quickAddLink(type){ if(type==='work') lkNewLink(); }
function editLink(id){ const idx=links.findIndex(l=>l.id===id); if(idx>=0) lkSelectByIdx(idx); }
function saveLink(){ lkSaveLink(); }
function deleteLink(){ lkDeleteLink(); }
function clearLinkForm(){ lkClearForm(); }
// ===== CATEGORY MANAGER =====
let linkCategories = {
  work: ['WordPress', 'SEO', 'Tool', 'Google', 'Khác'],
  web:  ['Client', 'Social', 'Hosting', 'Domain', 'Khác'],
};

// (init moved to end)

function populateGroupSelect(typeVal){
  const type = typeVal || (document.getElementById('lf_type')||{}).value || 'work';
  const sel = document.getElementById('lf_group');
  if(!sel) return;
  const cur = sel.value;
  sel.innerHTML = linkCategories[type].map(c=>`<option value="${c}" ${c===cur?'selected':''}>${c}</option>`).join('');
  if(!sel.value) sel.value = linkCategories[type][0]||'Khác';
}

// Hook lf_type change to repopulate group
document.addEventListener('DOMContentLoaded', ()=>{
  // One-time migration: dọn dẹp localStorage keys của tính năng đã xóa
  if (!localStorage.getItem('migrated_v2_cleanup')) {
    localStorage.removeItem('wst_checklist');
    localStorage.removeItem('wst_filter_mobot');
    localStorage.setItem('migrated_v2_cleanup', '1');
  }

  const typeEl = document.getElementById('lf_type');
  if(typeEl) typeEl.addEventListener('change', ()=>populateGroupSelect(typeEl.value));
  populateGroupSelect('work');
});



function openCategoryManager(){
  renderCategoryLists();
  document.getElementById('categoryModal').classList.add('open');
}
function closeCategoryManager(){
  document.getElementById('categoryModal').classList.remove('open');
  populateGroupSelect();
  renderLinks();
}

function renderCategoryLists(){
  ['work','web'].forEach(type=>{
    const listEl = document.getElementById('cm'+(type==='work'?'Work':'Web')+'List');
    const cats = linkCategories[type];
    listEl.innerHTML = cats.map((c,i)=>`
      <div style="display:flex;align-items:center;gap:6px;background:var(--gray-light);border-radius:6px;padding:5px 8px;border:1px solid var(--gray-border)">
        <input type="text" value="${c}" data-type="${type}" data-idx="${i}"
          onchange="renameCategory(this,'${type}',${i})"
          style="flex:1;border:none;background:transparent;font-size:13px;outline:none;min-width:0">
        <span style="font-size:11px;color:var(--text-muted)">${links.filter(l=>l.group===c&&l.type===type).length} link</span>
        <button onclick="deleteCategory('${type}',${i})"
          style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:14px;padding:0 2px;line-height:1"
          title="Xoá danh mục">&#10005;</button>
      </div>`).join('');
  });
}

function addCategory(){
  const name = document.getElementById('cm_new_name').value.trim();
  const type = document.getElementById('cm_type').value;
  if(!name){toast('Nhập tên danh mục!','#e74c3c');return;}
  if(linkCategories[type].includes(name)){toast('Danh mục đã tồn tại!','#e67e22');return;}
  linkCategories[type].splice(linkCategories[type].length-1, 0, name); // insert before "Khác"
  document.getElementById('cm_new_name').value='';
  renderCategoryLists();
  saveAppData();
  toast('&#10003; Đã thêm danh mục "'+name+'"');
}

function renameCategory(input, type, idx){
  const oldName = linkCategories[type][idx];
  const newName = input.value.trim();
  if(!newName){input.value=oldName;return;}
  if(linkCategories[type].includes(newName)&&newName!==oldName){
    toast('Tên đã tồn tại!','#e74c3c');input.value=oldName;return;
  }
  // Rename in all links
  links.forEach(l=>{ if(l.type===type&&l.group===oldName) l.group=newName; });
  linkCategories[type][idx]=newName;
  renderCategoryLists();
  saveAppData();
  toast('&#10003; Đổi tên thành "'+newName+'"');
}

function deleteCategory(type, idx){
  const name = linkCategories[type][idx];
  const count = links.filter(l=>l.type===type&&l.group===name).length;
  if(count>0){
    if(!confirm(`Danh mục "${name}" còn ${count} link.\nXoá danh mục sẽ chuyển các link về "Khác". Tiếp tục?`)) return;
    links.forEach(l=>{ if(l.type===type&&l.group===name) l.group='Khác'; });
  }
  linkCategories[type].splice(idx,1);
  if(!linkCategories[type].includes('Khác')) linkCategories[type].push('Khác');
  renderCategoryLists();
  saveAppData();
  toast('Đã xoá danh mục "'+name+'"');
}
// [REMOVED: SHEET IMPORT] // ===== BULK EDIT =====
let bulkEditSheet = '';
let bulkEditField = '';

function toggleEditMenu(sheet){
  const menu = document.getElementById('editMenu-'+sheet);
  const isOpen = menu.style.display!=='none';
  // close all
  ['hai','hieu'].forEach(s=>{ const m=document.getElementById('editMenu-'+s); if(m) m.style.display='none'; });
  if(!isOpen){
    menu.style.display='block';
    setTimeout(()=>document.addEventListener('click', function closeEM(e){
      if(!e.target.closest('#editMenu-'+sheet)&&!e.target.closest('#editMenuBtn-'+sheet)){
        menu.style.display='none';
        document.removeEventListener('click',closeEM);
      }
    }),50);
  }
}
function closeEditMenu(sheet){
  const m=document.getElementById('editMenu-'+sheet);
  if(m) m.style.display='none';
}

function openBulkEdit(sheet, field){
  bulkEditSheet = sheet;
  bulkEditField = field;
  const n = selected[sheet].size;
  if(!n){toast('Chưa chọn dòng nào!','#e74c3c');return;}

  const labels = {loai:'Loại bài',anchor:'Anchor text',chuyenMuc:'Chuyên mục',website:'Website',ngay:'Ngày',index:'Loại Index'};
  document.getElementById('bulkEditTitle').textContent = '✎ Sửa hàng loạt — '+labels[field];
  document.getElementById('bulkEditCount').textContent = `Áp dụng cho ${n} dòng đã chọn`;
  document.getElementById('bulkEditLabel').textContent = 'Giá trị mới cho "'+labels[field]+'"';

  const wrap = document.getElementById('bulkEditInput');
  if(field==='loai'){
    wrap.innerHTML=`<select id="beVal" style="width:100%;height:36px;font-size:13px">
      <option>Tinh Gọn</option><option>Chỉ Viết</option>
      <option>Chỉ Đăng</option><option>Tinh Gọn Nhanh</option>
    </select>`;
  } else if(field==='ngay'){
    wrap.innerHTML=`<input type="date" id="beVal" style="width:100%;font-size:13px;height:36px" value="${todayVN()}">`;
  } else if(field==='index'){
    wrap.innerHTML=`<select id="beVal" style="width:100%;height:36px;font-size:13px">
      <option value="">-- Không có --</option>
      <option value="Google Index">Google Index</option>
      <option value="Bing Index">Bing Index</option>
      <option value="Manual Index">Manual Index</option>
      <option value="Auto Index">Auto Index</option>
      <option value="Omega Index">Omega Index</option>
    </select>`;
  } else {
    wrap.innerHTML=`<input type="text" id="beVal" style="width:100%;font-size:13px" placeholder="Nhập ${labels[field]}...">`;
  }
  document.getElementById('bulkEditModal').classList.add('open');
  setTimeout(()=>document.getElementById('beVal')?.focus(),100);
}

function closeBulkEdit(){
  document.getElementById('bulkEditModal').classList.remove('open');
}

function applyBulkEdit(){
  const val = (document.getElementById('beVal')?.value||'').trim();
  const sheet = bulkEditSheet;
  const field = bulkEditField;
  let count=0;
  data[sheet].forEach(r=>{
    if(selected[sheet].has(r.id)){r[field]=val;count++;}
  });
  saveAppData();
  closeBulkEdit();
  // If date changed, jump to that date
  if(field==='ngay' && val) activeDate[sheet] = val;
  renderDashboard();
  toast(`&#10003; Đã cập nhật "${val}" cho ${count} dòng`);
}

// ===== DRAG-TO-SELECT CHECKBOXES =====
let dragSelecting = false;
let dragSelectValue = true; // true=check, false=uncheck
let dragSelectSheet = '';

// DragSelect: use single delegated listeners, init once
let _dragStartTd = null;

function initDragSelect(sheet){
  // no-op: listeners are set up once via initDragSelectGlobal
}

function initDragSelectGlobal(){
  ['hai','hieu'].forEach(sheet=>{
    const tbody = document.getElementById('tbody'+sheet.charAt(0).toUpperCase()+sheet.slice(1));
    if(!tbody || tbody._dsInit) return;
    tbody._dsInit = true;

    tbody.addEventListener('mousedown', e=>{
      if(e.button!==0) return;
      const td = e.target.closest('td');
      if(!td || td !== td.parentElement?.firstElementChild) return;
      if(!td.querySelector('input[type=checkbox]')) return;
      _dragStartTd = td;
      dragSelectSheet = sheet;
      dragSelecting = false;
    });

    tbody.addEventListener('mouseover', e=>{
      if(!_dragStartTd || dragSelectSheet!==sheet) return;
      const td = e.target.closest('td');
      if(!td || td !== td.parentElement?.firstElementChild) return;
      if(td === _dragStartTd) return;
      if(!dragSelecting){
        dragSelecting = true;
        document.body.style.userSelect='none';
        const startChk = _dragStartTd.querySelector('input[type=checkbox]');
        const startId = parseInt(_dragStartTd.parentElement?.dataset.id);
        dragSelectValue = startChk ? !startChk.checked : true;
        if(startChk) startChk.checked = dragSelectValue;
        if(startId) toggleRow(sheet, startId, dragSelectValue);
      }
      const chk = td.querySelector('input[type=checkbox]');
      const id = parseInt(td.parentElement?.dataset.id);
      if(chk) chk.checked = dragSelectValue;
      if(id) toggleRow(sheet, id, dragSelectValue);
    });
  });
}

document.addEventListener('mouseup', ()=>{
  if(dragSelecting){ dragSelecting=false; document.body.style.userSelect=''; }
  dragSelecting = false;
  _dragStartTd = null;
});
// [REMOVED: BULK IMPORT FIELD] // ===== ROW COLOR =====

function closeAllBulkDropdowns(){
  document.querySelectorAll('[id^="bulk-drop-"]').forEach(el=>el.style.display='none');
}
function toggleBulkDropdown(key){
  const el = document.getElementById('bulk-drop-'+key);
  if(!el) return;
  const isOpen = el.style.display!=='none';
  closeAllBulkDropdowns();
  if(!isOpen){
    el.style.display='block';
    setTimeout(()=>{
      function outside(e){
        if(!el.contains(e.target) && !e.target.closest('[onclick*="toggleBulkDropdown"]')){
          el.style.display='none';
          document.removeEventListener('click', outside);
        }
      }
      document.addEventListener('click', outside);
    }, 10);
  }
}

function toggleColorPicker(sheet){
  const picker = document.getElementById('colorPicker-'+sheet);
  const isOpen = picker.style.display !== 'none';
  // Close all pickers first
  ['hai','hieu'].forEach(s=>{ const p=document.getElementById('colorPicker-'+s); if(p) p.style.display='none'; });
  if(!isOpen){
    picker.style.display='block';
    setTimeout(()=>document.addEventListener('click', function closeCP(e){
      if(!e.target.closest('#colorPicker-'+sheet) && !e.target.closest('#colorBtn-'+sheet)){
        picker.style.display='none';
        document.removeEventListener('click', closeCP);
      }
    }), 50);
  }
}

function bulkSetColor(sheet, color){
  selected[sheet].forEach(id=>{
    const r = data[sheet].find(x=>x.id===id);
    if(r){ if(color) r._color=color; else delete r._color; }
  });
  document.getElementById('colorPicker-'+sheet).style.display='none';
  saveAppData();
  renderDashboard();
  toast(color ? '&#127912; Đã tô màu '+selected[sheet].size+' dòng' : 'Đã xoá màu');
}function copyText(text, btn){
  // support data-kw attribute
  if(btn && btn.dataset && btn.dataset.kw) text = btn.dataset.kw;
  const doSuccess = () => {
    if(btn){
      const orig = btn.innerHTML;
      btn.innerHTML = '&#10003;';
      btn.style.color = 'var(--green)';
      btn.style.opacity = '1';
      setTimeout(()=>{ btn.innerHTML=orig; btn.style.color=''; btn.style.opacity='.45'; }, 1200);
    }
    const preview = text.length > 30 ? text.slice(0,30)+'…' : text;
    toast('✓ Đã copy: ' + preview, '#27ae60', 2000);
  };
  // Modern clipboard API
  if(navigator.clipboard && window.isSecureContext){
    navigator.clipboard.writeText(text).then(doSuccess).catch(()=>fallbackCopy(text,btn,doSuccess));
  } else {
    fallbackCopy(text, btn, doSuccess);
  }
}
function fallbackCopy(text, btn, onSuccess){
  const el = document.createElement('textarea');
  el.value = text;
  el.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0';
  document.body.appendChild(el);
  el.focus(); el.select();
  try{
    document.execCommand('copy');
    onSuccess();
  } catch(e){ toast('Không copy được!','#e74c3c'); }
  document.body.removeChild(el);
}
// ===== LINKS TAB SWITCHING =====
function switchLinksTab(tab){
  try{ sessionStorage.setItem('wt_activeSubPage', tab); } catch(e){}
  document.getElementById('linksPanel').style.display  = tab==='links'?'flex':'none';
  document.getElementById('websitesPanel').style.display = tab==='websites'?'flex':'none';
  const t1=document.getElementById('linksTab1'), t2=document.getElementById('linksTab2');
  if(t1){
    t1.classList.toggle('active', tab==='links');
    t1.style.background = '';
    t1.style.color = '';
    t1.style.borderBottomColor = '';
    t1.style.fontWeight = '';
  }
  if(t2){
    t2.classList.toggle('active', tab==='websites');
    t2.style.background = '';
    t2.style.color = '';
    t2.style.borderBottomColor = '';
    t2.style.fontWeight = '';
  }
  if(tab==='websites'){
    // Hide Team 02 filter option for Hải
    const teamOpt=document.querySelector('#websiteFilterTeam option[value="Team 02"]');
    if(teamOpt) teamOpt.style.display = currentMember==='hai' ? 'none' : '';
    // Reset filter if Hải had Team 02 selected
    const teamSel=document.getElementById('websiteFilterTeam');
    if(teamSel && currentMember==='hai' && teamSel.value==='Team 02') teamSel.value='Team 01';
    renderWebsites();
  }
  if(tab==='links') renderLinks();
}

// ===== WEBSITES =====
let wsGroups = ['Chính', 'Phụ', 'Khách']; // Team 01 sub-groups

// 1. BIẾN TRẠNG THÁI LỌC LAI (HYBRID STATE) V94
let currentJobFilter = 'all';

// 2. HÀM KÍCH HOẠT LỌC PIL CHUYỂN ĐỔI TRẠNG THÁI (State Reset) V94
function executeHybridFilter(filterVal, element) {
  currentJobFilter = filterVal;
  
  // Đồng bộ sáng đèn nút bấm phẳng
  document.querySelectorAll('.job-filter-bar .filter-pills').forEach(btn => btn.classList.remove('active'));
  if (element) element.classList.add('active');

  // RESET DROPDOWN VỀ RỖNG ĐỂ TRÁNH XUNG ĐỘT PHÉP GIAO LỌC
  const dTeam = document.getElementById('websiteFilterTeam');
  const dOwner = document.getElementById('websiteFilterOwner');
  if (dTeam) dTeam.value = "";
  if (dOwner) dOwner.value = "";

  // Ép phân hệ render lại dữ liệu tức thì
  renderWebsites();
}

// 3. ĐOẠN ĐÁNH CHẶN NGƯỢC (Dropdown change triggers resetting pills) V94
function resetPillToAll() {
  currentJobFilter = 'all';
  document.querySelectorAll('.job-filter-bar .filter-pills').forEach(btn => {
    if (btn.getAttribute('data-filter') === 'all') btn.classList.add('active');
    else btn.classList.remove('active');
  });
}

// 4. HÀM TRẢ VỀ MẢNG LỌC ĐỘNG HYBRID V94
function getFilteredWebsites() {
  const websiteList = websites || []; 
  return websiteList.filter(site => {
    if (currentJobFilter === 'all') return true;
    const [targetTeam] = currentJobFilter.split('-');
    return site.team === targetTeam;
  });
}

// 5. HÀM ĐẾM SỐ LƯỢNG ĐỘNG THỜI GIAN THỰC V94
function updateMacroCounters() {
  const list = websites || [];
  
  const allCount = list.length;
  const cwnTotal = list.filter(s => s.team === 'Team 01').length;
  const m7Total = list.filter(s => s.team === 'Team 02').length;

  const eAll = document.getElementById('cnt-all');
  const eCwnAdm = document.getElementById('cnt-cwn-adm');
  const eCwnCom = document.getElementById('cnt-cwn-com');
  const eM7Adm = document.getElementById('cnt-m7-adm');
  const eM7Com = document.getElementById('cnt-m7-com');

  if (eAll) eAll.textContent = allCount;
  if (eCwnAdm) eCwnAdm.textContent = 0;
  if (eCwnCom) eCwnCom.textContent = cwnTotal;
  if (eM7Adm) eM7Adm.textContent = 0;
  if (eM7Com) eM7Com.textContent = m7Total;
}

function renderWebsites(){
  updateMacroCounters();
  const q=(document.getElementById('websiteSearch')||{}).value?.toLowerCase()||'';
  const fs=(document.getElementById('websiteFilterStatus')||{}).value||'';
  const ft=(document.getElementById('websiteFilterTeam')||{}).value||'';
  const fg=(document.getElementById('websiteFilterGroup')||{}).value||'';
  const fo=(document.getElementById('websiteFilterOwner')||{}).value||'';
  // Update pill counts (pre-status filter, but after team/group/owner filter)
  wsUpdatePillCounts(getFilteredWebsites().filter(w=>{
    if(q && !w.brand.toLowerCase().includes(q) && !(w.url||'').toLowerCase().includes(q)) return false;
    if(ft && w.team!==ft) return false;
    // if(fg && w.group!==fg) return false;
    // if(fo && w.owner!==fo) return false;
    if(w.team==='Team 02' && currentMember==='hai') return false;
    return true;
  }));

  // Hide Team field in form for Hải member
  const teamRow=document.getElementById('wf_team_row');
  if(teamRow) teamRow.style.display = currentMember==='hai' ? 'none' : 'grid';

  // Update group dropdown based on team filter
  const groupSel=document.getElementById('websiteFilterGroup');
  if(groupSel){
    const cur=groupSel.value;
    groupSel.innerHTML='<option value="">Tất cả nhóm</option>';
    if(ft!=='Team 02'){
      wsGroups.forEach(g=>{ const o=document.createElement('option'); o.value=g; o.textContent=g; groupSel.appendChild(o); });
      groupSel.value=cur;
    }
  }

  // Update wf_group select
  const wfGroup=document.getElementById('wf_group');
  if(wfGroup){
    const cur2=wfGroup.value;
    wfGroup.innerHTML='<option value="">-- Không có nhóm --</option>';
    wsGroups.forEach(g=>{ const o=document.createElement('option'); o.value=g; o.textContent=g; wfGroup.appendChild(o); });
    if(cur2) wfGroup.value=cur2;
  }

  // Also show/hide group field based on wf_team
  const wfTeam=document.getElementById('wf_team');
  const groupRow=document.getElementById('wf_group_row');
  if(wfTeam&&groupRow) groupRow.style.display=wfTeam.value==='Team 02'?'none':'block';

  const ftr=(document.getElementById('websiteFilterTracked')||{}).value||'';
  const ftype=(document.getElementById('websiteFilterType')||{}).value||'';
  
  const tagSel = document.getElementById('websiteFilterTag');
  let fTag = '';
  if (tagSel) {
    fTag = tagSel.value;
    const allTags = new Set();
    websites.forEach(w => {
      if (!ft || w.team === ft) {
        (w.tags || []).forEach(t => allTags.add(t));
      }
    });
    const tagsArr = Array.from(allTags).sort();
    tagSel.innerHTML = '<option value="">Tất cả tag</option>' + tagsArr.map(t => `<option value="${t.replace(/"/g, '&quot;')}">${t}</option>`).join('');
    if (tagsArr.includes(fTag)) tagSel.value = fTag;
  }

  let list=getFilteredWebsites().filter(w=>{
    if(q && !w.brand.toLowerCase().includes(q) && !(w.url||'').toLowerCase().includes(q)) return false;
    if(fs && w.status!==fs) return false;
    if(ft && w.team!==ft) return false;
    if(fg && w.group!==fg) return false;
    if(fo && w.owner!==fo) return false;
    if(w.team==='Team 02' && currentMember==='hai') return false;
    if(ftr==='tracked' && !siteTracking.some(s=>s.wsId===w.id)) return false;
    if(ftr==='untracked' && siteTracking.some(s=>s.wsId===w.id)) return false;
    if(ftype==='goc' && w.is301) return false;
    if(ftype==='301' && !w.is301) return false;
    if(fTag && !(w.tags || []).includes(fTag)) return false;
    return true;
  });

  // Sắp xếp web mới thêm lên trên cùng (giảm dần theo ID)
  list.sort((a, b) => b.id - a.id);

  const grid=document.getElementById('websitesGrid');
  const empty=document.getElementById('emptyWebsites');
  if(!list.length){if(grid)grid.innerHTML='';if(empty)empty.style.display='block';return;}
  if(empty)empty.style.display='none';

  // Flat list — team/group shown as tags
  grid.innerHTML=list.map(w=>{
    _copyMap['ws_acc_'+w.id]=w.account||'';
    _copyMap['ws_pwd_'+w.id]=w.password||'';
    const _isDirectTracked = siteTracking.some(s=>s.wsId===w.id);
    const _isAutoTracked = w.is301 ? getWstRedirectChainBackward(w).some(parent => parent.id !== w.id && siteTracking.some(s=>s.wsId===parent.id)) : false;
    const _isTracked = _isDirectTracked || _isAutoTracked;
    
    return `<div data-wsid="${w.id}" style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:8px;border:1px solid ${_isTracked?'var(--red)':'var(--gray-border)'};border-left:${_isTracked?'4px solid var(--red)':'1px solid var(--gray-border)'};margin-bottom:6px;transition:box-shadow .15s;background:${_isTracked?'#fdf9f9':'#fff'}" onmouseover="this.style.boxShadow='0 2px 10px rgba(0,0,0,.08)'" onmouseout="this.style.boxShadow=''">
      <input type="checkbox" class="ws-chk" onclick="event.stopPropagation()" onchange="wsToggleSelect(${w.id},this)" style="width:15px;height:15px;cursor:pointer;accent-color:var(--red);flex-shrink:0">
      <div style="flex:1;display:flex;align-items:center;gap:10px;cursor:pointer;min-width:0" onclick="openWebsiteForm(${w.id})">
      <div style="width:34px;height:34px;border-radius:8px;background:${WS_STATUS_COLOR[w.status]||'#999'}22;display:flex;align-items:center;justify-content:center;font-size:18px;flex-shrink:0">${WS_STATUS_ICON[w.status]||'🌐'}</div>
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
          <span style="font-weight:600;font-size:13px">${wstBrandHtml(w)}</span>
          ${teamBadgeHtml(w.team || 'Team 01')}
          ${w.group?`<span style="font-size:10px;padding:1px 6px;border-radius:10px;background:#fff3cd;color:#856404">${w.group}</span>`:''}
          ${(w.tags||[]).map(t => `<span style="font-size:9px;padding:1px 4px;border-radius:4px;background:#1f6feb20;color:var(--t-accent);border:1px solid #1f6feb40;white-space:nowrap;">${t}</span>`).join('')}
        </div>
        <div style="font-size:11px;color:var(--blue);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px">${wstUrlHtml(w)}</div>
        ${w.note?`<div style="font-size:11px;color:var(--text-muted);margin-top:1px">${w.note}</div>`:''}
      </div>
      </div><!-- end clickable -->
      <div style="display:flex;align-items:center;gap:4px;flex-shrink:0">
        ${w.is301?`<span style="font-size:10px;padding:1px 6px;border-radius:10px;background:#f0f0ff;color:#6c5ce7;border:1px solid #c3b1e1;white-space:nowrap">🔀 301</span>`:''}
        ${wst301IsCut(w)?`<span style="font-size:10px;padding:1px 6px;border-radius:10px;background:#fff3e0;color:#e65100;border:1px solid #ffcc80;white-space:nowrap;cursor:help" title="${wst301Esc('Đã gỡ khỏi chuỗi 301 của ' + w.cut301[w.cut301.length-1].from + ' ngày ' + wst301Day(w.cut301[w.cut301.length-1].at) + ' — lý do: ' + (w.cut301[w.cut301.length-1].reason || ''))}">⛔ Đã gỡ</span>`:''}
        ${(()=>{ const kids=websites.filter(x=>x.is301&&x.sourceUrl&&(x.sourceUrl===w.url||x.sourceUrl===w.url?.replace(/\/$/,''))); return kids.length?`<button onclick="event.stopPropagation();showW301s(${w.id})" style="font-size:10px;padding:1px 7px;border-radius:10px;background:#e8f5e9;color:#2e7d32;border:1px solid #a5d6a7;cursor:pointer;white-space:nowrap" title="Xem ${kids.length} web 301">🔀 ×${kids.length}</button>`:'' })()}
        ${!w.is301?`<button onclick="event.stopPropagation();openAdd301ForParent(${w.id},'${(w.url||'').replace(/'/g,"\\'")}')" style="font-size:10px;padding:1px 7px;border-radius:10px;background:#f3e5f5;color:#8e24aa;border:1px solid #d1c4e9;cursor:pointer;white-space:nowrap" title="Thêm web 301 kế thừa từ web này">+ 301</button>`:''}
        <span style="font-size:11px;padding:2px 8px;border-radius:10px;background:${WS_STATUS_COLOR[w.status]||'#999'}18;color:${WS_STATUS_COLOR[w.status]||'#999'};white-space:nowrap">${w.status}</span>
        ${w.admin?`<button type="button" onclick="event.stopPropagation();wsQuickAdmin(${w.id})" class="btn btn-sm btn-outline" style="font-size:11px;padding:2px 8px" title="Mở trang đăng nhập, copy sẵn tài khoản + mật khẩu (có tiện ích GG AI Mode Capture thì tự đăng nhập)">Admin</button>`:''}
        <button onclick="event.stopPropagation();copyText(this.dataset.url,this)" data-url="${(w.url||'').replace(/"/g,'&quot;')}" class="btn btn-sm btn-outline" style="font-size:11px;padding:2px 8px;color:var(--blue);border-color:#b8d4ea" title="Copy URL">🔗</button>
        <button onclick="event.stopPropagation();wsCopyAccount(${w.id},this)" class="btn btn-sm" style="font-size:11px;padding:2px 10px;background:#27ae60;color:#fff;border:none;font-weight:600" title="Copy tài khoản">👤 TK</button>
        <button onclick="event.stopPropagation();wsCopyPassword(${w.id},this)" class="btn btn-sm" style="font-size:11px;padding:2px 10px;background:#2980b9;color:#fff;border:none;font-weight:600" title="Copy mật khẩu">🔑 MK</button>
        <button onclick="event.stopPropagation();wsQuickAddTracking(${w.id})" class="btn btn-sm btn-outline" style="font-size:11px;padding:2px 7px;${_isTracked?(w.is301?'color:#ffffff;background:#8e24aa;border-color:#ab47bc;box-shadow:0 0 8px rgba(142,36,170,0.4)':'color:#ffffff;background:#238636;border-color:#2ea043;box-shadow:0 0 8px rgba(35,134,54,0.4)'):'color:var(--text-muted)'}" title="${_isTracked?'Đang theo dõi':'Thêm vào theo dõi'}">📈</button>
        <button onclick="event.stopPropagation();openWebsiteForm(${w.id})" class="btn btn-sm btn-outline" style="font-size:11px;padding:3px 7px" title="Sửa website">✏️</button>
        <button onclick="event.stopPropagation();wsVidcoCopy(${w.id},this)" class="btn btn-sm btn-outline" style="font-size:11px;padding:2px 8px;color:var(--text-muted)" title="Copy VIDCO">📋</button>
      </div>
    </div>`;
  }).join('');
}

function openWebsiteForm(id=null){
  let w=id?websites.find(x=>x.id===id):null;
  
  editingWsId=id;
  document.getElementById('wfTitle').textContent=w?'✎ Sửa website':'+ Thêm website';
  document.getElementById('wf_id').value=id||'';
  document.getElementById('wf_brand').value=w?.brand||'';
  document.getElementById('wf_url').value=w?.url||'';
  document.getElementById('wf_admin').value=w?.admin||'';
  document.getElementById('wf_account').value=w?.account||'';
  document.getElementById('wf_password').value=w?.password||'';
  document.getElementById('wf_appwppass').value=w?.appwppass||'';
  document.getElementById('wf_status').value=w?.status||'Tốt';
  document.getElementById('wf_difficulty').value=w?.difficulty||'';
  document.getElementById('wf_note').value=w?.note||'';
  if (typeof _currentFormTags !== 'undefined') {
    _currentFormTags = (w && Array.isArray(w.tags)) ? [...w.tags] : [];
    if (typeof renderCurrentTags === 'function') renderCurrentTags();
  }
  document.getElementById('wf_team').value=w?.team||'Team 01';
  // Apply team rules first (populates owner options correctly)
  onWfTeamChange();
  // Then set owner value
  document.getElementById('wf_owner').value=w?.owner||'Công ty';
  // If Hải member: hide Team field (Hải is always Team 01)
  const teamRow=document.getElementById('wf_team_row');
  if(teamRow) teamRow.style.display = currentMember==='hai' ? 'none' : 'block';
  // Populate group select
  document.getElementById('wf_group').value=w?.group||'';
  document.getElementById('wf_delete_btn').style.display=w?'inline-flex':'none';
  // 301 fields
  const is301El=document.getElementById('wf_is301');
  if(is301El){
    is301El.checked=!!(w?.is301);
    document.getElementById('wf_301_fields').style.display=w?.is301?'block':'none';
    if(w?.is301){
      document.getElementById('wf_source_url').value=w?.sourceUrl||'';
      const sel=document.getElementById('wf_source_select');
      if(sel) sel.innerHTML='<option value="">-- Chọn từ kho --</option>'+websites.filter(x=>x.id!==w?.id).map(x=>`<option value="${x.url||''}">${x.brand} (${x.url||''})</option>`).join('');
    }
  }

  // Khóa các trường dùng chung nếu là web 301 (được kế thừa từ gốc)
  const isReadonly = !!(w?.is301);
  ['wf_admin', 'wf_account', 'wf_password', 'wf_appwppass', 'wf_status', 'wf_difficulty', 'wf_team'].forEach(fieldId => {
    const el = document.getElementById(fieldId);
    if (el) {
      if (isReadonly) {
        el.setAttribute('disabled', 'true');
        el.style.opacity = '0.65';
        el.style.cursor = 'not-allowed';
      } else {
        el.removeAttribute('disabled');
        el.style.opacity = '1';
        el.style.cursor = 'default';
      }
    }
  });

  document.getElementById('wf_brand').focus();
}


function showW301s(wsId){
  const w = websites.find(x=>x.id===wsId);
  if(!w) return;
  const children = websites.filter(x=>x.is301&&x.sourceUrl&&(x.sourceUrl===w.url||(w.url&&x.sourceUrl.replace(/\/$/,'')===w.url.replace(/\/$/,''))));
  if(!children.length){ toast('Chưa có website 301 nào từ '+w.brand,'#e67e22'); return; }
  const overlay = document.createElement('div');
  overlay.id = 'w301Overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px)';
  overlay.onclick = e=>{ if(e.target===overlay) overlay.remove(); };
  overlay.innerHTML = `<div class="modal" style="background:var(--bg-secondary);color:var(--text-color);border:1px solid var(--border-color);border-radius:12px;padding:24px;width:480px;max-width:95vw;box-shadow:0 8px 32px rgba(0,0,0,.5)">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
      <div style="font-weight:700;font-size:15px">🔀 Web 301 từ <span style="color:var(--red)">${wstBrandHtml(w)}</span></div>
      <button onclick="document.getElementById('w301Overlay').remove()" style="background:none;border:none;cursor:pointer;font-size:20px;color:var(--text-muted)">×</button>
    </div>
    <div style="font-size:11px;color:var(--text-muted);margin-bottom:12px">Web gốc: <b>${wstUrlHtml(w)}</b></div>
    
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;font-size:12px;color:var(--text-color)">
      <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
        <input type="checkbox" onchange="document.querySelectorAll('.w301-checkbox').forEach(cb=>cb.checked=this.checked)"> Chọn tất cả
      </label>
      <button onclick="bulkDelete301s(${w.id})" class="btn btn-sm" style="background:var(--red);color:#fff;border:none;border-radius:4px;padding:4px 10px;cursor:pointer">🗑 Xoá đã chọn</button>
    </div>

    <div style="display:flex;flex-direction:column;gap:6px;max-height:60vh;overflow-y:auto;padding-right:4px">
      ${children.map(x=>`
        <div style="padding:10px 12px;border:1px solid var(--border-color);border-radius:8px;display:flex;align-items:center;gap:10px;background:var(--bg-tertiary, rgba(255,255,255,0.05))">
          <input type="checkbox" class="w301-checkbox" value="${x.id}" style="cursor:pointer;accent-color:var(--blue)">
          <div style="flex:1;min-width:0">
            <div style="font-weight:600;font-size:13px">${wstBrandHtml(x)}</div>
            <div style="font-size:11px;color:var(--blue)">${wstUrlHtml(x)}</div>
          </div>
          <span style="font-size:11px;padding:2px 8px;border-radius:10px;background:${WS_STATUS_COLOR[x.status]||'#999'}18;color:${WS_STATUS_COLOR[x.status]||'#999'}">${x.status||''}</span>
          <button onclick="document.getElementById('w301Overlay').remove();openWebsiteForm(${x.id})" class="btn btn-sm" style="font-size:11px;background:transparent;border:1px solid var(--border-color);color:var(--text-color);border-radius:4px">✎</button>
        </div>`).join('')}
    </div>
  </div>`;
  document.body.appendChild(overlay);
}

function bulkDelete301s(parentWsId) {
  const checkboxes = document.querySelectorAll('.w301-checkbox:checked');
  const idsToDelete = Array.from(checkboxes).map(cb => parseInt(cb.value));
  
  if (idsToDelete.length === 0) {
    toast('Vui lòng chọn ít nhất 1 website 301 để xoá!', '#e74c3c');
    return;
  }
  
  if (!confirm(`Bạn có chắc muốn xoá ${idsToDelete.length} website 301 này? Dữ liệu sẽ bị xoá vĩnh viễn.`)) return;
  
  websites = websites.filter(w => !idsToDelete.includes(w.id));
  saveAppData();
  renderWebsites();
  try { updateWsIcons(); } catch(e) {}
  
  document.getElementById('w301Overlay')?.remove();
  
  // Re-open if there are still 301s left
  const w = websites.find(x=>x.id===parentWsId);
  if(w) {
    const childrenLeft = websites.filter(x=>x.is301&&x.sourceUrl&&(x.sourceUrl===w.url||(w.url&&x.sourceUrl.replace(/\/$/,'')===w.url.replace(/\/$/,''))));
    if (childrenLeft.length > 0) {
      showW301s(parentWsId);
    }
  }
  
  toast(`Đã xoá thành công ${idsToDelete.length} website 301!`);
}

function wfToggle301(){
  const checked = document.getElementById('wf_is301')?.checked;
  const fields = document.getElementById('wf_301_fields');
  if(fields) fields.style.display = checked ? 'block' : 'none';
  if(checked){
    const si = document.getElementById('wf_source_search');
    if(si) si.value='';
    const sr = document.getElementById('wf_source_results');
    if(sr) sr.style.display='none';
  } else {
    // Mở khóa lại các trường nếu bỏ check 301
    ['wf_admin', 'wf_account', 'wf_password', 'wf_appwppass', 'wf_status', 'wf_difficulty', 'wf_team'].forEach(fieldId => {
      const el = document.getElementById(fieldId);
      if (el) {
        el.removeAttribute('disabled');
        el.style.opacity = '1';
        el.style.cursor = 'default';
      }
    });
  }
}

function wf301Search(q){
  const res = document.getElementById('wf_source_results');
  if(!res) return;
  const list = websites.filter(w=>w.id!==editingWsId && (
    !q || w.brand.toLowerCase().includes(q.toLowerCase()) || (w.url||'').toLowerCase().includes(q.toLowerCase())
  )).slice(0,8);
  if(!list.length || !q){ res.style.display='none'; return; }
  res.style.display='block';
  res.innerHTML = list.map(w=>`
    <div onclick="wf301SelectSource(${w.id}); document.getElementById('wf_source_results').style.display='none';" style="padding:8px 12px;cursor:pointer;font-size:12px;border-bottom:1px solid #f0f0f0;display:flex;flex-direction:column;gap:2px"
      onmouseover="this.style.background='#fdf2f2'" onmouseout="this.style.background=''">
      <span style="font-weight:600">${wstBrandHtml(w)}</span>
      <span style="color:var(--blue);font-size:11px">${wstUrlHtml(w)}</span>
    </div>`).join('');
}

function wf301SelectSource(wsId){
  if(!wsId) return;
  const src = websites.find(w=>w.id===parseInt(wsId));
  if(!src) return;
  // Copy all info from source except URL
  document.getElementById('wf_brand').value = src.brand||'';
  document.getElementById('wf_admin').value = src.admin||'';
  document.getElementById('wf_account').value = src.account||'';
  document.getElementById('wf_password').value = src.password||'';
  document.getElementById('wf_appwppass').value = src.appwppass||'';
  document.getElementById('wf_status').value = src.status||'Tốt';
  document.getElementById('wf_difficulty').value = src.difficulty||'';
  document.getElementById('wf_note').value = src.note||'';
  if (typeof _currentFormTags !== 'undefined') {
    _currentFormTags = (src && Array.isArray(src.tags)) ? [...src.tags] : [];
    if (typeof renderCurrentTags === 'function') renderCurrentTags();
  }
  if(document.getElementById('wf_team')) document.getElementById('wf_team').value = src.team||'Team 01';
  onWfTeamChange();
  if(document.getElementById('wf_owner')) document.getElementById('wf_owner').value = src.owner||'Công ty';
  if(document.getElementById('wf_group')) document.getElementById('wf_group').value = src.group||'';
  // Store source URL
  document.getElementById('wf_source_url').value = src.url||'';
  
  // Update search box display and close suggestions (wrap in setTimeout to avoid browser override)
  setTimeout(() => {
    const si = document.getElementById('wf_source_search');
    if(si) si.value = src.brand + ' — ' + (src.url||'');
    const sr = document.getElementById('wf_source_results');
    if(sr) sr.style.display='none';
  }, 80);

  // Clear URL field so user fills it
  document.getElementById('wf_url').value = '';
  setTimeout(()=>document.getElementById('wf_url').focus(), 50);

  // Khóa các trường dùng chung vì đã thừa kế từ web gốc
  ['wf_admin', 'wf_account', 'wf_password', 'wf_appwppass', 'wf_status', 'wf_difficulty', 'wf_team'].forEach(fieldId => {
    const el = document.getElementById(fieldId);
    if (el) {
      el.setAttribute('disabled', 'true');
      el.style.opacity = '0.65';
      el.style.cursor = 'not-allowed';
    }
  });

  toast('✓ Đã sao chép thông tin từ '+src.brand+' — nhập URL mới vào', '#27ae60', 3000);
}

function clearWebsiteForm(){
  editingWsId=null;
  ['wf_brand','wf_url','wf_admin','wf_account','wf_password','wf_appwppass','wf_note'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
  document.getElementById('wf_status').value='Tốt';
  document.getElementById('wf_difficulty').value='';
  document.getElementById('wf_delete_btn').style.display='none';
  document.getElementById('wfTitle').textContent='+ Thêm website';
  const _301=document.getElementById('wf_is301'); if(_301){_301.checked=false; document.getElementById('wf_301_fields').style.display='none'; document.getElementById('wf_source_url').value='';}

  // Mở khóa các trường
  ['wf_admin', 'wf_account', 'wf_password', 'wf_appwppass', 'wf_status', 'wf_difficulty', 'wf_team'].forEach(fieldId => {
    const el = document.getElementById(fieldId);
    if (el) {
      el.removeAttribute('disabled');
      el.style.opacity = '1';
      el.style.cursor = 'default';
    }
  });
}

function getAdminUrlForWebsite(w) {
  if (!w) return '';
  return joinAdminUrl(w.url, w.admin, true);
}

function normalizeAdmin(v){ return (v||'').trim().replace(/^\/+|\/+$/g,''); }
function normalizeUrl(v){ return (v||'').trim().replace(/^https?:\/\//i,'').replace(/\/+$/,''); }
function joinAdminUrl(url, admin, bypass301Redirect = false){
  let u = (url || '').trim();
  const normalizedInput = wstNormalizeUrl(u);
  if (normalizedInput && !bypass301Redirect) {
    const matchedWs = websites.find(x => x.url && wstNormalizeUrl(x.url) === normalizedInput);
    if (matchedWs && matchedWs.is301) {
      const chain = getWstRedirectChainBackward(matchedWs);
      const parent = chain.find(x => !x.is301) || chain[chain.length - 1];
      if (parent && parent.id !== matchedWs.id) {
        let parentUrl = (parent.url || '').replace(/\/$/, '');
        if (parentUrl && !/^https?:\/\//i.test(parentUrl)) parentUrl = 'https://' + parentUrl;
        const parentAdmin = normalizeAdmin(parent.admin || admin);
        return parentAdmin ? parentUrl + '/' + parentAdmin : parentUrl;
      }
    }
  }

  let uClean = u.replace(/\/$/, '');
  if (uClean && !/^https?:\/\//i.test(uClean)) uClean = 'https://' + uClean;
  const a = normalizeAdmin(admin);
  return a ? uClean + '/' + a : uClean;
}
function ensureHttps(url){ let u=(url||'').trim().replace(/\/$/,''); if(u&&!/^https?:\/\//i.test(u)) u='https://'+u; return u; }

function saveWebsite(){
  const brand=(document.getElementById('wf_brand')?.value||'').trim();
  const url=normalizeUrl(document.getElementById('wf_url')?.value||'');
  if(!brand){toast('Vui lòng nhập tên brand!','#e74c3c');return;}
  
  let admin = normalizeAdmin(document.getElementById('wf_admin')?.value);
  let account = (document.getElementById('wf_account')?.value||'').trim();
  let password = document.getElementById('wf_password')?.value||'';
  let appwppass = (document.getElementById('wf_appwppass')?.value||'').trim();
  let status = document.getElementById('wf_status')?.value||'Tốt';
  let team = document.getElementById('wf_team')?.value||'Team 01';
  let difficulty = document.getElementById('wf_difficulty')?.value||'Chưa xác định';
  
  const is301 = document.getElementById('wf_is301')?.checked||false;
  const sourceUrl = is301 ? (document.getElementById('wf_source_url')?.value||'').trim() : '';

  if (is301 && sourceUrl) {
    const parentNorm = wstNormalizeUrl(sourceUrl);
    const parentSite = websites.find(w => !w.is301 && (wstNormalizeUrl(w.url) === parentNorm || w.brand === sourceUrl));
    if (parentSite) {
      admin = parentSite.admin || '';
      account = parentSite.account || '';
      password = parentSite.password || '';
      appwppass = parentSite.appwppass || '';
      status = parentSite.status || 'Tốt';
      team = parentSite.team || 'Team 01';
    }
  }

  const newId = editingWsId ? editingWsId : wsNextId++;
  const _oldWs = editingWsId ? websites.find(w=>w.id===editingWsId) : null;
  const obj={
    id: newId,
    brand, url,
    admin, account, password, appwppass, status, difficulty,
    note: (document.getElementById('wf_note')?.value||'').trim(),
    tags: (typeof _currentFormTags !== 'undefined') ? [..._currentFormTags] : [],
    team,
    owner: 'Công ty',
    group: '',
    is301,
    sourceUrl
  };
  if (is301) { const _c = _oldWs ? (_oldWs.is301 ? _oldWs.c301At : Date.now()) : Date.now(); if (_c) obj.c301At = _c; }
  if(editingWsId){
    const i=websites.findIndex(w=>w.id===editingWsId);
    if(i>=0) {
      websites[i]=obj;
      if (obj.is301 && obj.sourceUrl) {
        const parentSite = websites.find(w => !w.is301 && (w.url === obj.sourceUrl || w.brand === obj.sourceUrl));
        if (parentSite) {
          wstAddChangelog(parentSite.id, '301_received', `Kết nối/Cập nhật web 301 chuyển hướng: ${obj.url}`);
          saveWsTrack(parentSite.id);
        }
      }
    } else {
      websites.push(obj);
    }
  } else {
    // Check for duplicate URL
    // Chỉ check trùng URL, không check brand (nhiều web có thể cùng brand)
    const dup = url && websites.find(w=>w.url&&w.url.replace(/\/$/,'')===url.replace(/\/$/,''));
    if(dup){
      const msg = 'Website "'+dup.brand+'" ('+dup.url+') đã tồn tại!\n\nChọn:\n• OK = Thay thế thông tin cũ bằng dữ liệu vừa nhập\n• Huỷ = Bỏ, giữ nguyên dữ liệu cũ';
      if(confirm(msg)){
        const i=websites.findIndex(w=>w.id===dup.id);
        if(i>=0) {
          websites[i]={...obj, id:dup.id};
          if (obj.is301 && dup.is301) { if (dup.c301At) websites[i].c301At = dup.c301At; else delete websites[i].c301At; }
          if (obj.is301 && obj.sourceUrl) {
            const parentSite = websites.find(w => !w.is301 && (w.url === obj.sourceUrl || w.brand === obj.sourceUrl));
            if (parentSite) {
              wstAddChangelog(parentSite.id, '301_received', `Cập nhật web 301 chuyển hướng: ${obj.url}`);
              saveWsTrack(parentSite.id);
            }
          }
        }
      } else {
        return; // Cancel - keep old data, discard new
      }
    } else {
      websites.push(obj);
      if (obj.is301 && obj.sourceUrl) {
        const parentSite = websites.find(w => !w.is301 && (w.url === obj.sourceUrl || w.brand === obj.sourceUrl));
        if (parentSite) {
          wstAddChangelog(parentSite.id, '301_received', `Nhận thêm web chuyển hướng 301 mới: ${obj.url}`);
          saveWsTrack(parentSite.id);
        }
      }
    }
  }

  // Tự động đồng bộ tài khoản, mật khẩu, admin, team, status từ web gốc xuống các web 301 con liên kết với nó
  wstSync301Children(obj);

  editingWsId=null;
  clearWebsiteForm();
  saveAppData();
  renderWebsites();
  if (typeof renderWsTrack === 'function') renderWsTrack();
  autoFillAnchors();
  updateWsIcons();
  toast('✓ Đã lưu website: '+brand);
}

function deleteWebsite(){
  if(!editingWsId||!confirm('Xoá website này?')) return;
  websites=websites.filter(w=>w.id!==editingWsId);
  clearWebsiteForm();
  saveAppData();
  renderWebsites();
  if (typeof renderWsTrack === 'function') renderWsTrack();
  updateWsIcons();
  toast('Đã xoá.');
}

function toggleWfPassword(){
  const inp=document.getElementById('wf_password');
  inp.type=inp.type==='password'?'text':'password';
}

// ===== WEBSITE LOOKUP from sheet =====
let websiteInfoTarget = null;

function checkWebsiteInSheet(url, btn){
  if(!url||!url.trim()){toast('Ô website đang trống!','#e67e22');return;}
  const q=url.trim().toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
  const found=websites.find(w=>{
    const wu=(w.url||'').toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
    return wu===q || wu.includes(q) || q.includes(wu);
  });
  // Update the lookup button icon to show status
  if(btn){
    if(found){
      btn.textContent = WS_STATUS_ICON[found.status]||'✅';
      btn.title = found.brand+' — '+found.status;
      btn.style.opacity='1';
      btn.style.color=WS_STATUS_COLOR[found.status]||'#27ae60';
    } else {
      btn.textContent='❓';
      btn.title='Chưa nhận diện được';
      btn.style.opacity='1';
      btn.style.color='#e67e22';
    }
  }
  if(found){
    websiteInfoTarget=found;
    showWebsiteInfo(found, true);
  } else {
    showWebsiteInfo(null, false, url);
  }
}

const _copyMap = {};
function _cp(key,btn){ copyText(_copyMap[key]||'',btn); }

function showWebsiteInfo(w, found, url=''){
  const body=document.getElementById('websiteInfoBody');
  if(!found){
    // Show inline add form directly in popup — no navigation needed
    body.innerHTML=`
      <div style="padding:14px 16px;background:#fff8ee;border-bottom:1px solid #fce0b0;display:flex;align-items:center;gap:8px">
        <span style="font-size:18px">❓</span>
        <div>
          <div style="font-weight:600;color:#e67e22">Chưa nhận diện được</div>
          <div style="font-size:11px;color:var(--text-muted)">"${url}" chưa có trong danh sách</div>
        </div>
      </div>
      <div style="padding:14px 16px;display:flex;flex-direction:column;gap:10px">
        <div style="font-size:12px;font-weight:600;color:var(--text-muted);margin-bottom:2px">Thêm vào danh sách Websites:</div>
        <div class="form-group"><label>Tên brand *</label><input type="text" id="wi_brand" style="width:100%" placeholder="VD: CafeLegend"></div>
        <div class="form-group"><label>URL</label><input type="text" id="wi_url" value="${url}" style="width:100%"></div>
        <div class="form-group"><label>Đuôi quản trị</label><input type="text" id="wi_admin" style="width:100%" placeholder="wp-admin"></div>
        <div class="form-group"><label>Tài khoản</label><input type="text" id="wi_account" style="width:100%"></div>
        <div class="form-group">
          <label>Mật khẩu</label>
          <div style="display:flex;gap:4px">
            <input type="password" id="wi_password" style="flex:1">
            <button onclick="const i=document.getElementById('wi_password');i.type=i.type==='password'?'text':'password'" style="background:none;border:1px solid var(--gray-border);border-radius:6px;padding:0 8px;cursor:pointer">👁</button>
          </div>
        </div>
        <div class="form-group"><label>Trạng thái</label>
          <select id="wi_status" style="width:100%">
            <option value="Tốt">✅ Tốt</option>
            <option value="Chờ cấp lại mật khẩu">🔒 Chờ cấp lại mật khẩu</option>
            <option value="Lỗi web">⚠️ Lỗi web</option>
            <option value="CMB">🤖 CMB</option>
          </select>
        </div>
        <button class="btn btn-primary" onclick="saveWebsiteFromPopup()">&#43; Thêm vào danh sách</button>
      </div>`;
    document.getElementById('wiBtnEdit').style.display='none';
    const _ob=document.getElementById('wiBtnOpen'); if(_ob) _ob.style.display='none';
    const _vb=document.getElementById('wiBtnVidco'); if(_vb) _vb.style.display='none';
  } else {
    const safeAcc = (w.account||'').replace(/"/g,'&quot;');
    const safePwd = (w.password||'').replace(/"/g,'&quot;');
    _copyMap['wi_acc'] = w.account||'';
    _copyMap['wi_pwd'] = w.password||'';
    _copyMap['wi_appwp'] = w.appwppass||'';
    const _vidcoDomain = (w.url||'').replace(/https?:\/\//,'').replace(/\/$/,'');
    const _vidcoAdminUrl = getAdminUrlForWebsite(w);
    const _vidcoOwner = (w.owner&&w.owner!=='Công ty'&&w.owner!=='Chung') ? w.owner : '';
    _copyMap['wi_vidco'] = _vidcoDomain+' | '+_vidcoAdminUrl+' | '+(w.account||'')+' | '+(w.password||'')+' | '+(w.group||'')+' | '+_vidcoOwner;
    const rows=[
      ['Brand', wstBrandHtml(w)],
      ['URL', `<a href="${ensureHttps(w.url)}" target="_blank" style="color:var(--blue)">${w.url}</a>`],
      ['Quản trị', w.admin?`<a href="${getAdminUrlForWebsite(w)}" target="_blank" style="color:var(--blue)">${w.admin}</a>`:'—'],
      ['Tài khoản', w.account ? `<div style="display:flex;align-items:center;gap:6px">
        <span style="flex:1;user-select:all">${w.account}</span>
        <button onclick="_cp('wi_acc',this)" style="background:none;border:1px solid var(--gray-border);border-radius:4px;cursor:pointer;padding:2px 7px;font-size:12px;color:var(--text-muted)" title="Copy">📋</button>
      </div>` : '—'],
      ['Mật khẩu', w.password ? `<div style="display:flex;align-items:center;gap:6px">
        <span style="flex:1;user-select:all;font-family:monospace;letter-spacing:1px">${w.password}</span>
        <button onclick="_cp('wi_pwd',this)" style="background:none;border:1px solid var(--gray-border);border-radius:4px;cursor:pointer;padding:2px 7px;font-size:12px;color:var(--text-muted)" title="Copy">📋</button>
      </div>` : '—'],
      ['MK ứng dụng WP', w.appwppass ? `<div style="display:flex;align-items:center;gap:6px">
        <span style="flex:1;user-select:all;font-family:monospace;font-size:12px">${w.appwppass}</span>
        <button onclick="_cp('wi_appwp',this)" style="background:none;border:1px solid var(--gray-border);border-radius:4px;cursor:pointer;padding:2px 7px;font-size:12px;color:var(--text-muted)" title="Copy">📋</button>
      </div>` : '—'],
      ['Trạng thái', `<span style="color:${WS_STATUS_COLOR[w.status]||'#999'};font-weight:600">${WS_STATUS_ICON[w.status]||''} ${w.status}</span>`],
      w.note?['Ghi chú', w.note]:null,
      wst301MergeRow(w),
    ].filter(Boolean);
    body.innerHTML=`
      <div style="padding:12px 16px;background:#f0faf4;border-bottom:1px solid #b7e4c7;display:flex;align-items:center;gap:8px">
        <span style="font-size:20px">✅</span>
        <span style="font-weight:600;color:#27ae60">Đã nhận diện: ${wstBrandHtml(w)}</span>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:13px">
        ${rows.map(([k,v])=>`
          <tr>
            <td style="padding:9px 16px;color:var(--text-muted);font-weight:500;width:100px;border-bottom:1px solid var(--gray-border);white-space:nowrap">${k}</td>
            <td style="padding:9px 16px;border-bottom:1px solid var(--gray-border)">${v}</td>
          </tr>`).join('')}
      </table>`;
    document.getElementById('wiBtnEdit').style.display = w.is301 ? 'none' : 'inline-flex';
    const _vBtn=document.getElementById('wiBtnVidco'); if(_vBtn) _vBtn.style.display='inline-flex';
    const root301 = w.is301 ? (getWstRedirectChainBackward(w).find(x => !x.is301) || w) : w;
    const adminUrl = w.url ? joinAdminUrl(w.url, (w.is301 && root301.admin) || w.admin || 'wp-admin', true) : '';
    const btnOpen = document.getElementById('wiBtnOpen');
    if(btnOpen){ btnOpen.style.display = adminUrl ? 'inline-flex' : 'none'; btnOpen._href = adminUrl; }
  }
  document.getElementById('websiteInfoModal').classList.add('open');
}

function saveWebsiteFromPopup(){
  const brand=(document.getElementById('wi_brand')?.value||'').trim();
  const url=(document.getElementById('wi_url')?.value||'').trim();
  if(!brand){toast('Nhập tên brand!','#e74c3c');return;}
  const obj={
    id:wsNextId++,
    brand,url,
    admin:(document.getElementById('wi_admin')?.value||'').trim(),
    account:(document.getElementById('wi_account')?.value||'').trim(),
    password:document.getElementById('wi_password')?.value||'',
    status:document.getElementById('wi_status')?.value||'Tốt',
    note:'',
  };
  websites.unshift(obj);
  saveAppData();
  closeWebsiteInfo();
  if (typeof renderWsTrack === 'function') renderWsTrack();
  if (typeof renderTasksOverview === 'function') renderTasksOverview(); renderRecurringTasks();
  if (typeof renderIndexTasks === 'function') renderIndexTasks();
  // Re-render websites panel if visible
  if(document.getElementById('websitesPanel')?.style.display!=='none') renderWebsites();
  toast('✓ Đã thêm '+brand+' vào danh sách!');
}

function wiOpenAdmin(){ 
  const btn=document.getElementById('wiBtnOpen'); 
  if(btn&&btn._href) {
    if (websiteInfoTarget) {
      const t = websiteInfoTarget;
      const root = t.is301 ? (getWstRedirectChainBackward(t).find(x => !x.is301) || t) : t;
      wstGoToAdminAndCopy(btn._href, root.account || t.account || '', root.password || t.password || '');
    } else {
      window.open(btn._href,'_blank'); 
    }
  } 
}

function closeWebsiteInfo(){document.getElementById('websiteInfoModal').classList.remove('open');}

function wstSync301Children(parentWs) {
  if (!parentWs || parentWs.is301 || !parentWs.url) return;
  const seen = new Set([wstNormalizeUrl(parentWs.url)]);
  let lvl = [...seen];
  while (lvl.length) {
    const next = [];
    websites.forEach(w => {
      if (!w.is301 || !w.sourceUrl || !lvl.includes(wstNormalizeUrl(w.sourceUrl))) return;
      const k = wstNormalizeUrl(w.url);
      if (k && !seen.has(k)) { seen.add(k); next.push(k); }
      w.brand = parentWs.brand;
      w.account = parentWs.account;
      w.password = parentWs.password;
      w.appwppass = parentWs.appwppass;
      w.admin = parentWs.admin;
      w.team = parentWs.team;
      w.status = parentWs.status;
      w.owner = parentWs.owner;
      w.difficulty = parentWs.difficulty || '';
      w.tags = parentWs.tags ? [...parentWs.tags] : [];
    });
    lvl = next;
  }
}

function goEditWebsite(){
  if(!websiteInfoTarget) return;
  const w=websiteInfoTarget;
  const body=document.getElementById('websiteInfoBody');
  body.innerHTML=`
    <div style="padding:10px 16px;background:#f8f9fa;border-bottom:1px solid var(--gray-border);font-weight:600;font-size:13px">✎ Sửa: ${w.brand}</div>
    <div style="padding:14px 16px;display:grid;grid-template-columns:1fr 1fr;gap:14px 10px;">
      <style>#websiteInfoBody .form-group { margin:0; }</style>
      <div class="form-group" style="grid-column:1/-1;"><label>Tên brand *</label><input type="text" id="we_brand" value="${w.brand.replace(/"/g,'&quot;')}" style="width:100%"></div>
      <div class="form-group" style="grid-column:1/-1;"><label>URL *</label><input type="text" id="we_url" value="${(w.url||'').replace(/"/g,'&quot;')}" style="width:100%"></div>
      <div class="form-group"><label>Đuôi quản trị</label><input type="text" id="we_admin" value="${(w.admin||'').replace(/"/g,'&quot;')}" style="width:100%"></div>
      
      <div class="form-group">
        <label>Tài khoản</label>
        <div style="display:flex;gap:4px">
          <input type="text" id="we_account" value="${(w.account||'').replace(/"/g,'&quot;')}" style="flex:1">
          <button onclick="copyText(document.getElementById('we_account').value, this)" style="background:none;border:1px solid var(--gray-border);border-radius:6px;padding:0 8px;cursor:pointer;font-size:13px" title="Copy">📋</button>
        </div>
      </div>
      
      <div class="form-group">
        <label>Mật khẩu</label>
        <div style="display:flex;gap:4px">
          <input type="text" id="we_password" value="${(w.password||'').replace(/"/g,'&quot;')}" style="flex:1">
          <button onclick="copyText(document.getElementById('we_password').value, this)" style="background:none;border:1px solid var(--gray-border);border-radius:6px;padding:0 8px;cursor:pointer;font-size:13px" title="Copy">📋</button>
        </div>
      </div>
      
      <div class="form-group">
        <label>Mật khẩu ứng dụng WP (appwppass)</label>
        <div style="display:flex;gap:4px">
          <input type="text" id="we_appwppass" value="${(w.appwppass||'').replace(/"/g,'&quot;')}" style="flex:1" placeholder="vd: xxxx xxxx xxxx xxxx">
          <button onclick="copyText(document.getElementById('we_appwppass').value, this)" style="background:none;border:1px solid var(--gray-border);border-radius:6px;padding:0 8px;cursor:pointer;font-size:13px" title="Copy">📋</button>
        </div>
      </div>

      <div class="form-group"><label>Trạng thái</label>
        <select id="we_status" style="width:100%">
          <option value="Tốt" ${w.status==='Tốt'?'selected':''}>✅ Tốt</option>
          <option value="Chờ cấp lại mật khẩu" ${w.status==='Chờ cấp lại mật khẩu'?'selected':''}>🔒 Chờ cấp lại mật khẩu</option>
          <option value="Lỗi web" ${w.status==='Lỗi web'?'selected':''}>⚠️ Lỗi web</option>
          <option value="CMB" ${w.status==='CMB'?'selected':''}>🤖 CMB</option>
        </select>
      </div>

      <div class="form-group"><label>Độ khó</label>
        <select id="we_difficulty" style="width:100%">
          <option value="" style="color:#fff" ${!w.difficulty?'selected':''}>Chưa xác định</option>
          <option value="Rất Khó" style="color:#ff4d4f" ${w.difficulty==='Rất Khó'?'selected':''}>Rất Khó</option>
          <option value="Khó" style="color:#fa8c16" ${w.difficulty==='Khó'?'selected':''}>Khó</option>
          <option value="Trung Bình" style="color:#1890ff" ${w.difficulty==='Trung Bình'?'selected':''}>Trung Bình</option>
          <option value="Dễ" style="color:#52c41a" ${w.difficulty==='Dễ'?'selected':''}>Dễ</option>
          <option value="Rất Dễ" style="color:#ffffff" ${w.difficulty==='Rất Dễ'?'selected':''}>Rất Dễ</option>
        </select>
      </div>

      <div class="form-group"><label>Team</label>
        <select id="we_team" style="width:100%" ${currentMember==='hai'?'disabled':''}>
          ${teamOptionsHtml(w.team || 'Team 01')}
        </select>
      </div>

      <div class="form-group" style="position:relative;">
        <label>Tags (Chủ đề)</label>
        <div id="we_tags_container" onclick="document.getElementById('we_tag_input').focus()" style="display:flex;flex-wrap:wrap;gap:6px;min-height:32px;border:1px solid var(--t-border);border-radius:6px;padding:6px;background:var(--t-canvas);align-items:center;cursor:text;">
          <input type="text" id="we_tag_input" placeholder="Tìm hoặc tạo tag..." autocomplete="off" style="border:none;background:transparent;color:var(--t-fg);outline:none;flex:1;min-width:120px;padding:0;height:20px;font-size:12px;">
        </div>
        <div id="we_tag_suggestions" style="display:none;position:absolute;z-index:100;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:6px;max-height:150px;overflow-y:auto;width:100%;box-shadow:0 8px 16px rgba(0,0,0,0.5);top:100%;left:0;margin-top:4px;">
        </div>
      </div>

      <div class="form-group" style="grid-column:1/-1;"><label>Ghi chú</label><textarea id="we_note" rows="2" style="width:100%">${w.note||''}</textarea></div>
      <div style="grid-column:1/-1;display:flex;gap:6px;margin-top:8px;">
        <button class="btn btn-primary" onclick="saveWebsiteFromModal(${w.id})" style="flex:1">✓ Lưu</button>
        <button class="btn btn-danger btn-sm" onclick="deleteWebsiteFromModal(${w.id})">🗑</button>
      </div>
    </div>`;
  
  _weFormTags = (w && Array.isArray(w.tags)) ? [...w.tags] : [];
  if (typeof initWeTagsUI === 'function') initWeTagsUI();
  if (typeof renderWeTags === 'function') renderWeTags();
  document.getElementById('wiBtnEdit').style.display='none';
}

function saveWebsiteFromModal(id){
  const brand=(document.getElementById('we_brand')?.value||'').trim();
  if(!brand){toast('Nhập tên brand!','#e74c3c');return;}
  const idx=websites.findIndex(w=>w.id===id);
  if(idx>=0){
    websites[idx]={...websites[idx],
      brand,
      url:(document.getElementById('we_url')?.value||'').trim(),
      admin:normalizeAdmin(document.getElementById('we_admin')?.value),
      account:(document.getElementById('we_account')?.value||'').trim(),
      password:document.getElementById('we_password')?.value||'',
      appwppass:(document.getElementById('we_appwppass')?.value||'').trim(),
      team:document.getElementById('we_team')?.value||websites[idx].team||'Team 01',
      owner:'Công ty',
      group:'',
      status:document.getElementById('we_status')?.value||'Tốt',
      difficulty:document.getElementById('we_difficulty')?.value||'',
      note:document.getElementById('we_note')?.value||'',
      tags: (typeof _weFormTags !== 'undefined') ? [..._weFormTags] : [],
    };
    // Đồng bộ thông tin từ website gốc vừa được sửa sang các website con 301 liên kết với nó
    wstSync301Children(websites[idx]);
  }
  saveAppData();
  closeWebsiteInfo();
  if(document.getElementById('websitesPanel')?.style.display!=='none') renderWebsites();
  if (typeof renderWsTrack === 'function') renderWsTrack();
  if (typeof renderTasksOverview === 'function') renderTasksOverview(); renderRecurringTasks();
  if (typeof renderIndexTasks === 'function') renderIndexTasks();
  toast('✓ Đã cập nhật!');
}

function deleteWebsiteFromModal(id){
  if(!confirm('Xoá website này?')) return;
  websites=websites.filter(w=>w.id!==id);
  saveAppData();
  closeWebsiteInfo();
  if(document.getElementById('websitesPanel')?.style.display!=='none') renderWebsites();
  toast('Đã xoá.');
}
// ===== AUTOCOMPLETE =====
function acGetValues(field){
  const all = new Set();
  if(field === 'website'){
    // Lấy từ danh sách Link Tổng (websites) — nguồn chính xác
    if(typeof websites !== 'undefined' && Array.isArray(websites)){
      websites.forEach(w=>{
        const v = (w.url||'').trim();
        if(v) all.add(v);
      });
    }
    // Bổ sung thêm các website đã dùng trong sheet bài (phòng trường hợp chưa có trong link tổng)
    const person = document.getElementById('fPerson')?.value || '';
    const sheet = person==='Hải' ? data.hai : person==='Hiếu' ? data.hieu : [...data.hai,...data.hieu];
    (Array.isArray(sheet)?sheet:[...sheet]).forEach(r=>{
      const v = (r[field]||'').trim();
      if(v) all.add(v);
    });
    return [...all].sort();
  }
  const person = document.getElementById('fPerson')?.value || '';
  const sheet = person==='Hải' ? data.hai : person==='Hiếu' ? data.hieu : [...data.hai,...data.hieu];
  (Array.isArray(sheet)?sheet:[...sheet]).forEach(r=>{
    const v = (r[field]||'').trim();
    if(v) all.add(v);
  });
  return [...all].sort();
}

function acInput(input, listId, field){
  const list = document.getElementById(listId);
  if(!list) return;
  const q = (input.value||'').toLowerCase().trim();
  const vals = acGetValues(field).filter(v=> !q || v.toLowerCase().includes(q));
  if(!vals.length){ list.classList.remove('open'); return; }
  // Tăng giới hạn lên 50 kết quả (trước là 10)
  list.innerHTML = vals.slice(0,50).map(v=>
    `<div class="ac-item" onmousedown="acSelect('${input.id}','${listId}','${v.replace(/'/g,"\\'")}')">
      ${v}
    </div>`
  ).join('');
  list.classList.add('open');
}

function acSelect(inputId, listId, val){
  const input = document.getElementById(inputId);
  if(input) input.value = val;
  acClose(listId);
}

function acClose(listId){
  const list = document.getElementById(listId);
  if(list) list.classList.remove('open');
}

// Close all autocomplete on click outside
document.addEventListener('click', e=>{
  if(!e.target.closest('.ac-wrap')) document.querySelectorAll('.ac-list').forEach(l=>l.classList.remove('open'));
});
function wsBulkCopyUrls(btn){
  if(!_wsSelected.size) return;
  const urls = [..._wsSelected].map(id=>{
    const w = websites.find(x=>x.id===id);
    return w?.url||'';
  }).filter(Boolean).join('\n');
  copyText(urls, btn);
}

function wsBulkDelete(){
  if(!_wsSelected.size) return;
  const count = _wsSelected.size;
  if(!confirm('Xoá '+count+' website đã chọn?')) return;
  websites = websites.filter(w=>!_wsSelected.has(w.id));
  _wsSelected.clear();
  saveAppData(); renderWebsites(); updateWsIcons();
  toast('✓ Đã xoá '+count+' website.');
}

function wsBulkEditToggle(){
  const panel = document.getElementById('wsBulkEditPanel');
  const btn = document.getElementById('wsBulkEditBtn');
  const isOpen = panel.style.display !== 'none';
  panel.style.display = isOpen ? 'none' : 'block';
  btn.textContent = isOpen ? '✏ Sửa hàng loạt' : '✕ Đóng';
}

function wsBulkApplyEdit(){
  if(!_wsSelected.size) return;
  const admin   = document.getElementById('wbe_admin')?.value.trim();
  const status  = document.getElementById('wbe_status')?.value;
  const team    = document.getElementById('wbe_team')?.value;
  const owner   = document.getElementById('wbe_owner')?.value;
  const group   = document.getElementById('wbe_group')?.value.trim();
  const account = document.getElementById('wbe_account')?.value.trim();
  const password= document.getElementById('wbe_password')?.value.trim();
  let count = 0;
  websites.forEach(w=>{
    if(!_wsSelected.has(w.id)) return;
    if(admin)    w.admin    = normalizeAdmin(admin);
    if(status)   w.status   = status;
    if(team)     w.team     = team;
    if(owner)    w.owner    = owner;
    if(group)    w.group    = group;
    if(account)  w.account  = account;
    if(password) w.password = password;
    count++;
  });
  saveAppData(); renderWebsites(); autoFillAnchors(); updateWsIcons();
  // Reset fields
  ['wbe_admin','wbe_group','wbe_account','wbe_password'].forEach(id=>{ const e=document.getElementById(id); if(e) e.value=''; });
  ['wbe_status','wbe_team','wbe_owner'].forEach(id=>{ const e=document.getElementById(id); if(e) e.value=''; });
  toast('✓ Đã cập nhật '+count+' website.');
}

function wsToggleSelectAll(chk){
  const other = chk.id==='wsSelectAll' ? document.getElementById('wsSelectAllTop') : document.getElementById('wsSelectAll');
  if(other) other.checked = chk.checked;
  // Each .ws-chk has onchange="wsToggleSelect(ID, this)" — extract ID from that
  document.querySelectorAll('.ws-chk').forEach(c=>{
    c.checked = chk.checked;
    // Extract id from the onchange attribute
    const match = (c.getAttribute('onchange')||'').match(/wsToggleSelect\((\d+)/);
    if(match){
      const id = parseInt(match[1]);
      if(chk.checked) _wsSelected.add(id);
      else _wsSelected.delete(id);
    }
  });
  const bar = document.getElementById('wsBulkBar');
  if(bar){
    bar.style.display = _wsSelected.size ? 'flex' : 'none';
    const cnt = document.getElementById('wsBulkCount');
    if(cnt) cnt.textContent = _wsSelected.size+' web đã chọn';
  }
}

function wsSetStatusFilter(val){
  // Store in hidden input
  const el = document.getElementById('websiteFilterStatus');
  if(el) el.value = val;
  // Update pill active states
  const pills = {
    'wsPillAll': '', 'wsPillTot': 'Tốt',
    'wsPillMK': 'Chờ cấp lại mật khẩu', 'wsPillLoi': 'Lỗi web', 'wsPillCmb': 'CMB'
  };
  Object.entries(pills).forEach(([id, v])=>{
    const btn = document.getElementById(id);
    if(!btn) return;
    const active = val===v;
    btn.style.fontWeight = active ? '700' : '';
    btn.style.boxShadow = active ? '0 0 0 2px var(--red)' : '';
  });
  renderWebsites();
}

function wsUpdatePillCounts(fullList){
  const cnt = (s) => s ? fullList.filter(w=>w.status===s).length : fullList.length;
  const set = (id, n) => { const e=document.getElementById(id); if(e) e.textContent=n; };
  set('wsCntAll', cnt(''));
  set('wsCntTot', cnt('Tốt'));
  set('wsCntMK',  cnt('Chờ cấp lại mật khẩu'));
  set('wsCntLoi', cnt('Lỗi web'));
  set('wsCntCmb', cnt('CMB'));
}

function wsVidcoCopy(id, btn){
  const w = websites.find(x=>x.id===id);
  if(!w) return;
  const domain = (w.url||'').replace(/https?:\/\//,'').replace(/\/$/,'');
  const admin = (w.admin||'').trim();
  const owner = (w.owner&&w.owner!=='Công ty'&&w.owner!=='Chung') ? w.owner : '';
  const txt = domain+' | '+admin+' | '+(w.account||'')+' | '+(w.password||'')+' | '+(w.group||'')+' | '+owner;
  copyText(txt, btn);
}
function wsCopyAccount(id, btn){
  const w = websites.find(x=>x.id===id);
  if(!w) return;
  copyText(w.account||'', btn);
}
function wsCopyPassword(id, btn){
  const w = websites.find(x=>x.id===id);
  if(!w) return;
  copyText(w.password||'', btn);
}


// Website list checkbox selection for bulk VIDCO copy
let _wsSelected = new Set();
function wsToggleSelect(id, chk){
  if(chk.checked) _wsSelected.add(id);
  else _wsSelected.delete(id);
  const bar = document.getElementById('wsBulkBar');
  if(bar) bar.style.display = _wsSelected.size ? 'flex' : 'none';
  if(bar) bar.querySelector('#wsBulkCount').textContent = _wsSelected.size+' web đã chọn';
}
function wsVidcoCopyBulk(btn){
  if(!_wsSelected.size) return;
  const lines = [..._wsSelected].map(id=>{
    const w = websites.find(x=>x.id===id);
    if(!w) return null;
    const domain = (w.url||'').replace(/https?:\/\//,'').replace(/\/$/,'');
    const owner = (w.owner&&w.owner!=='Công ty'&&w.owner!=='Chung') ? w.owner : '';
    const admin = (w.admin||'').trim();
    return domain+' | '+admin+' | '+(w.account||'')+' | '+(w.password||'')+' | '+(w.group||'')+' | '+owner;
  }).filter(Boolean);
  copyText(lines.join('\n'), btn);
}
function wsClearSelect(){
  _wsSelected.clear();
  document.querySelectorAll('.ws-chk').forEach(c=>c.checked=false);
  ['wsSelectAll','wsSelectAllTop'].forEach(id=>{ const e=document.getElementById(id); if(e) e.checked=false; });
  const bar=document.getElementById('wsBulkBar');
  if(bar) bar.style.display='none';
}

// [REMOVED: WEBSITE IMPORT] // ===== TASK TRASH =====
function updateTrashBadge(){
  const el=document.getElementById('trashCount');
  if(!el) return;
  if(deletedTasks.length>0){ el.textContent=deletedTasks.length; el.style.display='block'; }
  else el.style.display='none';
}

function openTaskTrash(){
  renderTrash();
  document.getElementById('taskTrashModal').classList.add('open');
}
function closeTaskTrash(){ document.getElementById('taskTrashModal').classList.remove('open'); }

function renderTrash(){
  const body=document.getElementById('trashBody');
  if(!deletedTasks.length){
    body.innerHTML='<div style="padding:32px;text-align:center;color:var(--text-muted)"><div style="font-size:32px;margin-bottom:8px">✅</div>Thùng rác trống</div>';
    return;
  }
  body.innerHTML=deletedTasks.map((t,i)=>{
    const dt=t._deletedAt?new Date(t._deletedAt).toLocaleDateString('vi-VN'):'';
    return `<div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--gray-border);border-radius:8px;background:#fff">
      <div style="flex:1;min-width:0">
        <div style="font-weight:600;font-size:13px">${t.name}</div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:2px">
          ${t.person?`👤 ${t.person} · `:''}${t.type||''} · Xoá ${dt}
        </div>
      </div>
      <button onclick="restoreTask(${i})" class="btn btn-sm btn-outline" style="font-size:11px;white-space:nowrap">↩ Khôi phục</button>
      <button onclick="permanentDeleteTask(${i})" style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:16px" title="Xoá vĩnh viễn"
        onmouseover="this.style.color='#e74c3c'" onmouseout="this.style.color='var(--text-muted)'">🗑</button>
    </div>`;
  }).join('');
}

function restoreTask(idx){
  const t={...deletedTasks[idx]};
  delete t._deletedAt;
  normalizeTaskCards(t);
  deletedTasks.splice(idx,1);
  tasks.unshift(t);
  saveAppData();
  renderTrash();
  renderTasksOverview(); renderRecurringTasks();
  updateTrashBadge();
  toast('✓ Đã khôi phục: '+t.name);
}

function permanentDeleteTask(idx){
  const name=deletedTasks[idx].name;
  if(!confirm('Xoá vĩnh viễn "'+name+'"? Không thể khôi phục!')) return;
  deletedTasks.splice(idx,1);
  try{ localStorage.setItem('wt_trash_ts', String(Date.now())); }catch(e){}
  saveAppData();
  renderTrash();
  updateTrashBadge();
  toast('Đã xoá vĩnh viễn.');
}

function emptyTrash(){
  if(!deletedTasks.length) return;
  if(!confirm('Xoá vĩnh viễn tất cả '+deletedTasks.length+' task trong thùng rác?')) return;
  deletedTasks=[];
  try{ localStorage.setItem('wt_trash_ts', String(Date.now())); }catch(e){}
  saveAppData();
  renderTrash();
  updateTrashBadge();
  toast('Đã dọn sạch thùng rác.');
}

function updateOwnerFilters(m){
  const linkOwner=document.getElementById('linkFilterOwner');
  if(linkOwner){
    const cur=linkOwner.value;
    linkOwner.innerHTML='<option value="">Tất cả</option><option value="admin">Chung</option>';
    linkOwner.value=['','admin'].includes(cur)?cur:'';
  }
  const wsOwner=document.getElementById('websiteFilterOwner');
  if(wsOwner){
    const cur2=wsOwner.value;
    wsOwner.innerHTML='<option value="">Tất cả người</option><option value="Chung">Chung</option>';
    wsOwner.value=['','Chung'].includes(cur2)?cur2:'';
  }
}

function onWfTeamChange(){
  const team = document.getElementById('wf_team')?.value;
  const ownerSel = document.getElementById('wf_owner');
  const groupRow = document.getElementById('wf_group')?.closest('.form-group');

  if(ownerSel && ownerSel.tagName === 'SELECT'){
    const cur = ownerSel.value;
    ownerSel.innerHTML = '<option value="Công ty">Công ty</option><option value="admin">Admin</option>';
    if([...ownerSel.options].find(o=>o.value===cur)) ownerSel.value=cur;
    else ownerSel.value='Công ty';
  } else if (ownerSel) {
    ownerSel.value = 'Công ty';
  }
  // Group only for Team 01 (Chaewon)
  if(groupRow) groupRow.style.display = team==='Team 02' ? 'none' : 'block';
}
function openWsGroupManager(){
  renderWsGroupList();
  document.getElementById('wsGroupModal').classList.add('open');
}
function closeWsGroupManager(){
  document.getElementById('wsGroupModal').classList.remove('open');
  renderWebsites();
}
function renderWsGroupList(){
  const el=document.getElementById('wsGroupList');
  if(!el) return;
  el.innerHTML=wsGroups.map((g,i)=>`
    <div style="display:flex;align-items:center;gap:8px;padding:7px 10px;background:#fff;border:1px solid var(--gray-border);border-radius:6px">
      <span style="flex:1;font-size:13px">${g}</span>
      <button onclick="deleteWsGroup(${i})" style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:14px" onmouseover="this.style.color='#e74c3c'" onmouseout="this.style.color='var(--text-muted)'">🗑</button>
    </div>`).join('');
}
function addWsGroup(){
  const inp=document.getElementById('wsGroupInput');
  const name=(inp?.value||'').trim();
  if(!name){toast('Nhập tên nhóm!','#e74c3c');return;}
  if(wsGroups.includes(name)){toast('Nhóm đã tồn tại!','#e67e22');return;}
  wsGroups.push(name);
  if(inp) inp.value='';
  saveAppData();
  renderWsGroupList();
  toast('✓ Đã thêm nhóm: '+name);
}
function deleteWsGroup(i){
  const name=wsGroups[i];
  if(!confirm('Xoá nhóm "'+name+'"? Website trong nhóm này sẽ không có nhóm.')) return;
  wsGroups.splice(i,1);
  websites.forEach(w=>{ if(w.group===name) w.group=''; });
  saveAppData();
  renderWsGroupList();
  renderWebsites();
}

// ===== LINK AUTH TOGGLE =====
function toggleLfAuth(){
  const checked = document.getElementById('lf_has_auth').checked;
  const fields = document.getElementById('lf_auth_fields');
  if(fields) fields.style.display = checked ? 'flex' : 'none';
}

// ===== TASK SELECTION & BULK =====

function onTaskCheck(id, chk){
  const numId = parseInt(id);
  if(chk.checked) selectedTaskIds.add(numId);
  else selectedTaskIds.delete(numId);

  updateTaskBulkBar();
}

function updateTaskBulkBar(){
  const bar = document.getElementById('taskBulkBar');
  const cnt = document.getElementById('taskBulkCount');
  if(!bar) return;
  if(selectedTaskIds.size > 0){
    bar.style.display='flex';
    cnt.textContent = selectedTaskIds.size + ' task đã chọn';
  } else {
    bar.style.display='none';
  }
}

function clearTaskSelection(){
  selectedTaskIds.clear();
  document.querySelectorAll('.task-chk').forEach(c=>c.checked=false);
  updateTaskBulkBar();
}

function confirmDeleteTask(id){
  const found = tasks.find(x=>x.id===id);
  if(!found) return;
  deletedTasks.unshift({...found, _deletedAt: Date.now()});
  tasks = tasks.filter(x=>x.id!==id);
  selectedTaskIds.delete(id);
  saveAppData();
  renderTasksOverview(); renderRecurringTasks();
  toast('🗑 Đã xoá task. <a onclick="undoDeleteTask('+id+')" style="color:#fff;text-decoration:underline;cursor:pointer;font-weight:600">Hoàn tác</a>', '#2c3e50', 6000);
}

function undoDeleteTask(id){
  const idx=deletedTasks.findIndex(t=>t.id===id);
  if(idx<0) return;
  const t={...deletedTasks[idx]};
  delete t._deletedAt;
  deletedTasks.splice(idx,1);
  tasks.unshift(t);
  saveAppData();
  renderTasksOverview(); renderRecurringTasks();
  toast('✓ Đã khôi phục task!');
}

function bulkTaskDelete(){
  if(!selectedTaskIds.size) return;
  const ids = new Set([...selectedTaskIds].map(x=>parseInt(x)));
  const n = ids.size;
  tasks.forEach(t=>{ if(ids.has(parseInt(t.id))) deletedTasks.unshift({...t,_deletedAt:Date.now()}); });
  tasks = tasks.filter(t=>!ids.has(parseInt(t.id)));
  selectedTaskIds.clear();
  saveAppData();
  renderTasksOverview(); renderRecurringTasks();
  toast('🗑 Đã xoá '+n+' task. <a onclick="undoDeleteBulk()" style="color:#fff;text-decoration:underline;cursor:pointer;font-weight:600">Hoàn tác</a>', '#2c3e50', 5000);
}

function bulkTaskDone(){
  if(!selectedTaskIds.size) return;
  const _doneIds = new Set([...selectedTaskIds].map(x=>parseInt(x)));
  const n = _doneIds.size;
  tasks.forEach(t=>{
    if(!_doneIds.has(parseInt(t.id))) return;
    const cols = getProjectCols(t);
    const doneColId = cols.length >= 2 ? cols[cols.length-2].id : cols[cols.length-1].id;
    (t.cards||[]).forEach(c=>{ c.colId = doneColId; });
  });
  selectedTaskIds.clear();
  saveAppData();
  renderTasksOverview(); renderRecurringTasks();
  toast('✓ Đã Done ' + n + ' task!');
}

// ===== QUICK LINK SEARCH (HEADER) =====
let _qlItems = []; // store for index-based access in qlOpenAdmin

function qlGetItems(){
  const workItems = links.filter(l=>l.type==='work'||!l.type).map(l=>({
    icon:'🔗', label:l.name, sub:l.url, url:l.url,
    account:l.account, password:l.password
  }));
  const webItems = websites.filter(w=> currentMember!=='hai' || w.team!=='Team 02').map(w=>({
    icon: WS_STATUS_ICON[w.status]||'🌐',
    label:w.brand, sub:w.url,
    url: joinAdminUrl(w.url, w.admin),
    account:w.account, password:w.password,
    wsId: w.id
  }));
  return [...workItems, ...webItems];
}

function qlOpenAdmin(idx){
  const item = _qlItems[idx];
  if(!item) return;
  window.open(item.url, '_blank');
  document.getElementById('uniInput').value='';
  qlClose();
}

function qlEditWebsite(wsId){
  const w = websites.find(x=>x.id===wsId);
  if(!w) return;
  qlClose();
  document.getElementById('uniInput').value='';
  // Open websiteInfoModal directly in edit mode
  websiteInfoTarget = w;
  showWebsiteInfo(w, true);
  // Switch immediately to edit form
  setTimeout(goEditWebsite, 50);
}

function qlSearch(){
  const q=(qlGetInput()||'').toLowerCase();
  const all=qlGetItems();
  const res=q?all.filter(i=>i.label.toLowerCase().includes(q)||(i.sub||'').toLowerCase().includes(q)):all.slice(0,8);
  _qlItems = res; // store for qlOpenAdmin
  const drop=document.getElementById('qlDropdown');
  if(!drop) return;
  if(!res.length){drop.innerHTML='<div style="padding:14px;text-align:center;color:var(--text-muted);font-size:12px">Không tìm thấy — nhấn + để thêm</div>';drop.style.display='block';return;}
  drop.innerHTML=res.map((item,idx)=>`
    <div class="search-item" style="display:flex;align-items:center;gap:10px;padding:10px 14px;cursor:pointer;border-bottom:1px solid var(--gray-border);transition:background .1s"
      onclick="window.open('${item.url.replace(/'/g,"\\'")}','_blank');document.getElementById('uniInput').value='';qlClose()">
      <span style="font-size:16px;flex-shrink:0">${item.icon}</span>
      <div style="flex:1;min-width:0">
        <div style="font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#212529">${item.label}</div>
        <div style="font-size:11px;color:var(--blue);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${item.sub||''}</div>
      </div>
      ${item.account?`<div onclick="event.stopPropagation()" style="display:flex;gap:4px">
        <button onclick="event.stopPropagation();copyText('${(item.account||'').replace(/'/g,"\\'")}',this)" style="background:none;border:1px solid var(--gray-border);border-radius:4px;padding:2px 6px;font-size:11px;cursor:pointer" title="Copy tài khoản">👤</button>
        ${item.password?`<button onclick="event.stopPropagation();copyText('${(item.password||'').replace(/'/g,"\\'")}',this)" style="background:none;border:1px solid var(--gray-border);border-radius:4px;padding:2px 6px;font-size:11px;cursor:pointer" title="Copy mật khẩu">🔑</button>`:''}
      </div>`:''}
      ${item.wsId?`<button onclick="event.stopPropagation();wsVidcoCopy(${item.wsId},this)" style="background:none;border:1px solid var(--gray-border);border-radius:4px;padding:2px 6px;font-size:11px;cursor:pointer" title="Copy VIDCO">📋</button>`:''}
      ${item.wsId?`<button onclick="event.stopPropagation();qlEditWebsite(${item.wsId})" style="background:none;border:1px solid var(--gray-border);border-radius:4px;padding:2px 6px;font-size:11px;cursor:pointer;color:#e67e22" title="Sửa website">✏️</button>`:''}
      <button onclick="event.stopPropagation();qlOpenAdmin(${idx})" class="btn btn-sm btn-outline" style="font-size:11px;padding:2px 8px;white-space:nowrap;color:var(--text)" title="${item.account?'Mở trang quản trị':'Mở link'}">Mở</button>
    </div>`).join('');
  drop.style.display='block';
}

let _qlKeepOpen = false;
function qlClose(){
  if(_qlKeepOpen){ _qlKeepOpen=false; return; }
  const d=document.getElementById('qlDropdown'); if(d) d.style.display='none';
}

function qlKeydown(e){
  if(e.key==='Escape'){qlClose();e.target.blur();}
  if(e.key==='Enter'){
    const v=e.target.value.trim();
    if(v.startsWith('http')) window.open(v,'_blank');
  }
}

function qlOpenAdd(){
  qlClose();
  const q=(qlGetInput()||'').trim();
  document.getElementById('ql_name').value='';
  document.getElementById('ql_url').value=q.startsWith('http')?q:'';
  document.getElementById('ql_group').value='';
  document.getElementById('ql_admin').value='';
  document.getElementById('ql_account').value='';
  document.getElementById('ql_password').value='';
  const _qlNote=document.getElementById('ql_note'); if(_qlNote) _qlNote.value='';
  const _qlTeam=document.getElementById('ql_team'); if(_qlTeam) _qlTeam.value='Team 01';
  const _qlOwner=document.getElementById('ql_owner'); if(_qlOwner) _qlOwner.value='Công ty';
  const _qlStatus=document.getElementById('ql_status'); if(_qlStatus) _qlStatus.value='Tốt';
  const _qlDesc=document.getElementById('ql_desc'); if(_qlDesc) _qlDesc.value='';
  const _qlNoteW=document.getElementById('ql_note_work'); if(_qlNoteW) _qlNoteW.value='';
  const _qlAccW=document.getElementById('ql_account_work'); if(_qlAccW) _qlAccW.value='';
  const _qlPwdW=document.getElementById('ql_password_work'); if(_qlPwdW) _qlPwdW.value='';
  document.getElementById('ql_type').value='work';
  qlTypeChange();
  document.getElementById('qlAddModal').style.display='block';
  document.getElementById('qlOverlay').style.display='block';
  setTimeout(()=>document.getElementById('ql_name').focus(),100);
}

function qlCloseAdd(){
  document.getElementById('qlAddModal').style.display='none';
  document.getElementById('qlOverlay').style.display='none';
}

function qlTypeChange(){
  const t=document.getElementById('ql_type').value;
  document.getElementById('ql_extra_work').style.display=t==='work'?'flex':'none';
  document.getElementById('ql_extra_web').style.display=t==='web'?'flex':'none';
  if(t==='work'){
    const sel=document.getElementById('ql_group');
    if(sel){ sel.innerHTML=linkCategories.work.map(g=>`<option value="${g}">${g}</option>`).join(''); }
  }
  if(t==='web'){
    const sel=document.getElementById('ql_group_ws');
    if(sel){ sel.innerHTML='<option value="">-- Không có --</option>'+wsGroups.map(g=>`<option value="${g}">${g}</option>`).join(''); }
  }
}

function qlToggleNewGroup(){
  const inp=document.getElementById('ql_group_new');
  const sel=document.getElementById('ql_group');
  const btn=document.getElementById('ql_group_add_btn');
  if(inp.style.display==='none'){
    inp.style.display='block'; sel.style.display='none'; btn.textContent='✓';
    inp.focus();
  } else {
    const name=inp.value.trim();
    if(name && !linkCategories.work.includes(name)){
      linkCategories.work.push(name);
      saveAppData();
    }
    inp.style.display='none'; sel.style.display='block'; btn.textContent='+';
    // Reload options and select new
    sel.innerHTML=linkCategories.work.map(g=>`<option value="${g}">${g}</option>`).join('');
    if(name) sel.value=name;
    inp.value='';
  }
}

function qlSave(){
  const type=document.getElementById('ql_type').value;
  const name=(document.getElementById('ql_name')?.value||'').trim();
  const url=(document.getElementById('ql_url')?.value||'').trim();
  if(!name||!url){toast('Nhập tên và URL!','#e74c3c');return;}
  if(type==='work'){
    links.unshift({
      id:linkNextId++, name, url,
      desc:(document.getElementById('ql_desc')?.value||'').trim(),
      group:document.getElementById('ql_group')?.value||'Khác',
      type:'work',
      owner:document.getElementById('ql_owner_work')?.value||'admin',
      note:(document.getElementById('ql_note_work')?.value||'').trim(),
      account:(document.getElementById('ql_account_work')?.value||'').trim(),
      password:document.getElementById('ql_password_work')?.value||'',
    });
  } else {
    websites.unshift({
      id:wsNextId++, brand:name, url,
      admin:normalizeAdmin(document.getElementById('ql_admin')?.value),
      account:(document.getElementById('ql_account')?.value||'').trim(),
      password:document.getElementById('ql_password')?.value||'',
      status:document.getElementById('ql_status')?.value||'Tốt',
      note:(document.getElementById('ql_note')?.value||'').trim(),
      team:document.getElementById('ql_team')?.value||'Team 01',
      owner:document.getElementById('ql_owner')?.value||'Công ty',
      group:document.getElementById('ql_group_ws')?.value||'',
    });
  }
  saveAppData();
  updateWsIcons();
  qlCloseAdd();
  toast('✓ Đã thêm: '+name);
}
// ===== TASK INDEX =====
let _iamTaskId = null; // current task being actioned
let _iamAction = 'done';
let _aimTeam = 'Team 01';
let _aimPerson = 'Hải';

// Generate task ID: MM + team_num + stt  e.g. "020101-99"
function genIndexTaskId(dateStr, team, stt, mmOverride){
  const d = dateStr || todayVN();
  const mm = mmOverride || d.split('-')[1] || String(new Date().getMonth()+1).padStart(2,'0');
  const tNum = (getTeamById(team) || {}).code || '01';
  // If single number → expand to X-X range: "1" → "1-1"
  const normalizedStt = /^\d+$/.test(stt.trim()) ? `${stt.trim()}-${stt.trim()}` : stt;
  // Pad each number to 4 digits: "1-99" → "0001-0099"
  const paddedStt = normalizedStt.replace(/\d+/g, n => String(n).padStart(4,'0'));
  return mm + tNum + paddedStt;
}

// Render colorized ID: MM(đỏ) | TeamNum(xanh dương) | STT(xanh lá)
// Format: MMTT<stt>  e.g. 020101-99 → MM=02, TT=01, STT=01-99
function renderItId(taskId){
  if(!taskId) return `<span class="it-id">—</span>`;
  // Extract: first 2 = MM, next 2 = team, rest = stt
  const mm   = taskId.slice(0,2);
  const team = taskId.slice(2,4);
  const stt  = taskId.slice(4);
  return `<span class="it-id"><span class="it-id-mm">${mm}</span><span class="it-id-team">${team}</span><span class="it-id-stt">${stt}</span></span>`;
}

// Date +4 days
function indexDueDate(dateStr){
  return addDays(dateStr, 4);
}


// ===== KHO ID =====
let khoIdList = []; // persisted archive of all created index task IDs

function getRecurDoneToday(){
  try{ return JSON.parse(localStorage.getItem('wt_recur_done_today')||'[]'); }catch(e){ return []; }
}
function setRecurDoneToday(list){
  localStorage.setItem('wt_recur_done_today', JSON.stringify(list));
}
function saveRecurDoneToday(list){
  setRecurDoneToday(list);
  // Will be included in next saveAppData call
}

function loadKhoId(){
  try{ khoIdList = JSON.parse(localStorage.getItem('wt_kho_id')||'[]'); }catch(e){ khoIdList=[]; }
}
function saveKhoId(){
  localStorage.setItem('wt_kho_id', JSON.stringify(khoIdList));
  saveAppData(); // push everything including khoId to Firebase
}

function addToKhoId(task){
  if(task.isSubTask) return; // không lưu task con
  if(khoIdList.find(k=>k.taskId===task.taskId)) return; // đã có rồi
  khoIdList.push({
    taskId: task.taskId,
    name: task.name||'',
    team: task.team||'',
    person: task.person||'',
    stt: task.stt||'',
    createdDate: task.createdDate||todayVN(),
    website: task.name||'',
  });
  saveKhoId();
}

function switchItTab(tab){
  const tasksPanel = document.querySelector('#page-index .table-wrap');
  const khoPanel = document.getElementById('itKhoPanel');
  const banner = document.getElementById('itDueBanner');
  const t1 = document.getElementById('itTab-tasks');
  const t2 = document.getElementById('itTab-kho');
  if(tab==='kho'){
    if(tasksPanel) tasksPanel.style.display='none';
    if(khoPanel){ khoPanel.style.display='flex'; khoPanel.style.flexDirection='column'; }
    if(banner) banner.style.display='none';
    if(t1){ t1.style.background='#fff'; t1.style.color='var(--text-muted)'; }
    if(t2){ t2.style.background='var(--red)'; t2.style.color='#fff'; }
    renderKhoId();
  } else {
    if(tasksPanel) tasksPanel.style.display='';
    if(khoPanel) khoPanel.style.display='none';
    if(t1){ t1.style.background='var(--red)'; t1.style.color='#fff'; }
    if(t2){ t2.style.background='#fff'; t2.style.color='var(--text-muted)'; }
    renderIndexTasks();
  }
}

function renderKhoId(){
  loadKhoId();
  const q = (document.getElementById('khoSearch')?.value||'').toLowerCase();
  const ft = document.getElementById('khoFilterTeam')?.value||'';
  const fm = document.getElementById('khoFilterMonth')?.value||'';

  // Populate month filter
  const months = [...new Set(khoIdList.map(k=>k.taskId?.slice(0,2)).filter(Boolean))].sort().reverse();
  const mSel = document.getElementById('khoFilterMonth');
  if(mSel){
    const cur = mSel.value;
    mSel.innerHTML = '<option value="">Tất cả tháng</option>' + months.map(m=>`<option value="${m}" ${m===cur?'selected':''}>Tháng ${parseInt(m)}</option>`).join('');
  }

  let list = [...khoIdList].sort((a,b)=>(b.taskId||'').localeCompare(a.taskId||''));
  if(q) list = list.filter(k=>(k.taskId||'').toLowerCase().includes(q)||(k.name||'').toLowerCase().includes(q)||(k.website||'').toLowerCase().includes(q));
  if(ft) list = list.filter(k=>k.team===ft);
  if(fm) list = list.filter(k=>(k.taskId||'').startsWith(fm));

  const el = document.getElementById('khoList');
  const empty = document.getElementById('khoEmpty');
  const cnt = document.getElementById('khoCount');
  if(cnt) cnt.textContent = list.length + ' ID';

  if(!list.length){ if(el) el.innerHTML=''; if(empty) empty.style.display='block'; return; }
  if(empty) empty.style.display='none';

  el.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:12px">
    <thead><tr style="background:#f8f9fa;border-bottom:2px solid var(--gray-border)">
      <th style="padding:8px 10px;text-align:left;font-weight:600">ID Task</th>
      <th style="padding:8px 10px;text-align:left;font-weight:600">Tên / Website</th>
      <th style="padding:8px 10px;text-align:left;font-weight:600">STT</th>
      <th style="padding:8px 10px;text-align:left;font-weight:600">Team</th>
      <th style="padding:8px 10px;text-align:left;font-weight:600">Người</th>
      <th style="padding:8px 10px;text-align:left;font-weight:600">Ngày tạo</th>
      <th style="padding:8px 10px;text-align:left;font-weight:600">Trạng thái</th>
    </tr></thead>
    <tbody>
      ${list.map((k,i)=>`<tr style="${i%2===0?'background:#fff':'background:#f8f9fa'};border-bottom:1px solid #f0f0f0">
        <td style="padding:7px 10px;font-family:monospace;font-weight:600">${renderItId(k.taskId)}${k.isSubTask?'<span style="font-size:9px;background:#fff3cd;color:#856404;border:1px solid #ffc107;border-radius:4px;padding:1px 4px;margin-left:3px">sub</span>':''}</td>
        <td style="padding:7px 10px;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${k.name||'—'}</td>
        <td style="padding:7px 10px">${k.stt||'—'}</td>
        <td style="padding:7px 10px">${k.team||'—'}</td>
        <td style="padding:7px 10px">${k.person||'—'}</td>
        <td style="padding:7px 10px">${fmtDate(k.createdDate)||'—'}</td>
        <td style="padding:7px 10px">${(()=>{const t=indexTasks.find(x=>x.taskId===k.taskId);return t?`<span style="font-size:11px;color:${t.status==='Done'?'#27ae60':t.status==='Pending'?'#e67e22':'#2980b9'}">${t.status}</span>`:'<span style="font-size:11px;color:var(--text-muted)">Đã xóa</span>'})()}</td>
      </tr>`).join('')}
    </tbody>
  </table>`;
}

function renderIndexTasks(){
  // Render due banner first
  renderIndexDueBanner();

  const tbody = document.getElementById('tbodyIndexTasks');
  const empty = document.getElementById('emptyIndexTasks');
  if(!tbody || !empty) return;

  const q = (document.getElementById('itSearch')||{}).value?.toLowerCase()||'';
  const fTeam = (document.getElementById('itFilterTeam')||{}).value||'';
  const fStatus = (document.getElementById('itFilterStatus')||{}).value||'';

  // Member filter: Hải/Hiếu only see their own tasks; admin sees all + can filter
  const personFilter = document.getElementById('itFilterPerson');
  const fPerson = currentMember==='admin'
    ? (personFilter?.value||'')
    : currentMember==='hai' ? 'Hải' : 'Hiếu';

  // Lock person filter for non-admin
  if(personFilter){
    personFilter.disabled = currentMember!=='admin';
    if(currentMember!=='admin') personFilter.value = fPerson;
  }

  let list = indexTasks.filter(t=>{
    if(fPerson && t.person!==fPerson) return false;
    if(currentMember==='hai' && t.team!=='Team 01') return false;
    if(fTeam && t.team!==fTeam) return false;
    if(fStatus && t.status!==fStatus) return false;
    if(q && !t.taskId.toLowerCase().includes(q) && !(t.stt||'').toLowerCase().includes(q) && !(t.name||'').toLowerCase().includes(q)) return false;
    return true;
  });

  // Sort: oldest createdDate first, newest last (không phân nhóm theo status nữa)
  list = list.slice().sort((a,b)=> (a.createdDate||'').localeCompare(b.createdDate||'') || (a.taskId||'').localeCompare(b.taskId||''));

  if(!list.length){ tbody.innerHTML=''; empty.style.display='block'; updateNavBadges(); return; }
  empty.style.display='none';

  const activeList = list.filter(t=>t.status!=='Done');
  const doneList   = list.filter(t=>t.status==='Done');

  const today = todayVN();

  const renderRow = t => {
    const isDone = t.status==='Done';
    const isPending = t.status==='Pending';
    const subBadge = t.isSubTask ? '<span style="font-size:9px;background:#fff3cd;color:#856404;border:1px solid #ffc107;border-radius:4px;padding:1px 5px;margin-left:4px">sub</span>' : '';
    const isOverdue = !isDone && t.dueDate < today;
    const isDue = !isDone && t.dueDate === today;
    const teamBadge = teamBadgeHtml(t.team);
    let statusCell = '';
    if(isDone) statusCell = '<span class="it-status-done">✅ Done</span>';
    else if(isPending) statusCell = '<span class="it-status-pending">⏳ Pending</span>';
    else if(isOverdue) statusCell = '<span style="color:#e74c3c;font-size:12px;font-weight:600">⚠️ Trễ</span>';
    else if(isDue) statusCell = '<span class="it-status-waiting">⏰ Hôm nay!</span>';
    else statusCell = '<span class="badge badge-gray" style="font-size:11px">Đã gửi index</span>';

    const noteCell = t.pendingReason
      ? `<span style="font-size:11px;color:#e67e22">📝 ${t.pendingReason.slice(0,30)}${t.pendingReason.length>30?'…':''}</span>`
      : '';

    const dueDateLabel = isDone
      ? `<span style="color:#27ae60;font-size:12px">${fmtDate(t.dueDate)||'—'}</span>`
      : (isOverdue || isDue)
        ? `<span style="color:#e74c3c;font-size:12px;font-weight:600">${fmtDate(t.dueDate)||'—'}</span>`
        : `<span style="font-size:12px">${fmtDate(t.dueDate)||'—'}</span>`;

    let actionBtn = '';
    if(!isDone){
      actionBtn = `<button onclick="openIndexActionModal('${t.taskId}')"
        class="btn btn-sm ${isPending?'btn-outline':'btn-primary'}"
        style="${isPending?'color:#e67e22;border-color:#e67e22':'background:#27ae60;border-color:#27ae60'}">
        ${isPending?'↩ Cập nhật':'✓ Hành động'}
      </button>`;
    } else {
      actionBtn = `<button onclick="restoreIndexTask('${t.taskId}')"
        class="btn btn-sm btn-outline" style="font-size:11px;color:#e67e22;border-color:#e67e22" title="Khôi phục về chưa done">↩ Khôi phục</button>`;
    }
    const editBtn = `<button onclick="openEditIndexModal('${t.taskId}')" title="Sửa task"
      style="background:none;border:1px solid var(--gray-border);border-radius:4px;padding:2px 6px;font-size:11px;cursor:pointer;margin-left:4px"
      onmouseover="this.style.borderColor='var(--red)'" onmouseout="this.style.borderColor='var(--gray-border)'">✎</button>`;

    return `<tr class="${isDone?'it-row-done':''}" style="${isDue&&!isDone?'background:#fffde7':isOverdue&&!isDone?'background:#fdf2f2':''}">
      <td style="white-space:nowrap">${renderItId(t.taskId)}${subBadge||''}</td>
      <td style="font-size:13px;font-weight:500">${wstColorizeDomainText(t.name)||'<span style="color:var(--text-muted)">—</span>'}</td>
      <td style="font-size:12px">${fmtDate(t.createdDate)||'—'}</td>
      <td style="font-size:12px;font-weight:600">${t.stt}</td>
      <td>${teamBadge}</td>
      <td><span class="tag-person ${t.person==='Hải'?'tag-hai':t.person==='Hiếu'?'tag-hieu':''}" style="font-size:11px">${t.person||'—'}</span></td>
      <td>${dueDateLabel}${t.pendingNewDue&&isPending?`<div style="font-size:10px;color:var(--text-muted)">DK: ${fmtDate(t.pendingNewDue)}</div>`:''}</td>
      <td>${statusCell}</td>
      <td>${noteCell}</td>
      <td style="white-space:nowrap">${actionBtn}${editBtn}
        <button onclick="deleteIndexTask('${t.taskId}')" title="Xoá"
          style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:14px;opacity:.4;margin-left:4px"
          onmouseover="this.style.opacity=1;this.style.color='#e74c3c'" onmouseout="this.style.opacity=.4;this.style.color='var(--text-muted)'">🗑</button>
      </td>
    </tr>`;
  };

  let html = activeList.map(renderRow).join('');

  // Done section
  if(doneList.length){
    const _itDoneOpen = (localStorage.getItem('it_done_open')||'0')==='1';
    html += `<tr id="itDoneSectionRow">
      <td colspan="10" style="padding:0">
        <div onclick="toggleItDoneSection()" style="display:flex;align-items:center;gap:8px;padding:8px 12px;cursor:pointer;background:#f0faf4;border-top:2px solid #a8deba;border-bottom:1px solid #a8deba;user-select:none"
          onmouseover="this.style.background='#e6f7ee'" onmouseout="this.style.background='#f0faf4'">
          <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:#27ae60">✅ Đã hoàn thành (${doneList.length})</span>
          <span id="itDoneChevron" style="font-size:11px;color:#27ae60;transition:transform .2s;display:inline-block;transform:${_itDoneOpen?'rotate(180deg)':'rotate(0deg)'}">▼</span>
        </div>
      </td>
    </tr>`;
    if(_itDoneOpen){
      html += doneList.map(renderRow).join('');
    }
  }

  tbody.innerHTML = html;
  updateNavBadges();
}

function renderIndexDueBanner(){
  const today = todayVN();
  const banner = document.getElementById('itDueBanner');
  const list = document.getElementById('itDueList');
  const cnt = document.getElementById('itDueCount');
  if(!banner||!list) return;

  // Tasks due today (dueDate===today AND not done), OR overdue AND not done, OR pending with pendingNewDue===today
  const duePerson = currentMember==='hai'?'Hải':currentMember==='hieu'?'Hiếu':'';
  const due = indexTasks.filter(t=>{
    if(duePerson && t.person!==duePerson) return false;
    if(t.status==='Done') return false;
    if(t.status==='Pending') return t.pendingNewDue === today;
    return t.dueDate <= today;
  });

  if(!due.length){ banner.style.display='none'; return; }
  banner.style.display='block';
  cnt.textContent = due.length;

  list.innerHTML = due.map(t=>{
    const isOverdue = t.dueDate < today && t.status!=='Pending';
    const isPending = t.status==='Pending';
    return `<div class="it-due-card ${isOverdue?'overdue':isPending?'waiting':''}">
      ${renderItId(t.taskId)}${t.isSubTask?'<span style="font-size:9px;background:#fff3cd;color:#856404;border:1px solid #ffc107;border-radius:4px;padding:1px 5px;margin-left:3px">sub</span>':''}
      ${t.name?`<span style="font-size:12px;font-weight:500;color:var(--text)">${t.name}</span>`:''}
      ${teamBadgeHtml(t.team)}
      ${t.person?`<span class="tag-person" style="font-size:11px">${getTaskOwnerLabel(t.person)}</span>`:''}
      <span style="font-size:12px;color:var(--text-muted)">STT: ${t.stt}</span>
      ${isPending?`<span style="font-size:11px;color:#e67e22;flex:1">📝 ${t.pendingReason||''}</span>`:'<span style="flex:1"></span>'}
      ${isOverdue?`<span style="font-size:11px;color:#e74c3c;font-weight:600">⚠️ Trễ ${Math.ceil((new Date(today)-new Date(t.dueDate))/(864e5))}n</span>`:''}
      <button onclick="openIndexActionModal('${t.taskId}')"
        class="btn btn-sm btn-primary" style="background:#27ae60;border-color:#27ae60;white-space:nowrap">
        ✓ Hành động
      </button>
    </div>`;
  }).join('');
}

// ---- ADD MODAL ----
function _populateAimMonths(){
  const sel = document.getElementById('aim_month');
  if(!sel) return;
  const now = new Date();
  const options = [];
  for(let i=0; i<6; i++){
    const d = new Date(now.getFullYear(), now.getMonth()-i, 1);
    const mm = String(d.getMonth()+1).padStart(2,'0');
    const label = `Tháng ${d.getMonth()+1}/${d.getFullYear()}${i===0?' (hiện tại)':i===1?' (tháng trước)':''}`;
    options.push(`<option value="${mm}">${label}</option>`);
  }
  sel.innerHTML = options.join('');
}

function openAddIndexModal(){
  _aimTeam = 'Team 01';
  _aimPerson = currentMember==='hai' ? 'Hải' : currentMember==='hieu' ? 'Hiếu' : 'Hải';
  _populateAimMonths();
  document.getElementById('aim_date').value = todayVN();
  document.getElementById('aim_stt').value = '';
  const sf = document.getElementById('aim_stt_from'); if(sf) sf.value='';
  const st = document.getElementById('aim_stt_to'); if(st) st.value='';
  const sub = document.getElementById('aim_is_sub'); if(sub) sub.checked=false;
  const pp = document.getElementById('aim_parents_preview'); if(pp){ pp.style.display='none'; pp.innerHTML=''; }
  document.getElementById('aim_name').value = '';

  // Team buttons
  const teamRow = document.getElementById('aim_team_row');
  if(currentMember==='hai'){
    _aimTeam='Team 01';
    if(teamRow) teamRow.style.display='none';
  } else {
    if(teamRow) teamRow.style.display='block';
    aimSetTeam('Team 01');
  }

  // Person row
  const personRow = document.getElementById('aim_person_row');
  if(currentMember==='hai'){
    _aimPerson='Hải';
    if(personRow) personRow.style.display='none';
  } else if(currentMember==='hieu'){
    _aimPerson='Hiếu';
    if(personRow) personRow.style.display='none';
  } else {
    // admin: show picker, default Hải
    if(personRow) personRow.style.display='block';
    aimSetPerson('Hải');
  }

  updateAimPreview();
  document.getElementById('addIndexModal').classList.add('open');
  setTimeout(()=>document.getElementById('aim_name').focus(),100);
}

function closeAddIndexModal(){
  document.getElementById('addIndexModal').classList.remove('open');
  const sub=document.getElementById('aim_is_sub'); if(sub) sub.checked=false;
  const pp=document.getElementById('aim_parents_preview'); if(pp){pp.style.display='none';pp.innerHTML='';}
}

function aimSetTeam(team, silent){
  _aimTeam = team;
  const box = document.getElementById('aim_team_btns');
  if (box) box.innerHTML = teamButtonsHtml(team, 'aimSetTeam');
  if (!silent) updateAimPreview();
}

function aimSetPerson(person){
  _aimPerson = person;
  const bh = document.getElementById('aim_person_btn_hai');
  const bhi = document.getElementById('aim_person_btn_hieu');
  if(bh){
    bh.className='btn '+(person==='Hải'?'btn-primary':'btn-outline');
    bh.style.cssText='flex:1'+(person==='Hải'?';background:var(--red);border-color:var(--red)':'');
  }
  if(bhi){
    bhi.className='btn '+(person==='Hiếu'?'btn-primary':'btn-outline');
    bhi.style.cssText='flex:1'+(person==='Hiếu'?';background:var(--blue);border-color:var(--blue)':'');
  }
}

function _buildAimStt(){
  const from = (document.getElementById('aim_stt_from')?.value||'').trim();
  const to = (document.getElementById('aim_stt_to')?.value||'').trim();
  if(!from) return '';
  return to && to !== from ? `${from}-${to}` : from;
}

function updateAimPreview(){
  const dateVal = document.getElementById('aim_date')?.value || todayVN();
  const sttVal = _buildAimStt();
  if(document.getElementById('aim_stt')) document.getElementById('aim_stt').value = sttVal;
  const mmVal = document.getElementById('aim_month')?.value || '';
  const prev = document.getElementById('aim_preview_id');
  const prevDue = document.getElementById('aim_preview_due');
  if(!sttVal){ if(prev) prev.textContent='—'; if(prevDue) prevDue.textContent='—'; return; }
  const id = genIndexTaskId(dateVal, _aimTeam, sttVal, mmVal||undefined);
  const due = indexDueDate(dateVal);
  const dp = due.split('-');
  if(prev) prev.innerHTML = renderItId(id);
  if(prevDue) prevDue.textContent = `${parseInt(dp[2])}/${parseInt(dp[1])}/${dp[0]}`;
}

// Attach live preview update
document.addEventListener('DOMContentLoaded', ()=>{
  const d=document.getElementById('aim_date'); if(d) d.addEventListener('input', updateAimPreview);
  const sf=document.getElementById('aim_stt_from'); if(sf) sf.addEventListener('input', updateAimPreview);
  const st=document.getElementById('aim_stt_to'); if(st) st.addEventListener('input', updateAimPreview);
});

function saveAddIndexTask(){
  const dateVal = document.getElementById('aim_date').value || todayVN();
  const mmVal = document.getElementById('aim_month')?.value || '';
  const sttVal = _buildAimStt();
  if(!sttVal){ toast('Vui lòng nhập STT!','#e74c3c'); return; }
  const taskId = genIndexTaskId(dateVal, _aimTeam, sttVal, mmVal||undefined);
  const isSubTask = document.getElementById('aim_is_sub')?.checked;

  if(indexTasks.find(t=>t.taskId===taskId)){
    const msg = `⚠️ Thêm task thất bại!\n\nID "${taskId}" đã tồn tại trong hệ thống.\n\nVui lòng kiểm tra lại STT hoặc ngày ép index.`;
    alert(msg);
    return;
  }

  // Parse STT range thành [start, end]
  function parseSttRange(s){
    const norm = /^\d+$/.test(s.trim()) ? `${s.trim()}-${s.trim()}` : s;
    const parts = norm.split('-').map(Number);
    return [parts[0], parts[1]||parts[0]];
  }

  const mm = taskId.slice(0,2);
  const [newStart, newEnd] = parseSttRange(sttVal);

  // Tìm task cha nếu là task con
  let parentIds = [];
  if(isSubTask){
    parentIds = indexTasks.filter(t=>{
      if(t.team !== _aimTeam) return false;
      if(t.taskId.slice(0,2) !== mm) return false;
      const [es,ee] = parseSttRange(t.stt);
      return newStart<=ee && newEnd>=es;
    }).map(t=>t.taskId);
  } else {
    // Check xung đột range STT (chỉ khi không phải task con)
    const sttConflict = indexTasks.find(t=>{
      if(t.team !== _aimTeam) return false;
      if(t.taskId.slice(0,2) !== mm) return false;
      const [exStart, exEnd] = parseSttRange(t.stt);
      return newStart <= exEnd && newEnd >= exStart;
    });
    if(sttConflict){
      const [exS, exE] = parseSttRange(sttConflict.stt);
      const msg = `⚠️ Thêm task thất bại!\n\nSTT "${sttVal}" bị xung đột với task đã tồn tại:\n• ID: ${sttConflict.taskId}\n• STT: ${sttConflict.stt} (${exS}–${exE})\n• Tên: ${sttConflict.name||'(không tên)'}\n\nSố thứ tự bị trùng — vui lòng dùng dải STT khác.\n\nNếu đây là task con, hãy tick vào "🔗 Task con".`;
      alert(msg);
      return;
    }
  }
  const nameVal = (document.getElementById('aim_name').value||'').trim();
  if(!nameVal){ toast('Vui lòng nhập tên task!','#e74c3c'); return; }
  const due = indexDueDate(dateVal);
  const newItTask = {
    taskId, stt:sttVal,
    name: nameVal,
    person: _aimPerson,
    team: _aimTeam,
    createdDate: dateVal,
    dueDate: due,
    status: 'Đã gửi index',
    pendingReason: '',
    pendingNewDue: '',
    _id: itNextId++,
    isSubTask: isSubTask||false,
    parentIds: parentIds.length ? parentIds : [],
  };
  indexTasks.push(newItTask);
  try{ addToKhoId(newItTask); }catch(e){ console.warn('khoId err:',e); }
  saveAppData();
  closeAddIndexModal();
  renderIndexTasks();
  updateNavBadges();
  toast('✓ Đã tạo task index: '+taskId);
}

// ---- ACTION MODAL ----
function openIndexActionModal(taskId){
  _iamTaskId = taskId;
  _iamAction = 'done';
  document.getElementById('iamTaskId').innerHTML = renderItId(taskId);
  const _t = indexTasks.find(x=>x.taskId===taskId);
  const nameEl = document.getElementById('iamTaskName');
  if(nameEl) nameEl.textContent = _t?.name || '';
  document.getElementById('iamPendingFields').style.display='none';
  document.getElementById('iamReason').value='';
  document.getElementById('iamNewDue').value='';
  // Reset buttons
  const bd=document.getElementById('iamBtnDone'); const bp=document.getElementById('iamBtnPending');
  if(bd){ bd.className='btn btn-primary'; bd.style.cssText='flex:1;background:#27ae60;border-color:#27ae60'; }
  if(bp){ bp.className='btn btn-outline'; bp.style.cssText='flex:1;color:#e67e22;border-color:#e67e22'; }
  document.getElementById('indexActionModal').classList.add('open');
}

function closeIndexActionModal(){
  document.getElementById('indexActionModal').classList.remove('open');
}

function iamSetAction(action){
  _iamAction = action;
  const pf = document.getElementById('iamPendingFields');
  const bd=document.getElementById('iamBtnDone'); const bp=document.getElementById('iamBtnPending');
  if(action==='done'){
    if(pf) pf.style.display='none';
    if(bd){ bd.className='btn btn-primary'; bd.style.cssText='flex:1;background:#27ae60;border-color:#27ae60'; }
    if(bp){ bp.className='btn btn-outline'; bp.style.cssText='flex:1;color:#e67e22;border-color:#e67e22'; }
  } else {
    if(pf) pf.style.display='flex';
    if(bd){ bd.className='btn btn-outline'; bd.style.cssText='flex:1;color:#27ae60;border-color:#27ae60'; }
    if(bp){ bp.className='btn btn-primary'; bp.style.cssText='flex:1;background:#e67e22;border-color:#e67e22'; }
    // Default new due = today + 1
    const nd=document.getElementById('iamNewDue'); if(nd&&!nd.value) nd.value=addDays(todayVN(),1);
  }
}


// Sync sheet rows status when index task status changes
function syncSheetStatusFromIndex(taskId, newStatus){
  // taskId format: MM+Team+STT e.g. "030396-445"
  // Match sheet rows where r.indexId === taskId
  const statusMap = {
    'Done': 'Done',
    'Đã gửi index': 'Chưa gửi',
    'Pending': 'Chưa gửi'
  };
  const sheetStatus = statusMap[newStatus];
  if(!sheetStatus) return;
  let changed = false;
  ['hai','hieu'].forEach(sheet => {
    data[sheet].forEach(r => {
      if(r.indexId && r.indexId === taskId){
        r.status = newStatus === 'Done' ? 'Done' : sheetStatus;
        changed = true;
      }
    });
  });
  return changed;
}
function submitIndexAction(){
  const t = indexTasks.find(x=>x.taskId===_iamTaskId);
  if(!t) return;
  if(_iamAction==='done'){
    t.status='Done';
    t.pendingReason='';
    t.pendingNewDue='';
    syncSheetStatusFromIndex(t.taskId, 'Done');
    if(!khoIdList.find(k=>k.taskId===t.taskId)) addToKhoId(t);
  } else {
    const reason=(document.getElementById('iamReason').value||'').trim();
    const newDue=(document.getElementById('iamNewDue').value||'').trim();
    if(!reason){ toast('Vui lòng nhập lý do pending!','#e74c3c'); return; }
    if(!newDue){ toast('Vui lòng chọn ngày dự kiến hoàn thành!','#e74c3c'); return; }
    t.status='Pending';
    t.pendingReason=reason;
    t.pendingNewDue=newDue;
    // Update dueDate to pendingNewDue for reminder
    t.dueDate=newDue;
  }
  saveAppData();
  closeIndexActionModal();
  renderIndexTasks();
  toast(_iamAction==='done'?'✅ Đã đánh dấu Done!':'⏳ Đã đặt Pending — nhắc vào '+fmtDate(t.pendingNewDue));
}

function toggleItDoneSection(){
  const cur = (localStorage.getItem('it_done_open')||'0')==='1';
  localStorage.setItem('it_done_open', cur?'0':'1');
  renderIndexTasks();
}

function restoreIndexTask(taskId){
  const t = indexTasks.find(x=>x.taskId===taskId);
  if(!t) return;
  t.status = 'Đã gửi index';
  t.pendingReason = '';
  t.pendingNewDue = '';
  // Restore original dueDate from createdDate
  t.dueDate = indexDueDate(t.createdDate);
  syncSheetStatusFromIndex(t.taskId, 'Đã gửi index');
  saveAppData();
  renderIndexTasks();
  toast('↩ Đã khôi phục: '+taskId);
}

let _eimTeam = 'Team 01';
let _eimPerson = 'Hải';

function openEditIndexModal(taskId){
  const t = indexTasks.find(x=>x.taskId===taskId);
  if(!t) return;
  _eimTeam = t.team||'Team 01';
  _eimPerson = t.person||'Hải';
  document.getElementById('eim_taskId').value = taskId;
  document.getElementById('eim_name').value = t.name||'';
  document.getElementById('eim_date').value = t.createdDate||todayVN();
  document.getElementById('eim_stt').value = t.stt||'';
  // Team
  const teamRow = document.getElementById('eim_team_row');
  if(currentMember==='hai'){ if(teamRow) teamRow.style.display='none'; }
  else { if(teamRow) teamRow.style.display='block'; eimSetTeam(_eimTeam); }
  // Person
  const personRow = document.getElementById('eim_person_row');
  if(currentMember!=='admin'){ if(personRow) personRow.style.display='none'; }
  else { if(personRow) personRow.style.display='block'; eimSetPerson(_eimPerson); }
  document.getElementById('editIndexModal').classList.add('open');
  setTimeout(()=>document.getElementById('eim_name').focus(),100);
}

function closeEditIndexModal(){
  document.getElementById('editIndexModal').classList.remove('open');
}

function eimSetTeam(team){
  _eimTeam = team;
  const box = document.getElementById('eim_team_btns');
  if (box) box.innerHTML = teamButtonsHtml(team, 'eimSetTeam');
}

function eimSetPerson(person){
  _eimPerson = person;
  const bh=document.getElementById('eim_person_btn_hai');
  const bhi=document.getElementById('eim_person_btn_hieu');
  if(bh){ bh.className='btn '+(person==='Hải'?'btn-primary':'btn-outline'); bh.style.flex='1'; }
  if(bhi){ bhi.className='btn '+(person==='Hiếu'?'btn-primary':'btn-outline'); bhi.style.flex='1'; }
}

function saveEditIndexTask(){
  const taskId = document.getElementById('eim_taskId').value;
  const t = indexTasks.find(x=>x.taskId===taskId);
  if(!t) return;
  const nameVal = (document.getElementById('eim_name').value||'').trim();
  if(!nameVal){ toast('Vui lòng nhập tên task!','#e74c3c'); return; }
  const sttVal = (document.getElementById('eim_stt').value||'').trim();
  if(!sttVal){ toast('Vui lòng nhập STT!','#e74c3c'); return; }
  const dateVal = document.getElementById('eim_date').value || t.createdDate;
  t.name = nameVal;
  t.stt = sttVal;
  t.createdDate = dateVal;
  t.team = currentMember==='hai' ? 'Team 01' : _eimTeam;
  t.person = currentMember==='admin' ? _eimPerson : t.person;
  // Rebuild taskId + dueDate only if not done/pending (to avoid disrupting active tasks)
  if(t.status==='Đã gửi index'){
    const newId = genIndexTaskId(dateVal, t.team, sttVal);
    if(newId !== taskId){
      if(indexTasks.find(x=>x.taskId===newId && x.taskId!==taskId)){
        toast('Task ID "'+newId+'" đã tồn tại!','#e74c3c'); return;
      }
      t.taskId = newId;
      t.dueDate = indexDueDate(dateVal);
    }
  }
  saveAppData();
  closeEditIndexModal();
  renderIndexTasks();
  toast('✓ Đã cập nhật task!');
}

function removeFromKhoId(taskId){
  khoIdList = khoIdList.filter(k=>k.taskId!==taskId);
  saveKhoId();
}

function deleteIndexTask(taskId){
  if(!confirm('Xoá task index "'+taskId+'"?')) return;
  indexTasks = indexTasks.filter(t=>t.taskId!==taskId);
  removeFromKhoId(taskId); // xóa khỏi kho
  saveAppData();
  renderIndexTasks();
  toast('Đã xoá.');
}

// ===== TASK PENDING (task cha) =====
function openTaskPendingModal(taskId){
  const t = tasks.find(x=>x.id===taskId);
  if(!t) return;
  document.getElementById('tpm_taskId').value = taskId;
  document.getElementById('tpmTaskName').textContent = t.name;
  document.getElementById('tpm_reason').value = t.pendingReason||'';
  document.getElementById('tpm_note').value = t.pendingNote||'';
  const isAlready = !!t.pendingReason;
  document.getElementById('tpmTitle').textContent = isAlready ? '⏸ Sửa / xoá pending' : '⏸ Pending task';
  document.getElementById('tpmClearBtn').style.display = isAlready ? 'inline-flex' : 'none';
  document.getElementById('taskPendingModal').classList.add('open');
  setTimeout(()=>document.getElementById('tpm_reason').focus(),100);
}

function closeTaskPendingModal(){
  document.getElementById('taskPendingModal').classList.remove('open');
}

function saveTaskPending(){
  const rawId = document.getElementById("tpm_taskId").value;
  const reason = (document.getElementById("tpm_reason").value||"").trim();
  if(!reason){ toast("Vui lòng nhập lý do pending!","#e74c3c"); return; }
  const note = (document.getElementById("tpm_note").value||"").trim();
  if(rawId.startsWith("gv_")){
    const gvId = parseInt(rawId.replace("gv_",""));
    const g = giaoViecList.find(x=>x.id===gvId);
    if(!g) return;
    g.pendingReason=reason; g.pendingNote=note; g.pendingDate=todayVN(); g.pendingStatus="Chờ xử lý";
    saveAppData(); closeTaskPendingModal(); renderGiaoViec();
    toast("⏸ Đã pending: "+g.taskName);
  } else {
    const t = tasks.find(x=>x.id===parseInt(rawId));
    if(!t) return;
    t.pendingReason=reason; t.pendingNote=note; t.pendingDate=todayVN(); t.pendingStatus="Chờ xử lý";
    saveAppData(); closeTaskPendingModal(); renderTasksOverview(); renderRecurringTasks();
    toast("⏸ Đã pending task: "+t.name);
  }
}

function resolveTaskPending(taskId){
  const t = tasks.find(x=>x.id===taskId);
  if(!t) return;
  delete t.pendingReason; delete t.pendingNote; delete t.pendingDate; delete t.pendingStatus;
  saveAppData(); renderTasksOverview(); renderRecurringTasks();
  toast("✓ Đã bỏ pending task: "+t.name);
}

function resolveTaskPendingFromModal(){
  const rawId = document.getElementById("tpm_taskId").value;
  if(rawId.startsWith("gv_")){
    resolveGvPending(parseInt(rawId.replace("gv_","")), null);
    closeTaskPendingModal();
  } else {
    resolveTaskPending(parseInt(rawId));
    closeTaskPendingModal();
  }
}

function updateTaskPendingStatus(taskId, status){
  const t = tasks.find(x=>x.id===taskId);
  if(t){ t.pendingStatus=status; saveAppData(); }
}

// ===== GIAO VIỆC =====
let _gvTaskRef = null; // task being assigned

function switchTasksTab(tab){
  try{ sessionStorage.setItem('wt_activeSubPage', tab); } catch(e){}
  const panMyTasks = document.getElementById('panel-mytasks');
  const panRecur = document.getElementById('panel-recurring');
  if(panMyTasks) panMyTasks.style.display = tab==='mytasks' ? 'block' : 'none';
  if(panRecur) panRecur.style.display = tab==='recurring' ? 'block' : 'none';
  
  const tabMyTasks = document.getElementById('tab-mytasks');
  const tabRecur = document.getElementById('tab-recurring');
  if(tabMyTasks) tabMyTasks.classList.toggle('active', tab==='mytasks');
  if(tabRecur) tabRecur.classList.toggle('active', tab==='recurring');
  
  if (tab === 'mytasks') {
    const sub = document.getElementById('taskSubBoard');
    if(sub && sub.style.display==='block') {
      // Đang trong mode chi tiết, giữ nguyên
    } else {
      const ov = document.getElementById('tasksOverview');
      if(ov) ov.style.display='block';
      renderTasksOverview(); renderRecurringTasks();
    }
  } else if (tab === 'recurring') {
    renderRecurringTasks();
  }
}



// Gọi sau mỗi thay đổi card GV: tự cập nhật status và thông báo khi done

// GV: open kanban board for a giao viec item
let _gvBoardId = null;



// GV add/edit card modal (reuse the same modal as tasks)
let _gvEditCardId = null;
let _gvEditCardTaskId = null;
let _gvEditCardColId = null;





// ===== GV CARD BULK SELECT =====
let _gvSelectedCardIds = new Set();
let _currentGvBoardId = null;












// GV: pending task cha (trong giao viec)

// GV: pending summary









function confirmNghiemThu(id){
  const g = giaoViecList.find(x=>x.id===id);
  if(!g) return;
  g.status='Đã nghiệm thu';
  g.acceptedAt=todayVN();
  saveAppData();
  renderGiaoViec();
  toast('✅ Đã nghiệm thu: '+g.taskName);
}









// Assignee search dropdown


// Close dropdown on outside click
document.addEventListener('click',e=>{ if(!e.target.closest('#giaoViecModal')) { const d=document.getElementById('gvAssigneeDropdown'); if(d) d.style.display='none'; } });

// Manage assignees
function openManageAssignees(){
  renderAssigneeList();
  document.getElementById('manageAssigneesModal').classList.add('open');
  setTimeout(()=>document.getElementById('newAssigneeName').focus(),100);
}
function closeManageAssignees(){
  document.getElementById('manageAssigneesModal').classList.remove('open');
}

function renderAssigneeList(){
  const el = document.getElementById('assigneeList');
  if(!el) return;
  if(!assignees.length){ el.innerHTML='<div style="text-align:center;color:var(--text-muted);padding:16px">Chưa có người nhận nào</div>'; return; }
  el.innerHTML = assignees.map((a,i)=>`
    <div style="display:flex;align-items:center;gap:8px;background:#f8f9fa;border:1px solid var(--gray-border);border-radius:6px;padding:8px 10px">
      <input type="text" value="${a}" onchange="renameAssignee(${i},this.value)"
        style="flex:1;border:none;background:transparent;font-size:13px;outline:none">
      <button onclick="removeAssignee(${i})" style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:14px"
        onmouseover="this.style.color='#e74c3c'" onmouseout="this.style.color='var(--text-muted)'">✕</button>
    </div>`).join('');
}

function addAssignee(){
  const inp = document.getElementById('newAssigneeName');
  const name = (inp?.value||'').trim();
  if(!name){ toast('Nhập tên!','#e74c3c'); return; }
  if(assignees.includes(name)){ toast('Tên đã tồn tại!','#e67e22'); return; }
  assignees.push(name);
  if(inp) inp.value='';
  saveAppData();
  renderAssigneeList();
}

function renameAssignee(i, newName){
  newName = newName.trim();
  if(!newName){ renderAssigneeList(); return; }
  const old = assignees[i];
  assignees[i] = newName;
  
  saveAppData();
  renderAssigneeList();
}

function removeAssignee(i){
  const name = assignees[i];
  if(!confirm(`Xoá "${name}" khỏi danh sách?`)) return;
  assignees.splice(i,1);
  saveAppData();
  renderAssigneeList();
}

// ===== INDEX ID ASSIGNMENT =====
let _assignSheet = null;
let _assignIds = []; // row ids being assigned (single or bulk)

function _getIndexIdOptions(){
  // Return active (non-done) index tasks sorted newest first
  return indexTasks.filter(t=>t.status!=='Done').slice().reverse();
}

function _populateAssignSelect(){
  const sel = document.getElementById('assignIdSelect');
  if(!sel) return;
  const opts = _getIndexIdOptions();
  sel.innerHTML = '<option value="">-- Chọn từ danh sách --</option>'
    + opts.map(t=>`<option value="${t.taskId}">${t.taskId}${t.name?' — '+t.name:''}</option>`).join('');
}

function onAssignIdSelectChange(){
  const sel = document.getElementById('assignIdSelect');
  const manual = document.getElementById('assignIdManual');
  if(sel&&manual&&sel.value) manual.value = sel.value;
}

function openAssignIndexId(sheet, rowId){
  _assignSheet = sheet;
  _assignIds = [rowId];
  const r = data[sheet].find(x=>x.id===rowId);
  const ctx = document.getElementById('assignIdContext');
  if(ctx) ctx.textContent = `Bài: ${r?.keyword||'(không tên)'} — ${fmtDate(r?.ngay)||''}`;
  _populateAssignSelect();
  const manual = document.getElementById('assignIdManual');
  if(manual) manual.value = r?.indexId||'';
  const sel = document.getElementById('assignIdSelect');
  if(sel) sel.value = r?.indexId||'';
  document.getElementById('assignIndexIdModal').classList.add('open');
  setTimeout(()=>document.getElementById('assignIdManual').focus(),100);
}

function openBulkIndexId(sheet){
  const ids = [...selected[sheet]];
  if(!ids.length){ toast('Chưa chọn dòng nào!','#e74c3c'); return; }
  _assignSheet = sheet;
  _assignIds = ids;
  const ctx = document.getElementById('assignIdContext');
  if(ctx) ctx.textContent = `Gán cho ${ids.length} dòng đã chọn trong Sheet ${sheet==='hai'?'Hải':'Hiếu'}`;
  _populateAssignSelect();
  const manual = document.getElementById('assignIdManual');
  if(manual) manual.value = '';
  const sel = document.getElementById('assignIdSelect');
  if(sel) sel.value = '';
  document.getElementById('assignIndexIdModal').classList.add('open');
  setTimeout(()=>document.getElementById('assignIdManual').focus(),100);
}

function applyAssignIndexId(){
  const val = (document.getElementById('assignIdManual')?.value||'').trim()
           || (document.getElementById('assignIdSelect')?.value||'').trim();
  if(!val){ toast('Nhập hoặc chọn ID Index!','#e74c3c'); return; }
  _assignIds.forEach(id=>{
    const r = data[_assignSheet].find(x=>x.id===id);
    if(r) r.indexId = val;
  });
  saveAppData();
  closeAssignIndexIdModal();
  renderDashboard();
  toast(`✓ Đã gán ID "${val}" cho ${_assignIds.length} dòng`);
}

function clearAssignIndexId(){
  _assignIds.forEach(id=>{
    const r = data[_assignSheet].find(x=>x.id===id);
    if(r) r.indexId = '';
  });
  saveAppData();
  closeAssignIndexIdModal();
  renderDashboard();
  toast('Đã xoá ID Index khỏi các dòng đã chọn');
}

function closeAssignIndexIdModal(){
  document.getElementById('assignIndexIdModal').classList.remove('open');
  _assignSheet = null; _assignIds = [];
}

function clearIndexIdFilter(sheet){
  const el = document.getElementById('indexIdFilter'+sheet.charAt(0).toUpperCase()+sheet.slice(1));
  if(el){ el.value=''; }
  renderDashboard();
}

// ===== PROMPTS =====
let _promptTab = 'viet';

function switchPromptTab(tab){
  try{ sessionStorage.setItem('wt_activeSubPage', tab); } catch(e){}
  _promptTab = tab;
  ['viet','anh','note'].forEach(t=>{
    const btn=document.getElementById('ptab-'+t);
    if(btn) btn.classList.toggle('active',t===tab);
  });
  renderPrompts();
}

function renderPrompts(){
  const list = document.getElementById('promptList');
  const empty = document.getElementById('promptEmpty');
  if(!list) return;

  const q = (document.getElementById('promptSearch')?.value||'').toLowerCase();
  // _promptCatFilter stored on window
  const fCat = window._promptCatFilter||'';

  // Render category tags
  const cats = [...new Set(prompts.filter(p=>p.type===_promptTab).map(p=>p.cat||'Khác').filter(Boolean))].sort();
  const tagWrap = document.getElementById('promptCatTags');
  if(tagWrap){
    tagWrap.innerHTML = [
      `<span class="prompt-cat-tag ${!fCat?'active':''}" onclick="setPromptCat('')">Tất cả</span>`,
      ...cats.map(c=>`<span class="prompt-cat-tag ${fCat===c?'active':''}" onclick="setPromptCat('${c.replace(/'/g,"\\'")}')">${c}</span>`)
    ].join('');
  }

  let items = prompts.filter(p=>{
    if(p.type !== _promptTab) return false;
    if(fCat && (p.cat||'Khác') !== fCat) return false;
    if(q && !p.name.toLowerCase().includes(q) && !p.content.toLowerCase().includes(q) && !(p.cat||'').toLowerCase().includes(q)) return false;
    return true;
  });

  if(!items.length){ list.innerHTML=''; empty.style.display='block'; return; }
  empty.style.display='none';

  list.innerHTML = items.map(p=>`
    <div class="prompt-card type-${p.type}" id="pcard-${p.id}">
      <div style="display:flex;align-items:flex-start;gap:10px">
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:3px">
            <span style="font-size:13px;font-weight:700;color:var(--text)">${p.name}</span>
            ${p.cat?`<span style="font-size:10px;padding:2px 8px;border-radius:20px;background:#f0f0f0;color:#555;font-weight:500">${p.cat}</span>`:''}
          </div>
          ${p.note?`<div style="font-size:11px;color:var(--text-muted);margin-bottom:2px">💡 ${p.note}</div>`:''}
        </div>
        <div style="display:flex;gap:4px;flex-shrink:0">
          <button onclick="copyPrompt(${p.id},this)" title="Copy prompt"
            style="background:#f0f7fd;border:1px solid #b8d4ea;border-radius:6px;padding:5px 10px;cursor:pointer;font-size:12px;font-weight:600;color:#2980b9;white-space:nowrap;transition:all .15s"
            onmouseover="this.style.background='#2980b9';this.style.color='#fff'" onmouseout="this.style.background='#f0f7fd';this.style.color='#2980b9'">📋 Copy</button>
          <button onclick="openEditPromptModal(${p.id})" title="Sửa"
            style="background:none;border:1px solid var(--gray-border);border-radius:6px;padding:5px 8px;cursor:pointer;font-size:12px"
            onmouseover="this.style.borderColor='var(--red)'" onmouseout="this.style.borderColor='var(--gray-border)'">✎</button>
          <button onclick="togglePromptExpand(${p.id})" title="Xem đầy đủ / thu gọn"
            style="background:none;border:1px solid var(--gray-border);border-radius:6px;padding:5px 8px;cursor:pointer;font-size:11px"
            id="pexpand-${p.id}">▼</button>
        </div>
      </div>
      <div class="prompt-content" id="pcontent-${p.id}">${escHtml(p.content)}</div>
    </div>`).join('');
}

function setPromptCat(cat){
  window._promptCatFilter = cat;
  renderPrompts();
}

function pmCatSearch(){
  const q = (document.getElementById('pm_cat')?.value||'').toLowerCase();
  const type = document.getElementById('pm_type')?.value||'viet';
  const cats = [...new Set(prompts.filter(p=>p.type===type).map(p=>p.cat||'').filter(Boolean))].sort();
  const filtered = q ? cats.filter(c=>c.toLowerCase().includes(q)) : cats;
  const drop = document.getElementById('pmCatDrop');
  if(!drop) return;
  if(!filtered.length && !q){ drop.style.display='none'; return; }
  const addNew = q && !cats.map(c=>c.toLowerCase()).includes(q);
  drop.innerHTML = [
    ...filtered.map(c=>`<div onclick="pmSelectCat('${c.replace(/'/g,"\\'")}')"
      style="padding:7px 12px;cursor:pointer;font-size:13px;border-bottom:1px solid var(--gray-border)"
      onmouseover="this.style.background='#fdf2f2'" onmouseout="this.style.background=''">
      ${c}
    </div>`),
    addNew ? `<div onclick="pmSelectCat('${q.replace(/'/g,"\\'")}')"
      style="padding:7px 12px;cursor:pointer;font-size:13px;color:var(--red);font-weight:600"
      onmouseover="this.style.background='#fdf2f2'" onmouseout="this.style.background=''">
      + Thêm mới: "${q}"
    </div>` : ''
  ].join('');
  drop.style.display = (filtered.length || addNew) ? 'block' : 'none';
  pmRenderCatTags(type);
}

function pmSelectCat(cat){
  const inp = document.getElementById('pm_cat');
  if(inp) inp.value = cat;
  pmCatClose();
  pmRenderCatTags(document.getElementById('pm_type')?.value||'viet');
}

function pmCatClose(){
  const d = document.getElementById('pmCatDrop');
  if(d) d.style.display='none';
}

function pmRenderCatTags(type){
  const existing = document.getElementById('pmCatExisting');
  if(!existing) return;
  const cur = document.getElementById('pm_cat')?.value||'';
  const cats = [...new Set(prompts.filter(p=>p.type===type).map(p=>p.cat||'').filter(Boolean))].sort();
  if(!cats.length){ existing.innerHTML=''; return; }
  existing.innerHTML = cats.map(c=>`<span onclick="pmSelectCat('${c.replace(/'/g,"\\'")}')"
    style="display:inline-flex;align-items:center;padding:3px 10px;border-radius:20px;font-size:11px;cursor:pointer;border:1px solid ${cur===c?'var(--red)':'var(--gray-border)'};background:${cur===c?'#fdf2f2':'#fff'};color:${cur===c?'var(--red)':'var(--text-muted)'};transition:all .15s"
    onmouseover="this.style.borderColor='var(--red)';this.style.color='var(--red)'"
    onmouseout="this.style.borderColor='${cur===c?'var(--red)':'var(--gray-border)'}';this.style.color='${cur===c?'var(--red)':'var(--text-muted)'}'">
    ${c}
  </span>`).join('');
}

function escHtml(s){ return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

function togglePromptExpand(id){
  const el = document.getElementById('pcontent-'+id);
  const btn = document.getElementById('pexpand-'+id);
  if(!el) return;
  el.classList.toggle('expanded');
  if(btn) btn.textContent = el.classList.contains('expanded') ? '▲' : '▼';
}

function copyPrompt(id, btn){
  const p = prompts.find(x=>x.id===id);
  if(!p) return;
  copyText(p.content, btn);
}

function openAddPromptModal(){
  document.getElementById('pm_id').value='';
  document.getElementById('pm_name').value='';
  document.getElementById('pm_content').value='';
  document.getElementById('pm_note').value='';
  document.getElementById('pm_cat').value='';
  document.getElementById('pm_type').value=_promptTab==='note'?'note':_promptTab;
  document.getElementById('pm_delete_btn').style.display='none';
  document.getElementById('promptModalTitle').textContent='+ Thêm prompt';
  document.getElementById('promptModal').classList.add('open');
  pmRenderCatTags(_promptTab);
  setTimeout(()=>document.getElementById('pm_name').focus(),100);
}

function openEditPromptModal(id){
  const p = prompts.find(x=>x.id===id);
  if(!p) return;
  document.getElementById('pm_id').value=id;
  document.getElementById('pm_name').value=p.name;
  document.getElementById('pm_content').value=p.content;
  document.getElementById('pm_note').value=p.note||'';
  document.getElementById('pm_cat').value=p.cat||'';
  document.getElementById('pm_type').value=p.type;
  document.getElementById('pm_delete_btn').style.display='inline-flex';
  document.getElementById('promptModalTitle').textContent='✎ Sửa prompt';
  document.getElementById('promptModal').classList.add('open');
  pmRenderCatTags(p.type||'viet');
  setTimeout(()=>document.getElementById('pm_name').focus(),100);
}

function closePromptModal(){
  document.getElementById('promptModal').classList.remove('open');
}

function savePrompt(){
  const name=(document.getElementById('pm_name').value||'').trim();
  const content=(document.getElementById('pm_content').value||'').trim();
  if(!name){ toast('Vui lòng nhập tên prompt!','#e74c3c'); return; }
  if(!content){ toast('Vui lòng nhập nội dung prompt!','#e74c3c'); return; }
  const editId = document.getElementById('pm_id').value;
  const obj={
    name, content,
    type:document.getElementById('pm_type').value||'viet',
    cat:(document.getElementById('pm_cat').value||'').trim()||'Khác',
    note:(document.getElementById('pm_note').value||'').trim(),
  };
  if(editId){
    const p=prompts.find(x=>x.id===parseInt(editId));
    if(p) Object.assign(p,obj);
  } else {
    prompts.push({id:promptNextId++,...obj});
  }
  saveAppData();
  closePromptModal();
  renderPrompts();
  toast('✓ Đã lưu prompt: '+name);
}

function deletePrompt(){
  const editId=parseInt(document.getElementById('pm_id').value);
  if(!editId||!confirm('Xoá prompt này?')) return;
  prompts=prompts.filter(p=>p.id!==editId);
  saveAppData();
  closePromptModal();
  renderPrompts();
  toast('Đã xoá.');
}

// ===== CARD BULK SELECT =====
let _selectedCardIds = new Set();
let _lastSelectedColId = null;

function wsCardExpandItems(url){
  if(!url) return '';
  const q=url.toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
  const ws=websites.find(w=>{
    const wu=(w.url||'').toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
    return wu===q||wu.includes(q)||q.includes(wu);
  });
  const adminUrl = ws?.admin ? joinAdminUrl(ws.url, ws.admin) : null;
  const safeUrl = url.replace(/'/g,"\\'");
  let html = `<button onclick="copyText('${safeUrl}',this)" class="kb-ws-exp-btn" style="color:#2980b9;border-color:#b8d4ea;background:#f0f7fd">🔗 URL</button>`;
  if(adminUrl) html += `<a href="${adminUrl}" target="_blank" class="kb-ws-exp-btn">Admin</a>`;
  if(ws?.account) html += `<button onclick="copyText('${(ws.account||'').replace(/'/g,"\\'")}',this)" class="kb-ws-exp-btn" style="color:#27ae60;border-color:#a8deba;background:#f0faf4">👤 TK</button>`;
  if(ws?.password) html += `<button onclick="copyText('${(ws.password||'').replace(/'/g,"\\'")}',this)" class="kb-ws-exp-btn" style="color:var(--red);border-color:#f5c6c6;background:#fdf2f2">🔑 MK</button>`;
  if(ws) html += `<button onclick="wsVidcoCopy(${ws.id},this)" class="kb-ws-exp-btn" style="color:#555">📋 VIDCO</button>`;
  return html;
}

function wsCardMenuItems(url){ return wsCardExpandItems(url); }
function wsCardActions(url){ return wsCardExpandItems(url); }

function toggleWsExpand(cardId, btn){
  const exp = document.getElementById('wsexp-'+cardId);
  if(!exp) return;
  const isOpen = exp.classList.contains('open');
  exp.classList.toggle('open', !isOpen);
  if(btn) btn.textContent = isOpen ? '▼' : '▲';
}

function toggleWsMenu(cardId, btn){ toggleWsExpand(cardId, btn); }

function onCardCheck(event){
  event.stopPropagation();
  const chk = event.target;
  const cardId = chk.dataset.cardid;
  const row = chk.closest(`div[style*="display:flex"]`);
  const card = row ? row.querySelector(".kb-card") : null;
  if(chk.checked){
    _selectedCardIds.add(cardId); if(card) card.classList.add("card-selected");
    const task = getCurrentProject();
    const c = task?.cards?.find(x=>x.id===cardId);
    if(c){ _lastSelectedColId=c.colId; updateSelColBtn(); }
  } else {
    _selectedCardIds.delete(cardId); if(card) card.classList.remove("card-selected");
  }
  updateCardBulkBar();
}

function updateSelColBtn(){
  const btn = document.getElementById("btnSelCol");
  if(!btn||!_lastSelectedColId) return;
  const task = getCurrentProject();
  const cols = task ? getProjectCols(task) : [];
  const col = cols.find(c=>c.id===_lastSelectedColId);
  btn.textContent = col ? `u2611 Cu1ea3 "${col.label}"` : "u2611 Cu1ea3 cu1ed9t";
}

function updateCardBulkBar(){
  const bar = document.getElementById('cardBulkBar');
  const cnt = document.getElementById('cardBulkCount');
  if(!bar) return;
  if(_selectedCardIds.size>0){
    bar.style.display='flex';
    cnt.textContent = _selectedCardIds.size + ' thẻ đã chọn';
  } else {
    bar.style.display='none';
  }
}

function toggleSelectAllMenu(){
  const menu = document.getElementById('selectAllMenu');
  if(!menu) return;
  const isOpen = menu.style.display!=='none';
  if(isOpen){ menu.style.display='none'; return; }
  // Populate column items
  const task = getCurrentProject();
  const colItems = document.getElementById('selectColItems');
  if(task && colItems){
    const cols = getProjectCols(task);
    colItems.innerHTML = cols.map(col=>{
      const cnt = (task.cards||[]).filter(c=>c.colId===col.id||(col.id==='col_new'&&c.colId==='todo')).length;
      return `<div onclick="selectColCards('${col.id}')"
        style="padding:9px 14px;font-size:13px;cursor:pointer;border-bottom:1px solid var(--gray-border);display:flex;align-items:center;justify-content:space-between"
        onmouseover="this.style.background='#fdf2f2'" onmouseout="this.style.background=''">
        <span style="color:${col.color}">${col.label}</span>
        <span style="font-size:11px;color:var(--text-muted)">${cnt}</span>
      </div>`;
    }).join('');
  }
  menu.style.display='block';
  // Close on outside click — but not when clicking inside the menu itself
  setTimeout(()=>{
    function outsideClick(e){
      if(!document.getElementById('selectAllMenu')?.contains(e.target)){
        closeSelectAllMenu();
        document.removeEventListener('click', outsideClick);
      }
    }
    document.addEventListener('click', outsideClick);
  }, 10);
}

function closeSelectAllMenu(){
  const menu = document.getElementById('selectAllMenu');
  if(menu) menu.style.display='none';
}

function selectColCards(colId){
  const task = getCurrentProject();
  if(!task) return;
  const colCards = (task.cards||[]).filter(c=>c.colId===colId||(colId==='col_new'&&c.colId==='todo'));
  const colCardIds = new Set(colCards.map(c=>c.id));
  document.querySelectorAll('.card-chk').forEach(chk=>{
    if(!colCardIds.has(chk.dataset.cardid)) return;
    chk.checked=true;
    _selectedCardIds.add(chk.dataset.cardid);
    const row = chk.closest('div[style*="display:flex"]');
    const card = row ? row.querySelector('.kb-card') : null;
    if(card) card.classList.add('card-selected');
  });
  updateCardBulkBar();
  toast(`☑ Đã chọn ${colCards.length} thẻ trong cột`,'#2c3e50',2000);
}

function selectAllCards(){
  const task = getCurrentProject();
  if(!task) return;
  if(!task.cards) task.cards = [];
  task.cards.forEach(c=>_selectedCardIds.add(c.id));
  document.querySelectorAll('.card-chk').forEach(chk=>{
    chk.checked=true;
    const row = chk.closest('div[style*="display:flex"]');
    const card = row ? row.querySelector('.kb-card') : null;
    if(card) card.classList.add('card-selected');
  });
  updateCardBulkBar();
}

function clearCardSelection(){
  _selectedCardIds.clear();
  document.querySelectorAll('.card-chk').forEach(c=>c.checked=false);
  updateCardBulkBar();
}


function toggleBulkMoveToMenu(){
  const menu = document.getElementById('bulkMoveToMenu');
  if(!menu) return;
  if(menu.style.display !== 'none'){ menu.style.display='none'; return; }
  // Populate with current task's columns
  const task = getCurrentProject();
  if(!task){ menu.style.display='none'; return; }
  const cols = getProjectCols(task);
  menu.innerHTML = cols.map(col=>`
    <div onclick="bulkMoveToCol('${col.id}')"
      style="padding:9px 14px;font-size:13px;cursor:pointer;border-bottom:1px solid var(--gray-border);display:flex;align-items:center;gap:8px;color:#2c3e50"
      onmouseover="this.style.background='#f0f7fd'" onmouseout="this.style.background=''">
      <span style="width:8px;height:8px;border-radius:50%;background:${col.color};flex-shrink:0"></span>
      ${col.label}
    </div>`).join('');
  menu.style.display='block';
  setTimeout(()=>{
    function outside(e){
      if(!document.getElementById('bulkMoveToMenu')?.contains(e.target)){
        document.getElementById('bulkMoveToMenu').style.display='none';
        document.removeEventListener('click',outside);
      }
    }
    document.addEventListener('click',outside);
  },10);
}

function bulkMoveToCol(colId){
  document.getElementById('bulkMoveToMenu').style.display='none';
  const task = getCurrentProject();
  if(!task||!_selectedCardIds.size) return;
  const isPending = colId==='pending'||colId==='col_pending';
  if(isPending){
    // Pending requires reason — open modal for first selected card
    const firstCard = (task.cards||[]).find(c=>_selectedCardIds.has(c.id));
    if(firstCard){
      pendingDragCard = {cardId:firstCard.id, colId, taskId:task.id, bulkIds:[..._selectedCardIds], bulkColId:colId};
      document.getElementById('pendingReason').value = firstCard.pendingReason||'';
      document.getElementById('pendingModal').classList.add('open');
    }
    return;
  }
  (task.cards||[]).forEach(card=>{
    if(!_selectedCardIds.has(card.id)) return;
    card.colId = colId;
    delete card.pendingReason;
  });
  saveAppData();
  clearCardSelection();
  renderSubBoard(task);
  renderTasksOverview(); renderRecurringTasks();
  const cols = getProjectCols(task);
  const col = cols.find(c=>c.id===colId);
  toast(`⇒ Đã chuyển ${_selectedCardIds.size||'các'} thẻ → ${col?.label||colId}`);
}

function closeAllBulkDropdowns(){
  document.querySelectorAll('[id^="bulk-drop-"]').forEach(el=>el.style.display='none');
}
function toggleBulkDropdown(key){
  const el = document.getElementById('bulk-drop-'+key);
  if(!el) return;
  const isOpen = el.style.display!=='none';
  closeAllBulkDropdowns();
  if(!isOpen){
    el.style.display='block';
    setTimeout(()=>{
      function outside(e){
        if(!el.contains(e.target) && !e.target.closest('[onclick*="toggleBulkDropdown"]')){
          el.style.display='none';
          document.removeEventListener('click', outside);
        }
      }
      document.addEventListener('click', outside);
    }, 10);
  }
}

function bulkCardMove(dir){
  const task = getCurrentProject();
  if(!task||!_selectedCardIds.size) return;
  const cols = getProjectCols(task);
  task.cards.forEach(card=>{
    if(!_selectedCardIds.has(card.id)) return;
    const curIdx = cols.findIndex(c=>c.id===card.colId||(c.id==='col_new'&&card.colId==='todo'));
    const next = cols[curIdx+1];
    if(next && next.id!=='pending' && next.id!=='col_pending') card.colId=next.id;
  });
  saveAppData();
  clearCardSelection();
  renderSubBoard(task);
  renderTasksOverview(); renderRecurringTasks();
  toast(`→ Đã chuyển ${_selectedCardIds.size||'các'} thẻ`);
}

function bulkCardCopyUrls(btn){
  const task = getCurrentProject();
  if(!task||!_selectedCardIds.size) return;
  const urls = task.cards.filter(c=>_selectedCardIds.has(c.id)).map(c=>c.name).join('\n');
  copyText(urls, btn);
}

function bulkCardCopyVidco(btn){
  const task = getCurrentProject();
  if(!task||!_selectedCardIds.size) return;
  const selected = task.cards.filter(c=>_selectedCardIds.has(c.id));
  const found = [], notFound = [];
  const lines = selected.map(c=>{
    const q=c.name.toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
    const ws=websites.find(w=>{
      const wu=(w.url||'').toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
      return wu===q||wu.includes(q)||q.includes(wu);
    });
    if(ws){
      found.push(c.name);
      const domain=(ws.url||'').replace(/https?:\/\//,'').replace(/\/$/,'');
      const owner=(ws.owner&&ws.owner!=='Công ty'&&ws.owner!=='Chung')?ws.owner:'';
      return domain+' | '+(ws.admin||'')+' | '+(ws.account||'')+' | '+(ws.password||'')+' | '+(ws.group||'')+' | '+owner;
    } else {
      notFound.push(c.name);
      return null;
    }
  }).filter(Boolean);
  if(!lines.length){ toast('Không có URL nào nhận diện được trong kho website.','#e67e22'); return; }
  const text = lines.join('\n');
  const doSuccess = () => {
    let msg = `✓ Đã copy VIDCO ${found.length} web`;
    if(notFound.length) msg += ` · Bỏ qua ${notFound.length} chưa có trong kho`;
    toast(msg, '#27ae60', 4000);
    if(btn){ const orig=btn.innerHTML; btn.innerHTML='✓'; setTimeout(()=>btn.innerHTML=orig,1500); }
  };
  if(navigator.clipboard && window.isSecureContext){
    navigator.clipboard.writeText(text).then(doSuccess).catch(()=>fallbackCopy(text,btn,doSuccess));
  } else {
    fallbackCopy(text, btn, doSuccess);
  }
}

function bulkCardDelete(){
  const task = getCurrentProject();
  if(!task||!_selectedCardIds.size) return;
  const n = _selectedCardIds.size;
  task.cards = task.cards.filter(c=>!_selectedCardIds.has(c.id));
  saveAppData();
  clearCardSelection();
  renderSubBoard(task);
  renderTasksOverview(); renderRecurringTasks();
  toast('🗑 Đã xoá '+n+' thẻ');
}

// ===== URL TASK MODE =====
function wsInlineIcon(url){
  if(!url) return '';
  try{
    const q=url.toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
    const ws=websites.find(w=>{
      const wu=(w.url||'').toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
      return wu===q||wu.includes(q)||q.includes(wu);
    });
    const icon=ws?(WS_STATUS_ICON[ws.status]||'✅'):'🔍';
    const tip=ws?(ws.brand+' — '+ws.status):'Chưa có trong kho';
    return `<span title="${tip}" style="margin-right:4px;cursor:default">${icon}</span>`;
  }catch(e){return '';}
}

function isValidUrl(s){
  s=(s||'').trim();
  return /^(https?:\/\/)?[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(s);
}

function extractUrlFromLine(line){
  line=(line||'').trim();
  // First check if the whole line is a URL
  if(isValidUrl(line)) return line;
  // Otherwise try to extract first URL-like token from the line
  const tokens=line.split(/\s+/);
  for(const t of tokens){
    if(isValidUrl(t)) return t;
  }
  // Try regex match for URL embedded in text
  const m=line.match(/(https?:\/\/[\w\-./:%?=&#@]+|[\w.-]+\.[a-z]{2,}(?:\/\S*)?)/i);
  return m ? m[1] : null;
}

function qi_onDangChange(){
  const dang=document.getElementById('qi_dang')?.value||'text';
  const hint=document.getElementById('qi_url_hint');
  const stepsRow=document.querySelector('#qi_step1 .form-group:has(#qi_steps)')?.closest('.form-group');
  const btnParse=document.getElementById('qi_btn_parse');
  const btnParseUrl=document.getElementById('qi_btn_parse_url');
  if(hint) hint.style.display=dang==='url'?'block':'none';
  if(btnParse) btnParse.style.display=dang==='url'?'none':'inline-flex';
  if(btnParseUrl) btnParseUrl.style.display=dang==='url'?'inline-flex':'none';
  // Always show steps row
  const stepsRow2=document.getElementById('qi_steps_row');
  if(stepsRow2) stepsRow2.style.display='block';
}

function qi_parseUrl(){
  const raw=(document.getElementById('qi_input')?.value||'');
  const lines=raw.split('\n').map(l=>l.trim()).filter(Boolean);
  const urls=lines.map(extractUrlFromLine).filter(Boolean);
  if(!urls.length){
    const err=document.getElementById('qi_error');
    if(err){err.textContent='Không tìm thấy URL hợp lệ trong nội dung dán vào.';err.style.display='block';}
    return;
  }
  const err=document.getElementById('qi_error'); if(err) err.style.display='none';

  // Build task name from qi_taskname or default
  let taskName=(document.getElementById('qi_taskname')?.value||'').trim()||`Task URL (${urls.length} link)`;
  if(!taskName.trim()){ toast('Vui lòng nhập tên task!','#e74c3c'); return; }
  const person=document.getElementById('qi_person')?.value||'';
  const from=document.getElementById('qi_from')?.value||todayVN();
  const deadline=document.getElementById('qi_deadline')?.value||'';
  const priority=document.getElementById('qi_priority')?.value||'Bình thường';
  const team=document.getElementById('qi_team')?.value||'Team 01';

  const manualSteps=(document.getElementById('qi_steps')?.value||'').trim();
  const cols = manualSteps ? parseSteps(manualSteps) : null;
  const firstColId = cols ? cols[0].id : 'todo';
  const startId = cardNextId;
  cardNextId += urls.length;
  qi_parsedTasks=[{
    name:taskName, person, type:'SEO', dang:'url',
    from, deadline, desc:'', priority, team,
    cols,
    cards: urls.map((u,i)=>({id:'qcu'+(startId+i), colId:firstColId, name:u, desc:''}))
  }];

  // Show preview
  document.getElementById('qi_step1').style.display='none';
  document.getElementById('qi_step2').style.display='block';
  document.getElementById('qi_btn_parse_url').style.display='none';
  document.getElementById('qi_btn_back').style.display='inline-flex';
  document.getElementById('qi_btn_add').style.display='inline-flex';
  document.getElementById('qi_count').textContent=1;

  const t=qi_parsedTasks[0];
  // Render URL preview with ws recognition
  const STATUSES={
    '✅':'Tốt','⚠️':'Lỗi web','🔒':'Chờ cấp lại mật khẩu','🤖':'CMB','🔍':'Chưa có trong kho'
  };
  const grouped={};
  t.cards.forEach(card=>{
    const url=card.name;
    const q=url.toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
    const ws=websites.find(w=>{
      const wu=(w.url||'').toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
      return wu===q||wu.includes(q)||q.includes(wu);
    });
    const icon=ws?(WS_STATUS_ICON[ws.status]||'✅'):'🔍';
    const label=ws?(ws.brand+' — '+ws.status):'Chưa có trong kho';
    const grp=icon+' '+label.split(' — ')[1];
    if(!grouped[grp]) grouped[grp]=[];
    grouped[grp].push({card,ws,icon,label});
  });

  // Summary badges
  const inKho=t.cards.filter(card=>{
    const q=card.name.toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
    return websites.some(w=>{const wu=(w.url||'').toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');return wu===q||wu.includes(q)||q.includes(wu);});
  }).length;

  document.getElementById('qi_preview').innerHTML=`
    <div style="background:#f8f9fa;border-radius:8px;padding:12px 14px;margin-bottom:10px">
      <div style="font-size:13px;font-weight:600;margin-bottom:8px">${t.name}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <span style="font-size:12px;background:#f0faf4;border:1px solid #a8deba;border-radius:20px;padding:2px 10px;color:#27ae60">✅ Trong kho: ${inKho}</span>
        <span style="font-size:12px;background:#fdf2f2;border:1px solid #f5c6c6;border-radius:20px;padding:2px 10px;color:var(--red)">🔍 Chưa có: ${t.cards.length-inKho}</span>
        <span style="font-size:12px;background:#f0f7fd;border:1px solid #b8d4ea;border-radius:20px;padding:2px 10px;color:#2980b9">Tổng: ${t.cards.length} URL</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:5px;max-height:300px;overflow-y:auto">
        ${t.cards.map((card,i)=>{
          const url=card.name;
          const q=url.toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
          const ws=websites.find(w=>{const wu=(w.url||'').toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');return wu===q||wu.includes(q)||q.includes(wu);});
          const icon=ws?(WS_STATUS_ICON[ws.status]||'✅'):'🔍';
          const tip=ws?(ws.brand+' — '+ws.status):'Chưa có trong kho';
          const tipColor=icon==='✅'?'#27ae60':icon==='🔍'?'#888':'#e74c3c';
          return `<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;background:#fff;border-radius:6px;border:1px solid var(--gray-border)">
            <span style="font-size:14px" title="${tip}">${icon}</span>
            <span style="flex:1;font-size:12px;color:#333">${url}</span>
            <span style="font-size:11px;color:${tipColor}">${tip}</span>
            <button onclick="qi_parsedTasks[0].cards.splice(${i},1);qi_parseUrl_repreview()" style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:14px;padding:0 2px">✕</button>
          </div>`;
        }).join('')}
      </div>
    </div>`;
}

function qi_parseUrl_repreview(){
  // Rebuild after deletion
  const t=qi_parsedTasks[0]; if(!t) return;
  const cards=document.getElementById('qi_preview').querySelectorAll('[style*="padding:6px"]');
  // Just re-run qi_parseUrl logic on remaining cards
  const inKho=t.cards.filter(card=>{
    const q=card.name.toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');
    return websites.some(w=>{const wu=(w.url||'').toLowerCase().replace(/^https?:\/\//,'').replace(/\/$/,'');return wu===q||wu.includes(q)||q.includes(wu);});
  }).length;
  const container=document.getElementById('qi_preview');
  if(container){
    const summaryBadges=container.querySelector('[style*="display:flex;gap:8px"]');
    if(summaryBadges){
      summaryBadges.innerHTML=`
        <span style="font-size:12px;background:#f0faf4;border:1px solid #a8deba;border-radius:20px;padding:2px 10px;color:#27ae60">✅ Trong kho: ${inKho}</span>
        <span style="font-size:12px;background:#fdf2f2;border:1px solid #f5c6c6;border-radius:20px;padding:2px 10px;color:var(--red)">🔍 Chưa có: ${t.cards.length-inKho}</span>
        <span style="font-size:12px;background:#f0f7fd;border:1px solid #b8d4ea;border-radius:20px;padding:2px 10px;color:#2980b9">Tổng: ${t.cards.length} URL</span>`;
    }
  }
}

// ===== PROMPT QUICK ACCESS (HEADER) =====
let _pqTab = 'viet';

function pqSetTab(tab){
  _pqTab = tab;
  const bv=document.getElementById('pqTabViet'), ba=document.getElementById('pqTabAnh'), bn=document.getElementById('pqTabNote');
  if(bv){ bv.style.borderBottomColor=tab==='viet'?'var(--red)':'transparent'; bv.style.color=tab==='viet'?'var(--red)':'var(--text-muted)'; bv.style.fontWeight=tab==='viet'?'600':'500'; }
  if(ba){ ba.style.borderBottomColor=tab==='anh'?'var(--red)':'transparent'; ba.style.color=tab==='anh'?'var(--red)':'var(--text-muted)'; ba.style.fontWeight=tab==='anh'?'600':'500'; }
  if(bn){ bn.style.borderBottomColor=tab==='note'?'var(--red)':'transparent'; bn.style.color=tab==='note'?'var(--red)':'var(--text-muted)'; bn.style.fontWeight=tab==='note'?'600':'500'; }
  pqSearch();
}

function pqSearch(){
  const drop = document.getElementById('pqDropdown');
  if(!drop) return;
  drop.style.display='flex';
  const pqOverlay = document.getElementById('pqOverlay');
  if(pqOverlay) pqOverlay.style.display='block';
  const q = (pqGetInput()||'').toLowerCase();
  const items = prompts.filter(p=>{
    if(p.type!==_pqTab) return false;
    if(q && !p.name.toLowerCase().includes(q) && !p.content.toLowerCase().includes(q) && !(p.cat||'').toLowerCase().includes(q)) return false;
    return true;
  }).slice(0,12);
  const results = document.getElementById('pqResults');
  if(!results) return;
  if(!items.length){
    results.innerHTML='<div style="padding:20px;text-align:center;color:var(--text-muted);font-size:12px">Không tìm thấy prompt nào<br><span style="font-size:11px">Nhấn + để thêm mới</span></div>';
    return;
  }
  results.innerHTML = items.map(p=>`
    <div style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--gray-border);transition:background .1s"
      onmouseover="this.style.background='#fdf2f2'" onmouseout="this.style.background=''">
      <div style="flex:1;min-width:0;cursor:pointer" onclick="pqCopy(${p.id},this)">
        <div style="font-size:13px;font-weight:700;color:#212529;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.name}</div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:1px">${p.cat||''}${p.note?` · ${p.note.slice(0,40)}`:''}</div>
        <div style="font-size:11px;color:#888;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:300px;font-family:monospace">${(p.content||'').slice(0,60)}…</div>
      </div>
      <div style="display:flex;gap:4px;flex-shrink:0">
        <button onclick="event.stopPropagation();pqCopy(${p.id},this)"
          style="background:#f0f7fd;border:1px solid #b8d4ea;border-radius:6px;padding:4px 8px;cursor:pointer;font-size:11px;font-weight:600;color:#2980b9;white-space:nowrap">📋 Copy</button>
        <button onclick="event.stopPropagation();pqEdit(${p.id})"
          style="background:none;border:1px solid var(--gray-border);border-radius:6px;padding:4px 7px;cursor:pointer;font-size:11px">✎</button>
      </div>
    </div>`).join('');
}

function pqCopy(id, btn){
  const p = prompts.find(x=>x.id===id);
  if(!p) return;
  copyText(p.content, btn);
}

function pqEdit(id){
  pqClose();
  showPage('prompts');
  setTimeout(()=>{ _promptTab=prompts.find(x=>x.id===id)?.type||'viet'; renderPrompts(); openEditPromptModal(id); }, 100);
}

function pqClose(){
  const drop=document.getElementById('pqDropdown');
  const ov=document.getElementById('pqOverlay');
  if(drop) drop.style.display='none';
  if(ov) ov.style.display='none';
}

function pqOpenAdd(){
  pqClose();
  showPage('prompts');
  setTimeout(()=>{ _promptTab=_pqTab; renderPrompts(); openAddPromptModal(); }, 100);
}


// ===== AUTO CLEAN TRASH DAILY =====

function autoCleanTrash(){
  const DAY_MS = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const before = deletedTasks.length;
  deletedTasks = deletedTasks.filter(t => {
    if(!t._deletedAt) return true; // no timestamp → keep (legacy data)
    return (now - t._deletedAt) < DAY_MS;
  });
  if(deletedTasks.length < before){
    saveAppData();
    updateTrashBadge();
    console.log(`🗑 Auto-cleaned ${before - deletedTasks.length} task(s) from trash`);
  }
}

// ===== DAILY AUTO BACKUP =====
function autoBackupDaily(){
  try{
    const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
    const lastBackup = localStorage.getItem('wt_backup_date');
    if(lastBackup === today) return; // already backed up today

    const snapshot = {
      date: today,
      ts: Date.now(),
      hai: data.hai,
      hieu: data.hieu,
      tasks: tasks,
      
      indexTasks: indexTasks,
      websites: websites,
      links: links,
      prompts: prompts,
    };

    // Shift backups: keep 7 days
    for(let i=6; i>=1; i--){
      const prev = localStorage.getItem('wt_backup_'+(i-1));
      if(prev) localStorage.setItem('wt_backup_'+i, prev);
    }
    localStorage.setItem('wt_backup_0', JSON.stringify(snapshot));
    localStorage.setItem('wt_backup_date', today);
    console.log('✅ Auto backup saved for', today);
  } catch(e){ console.warn('Backup failed:', e); }
}

function restoreFromBackup(dateKey){
  if(!confirm('Khôi phục backup ngày '+dateKey+'?\nDữ liệu hiện tại sẽ bị ghi đè.')) return;
  const bPath = currentMember === 'admin' ? 'backups' : 'backups_staff';
  window._fbDb.ref(bPath+'/'+dateKey).once('value', snap=>{
    const s = snap.val();
    if(!s){ toast('Không tìm thấy backup '+dateKey,'#e74c3c'); return; }
    if(Array.isArray(s.hai))  data.hai  = s.hai;
    if(Array.isArray(s.hieu)) data.hieu = s.hieu;
    if(Array.isArray(s.tasks)) tasks = s.tasks;
    
    if(Array.isArray(s.indexTasks))   indexTasks   = s.indexTasks;
    if(Array.isArray(s.websites))     websites     = s.websites;
    if(Array.isArray(s.links))        links        = s.links;
    if(Array.isArray(s.prompts))      prompts      = s.prompts;
    saveAppData();
    renderDashboard(); renderTasksOverview(); renderRecurringTasks();
    const el=document.getElementById('backupOverlay'); if(el) el.remove();
    toast('✅ Đã khôi phục backup '+dateKey, '#27ae60', 5000);
  });
}

function openBackupModal(){
  if(!window._fbDb){ toast('Firebase chưa kết nối','#e74c3c'); return; }
  const overlay = document.createElement('div');
  overlay.id = 'backupOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:9999;display:flex;align-items:center;justify-content:center';
  overlay.innerHTML = `<div class="modal" style="border-radius:12px;padding:24px;box-shadow:0 8px 32px rgba(0,0,0,.2);min-width:400px;max-width:500px">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px">
      <div style="font-weight:700;font-size:15px">🗃️ Backup tự động (7 ngày gần nhất)</div>
      <button onclick="document.getElementById('backupOverlay').remove()" style="background:none;border:none;cursor:pointer;font-size:20px;color:var(--text-muted)">&times;</button>
    </div>
    <div id="backupList" style="display:flex;flex-direction:column;gap:8px"><div style="text-align:center;padding:20px;color:var(--text-muted)">⏳ Đang tải từ Firebase...</div></div>
    <div style="font-size:11px;color:var(--text-muted);margin-top:12px">✅ Backup lưu trên Firebase — dùng được mọi thiết bị</div>
  </div>`;
  document.body.appendChild(overlay);
  const bPath = currentMember === 'admin' ? 'backups' : 'backups_staff';
  window._fbDb.ref(bPath).once('value', snap=>{
    const val = snap.val()||{};
    const dates = Object.keys(val).sort().reverse();
    const el = document.getElementById('backupList');
    if(!el) return;
    if(!dates.length){ el.innerHTML='<div style="text-align:center;padding:20px;color:var(--text-muted)">Chưa có backup nào</div>'; return; }
    el.innerHTML = dates.map(d=>{
      const s = val[d];
      return `<div style="display:flex;align-items:center;gap:12px;padding:10px 14px;border:1px solid var(--gray-border);border-radius:8px;background:#fff">
        <div style="flex:1">
          <div style="font-weight:600;font-size:13px">📅 ${d}</div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:2px">Hải: ${(s.hai||[]).length} bài · Hiếu: ${(s.hieu||[]).length} bài · Task: ${(s.tasks||[]).length}</div>
        </div>
        <button onclick="restoreFromBackup('${d}')" class="btn btn-sm btn-outline" style="color:var(--red);border-color:var(--red)">↩ Khôi phục</button>
      </div>`;
    }).join('');
  });
}


// Migrate existing indexTasks to khoId (one-time)
function forceMigrateKho(){
  localStorage.removeItem('wt_kho_migrated');
  khoIdList = [];
  migrateIndexTasksToKho();
  renderKhoId();
  toast('✓ Đã đồng bộ '+khoIdList.length+' ID vào kho', '#27ae60', 3000);
}

function migrateIndexTasksToKho(){
  if(localStorage.getItem('wt_kho_migrated')==='2') return; // already done v2
  let added = 0;
  indexTasks.forEach(t=>{
    if(!khoIdList.find(k=>k.taskId===t.taskId)){
      khoIdList.push({
        taskId: t.taskId,
        name: t.name||'',
        team: t.team||'',
        person: t.person||'',
        stt: t.stt||'',
        createdDate: t.createdDate||'',
        website: t.name||'',
      });
      added++;
    }
  });
  if(added>0){
    saveKhoId();
    console.log('Migrated '+added+' index tasks to Kho ID');
  }
  localStorage.setItem('wt_kho_migrated','2');
}

// ===== INIT — load after all variables declared =====
loadAppData();
applyAllAvatars();
renderDashboard();
loadKhoId();
window._appLoaded = true;
initDragSelectGlobal();
window._appData = data;
window._tasks = tasks;
window._links = links;
window._linkCategories = linkCategories;
window._websites = websites;
setTimeout(syncLoaiBaiDropdowns, 150);

// Restore last active page & sub-board
function restoreSubTab(savedSubPage) {
  if (!savedSubPage) return;
  const activePage = localStorage.getItem('wt_activePage');
  if (activePage === 'tasks') {
    if (savedSubPage === 'mytasks' ) {
      switchTasksTab(savedSubPage);
    }
  } else if (activePage === 'links') {
    if (savedSubPage === 'links' || savedSubPage === 'websites') {
      switchLinksTab(savedSubPage);
    }
  } else if (activePage === 'prompts') {
    if (savedSubPage === 'viet' || savedSubPage === 'anh' || savedSubPage === 'note') {
      switchPromptTab(savedSubPage);
    }
  }
}

function restorePosition(){
  const pWork = document.getElementById('panel-workspace-job');
  const pDash = document.getElementById('page-dashboard');
  if (!pWork || !pDash) {
    setTimeout(restorePosition, 50);
    return;
  }
  if (!isAdminLoggedIn()) return;

  let savedPage = localStorage.getItem('wt_activePage');
  let savedSubPage = sessionStorage.getItem('wt_activeSubPage');
  if (location.hash === '#domainhunt') {
    savedPage = 'domainhunt';
    savedSubPage = null;
    history.replaceState(null, '', location.pathname + location.search);
  }

  if (!savedSubPage) {
    // KỊCH BẢN TẮT MÁY / TẮT TAB VÀO LẠI (Phiên mới):
    // Xóa sạch vết định tuyến con để tự động quay về giao diện chính tổng quan
    try {
      sessionStorage.removeItem('wt_activeSubPage');
      sessionStorage.removeItem('wt_activeProject');
    } catch(e){}
    
    if (savedPage) {
      showPage(savedPage); 
    } else {
      showPage('dashboard'); // Mặc định về Tab Báo cáo nếu nạp phiên hoàn toàn mới
    }
  } else {
    // KỊCH BẢN F5 (Duy trì phiên): Khôi phục toàn vẹn cấu trúc phân cấp sâu
    if (savedPage) {
      showPage(savedPage);
      if (typeof restoreSubTab === 'function') {
        restoreSubTab(savedSubPage);
      }
    }
  }

  // Khôi phục project nếu ở tasks và có activeProject trong session
  const activePage = localStorage.getItem('wt_activePage');
  if(activePage === 'tasks'){
    try{
      const savedId = sessionStorage.getItem('wt_activeProject');
      if(savedId){
        const pid = parseInt(savedId);
        const t = tasks.find(x=>x.id===pid);
        if(t) openProjectBoard(pid);
      }
    }catch(e){ sessionStorage.removeItem('wt_activeProject'); }
  }
}
if (document.readyState === 'complete' || document.readyState === 'interactive') {
  restorePosition();
} else {
  window.addEventListener('DOMContentLoaded', restorePosition);
}


// ===== SWITCH MEMBER WITH PASSWORD =====
let _switchPwTarget = null;

function switchMemberWithPw(m){
  console.warn("[V64 Protection] Tính năng chuyển đổi hồ sơ đã bị vô hiệu hóa.");
  return false;
}
function closeSwitchPwModal(){
  _switchPwTarget = null;
  document.getElementById('switchPwModal').style.display = 'none';
}
function submitSwitchPw(){
  const inp = document.getElementById('switchPwInput');
  const pw = inp?.value || '';
  const correct = getProfilePassword(_switchPwTarget);
  if(pw !== correct){
    document.getElementById('switchPwErr').style.display = 'block';
    inp.value = ''; inp.focus(); return;
  }
  const target = _switchPwTarget;
  closeSwitchPwModal();
  try{ sessionStorage.setItem('wt_session_member', target); }catch(e){}
  try{ localStorage.setItem('wt_activeMember', target); }catch(e){}
  
  // Xóa cache local để không bị rò rỉ hoặc ghi đè sai dữ liệu giữa các tài khoản
  Object.keys(localStorage).forEach(k => { 
    if (k.startsWith('wt_') && !['wt_activeMember', 'wt_settings', 'wt_session_admin'].includes(k)) {
      localStorage.removeItem(k);
    }
  });
  
  // Tải lại trang để áp dụng môi trường mới
  window.location.reload();
}

// ===== NGHIỆM THU =====
let _ntSheet = null, _ntId = null, _ntVal = 100;

function openNghiemThu(sheet, id){
  _ntSheet = sheet; _ntId = id;
  const r = data[sheet].find(x=>x.id===id);
  if(!r) return;
  const cur = r.nghiemThu===undefined ? 100 : r.nghiemThu;
  const basePrice = getLoaiPrice(r.loai, sheet, r);
  document.getElementById('ntKeyword').textContent = r.keyword;
  document.getElementById('ntLoai').textContent = r.loai + ' — ' + fmt(basePrice) + ' đ';
  _ntVal = cur;
  [100,80,50,0].forEach(v=>{
    const btn = document.getElementById('ntBtn'+v);
    const cfg = NT_CONFIG[v];
    if(btn){
      btn.style.background = v===cur ? cfg.color : cfg.bg;
      btn.style.color = v===cur ? '#fff' : cfg.color;
      btn.style.fontWeight = v===cur ? '700' : '500';
    }
  });
  document.getElementById('ntReason').value = r.nghiemThuLydo || '';
  document.getElementById('ntReasonRow').style.display = cur===100 ? 'none' : 'flex';
  document.getElementById('ntModal').style.display = 'flex';
}
function closeNghiemThu(){ document.getElementById('ntModal').style.display='none'; }
function selectNT(val){
  _ntVal = val;
  [100,80,50,0].forEach(v=>{
    const btn = document.getElementById('ntBtn'+v);
    const cfg = NT_CONFIG[v];
    if(btn){ btn.style.background=v===val?cfg.color:cfg.bg; btn.style.color=v===val?'#fff':cfg.color; btn.style.fontWeight=v===val?'700':'500'; }
  });
  document.getElementById('ntReasonRow').style.display = val===100 ? 'none' : 'flex';
}
function saveNT(){
  const r = data[_ntSheet].find(x=>x.id===_ntId);
  if(!r) return;
  if(_ntVal !== 100){
    const reason = document.getElementById('ntReason').value.trim();
    if(!reason){ toast('Vui lòng nhập lý do!','#e74c3c'); return; }
    r.nghiemThuLydo = reason;
  } else { r.nghiemThuLydo = ''; }
  r.nghiemThu = _ntVal;
  saveAppData();
  closeNghiemThu();
  renderDashboard();
  renderDashboard();
  toast('✅ Đã cập nhật nghiệm thu');
}

// ===== PERIOD MANAGEMENT =====
function autoFillEndDate(newStart){
  if(!newStart) return;
  const d = new Date(newStart + 'T12:00:00');
  d.setDate(d.getDate() - 1);
  const prev = d.toISOString().split('T')[0];
  const el = document.getElementById('endMonthEndDate');
  if(el) el.value = prev;
}
function openEndMonthModal(){
  const today = todayVN();
  const ps = getPeriodStart();
  const [py,pm,pd] = ps.split('-');
  const [ty,tm,td] = today.split('-');
  const infoEl = document.getElementById('endMonthInfo');
  if(infoEl) infoEl.innerHTML = `<b>Kỳ hiện tại:</b> từ <b>${pd}/${pm}/${py}</b> đến hôm nay (<b>${td}/${tm}/${ty}</b>)`;
  document.getElementById('endMonthNewStart').value = today;
  autoFillEndDate(today);
  document.getElementById('endMonthPin').value='';
  document.getElementById('endMonthErr').style.display='none';
  document.getElementById('endMonthErr').textContent='Mã PIN không đúng.';
  document.getElementById('endMonthModal').style.display='flex';
  setTimeout(()=>document.getElementById('endMonthNewStart').focus(), 100);
}
function closeEndMonthModal(){ document.getElementById('endMonthModal').style.display='none'; }
function confirmEndMonth(){
  const pin = document.getElementById('endMonthPin').value;
  if(pin !== ADMIN_PIN){
    document.getElementById('endMonthErr').style.display='block';
    document.getElementById('endMonthErr').textContent='Mã PIN không đúng.';
    document.getElementById('endMonthPin').value='';
    document.getElementById('endMonthPin').focus();
    return;
  }
  const newStart = document.getElementById('endMonthNewStart').value;
  if(!newStart){ alert('Vui lòng chọn ngày bắt đầu tháng mới!'); return; }
  const endDateInput = document.getElementById('endMonthEndDate').value;
  let endDate;
  if(endDateInput){
    if(endDateInput >= newStart){
      document.getElementById('endMonthErr').style.display='block';
      document.getElementById('endMonthErr').textContent='Ngày kết thúc tháng cũ phải trước ngày bắt đầu tháng mới.';
      return;
    }
    endDate = endDateInput;
  } else {
    const d = new Date(newStart + 'T12:00:00');
    d.setDate(d.getDate() - 1);
    endDate = d.toISOString().split('T')[0];
  }
  document.getElementById('endMonthErr').style.display='none';
  document.getElementById('endMonthErr').textContent='Mã PIN không đúng.';
  const oldStart = _periodStart;
  _savePeriodToHistory(oldStart, endDate);
  _periodStart = newStart;
  try{ localStorage.setItem('wt_period_start', newStart); }catch(e){}
  saveAppData(); closeEndMonthModal(); renderDashboard();
  const [y,m,d2] = newStart.split('-');
  toast(`✅ Tháng mới bắt đầu từ ${d2}/${m}/${y}`);
}

function openEditPeriodModal(){
  document.getElementById('editPeriodDate').value = _periodStart;
  document.getElementById('editPeriodPin').value = '';
  document.getElementById('editPeriodErr').style.display = 'none';
  document.getElementById('editPeriodModal').style.display = 'flex';
  setTimeout(()=>document.getElementById('editPeriodDate').focus(), 100);
}
function closeEditPeriodModal(){ document.getElementById('editPeriodModal').style.display='none'; }
function confirmEditPeriod(){
  const pin = document.getElementById('editPeriodPin').value;
  if(pin !== ADMIN_PIN){ document.getElementById('editPeriodErr').style.display='block'; document.getElementById('editPeriodPin').value=''; document.getElementById('editPeriodPin').focus(); return; }
  const newDate = document.getElementById('editPeriodDate').value;
  if(!newDate){ alert('Vui lòng chọn ngày!'); return; }
  _periodStart = newDate;
  try{ localStorage.setItem('wt_period_start', newDate); }catch(e){}
  saveAppData(); closeEditPeriodModal(); renderDashboard();
  const [y,m,d] = newDate.split('-');
  toast(`✅ Ngày bắt đầu tháng đã đổi thành ${d}/${m}/${y}`);
}

function openPeriodHistoryModal(){ renderPeriodHistoryList(); document.getElementById('periodHistoryModal').style.display='flex'; }
function closePeriodHistoryModal(){ document.getElementById('periodHistoryModal').style.display='none'; }
function renderPeriodHistoryList(){
  const list = document.getElementById('periodHistoryList');
  if(!list) return;
  if(!_periodHistory.length){ list.innerHTML='<div style="text-align:center;padding:24px;color:var(--text-muted)">Chưa có lịch sử tháng nào.</div>'; return; }
  list.innerHTML = _periodHistory.map((h,i)=>{
    const [sy,sm,sd]=h.start.split('-'); const [ey,em,ed]=h.end.split('-');
    const isViewing = _viewingPeriod && _viewingPeriod.start===h.start;
    return `<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid var(--gray-border);${isViewing?'background:#fdf2f2':''}">
      <div><div style="font-size:13px;font-weight:600">${sd}/${sm}/${sy} → ${ed}/${em}/${ey}</div>
      <div style="font-size:11px;color:var(--text-muted);margin-top:2px">${_calcPeriodStats(h.start,h.end)}</div></div>
      <button onclick="viewPeriod(${i})" class="btn btn-sm ${isViewing?'btn-primary':'btn-outline'}" style="font-size:11px">${isViewing?'✓ Đang xem':'Xem báo cáo'}</button>
    </div>`;
  }).join('');
}
function _calcPeriodStats(start, end){
  const hBai=data.hai.filter(r=>r.ngay>=start&&r.ngay<=end).length;
  const hieuBai=data.hieu.filter(r=>r.ngay>=start&&r.ngay<=end).length;
  const hTien=data.hai.filter(r=>r.ngay>=start&&r.ngay<=end).reduce((a,r)=>a+getLoaiPrice(r.loai,'hai',r)*(r.nghiemThu===undefined?1:r.nghiemThu/100),0);
  const hieuTien=data.hieu.filter(r=>r.ngay>=start&&r.ngay<=end).reduce((a,r)=>a+getLoaiPrice(r.loai,'hieu',r)*(r.nghiemThu===undefined?1:r.nghiemThu/100),0);
  return `Hải: ${hBai} bài — ${fmt(hTien)} · Hiếu: ${hieuBai} bài — ${fmt(hieuTien)}`;
}
function viewPeriod(idx){ const h=_periodHistory[idx]; _viewingPeriod=h; closePeriodHistoryModal(); renderDashboardForPeriod(h.start,h.end); }
function backToCurrentPeriod(){ _viewingPeriod=null; renderDashboard(); }
function renderDashboardForPeriod(start,end){
  const [sy,sm,sd]=start.split('-'); const [ey,em,ed]=end.split('-');
  const container = document.getElementById('page-dashboard-content');
  if(!container) return;

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--gray-border);padding-bottom:12px;margin-bottom:16px">
      <div>
        <h2 style="font-size:18px;font-weight:800;margin:0;color:var(--red)">📋 Đang xem lịch sử: ${sd}/${sm}/${sy} → ${ed}/${em}/${ey}</h2>
        <p style="font-size:12px;color:var(--text-muted);margin:4px 0 0 0">Chế độ xem lịch sử</p>
      </div>
      <button onclick="backToCurrentPeriod()" class="btn btn-outline btn-sm">← Về hiện tại</button>
    </div>
    <div style="text-align:center;padding:40px;color:var(--text-muted);font-size:13px">
      Lịch sử các kỳ lương viết bài cũ đã được lưu trữ và đóng lại.
    </div>
  `;
}

function openRollbackModal(){
  if(!_periodHistory.length){ toast('Không có tháng trước để quay về.','#e74c3c'); return; }
  const prev=_periodHistory[0];
  const [sy,sm,sd]=prev.start.split('-'); const [ey,em,ed]=prev.end.split('-'); const [py,pm,pd]=_periodStart.split('-');
  const infoEl=document.getElementById('rollbackInfo');
  if(infoEl) infoEl.innerHTML=`Hủy lệnh bắt đầu tháng mới, quay về kỳ trước:<br><b>${sd}/${sm}/${sy}</b> → <b>${ed}/${em}/${ey}</b><br><span style="font-size:12px;color:var(--text-muted)">Kỳ hiện tại (<b>${pd}/${pm}/${py}</b> đến nay) sẽ bị xóa khỏi lịch sử.</span>`;
  document.getElementById('rollbackPin').value=''; document.getElementById('rollbackErr').style.display='none';
  document.getElementById('rollbackModal').style.display='flex';
  setTimeout(()=>document.getElementById('rollbackPin').focus(),100);
}
function closeRollbackModal(){ document.getElementById('rollbackModal').style.display='none'; }
function confirmRollback(){
  const pin=document.getElementById('rollbackPin').value;
  if(pin!==ADMIN_PIN){ document.getElementById('rollbackErr').style.display='block'; document.getElementById('rollbackPin').value=''; document.getElementById('rollbackPin').focus(); return; }
  const prev=_periodHistory[0]; if(!prev){closeRollbackModal();return;}
  _periodStart=prev.start; _periodHistory.shift();
  try{localStorage.setItem('wt_period_start',_periodStart);}catch(e){}
  _savePeriodHistory(); saveAppData(); closeRollbackModal(); renderDashboard();
  const [y,m,d]=prev.start.split('-');
  toast(`↩ Đã quay về kỳ từ ${d}/${m}/${y}`);
}

// ===== CẤU HÌNH CHI PHÍ / PHỤ CẤP =====
let _salaryConfigTarget = null;
let _scTempChiPhi = [], _scTempPhuCap = [];
function openSalaryConfigModal(sheet){
  _salaryConfigTarget = sheet;
  const name = sheet==='hai'?'Hải':'Hiếu';
  const sc = getSalaryConfig(sheet);
  _scTempChiPhi = JSON.parse(JSON.stringify(sc.chiPhi||[]));
  _scTempPhuCap = JSON.parse(JSON.stringify(sc.phuCap||[]));
  document.getElementById('scTitle').textContent = `⚙ Chi phí / Phụ cấp — ${name}`;
  document.getElementById('scPin').value=''; document.getElementById('scErr').style.display='none';
  renderScLists();
  document.getElementById('salaryConfigModal').style.display='flex';
}
function closeSalaryConfigModal(){ document.getElementById('salaryConfigModal').style.display='none'; }
function _fmtVND(n){ if(!n&&n!==0)return''; return Number(n).toLocaleString('vi-VN')+' đ'; }
function _parseVND(s){ return parseInt((s||'').replace(/[^\d]/g,''))||0; }
function _scAmountInput(input,type,idx){
  const raw=_parseVND(input.value); _scTempList(type,idx,'amount',raw);
  const formatted=raw?raw.toLocaleString('vi-VN'):'';
  if(input.value!==formatted&&raw>0){input.value=formatted;input.setSelectionRange(formatted.length,formatted.length);}
}
function renderScLists(){
  const renderList=(list,type)=>{
    const wrap=document.getElementById(`sc_${type}_list`);if(!wrap)return;
    wrap.innerHTML=list.length?list.map((item,i)=>`<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px">
      <input type="text" value="${_fmtVND(item.amount||0)}" style="width:130px;font-size:12px;height:32px;border:1px solid var(--gray-border);border-radius:5px;padding:0 8px;text-align:right"
        oninput="_scAmountInput(this,'${type}',${i})" onfocus="this.value=_parseVND(this.value)||'';this.select()" onblur="this.value=_fmtVND(_parseVND(this.value))">
      <input type="text" value="${(item.name||'').replace(/"/g,'&quot;')}" placeholder="Tên..."
        style="flex:1;font-size:12px;height:32px;border:1px solid var(--gray-border);border-radius:5px;padding:0 8px"
        oninput="_scTempList('${type}',${i},'name',this.value)">
      <button onclick="_scRemove('${type}',${i})" style="background:none;border:none;color:var(--text-muted);cursor:pointer;font-size:16px;padding:0 2px">✕</button>
    </div>`).join(''):`<div style="font-size:12px;color:var(--text-muted);padding:6px 0">Chưa có. Nhấn + để thêm.</div>`;
  };
  renderList(_scTempChiPhi,'chiPhi'); renderList(_scTempPhuCap,'phuCap');
}
function _scTempList(type,idx,field,val){ const list=type==='chiPhi'?_scTempChiPhi:_scTempPhuCap; if(list[idx])list[idx][field]=val; }
function _scRemove(type,idx){ if(type==='chiPhi')_scTempChiPhi.splice(idx,1);else _scTempPhuCap.splice(idx,1); renderScLists(); }
function _scAdd(type){ if(type==='chiPhi')_scTempChiPhi.push({name:'',amount:0});else _scTempPhuCap.push({name:'',amount:0}); renderScLists(); const list=document.getElementById(`sc_${type}_list`); const inputs=list?.querySelectorAll('input[type=text]'); if(inputs?.length)inputs[inputs.length-1].focus(); }
function saveSalaryConfig(){
  const pin=document.getElementById('scPin').value;
  if(pin!==ADMIN_PIN){document.getElementById('scErr').style.display='block';document.getElementById('scPin').value='';document.getElementById('scPin').focus();return;}
  _salaryConfig[_salaryConfigTarget]={chiPhi:_scTempChiPhi.filter(x=>x.amount>0||x.name),phuCap:_scTempPhuCap.filter(x=>x.amount>0||x.name)};
  try{localStorage.setItem('wt_salary_config',JSON.stringify(_salaryConfig));}catch(e){}
  closeSalaryConfigModal(); renderDashboard();
  toast(`✅ Đã cập nhật chi phí/phụ cấp cho ${_salaryConfigTarget==='hai'?'Hải':'Hiếu'}`);
}

// ===== SỬA MỨC LƯƠNG THEO LOẠI BÀI =====
function openSalaryRatesModal(){
  renderSalaryRatesForm();
  renderLoaiManager();
  document.getElementById('salaryRatesPin').value='';
  document.getElementById('salaryRatesErr').style.display='none';
  const sec=document.getElementById('loaiManagerSection');
  if(sec) sec.style.display=(currentMember==='admin')?'block':'none';
  document.getElementById('salaryRatesModal').style.display='flex';
}
function closeSalaryRatesModal(){ document.getElementById('salaryRatesModal').style.display='none'; }
function renderSalaryRatesForm(){
  const loais=Object.keys(LOAI_CONFIG);
  const tbody=document.getElementById('salaryRatesTbody'); if(!tbody)return;
  tbody.innerHTML=loais.map(loai=>{
    const def=LOAI_CONFIG[loai].price, hai=_salaryRates.hai[loai]||def, hieu=_salaryRates.hieu[loai]||def;
    return `<tr><td style="font-size:13px;font-weight:500">${loai}</td>
      <td><input type="text" data-sheet="hai" data-loai="${loai}" value="${hai.toLocaleString('vi-VN')}" style="width:110px;font-size:12px;height:30px;border:1px solid var(--gray-border);border-radius:5px;padding:0 8px;text-align:right" oninput="_rateInput(this)" onfocus="this.value=_parseVND(this.value)||'';this.select()" onblur="this.value=(_parseVND(this.value)||0).toLocaleString('vi-VN')"></td>
      <td><input type="text" data-sheet="hieu" data-loai="${loai}" value="${hieu.toLocaleString('vi-VN')}" style="width:110px;font-size:12px;height:30px;border:1px solid var(--gray-border);border-radius:5px;padding:0 8px;text-align:right" oninput="_rateInput(this)" onfocus="this.value=_parseVND(this.value)||'';this.select()" onblur="this.value=(_parseVND(this.value)||0).toLocaleString('vi-VN')"></td>
      <td style="font-size:11px;color:var(--text-muted)">${def.toLocaleString('vi-VN')} đ</td></tr>`;
  }).join('');
}
function _rateInput(input){ const raw=_parseVND(input.value); if(raw>0){const f=raw.toLocaleString('vi-VN');if(input.value!==f)input.value=f;} }

// ===== QUẢN LÝ LOẠI BÀI =====
const LOAI_COLORS=['red','blue','green','gray','orange'];
const LOAI_COLOR_LABELS={red:'Đỏ',blue:'Xanh dương',green:'Xanh lá',gray:'Xám',orange:'Cam'};

function renderLoaiManager(){
  const tbody=document.getElementById('loaiManagerTbody'); if(!tbody)return;
  const loais=Object.keys(LOAI_CONFIG);
  tbody.innerHTML=loais.map(loai=>{
    const cfg=LOAI_CONFIG[loai];
    const isDefault=loai in LOAI_CONFIG_DEFAULT;
    const colorOpts=LOAI_COLORS.map(c=>`<option value="${c}" ${cfg.color===c?'selected':''}>${LOAI_COLOR_LABELS[c]||c}</option>`).join('');
    return `<tr>
      <td><input type="text" class="loai-name-input" data-orig="${loai}" value="${loai}" style="width:140px;font-size:12px;height:28px;border:1px solid var(--gray-border);border-radius:5px;padding:0 8px"></td>
      <td style="text-align:center"><input type="text" class="loai-price-input" value="${cfg.price.toLocaleString('vi-VN')}" style="width:100px;font-size:12px;height:28px;border:1px solid var(--gray-border);border-radius:5px;padding:0 8px;text-align:right" oninput="_rateInput(this)" onfocus="this.value=_parseVND(this.value)||'';this.select()" onblur="this.value=(_parseVND(this.value)||0).toLocaleString('vi-VN')"></td>
      <td style="text-align:center"><select class="loai-color-select" style="font-size:12px;height:28px;border:1px solid var(--gray-border);border-radius:5px;padding:0 4px">${colorOpts}</select></td>
      <td style="text-align:center">${isDefault?`<span style="font-size:10px;color:var(--text-muted)">Gốc</span>`:`<button onclick="deleteLoaiBai('${loai}')" style="background:none;border:none;cursor:pointer;color:#e74c3c;font-size:16px;padding:0 4px">✕</button>`}</td>
    </tr>`;
  }).join('');
}

function addLoaiBaiRow(){
  const tbody=document.getElementById('loaiManagerTbody'); if(!tbody)return;
  const tr=document.createElement('tr');
  tr.innerHTML=`
    <td><input type="text" class="loai-name-input" data-orig="" value="" placeholder="Tên loại bài..." style="width:140px;font-size:12px;height:28px;border:1px solid var(--green);border-radius:5px;padding:0 8px"></td>
    <td style="text-align:center"><input type="text" class="loai-price-input" value="0" style="width:100px;font-size:12px;height:28px;border:1px solid var(--gray-border);border-radius:5px;padding:0 8px;text-align:right" oninput="_rateInput(this)" onfocus="this.value=_parseVND(this.value)||'';this.select()" onblur="this.value=(_parseVND(this.value)||0).toLocaleString('vi-VN')"></td>
    <td style="text-align:center"><select class="loai-color-select" style="font-size:12px;height:28px;border:1px solid var(--gray-border);border-radius:5px;padding:0 4px">${LOAI_COLORS.map(c=>`<option value="${c}">${LOAI_COLOR_LABELS[c]||c}</option>`).join('')}</select></td>
    <td style="text-align:center"><button onclick="this.closest('tr').remove()" style="background:none;border:none;cursor:pointer;color:#e74c3c;font-size:16px;padding:0 4px">✕</button></td>`;
  tbody.appendChild(tr);
  tr.querySelector('.loai-name-input').focus();
}

function deleteLoaiBai(loai){
  const used=[...data.hai,...data.hieu].some(r=>r.loai===loai);
  if(used){ toast('⚠ Không thể xoá: loại bài này đang có bài viết!','#e74c3c',3000); return; }
  if(!confirm(`Xoá loại bài "${loai}"?`)) return;
  delete LOAI_CONFIG[loai];
  _saveCustomLoai();
  renderSalaryRatesForm();
  renderLoaiManager();
  toast(`✓ Đã xoá loại bài "${loai}"`,'#27ae60');
}

function saveSalaryRates(){
  const pin=document.getElementById('salaryRatesPin').value;
  if(pin!==ADMIN_PIN){document.getElementById('salaryRatesErr').style.display='block';document.getElementById('salaryRatesPin').value='';document.getElementById('salaryRatesPin').focus();return;}

  // 1. Lưu thay đổi loại bài (admin only)
  if(currentMember==='admin'){
    const rows=document.querySelectorAll('#loaiManagerTbody tr');
    const newConfig={};
    let hasError=false;
    rows.forEach(row=>{
      const nameInput=row.querySelector('.loai-name-input');
      const priceInput=row.querySelector('.loai-price-input');
      const colorSel=row.querySelector('.loai-color-select');
      if(!nameInput||!priceInput||!colorSel) return;
      const name=nameInput.value.trim();
      const price=_parseVND(priceInput.value)||0;
      const color=colorSel.value;
      if(!name){ hasError=true; nameInput.style.borderColor='#e74c3c'; return; }
      nameInput.style.borderColor='';
      newConfig[name]={price,color};
    });
    if(hasError){ toast('⚠ Tên loại bài không được để trống!','#e74c3c',3000); return; }
    // Xoá loại tùy chỉnh không còn trong danh sách
    Object.keys(LOAI_CONFIG).forEach(k=>{ if(!(k in newConfig)&&!(k in LOAI_CONFIG_DEFAULT)) delete LOAI_CONFIG[k]; });
    Object.assign(LOAI_CONFIG, newConfig);
    _saveCustomLoai();
  }

  // 2. Lưu mức lương cá nhân
  document.querySelectorAll('#salaryRatesTbody input').forEach(inp=>{
    const sheet=inp.dataset.sheet, loai=inp.dataset.loai;
    _salaryRates[sheet][loai]=_parseVND(inp.value)||LOAI_CONFIG[loai]?.price||14000;
  });
  try{localStorage.setItem('wt_salary_rates',JSON.stringify(_salaryRates));}catch(e){}
  saveAppData(); closeSalaryRatesModal(); renderDashboard(); toast('✅ Đã cập nhật mức lương & loại bài');
}

// ===== THƯỞNG / PHẠT LINH HOẠT =====
let _flexModalSheet = null;
function openFlexSalaryModal(sheet){
  if(sheet){ _flexModalSheet=sheet; }
  else if(currentMember==='admin'){ document.getElementById('flexSheetPicker').style.display='flex'; document.getElementById('flexSheetBody').style.display='none'; document.getElementById('flexSalaryModal').style.display='flex'; return; }
  else { _flexModalSheet=currentMember; }
  _renderFlexModal();
}
function _renderFlexModal(){
  const name=_flexModalSheet==='hai'?'Hải':'Hiếu';
  document.getElementById('flexSalaryTitle').textContent=`🎁 Thưởng / Phạt — ${name}`;
  document.getElementById('flexSheetPicker').style.display='none';
  document.getElementById('flexSheetBody').style.display='block';
  renderFlexList();
  document.getElementById('flexSalaryModal').style.display='flex';
}
function closeFlexSalaryModal(){ document.getElementById('flexSalaryModal').style.display='none'; }
function renderFlexList(){
  const list=getFlexSalary(_flexModalSheet);
  const wrap=document.getElementById('flexList'); if(!wrap)return;
  if(!list.length){wrap.innerHTML='<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:13px">Chưa có khoản nào.</div>';return;}
  wrap.innerHTML=list.map((item,i)=>{
    const isThuong=item.loai==='thuong';
    return `<div style="display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-bottom:1px solid var(--gray-border);background:${isThuong?'#f6fff9':'#fff8f8'}">
      <div style="flex:1">
        <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
          <span style="font-size:12px;font-weight:700;color:${isThuong?'var(--green)':'var(--red)'}">${isThuong?'🟢 Thưởng':'🔴 Phạt'}</span>
          <span style="font-size:12px;color:var(--text-muted)">${item.ngay?fmtDate(item.ngay):''}</span>
        </div>
        <div style="font-size:13px;font-weight:600">${item.lydo||'—'}</div>
        <div style="font-size:13px;color:${isThuong?'var(--green)':'var(--red)'}">${isThuong?'+':'-'}${fmt(item.amount)}</div>
      </div>
      <button onclick="editFlexItem(${i})" style="background:none;border:1px solid var(--gray-border);border-radius:5px;padding:3px 8px;font-size:11px;cursor:pointer;color:var(--text-muted)">✎</button>
      <button onclick="deleteFlexItem(${i})" style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:16px;padding:0 2px">✕</button>
    </div>`;
  }).join('');
}
function addFlexItem(loai){ const list=_flexSalary[_flexModalSheet]; list.push({id:_flexNextId[_flexModalSheet]++,loai,ngay:todayVN(),amount:0,lydo:''}); _saveFlexSalary(); renderFlexList(); editFlexItem(list.length-1); }
function editFlexItem(idx){ const item=getFlexSalary(_flexModalSheet)[idx]; if(!item)return; document.getElementById('flexEditIdx').value=idx; document.getElementById('flexEditLoai').value=item.loai; document.getElementById('flexEditNgay').value=item.ngay||todayVN(); document.getElementById('flexEditAmount').value=item.amount?item.amount.toLocaleString('vi-VN'):''; document.getElementById('flexEditLydo').value=item.lydo||''; document.getElementById('flexEditModal').style.display='flex'; setTimeout(()=>document.getElementById('flexEditLydo').focus(),100); }
function closeFlexEditModal(){ document.getElementById('flexEditModal').style.display='none'; }
function saveFlexItem(){ const idx=parseInt(document.getElementById('flexEditIdx').value); const item=_flexSalary[_flexModalSheet][idx]; if(!item)return; item.ngay=document.getElementById('flexEditNgay').value; item.amount=_parseVND(document.getElementById('flexEditAmount').value)||0; item.lydo=document.getElementById('flexEditLydo').value.trim(); item.loai=document.getElementById('flexEditLoai').value; _saveFlexSalary(); closeFlexEditModal(); renderFlexList(); renderDashboard(); }
function deleteFlexItem(idx){ if(!confirm('Xóa khoản này?'))return; _flexSalary[_flexModalSheet].splice(idx,1); _saveFlexSalary(); renderFlexList(); renderDashboard(); }
function _saveFlexSalary(){ try{localStorage.setItem('wt_flex_salary',JSON.stringify(_flexSalary));}catch(e){} saveAppData(); }

// Start Firebase real-time listener with active retry fallback
(function autoStartFirebase() {
  let attempts = 0;
  const checker = setInterval(() => {
    attempts++;
    if (window._fbReady && window._fbDb) {
      initFirebaseListener();
      clearInterval(checker);
    } else if (attempts >= 30) { // Sau 15 giây tự hủy để tránh rò rỉ RAM
      clearInterval(checker);
      // Chạy Offline cứu hộ
      if (typeof renderDashboard === 'function') renderDashboard();
      if (typeof renderTasksOverview === 'function') renderTasksOverview(); renderRecurringTasks();
    }
  }, 500);
})();


function bulkNghiemThu(sheet){
  const ids = selected[sheet];
  if(!ids||!ids.size){ toast('Chưa chọn dòng nào!','#e74c3c'); return; }
  // Show quick picker
  const opts = [
    {v:100, label:'100% — Đầy đủ', color:'#27ae60'},
    {v:80,  label:'80% — Khá',     color:'#2980b9'},
    {v:50,  label:'50% — TB',      color:'#e74c3c'},
    {v:0,   label:'0% — Không đạt',color:'#555'},
  ];
  // Click 1: chọn % → hiện ô nhập lý do (bắt buộc nếu <100%)
  const btns = opts.map(o=>`<button onclick="bulkNtSelectVal('${sheet}',${o.v},this)"
    style="padding:10px 14px;border:2px solid ${o.color};border-radius:8px;background:#fff;color:${o.color};font-weight:700;cursor:pointer;font-size:14px;min-width:110px">${o.label}</button>`).join('');
  const overlay = document.createElement('div');
  overlay.id='bulkNtOverlay';
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:999;display:flex;align-items:center;justify-content:center';
  overlay.innerHTML=`<div class="modal" style="border-radius:12px;padding:24px;box-shadow:0 8px 32px rgba(0,0,0,.2);min-width:380px;max-width:480px">
    <div style="font-weight:700;font-size:15px;margin-bottom:16px">🎯 Nghiệm thu cho ${ids.size} bài</div>
    <div id="bulkNtBtns" style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center">${btns}</div>
    <div id="bulkNtReasonWrap" style="display:none;margin-top:16px">
      <label style="font-size:12px;font-weight:600;color:var(--text-muted);display:block;margin-bottom:6px">Lý do nghiệm thu <span style="color:var(--red)">*</span></label>
      <textarea id="bulkNtReason" rows="3" style="width:100%;border:1px solid var(--gray-border);border-radius:6px;padding:8px;font-size:13px;resize:vertical" placeholder="Nhập lý do..."></textarea>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px">
      <button onclick="document.getElementById('bulkNtOverlay').remove()" style="background:none;border:1px solid var(--gray-border);border-radius:6px;padding:6px 16px;cursor:pointer">Huỷ</button>
      <button id="bulkNtConfirm" style="display:none;background:var(--red);color:#fff;border:none;border-radius:6px;padding:6px 18px;cursor:pointer;font-weight:600">✓ Xác nhận</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
}

let _bulkNtVal = null;
let _bulkNtSheet = null;

function bulkNtSelectVal(sheet, val, btn){
  _bulkNtVal = val;
  _bulkNtSheet = sheet;
  // Highlight selected button
  document.querySelectorAll('#bulkNtBtns button').forEach(b=>b.style.opacity='.4');
  btn.style.opacity='1';
  btn.style.boxShadow='0 0 0 3px '+btn.style.color;
  // Show reason field (required for <100%, optional for 100%)
  const wrap = document.getElementById('bulkNtReasonWrap');
  const lbl = wrap.querySelector('label');
  if(val < 100){
    lbl.innerHTML = 'Lý do nghiệm thu <span style="color:var(--red)">*</span>';
  } else {
    lbl.innerHTML = 'Lý do / ghi chú <span style="color:var(--text-muted);font-weight:400">(tuỳ chọn)</span>';
  }
  wrap.style.display='block';
  document.getElementById('bulkNtConfirm').style.display='inline-block';
  document.getElementById('bulkNtConfirm').onclick = ()=>applyBulkNT(_bulkNtSheet, _bulkNtVal);
  setTimeout(()=>document.getElementById('bulkNtReason').focus(), 100);
}

function applyBulkNT(sheet, val){
  const reason = (document.getElementById('bulkNtReason')?.value||'').trim();
  if(val < 100 && !reason){ toast('Vui lòng nhập lý do!','#e74c3c'); return; }
  const ids = selected[sheet];
  data[sheet].forEach(r=>{
    if(ids.has(r.id)){
      r.nghiemThu = val;
      r.nghiemThuLydo = reason || '';
    }
  });
  saveAppData();
  const el=document.getElementById('bulkNtOverlay'); if(el) el.remove();
  renderDashboard();
  renderDashboard();
  toast(`✓ Đã cập nhật NT ${val}% cho ${ids.size} bài`);
}


// ===== HE SINH THAI WORKSPACE SWITCHER =====
// ===== HE SINH THAI WORKSPACE SWITCHER =====
function switchWorkspace(workspaceId, element) {
  document.querySelectorAll('.sidebar-nav-item').forEach(btn => btn.classList.remove('active'));
  if (element) {
    element.classList.add('active');
  } else {
    const fallbackBtn = document.getElementById('btn-tab-' + workspaceId);
    if (fallbackBtn) fallbackBtn.classList.add('active');
  }
  document.querySelectorAll('.workspace-panel').forEach(panel => {
    panel.classList.add('is-hidden');
  });
  const targetPanel = document.getElementById('panel-workspace-' + workspaceId);
  if (targetPanel) {
    targetPanel.classList.remove('is-hidden');
    if (workspaceId === 'finance' || workspaceId === 'tools' || workspaceId === 'my-tools') {
      const iframe = targetPanel.querySelector('iframe');
      if (iframe && (!iframe.src || iframe.src.includes('about:blank') || iframe.src === '')) {
        const dataSrc = iframe.getAttribute('data-src') || iframe.getAttribute('src');
        if (dataSrc) {
          loadEcosystemApp(iframe, dataSrc);
        }
      }
    }
  }
  const submenu = document.getElementById('workspace-submenu');
  if (submenu) {
    submenu.style.display = (workspaceId === 'job') ? 'flex' : 'none';
  }
}

// ===== MICRO-FRONTEND LOADER V66 =====
function loadEcosystemApp(iframe, targetUrl) {
  if (!iframe) return;
  const sessionToken = sessionStorage.getItem('wt_session_admin') === 'true' ? 'secure_admin_active' : 'guest';
  const separator = targetUrl.includes('?') ? '&' : '?';
  const iframeSrc = `${targetUrl}${separator}theme=dark&auth_token=${encodeURIComponent(sessionToken)}`;
  console.log(`[V66 Dynamic Portal] Nạp iframe: ${iframeSrc}`);
  iframe.src = iframeSrc;
}

// ===== CROSS-ORIGIN MESSAGE PROXY CONTROLLER V66 =====
window.addEventListener('message', function(event) {
  // Nhận các tin nhắn từ tool con gửi lên để proxy API request
  const msg = event.data;
  if (!msg || typeof msg !== 'object' || msg.type !== 'API_REQUEST') return;

  console.log(`[V66 Proxy] Nhận yêu cầu gọi API hộ từ Origin: ${event.origin}`, msg);

  // Danh sách trắng Origin được phép gọi Proxy (ở đây là toàn bộ github.io của tài khoản)
  if (!event.origin.includes('github.io') && !event.origin.includes('localhost') && !event.origin.includes('127.0.0.1')) {
    console.warn(`[V66 Proxy Warning] Chặn yêu cầu từ Origin không an toàn: ${event.origin}`);
    return;
  }

  // Uỷ quyền fetch request cùng nguồn gốc
  const fetchOpts = {
    method: msg.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...msg.headers
    }
  };
  if (msg.body && (fetchOpts.method === 'POST' || fetchOpts.method === 'PUT')) {
    fetchOpts.body = typeof msg.body === 'string' ? msg.body : JSON.stringify(msg.body);
  }

  fetch(msg.url, fetchOpts)
    .then(res => {
      const isJson = res.headers.get('content-type')?.includes('application/json');
      return Promise.all([res.status, res.headers, isJson ? res.json() : res.text()]);
    })
    .then(([status, headers, body]) => {
      // Bắn trả dữ liệu lại cho iframe đã gọi
      event.source.postMessage({
        type: 'API_RESPONSE',
        requestId: msg.requestId,
        status: status,
        body: body
      }, event.origin);
    })
    .catch(err => {
      console.error(`[V66 Proxy Error] Lỗi fetch proxy:`, err);
      event.source.postMessage({
        type: 'API_RESPONSE',
        requestId: msg.requestId,
        status: 500,
        error: err.message
      }, event.origin);
    });
});

function updateNavBadges() {
  const sidebar = document.querySelector('nav');
  if (!sidebar) return;
  
  const adminNameEl = document.getElementById('admin-name');
  const adminAvtEl = document.getElementById('admin-avatar');
  if (adminNameEl && adminAvtEl) {
    if (currentMember !== 'admin') {
      const staff = staffProfiles.find(s => s.username === currentMember);
      if (staff) {
        const dName = staff.fullName || staff.username;
        adminNameEl.textContent = dName;
        adminAvtEl.textContent = dName.charAt(0).toUpperCase();
      }
    } else {
      adminNameEl.textContent = sessionStorage.getItem('admin_display_name') || 'Admin Portal';
      adminAvtEl.textContent = 'A';
    }
  }
  
  // Áp dụng phân quyền UI (Staff Permissions)
  const btnStaff = document.getElementById('btn-tab-staff');
  if(btnStaff) btnStaff.style.display = (currentMember === 'admin') ? 'flex' : 'none';
  const btnFinance = document.getElementById('btn-tab-finance');
  if(btnFinance) btnFinance.style.display = hasPermission('finance') ? 'flex' : 'none';
  const btnTools = document.getElementById('btn-tab-tools');
  if(btnTools) btnTools.style.display = hasPermission('tools') ? 'flex' : 'none';
  const btnSeoWriter = document.getElementById('btn-tab-seowriter');
  if(btnSeoWriter) btnSeoWriter.style.display = hasPermission('seowriter') ? 'flex' : 'none';
  
  // (Tính năng 'viewWebsites' và 'editWebsites' sẽ được check ở mức nút bấm thao tác trong render)

  const badgeTasks = document.getElementById('navBadgeTasks');
  if (badgeTasks) {
    let doneIds = new Set();
    try { doneIds = new Set(getRecurDoneToday().map(d => d.taskId)); } catch(e) {}
    const today = todayVN();
    // Count recurring tasks that are due or overdue today and not completed today
    const activeRecurs = (recurringTasks || []).filter(t => {
      const isDue = t.nextDate && t.nextDate <= today;
      return isDue && !doneIds.has(t.id);
    }).length;

    // Count active (unfinished) tasks
    const activeTasksCount = (tasks || []).filter(t => {
      const isDone = calcProjectProgress(t) >= 100 || calcTaskAutoStatus(t) === 'Hoàn thành';
      return !isDone;
    }).length;
    
    const totalCount = activeRecurs + activeTasksCount;
    badgeTasks.textContent = totalCount || '';
    badgeTasks.style.display = totalCount ? 'inline-block' : 'none';
  }
  const badgeGv = document.getElementById('gvBadge');
  if (badgeGv) {
    const activeGv = 0;
    badgeGv.textContent = activeGv || '';
    badgeGv.style.display = activeGv ? 'inline-block' : 'none';
  }
}

// ==========================================================================
// V32: TaskImporter Namespace for Quick Import (Anti-Regression Recovery)
// ==========================================================================
const TaskImporter = {
  parsedTasks: [],
  open: function() {
    document.getElementById('quickImportModal').classList.add('open');
    document.getElementById('quickImportModal').style.display = 'flex';
    this.goBack();
    setTimeout(() => {
      document.getElementById('qi_input').focus();
      this.onDangChange();
    }, 50);
    const teamRow = document.getElementById('qi_team_row');
    if (teamRow) {
      teamRow.style.display = currentMember === 'hai' ? 'none' : 'block';
    }
    const personSelect = document.getElementById('qi_person');
    if (personSelect) {
      if (currentMember !== 'admin') {
        personSelect.value = currentMember === 'hai' ? 'Hải' : 'Hiếu';
        personSelect.disabled = true;
      } else {
        personSelect.value = '';
        personSelect.disabled = false;
      }
    }
    const dateFrom = document.getElementById('qi_from');
    if (dateFrom) dateFrom.value = todayVN();
  },
  close: function(e) {
    const isBackdropClick = e && e.target === document.getElementById('quickImportModal');
    const isDirectClose = !e;
    if (!isBackdropClick && !isDirectClose) return;
    const hasContent = (document.getElementById('qi_input')?.value || '').trim() ||
                       (document.getElementById('qi_taskname')?.value || '').trim() ||
                       (document.getElementById('qi_steps')?.value || '').trim();
    if (hasContent && isBackdropClick) {
      if (!confirm('Có task chưa thêm xong. Bạn có muốn thoát không?\n\nNhấn OK để thoát, Huỷ để quay lại điền tiếp.')) return;
    }
    document.getElementById('quickImportModal').classList.remove('open');
    document.getElementById('quickImportModal').style.display = 'none';
    this.resetForm();
  },
  resetForm: function() {
    document.getElementById('qi_input').value = '';
    document.getElementById('qi_taskname').value = '';
    document.getElementById('qi_steps').value = '';
    document.getElementById('qi_person').selectedIndex = 0;
    document.getElementById('qi_step1').style.display = 'block';
    document.getElementById('qi_step2').style.display = 'none';
    document.getElementById('qi_loading').style.display = 'none';
    document.getElementById('qi_btn_back').style.display = 'none';
    document.getElementById('qi_btn_add').style.display = 'none';
    document.getElementById('qi_error').style.display = 'none';
    document.getElementById('qi_preview').innerHTML = '';
    this.parsedTasks = [];
    const qf = document.getElementById('qi_from'); if (qf) qf.value = todayVN();
    const qd = document.getElementById('qi_deadline'); if (qd) qd.value = '';
    const dang = document.getElementById('qi_dang')?.value || 'url';
    const btnParse = document.getElementById('qi_btn_parse');
    const btnParseUrl = document.getElementById('qi_btn_parse_url');
    if (btnParse) btnParse.style.display = dang === 'url' ? 'none' : 'inline-flex';
    if (btnParseUrl) btnParseUrl.style.display = dang === 'url' ? 'inline-flex' : 'none';
  },
  goBack: function() {
    document.getElementById('qi_step1').style.display = 'block';
    document.getElementById('qi_step2').style.display = 'none';
    document.getElementById('qi_loading').style.display = 'none';
    const dang = document.getElementById('qi_dang')?.value || 'url';
    document.getElementById('qi_btn_parse').style.display = dang === 'url' ? 'none' : 'inline-flex';
    document.getElementById('qi_btn_parse_url').style.display = dang === 'url' ? 'inline-flex' : 'none';
    document.getElementById('qi_btn_back').style.display = 'none';
    document.getElementById('qi_btn_add').style.display = 'none';
    document.getElementById('qi_error').style.display = 'none';
  },
  onDangChange: function() {
    const dang = document.getElementById('qi_dang')?.value || 'text';
    const hint = document.getElementById('qi_url_hint');
    const btnParse = document.getElementById('qi_btn_parse');
    const btnParseUrl = document.getElementById('qi_btn_parse_url');
    if (hint) hint.style.display = dang === 'url' ? 'block' : 'none';
    if (btnParse) btnParse.style.display = dang === 'url' ? 'none' : 'inline-flex';
    if (btnParseUrl) btnParseUrl.style.display = dang === 'url' ? 'inline-flex' : 'none';
    const stepsRow = document.getElementById('qi_steps_row');
    if (stepsRow) stepsRow.style.display = 'block';
  },
  addDefaultSteps: function() {
    const el = document.getElementById('qi_steps');
    if (!el) return;
    if (!el.value.trim()) {
      el.value = 'Viết trang chủ\nThêm ảnh vào docs\nThêm ảnh vào drive\nThêm ảnh vào bài đăng';
    }
    el.focus();
  },
  parse: async function() {
    const text = (document.getElementById('qi_input').value || '').trim();
    if (!text) {
      const e = document.getElementById('qi_error');
      e.textContent = 'Vui lòng dán nội dung vào!';
      e.style.display = 'block';
      return;
    }
    document.getElementById('qi_step1').style.display = 'none';
    document.getElementById('qi_loading').style.display = 'block';
    document.getElementById('qi_btn_parse').style.display = 'none';
    const person = document.getElementById('qi_person').value;
    const manualTaskName = (document.getElementById('qi_taskname')?.value || '').trim();
    const manualSteps = (document.getElementById('qi_steps')?.value || '').trim();
    await new Promise(r => setTimeout(r, 400));

    const lines = text.split('\n').map(l => l.trim()).filter(l => l);
    const domainPat = /^(https?:\/\/)?[\w.-]+\.[a-zA-Z]{2,10}(\/\S*)?(\s[\s\S]*)?$/i;
    const isStepLine = l => /^(b.{0,5}c\s*\d+|step\s*\d+|\d+\s*[:.)]\s*\w)/i.test(l);

    const domainLines = lines.filter(l => domainPat.test(l));
    const instrLines = lines.filter(l => !domainPat.test(l) && l.length > 2);
    const stepLines = instrLines.filter(l => isStepLine(l));
    const descLines = instrLines.filter(l => !isStepLine(l));
    const fullDesc = descLines.join(' ');

    const detectLoai = s => {
      s = s.toLowerCase();
      if (/tinh g[oọ]n nhanh/.test(s)) return 'Tinh Gọn Nhanh';
      if (/ch[iỉ]\s*vi[eế]t/.test(s)) return 'Chỉ Viết';
      if (/ch[iỉ]\s*[dđ][aă]ng/.test(s)) return 'Chỉ Đăng';
      if (/tinh g[oọ]n/.test(s)) return 'Tinh Gọn';
      return '';
    };
    const detectType = s => {
      s = s.toLowerCase();
      if (/backlink|seo|t[uừ]\s*kh[oó]a|keyword/.test(s)) return 'SEO';
      if (/thi[eế]t k[eế]|design/.test(s)) return 'Thiết kế';
      if (/code|k[yỹ]\s*thu[aậ]t|fix/.test(s)) return 'Kỹ thuật';
      return 'Nội dung';
    };

    const loai = detectLoai(fullDesc);
    const type = detectType(fullDesc);
    const soBai = parseInt((fullDesc.match(/(\d+)\s*bài/i) || [])[1]) || 0;

    const cols = manualSteps ? parseSteps(manualSteps)
               : stepLines.length >= 1 ? parseSteps(stepLines.join('\n'))
               : null;
    const firstColId = cols ? cols[0].id : 'todo';

    const itemLines = domainLines.length > 0 ? lines.filter(l => l.length > 2) : lines.filter(l => l.length > 2);
    const cards = itemLines.map((line, i) => {
      return { id: 'qc' + (cardNextId + i), colId: firstColId, name: line.replace(/^https?:\/\//, ''), desc: '' };
    });
    cardNextId += cards.length;

    let taskName = manualTaskName;
    if (!taskName) {
      if (descLines.filter(l => !isStepLine(l)).length > 0) {
        taskName = descLines.filter(l => !isStepLine(l))[0];
        if (taskName.length > 70) taskName = taskName.slice(0, 70) + '…';
      } else if (domainLines.length > 0) {
        taskName = `${domainLines.length} website${soBai ? ' — ' + soBai + ' bài/web' : ''}`;
      } else {
        taskName = lines[0] || 'Task mới';
      }
    }

    this.parsedTasks = [{
      id: taskNextId,
      name: taskName,
      type, desc: fullDesc, person,
      from: document.getElementById('qi_from')?.value || todayVN(),
      deadline: document.getElementById('qi_deadline')?.value || '',
      priority: document.getElementById('qi_priority')?.value || 'Bình thường',
      team: currentMember === 'hai' ? 'Team 01' : (document.getElementById('qi_team')?.value || 'Team 01'),
      cols, cards,
      _loaiBai: loai, _soBai: soBai,
    }];

    document.getElementById('qi_loading').style.display = 'none';
    document.getElementById('qi_step2').style.display = 'block';
    document.getElementById('qi_count').textContent = '1';
    document.getElementById('qi_btn_back').style.display = 'inline-flex';
    document.getElementById('qi_btn_add').style.display = 'inline-flex';

    const t = this.parsedTasks[0];
    const colList = cols ? cols.map(c => c.label) : ['Cần làm', 'Đang làm', 'Pending', 'Hoàn thành'];
    document.getElementById('qi_preview').innerHTML = `
      <div style="background:var(--t-subtle);border-radius:8px;padding:12px 14px;border:1px solid var(--t-border)">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <span class="badge ${TASK_TYPE_COLORS[t.type] || 'badge-gray'}" style="font-size:11px">${t.type}</span>
          ${t._loaiBai ? `<span class="badge badge-red" style="font-size:11px">${t._loaiBai}</span>` : ''}
          ${t._soBai ? `<span class="badge badge-blue" style="font-size:11px">${t._soBai} bài/web</span>` : ''}
          ${t.person ? `<span class="tag-person ${t.person === 'Hải' ? 'tag-hai' : t.person === 'Hiếu' ? 'tag-hieu' : ''}" style="font-size:11px">${t.person}</span>` : ''}
        </div>
        <div style="margin-bottom:6px">
          <label style="font-size:11px;color:var(--t-fg-muted);display:block;margin-bottom:3px">Tên task</label>
          <input type="text" value="${t.name.replace(/"/g, '&quot;')}" oninput="TaskImporter.parsedTasks[0].name=this.value"
            style="width:100%;font-size:14px;font-weight:600;border:1px solid var(--t-border);background-color:var(--t-canvas);color:var(--t-fg);border-radius:6px;padding:6px 8px;box-sizing:border-box">
        </div>
        <div style="margin-bottom:10px;font-size:11px;color:var(--t-fg-muted)">
          Kanban: <b style="color:var(--t-fg)">${colList.join(' → ')}</b>
        </div>
        <div style="font-size:12px;font-weight:500;margin-bottom:6px;color:var(--t-fg)">Task con (${t.cards.length} thẻ — vào cột "${colList[0]}")</div>
        <div data-cards style="display:flex;flex-direction:column;gap:4px">
          ${t.cards.map((c, i) => `
            <div style="display:flex;align-items:center;gap:6px;background-color:var(--t-canvas);border-radius:5px;padding:5px 8px;border:1px solid var(--t-border)">
              <span style="font-size:11px;color:var(--t-fg-muted);min-width:20px">${i + 1}.</span>
              <input type="text" value="${c.name.replace(/"/g, '&quot;')}" 
                oninput="TaskImporter.parsedTasks[0].cards[${i}].name=this.value"
                style="flex:1;font-size:12px;border:none;outline:none;background:transparent;color:var(--t-fg)">
              <button onclick="TaskImporter.parsedTasks[0].cards.splice(${i},1);TaskImporter.repreview()" 
                style="background:none;border:none;cursor:pointer;color:var(--t-fg-muted);font-size:14px;padding:0 2px">&#10005;</button>
            </div>`).join('')}
        </div>
      </div>`;
  },
  repreview: function() {
    const t = this.parsedTasks[0];
    if (!t) return;
    const cardsHtml = t.cards.map((c, i) => `
      <div style="display:flex;align-items:center;gap:6px;background-color:var(--t-canvas);border-radius:5px;padding:5px 8px;border:1px solid var(--t-border)">
        <span style="font-size:11px;color:var(--t-fg-muted);min-width:20px">${i + 1}.</span>
        <input type="text" value="${c.name.replace(/"/g, '&quot;')}" 
          oninput="TaskImporter.parsedTasks[0].cards[${i}].name=this.value"
          style="flex:1;font-size:12px;border:none;outline:none;background:transparent;color:var(--t-fg)">
        <button onclick="TaskImporter.parsedTasks[0].cards.splice(${i},1);TaskImporter.repreview()" 
          style="background:none;border:none;cursor:pointer;color:var(--t-fg-muted);font-size:14px;padding:0 2px">&#10005;</button>
      </div>`).join('');
    const cardList = document.getElementById('qi_preview').querySelector('[data-cards]');
    if (cardList) cardList.innerHTML = cardsHtml;
  },
  parseUrl: function() {
    const raw = (document.getElementById('qi_input')?.value || '');
    const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);
    const urls = lines.map(extractUrlFromLine).filter(Boolean);
    if (!urls.length) {
      const err = document.getElementById('qi_error');
      if (err) {
        err.textContent = 'Không tìm thấy URL hợp lệ trong nội dung dán vào.';
        err.style.display = 'block';
      }
      return;
    }
    const err = document.getElementById('qi_error'); if (err) err.style.display = 'none';

    let taskName = (document.getElementById('qi_taskname')?.value || '').trim() || `Task URL (${urls.length} link)`;
    const person = document.getElementById('qi_person')?.value || '';
    const from = document.getElementById('qi_from')?.value || todayVN();
    const deadline = document.getElementById('qi_deadline')?.value || '';
    const priority = document.getElementById('qi_priority')?.value || 'Bình thường';
    const team = document.getElementById('qi_team')?.value || 'Team 01';

    const manualSteps = (document.getElementById('qi_steps')?.value || '').trim();
    const cols = manualSteps ? parseSteps(manualSteps) : null;
    const firstColId = cols ? cols[0].id : 'todo';
    const startId = cardNextId;
    cardNextId += urls.length;
    this.parsedTasks = [{
      name: taskName, person, type: 'SEO', dang: 'url',
      from, deadline, desc: '', priority, team,
      cols,
      cards: urls.map((u, i) => ({ id: 'qcu' + (startId + i), colId: firstColId, name: u, desc: '' }))
    }];

    document.getElementById('qi_step1').style.display = 'none';
    document.getElementById('qi_step2').style.display = 'block';
    document.getElementById('qi_btn_parse_url').style.display = 'none';
    document.getElementById('qi_btn_back').style.display = 'inline-flex';
    document.getElementById('qi_btn_add').style.display = 'inline-flex';
    document.getElementById('qi_count').textContent = 1;

    const t = this.parsedTasks[0];
    const inKho = t.cards.filter(card => {
      const q = card.name.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
      return websites.some(w => {
        const wu = (w.url || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
        return wu === q || wu.includes(q) || q.includes(wu);
      });
    }).length;

    document.getElementById('qi_preview').innerHTML = `
      <div style="background:var(--t-subtle);border-radius:8px;padding:12px 14px;margin-bottom:10px;border:1px solid var(--t-border)">
        <div style="font-size:13px;font-weight:600;margin-bottom:8px;color:var(--t-fg3)">${t.name}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <span style="font-size:12px;background:rgba(46,160,67,0.15);border:1px solid rgba(46,160,67,0.3);border-radius:20px;padding:2px 10px;color:#56d364">✅ Trong kho: ${inKho}</span>
          <span style="font-size:12px;background:rgba(248,81,73,0.15);border:1px solid rgba(248,81,73,0.3);border-radius:20px;padding:2px 10px;color:var(--t-danger)">🔍 Chưa có: ${t.cards.length - inKho}</span>
          <span style="font-size:12px;background:rgba(56,139,253,0.15);border:1px solid rgba(56,139,253,0.3);border-radius:20px;padding:2px 10px;color:var(--t-accent)">Tổng: ${t.cards.length} URL</span>
        </div>
        <div data-cards style="display:flex;flex-direction:column;gap:5px;max-height:300px;overflow-y:auto">
          ${t.cards.map((card, i) => {
            const url = card.name;
            const q = url.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
            const ws = websites.find(w => {
              const wu = (w.url || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
              return wu === q || wu.includes(q) || q.includes(wu);
            });
            const icon = ws ? (WS_STATUS_ICON[ws.status] || '✅') : '🔍';
            const tip = ws ? (ws.brand + ' — ' + ws.status) : 'Chưa có trong kho';
            const tipColor = icon === '✅' ? '#56d364' : icon === '🔍' ? 'var(--t-fg-muted)' : 'var(--t-danger)';
            return `<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;background-color:var(--t-canvas);border-radius:6px;border:1px solid var(--t-border)">
              <span style="font-size:14px" title="${tip}">${icon}</span>
              <span style="flex:1;font-size:12px;color:var(--t-fg)">${url}</span>
              <span style="font-size:11px;color:${tipColor}">${tip}</span>
              <button onclick="TaskImporter.parsedTasks[0].cards.splice(${i},1);TaskImporter.repreviewUrl()" 
                style="background:none;border:none;cursor:pointer;color:var(--t-fg-muted);font-size:14px;padding:0 2px">✕</button>
            </div>`;
          }).join('')}
        </div>
      </div>`;
  },
  repreviewUrl: function() {
    const t = this.parsedTasks[0];
    if (!t) return;
    const inKho = t.cards.filter(card => {
      const q = card.name.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
      return websites.some(w => {
        const wu = (w.url || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
        return wu === q || wu.includes(q) || q.includes(wu);
      });
    }).length;
    const container = document.getElementById('qi_preview');
    if (container) {
      const summaryBadges = container.querySelector('[style*="display:flex;gap:8px"]');
      if (summaryBadges) {
        summaryBadges.innerHTML = `
          <span style="font-size:12px;background:rgba(46,160,67,0.15);border:1px solid rgba(46,160,67,0.3);border-radius:20px;padding:2px 10px;color:#56d364">✅ Trong kho: ${inKho}</span>
          <span style="font-size:12px;background:rgba(248,81,73,0.15);border:1px solid rgba(248,81,73,0.3);border-radius:20px;padding:2px 10px;color:var(--t-danger)">🔍 Chưa có: ${t.cards.length - inKho}</span>
          <span style="font-size:12px;background:rgba(56,139,253,0.15);border:1px solid rgba(56,139,253,0.3);border-radius:20px;padding:2px 10px;color:var(--t-accent)">Tổng: ${t.cards.length} URL</span>`;
      }
      const cardList = container.querySelector('[data-cards]');
      if (cardList) {
        cardList.innerHTML = t.cards.map((card, i) => {
          const url = card.name;
          const q = url.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
          const ws = websites.find(w => {
            const wu = (w.url || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
            return wu === q || wu.includes(q) || q.includes(wu);
          });
          const icon = ws ? (WS_STATUS_ICON[ws.status] || '✅') : '🔍';
          const tip = ws ? (ws.brand + ' — ' + ws.status) : 'Chưa có trong kho';
          const tipColor = icon === '✅' ? '#56d364' : icon === '🔍' ? 'var(--t-fg-muted)' : 'var(--t-danger)';
          return `<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;background-color:var(--t-canvas);border-radius:6px;border:1px solid var(--t-border)">
            <span style="font-size:14px" title="${tip}">${icon}</span>
            <span style="flex:1;font-size:12px;color:var(--t-fg)">${url}</span>
            <span style="font-size:11px;color:${tipColor}">${tip}</span>
            <button onclick="TaskImporter.parsedTasks[0].cards.splice(${i},1);TaskImporter.repreviewUrl()" 
              style="background:none;border:none;cursor:pointer;color:var(--t-fg-muted);font-size:14px;padding:0 2px">✕</button>
          </div>`;
        }).join('');
      }
    }
  },
  addAll: function() {
    if (!this.parsedTasks.length) return;
    const t = this.parsedTasks[0];
    const newTask = {
      id: taskNextId++,
      name: t.name,
      person: t.person || '',
      type: t.type || 'SEO',
      dang: t.dang || 'url',
      from: t.from || todayVN(),
      deadline: t.deadline || '',
      desc: t.desc || '',
      priority: t.priority || 'Bình thường',
      team: t.team || 'Team 01',
      cols: t.cols || null,
      cards: (t.cards || []).map(c => ({ ...c })),
    };
    tasks.push(newTask);
    document.getElementById('quickImportModal').classList.remove('open');
    document.getElementById('quickImportModal').style.display = 'none';
    this.resetForm();
    renderTasksOverview(); renderRecurringTasks();
    saveAppData();
    toast(`&#10003; Đã thêm task "${newTask.name}" với ${newTask.cards.length} thẻ con!`);
  }
};

// Event delegation listener for #page-tasks to open TaskImporter modal
document.getElementById('page-tasks')?.addEventListener('click', function(event) {
  const importBtn = event.target.closest('[data-action="import-message"]');
  if (importBtn) {
    event.preventDefault();
    if (typeof TaskImporter.open === 'function') {
      TaskImporter.open();
    }
  }
});

window.validateAdminPassword = function(inputPassword) {
  try {
    const pws = JSON.parse(localStorage.getItem('wt_passwords') || '{}');
    return inputPassword === pws['admin'];
  } catch(e) {
    return false;
  }
};

// ===== V94 AUTO-FILL 301 AND SECURE TRIGGERFLOW =====
function openAdd301ForParent(parentId, parentUrl) {
  if (typeof openWebsiteForm === 'function') openWebsiteForm(null);
  const wfIs301 = document.getElementById('wf_is301');
  if (wfIs301) {
    wfIs301.checked = true;
    if (typeof wfToggle301 === 'function') wfToggle301();
  }
  if (websites.some(x => x.id === parentId)) { wf301SelectSource(parentId); return; }
  const wfSourceUrl = document.getElementById('wf_source_url');
  if (wfSourceUrl) wfSourceUrl.value = parentUrl;
}

function triggerFlow(siteUrl) {
  const toolsBaseUrl = 'https://gsc-bulk-tool.nthieucloud.shop';
  const sessionToken = sessionStorage.getItem('wt_session_admin') === 'true' ? 'secure_admin_active' : 'guest';
  const targetUrl = `${toolsBaseUrl}?flow_url=${encodeURIComponent(siteUrl)}&auth_token=${encodeURIComponent(sessionToken)}`;
  
  window.open(targetUrl, '_blank', 'noopener,noreferrer');
}

// ==========================================
// TÍNH NĂNG IMPORT WEBSITE (KHÔI PHỤC & TỐI ƯU)
// ==========================================
let _wsImpMode = 'normal';

function openWsImportModal(){
  const modal = document.getElementById('wsImportModal');
  if(!modal) return;
  modal.style.display = 'flex';
  
  const textInput = document.getElementById('wsImportText');
  if(textInput) textInput.value = '';
  
  const preview = document.getElementById('wsImportPreview');
  if(preview) {
    preview.style.display = 'none';
    preview.innerHTML = '';
  }
  
  const fileLabel = document.getElementById('wsImportFileName');
  if(fileLabel) fileLabel.textContent = '';
  
  const fileInput = document.getElementById('wsImportFile');
  if(fileInput) fileInput.value = '';
}

function closeWsImportModal(){
  const modal = document.getElementById('wsImportModal');
  if(modal) modal.style.display = 'none';
}

function wsImpSwitchTab(mode){
  _wsImpMode = mode;
  const tabN = document.getElementById('wsImpTabNormal');
  const tab3 = document.getElementById('wsImpTab301');
  const panN = document.getElementById('wsImpPanelNormal');
  const pan3 = document.getElementById('wsImpPanel301');
  const btnN = document.getElementById('wsImportRunBtn');
  const btn3 = document.getElementById('wsImport301RunBtn');
  
  if(!tabN || !tab3 || !panN || !pan3 || !btnN || !btn3) return;

  if(mode === '301'){
    tab3.style.borderBottomColor = '#6c5ce7';
    tab3.style.color = '#a29bfe';
    tab3.style.fontWeight = '600';
    
    tabN.style.borderBottomColor = 'transparent';
    tabN.style.color = 'var(--text-muted)';
    tabN.style.fontWeight = '500';
    
    panN.style.display = 'none';
    pan3.style.display = 'block';
    
    btnN.style.display = 'none';
    btn3.style.display = 'inline-flex';
  } else {
    tabN.style.borderBottomColor = 'var(--red)';
    tabN.style.color = 'var(--red)';
    tabN.style.fontWeight = '600';
    
    tab3.style.borderBottomColor = 'transparent';
    tab3.style.color = 'var(--text-muted)';
    tab3.style.fontWeight = '500';
    
    panN.style.display = 'block';
    pan3.style.display = 'none';
    
    btnN.style.display = 'inline-flex';
    btn3.style.display = 'none';
  }
  
  const preview = document.getElementById('wsImportPreview');
  if(preview) preview.style.display = 'none';
}

function wsImportReadFile(input){
  const file = input.files[0];
  if(!file) return;
  
  const fileLabel = document.getElementById('wsImportFileName');
  if(fileLabel) fileLabel.textContent = file.name;
  
  const reader = new FileReader();
  reader.onload = e => {
    const textInput = document.getElementById('wsImportText');
    if(textInput) {
      textInput.value = e.target.result;
      wsImportPreview();
    }
  };
  reader.readAsText(file);
}

function wsImportParseLines(){
  const textInput = document.getElementById('wsImportText');
  const raw = textInput ? textInput.value.trim() : '';
  if(!raw) return [];
  
  const lines = raw.split('\n').map(l=>l.trim()).filter(l=>l);
  
  const teamEl = document.getElementById('wsImportTeam');
  const ownerEl = document.getElementById('wsImportOwner');
  const statusEl = document.getElementById('wsImportStatus');
  
  const team = teamEl ? teamEl.value : 'Team 01';
  const owner = ownerEl ? ownerEl.value : 'Công ty';
  const status = statusEl ? statusEl.value : 'Tốt';
  
  const results = [];
  
  lines.forEach(line=>{
    const sep = line.includes('|') ? '|' : ',';
    const parts = line.split(sep).map(p=>p.trim());
    
    if(parts.length > 1){
      // Định dạng nhiều cột: brand, url, admin, account, password, status, team, appwppass
      // Yêu cầu tối thiểu 7 cột (index từ 0 đến 6)
      if(parts.length < 7) return; 
      
      const brand = parts[0];
      const url = normalizeUrl(parts[1]);
      const admin = normalizeAdmin(parts[2]);
      const account = parts[3];
      const password = parts[4];
      const statusVal = parts[5];
      let teamRaw = parts[6];
      
      // Các trường bắt buộc phải đầy đủ (không được rỗng)
      if(!brand || !url || !admin || !account || !password || !statusVal || !teamRaw) return;
      
      teamRaw = resolveTeamId(teamRaw);
      
      const appwppass = parts[7] || ''; // Tuỳ chọn, nếu không có để trống
      
      results.push({
        brand,
        url,
        admin,
        account,
        password,
        appwppass,
        status: statusVal,
        team: teamRaw,
        owner: owner,
        group: '',
        note: ''
      });
    } else {
      // Định dạng 1 cột: Chỉ chứa URL
      const urlRaw = parts[0];
      if(!urlRaw) return;
      
      const url = normalizeUrl(urlRaw);
      const domain = url.split('/')[0];
      let brand = domain.replace(/^www\./, '').split('.')[0];
      brand = brand.charAt(0).toUpperCase() + brand.slice(1);
      
      let teamRaw = team;
      teamRaw = resolveTeamId(teamRaw);
      
      results.push({
        brand,
        url,
        admin: '',
        account: '',
        password: '',
        appwppass: '',
        status,
        team: teamRaw,
        owner: owner,
        group: '',
        note: ''
      });
    }
  });
  
  return results;
}

function wsImportPreview(){
  const items = wsImportParseLines();
  const el = document.getElementById('wsImportPreview');
  if(!el) return;
  if(!items.length){ el.style.display = 'none'; return; }
  
  el.style.display = 'block';
  el.innerHTML = '<div style="font-weight:600;margin-bottom:6px;color:var(--t-fg3)">Đang tải cấu trúc dữ liệu (' + items.length + ' website):</div>'
    + items.map(w=>`<div style="padding:4px 0;border-bottom:1px solid var(--t-border);display:flex;justify-content:space-between"><span style="font-weight:500;color:var(--t-fg)">${wstBrandHtml(w)}</span><span style="color:var(--blue)">${wstUrlHtml(w)}</span></div>`).join('');
}

// Bổ sung sự kiện cập nhật preview khi gõ text
document.addEventListener('DOMContentLoaded', () => {
  const wsText = document.getElementById('wsImportText');
  if (wsText) {
    wsText.addEventListener('input', wsImportPreview);
  }
});

function wsImportRun(){
  const items = wsImportParseLines();
  if(!items.length){ toast('Không có dữ liệu để import!','#e74c3c'); return; }

  const toAdd = [];
  const toDup = [];
  
  items.forEach(w=>{
    if(!w.url && !w.brand) return;
    const dup = websites.find(x=>
      w.url && x.url && x.url.replace(/\/$/,'') === w.url.replace(/\/$/,'')
    );
    if(dup) toDup.push({item:w, dup});
    else toAdd.push(w);
  });

  let replaceAll = false;
  if(toDup.length){
    const names = toDup.map(d=>'• '+d.dup.brand+' ('+d.dup.url+')').join('\n');
    const msg = toDup.length + ' website đã tồn tại trong hệ thống:\n' + names + '\n\nBấm OK để thay thế dữ liệu trùng lặp\nBấm Cancel để bỏ qua website trùng lặp.';
    replaceAll = confirm(msg);
  }

  let added = 0, replaced = 0, skipped = 0;
  toAdd.forEach(w=>{ 
    websites.push({...w, id: wsNextId++}); 
    added++; 
  });
  
  toDup.forEach(({item:w, dup})=>{
    if(replaceAll){
      const i = websites.findIndex(x=>x.id === dup.id);
      if(i >= 0){ 
        websites[i] = {...w, id: dup.id}; 
        replaced++; 
      }
    } else { 
      skipped++; 
    }
  });

  saveAppData(); 
  renderWebsites(); 
  autoFillAnchors(); 
  updateWsIcons();
  closeWsImportModal();
  
  let msg = '✓ Nhập dữ liệu hoàn tất: ' + added + ' thêm mới';
  if(replaced) msg += ', ' + replaced + ' cập nhật';
  if(skipped) msg += ', ' + skipped + ' bỏ qua';
  toast(msg);
}

function wsImport301Run(){
  const rawSource = document.getElementById('wsImport301Source')?.value.trim();
  const rawTarget = document.getElementById('wsImport301Target')?.value.trim();
  
  if(!rawSource || !rawTarget){ toast('Vui lòng dán URL vào cả 2 cột!','#e74c3c'); return; }
  
  const sourceLines = rawSource.split('\n').map(l=>l.trim()).filter(l=>l);
  const targetLines = rawTarget.split('\n').map(l=>l.trim()).filter(l=>l);
  
  if(sourceLines.length !== targetLines.length){
    toast('Số lượng dòng của 2 cột không khớp nhau! Gốc: '+sourceLines.length+', Target: '+targetLines.length,'#e74c3c');
    return;
  }
  
  const teamSelectVal = document.getElementById('wsImportTeam')?.value || 'Team 01';
  const ownerSelectVal = document.getElementById('wsImportOwner')?.value || 'Công ty';
  const status = document.getElementById('wsImportStatus')?.value || 'Tốt';
  
  let team = teamSelectVal;
  team = resolveTeamId(team);
  
  let owner = ownerSelectVal;
  if (owner === 'Hải' || owner === 'Hiếu') owner = 'admin';

  let added = 0, updated = 0, skipped = 0, notFound = [];
  
  for(let i = 0; i < sourceLines.length; i++){
    const sourceUrlRaw = normalizeUrl(sourceLines[i]);
    const newUrlRaw = normalizeUrl(targetLines[i]);
    const sourceDomain = sourceUrlRaw.split('/')[0];
    const newDomain = newUrlRaw.split('/')[0];

    const source = websites.find(x=> x.url && (
      x.url.replace(/\/$/,'') === sourceDomain.replace(/\/$/,'') ||
      x.url.replace(/\/$/,'') === sourceUrlRaw.replace(/\/$/,'')
    ));

    const dupCheck = websites.find(x=> x.url && x.url.replace(/\/$/,'') === newDomain.replace(/\/$/,''));

    if(dupCheck){
      // Nếu đã tồn tại nhưng chưa phải 301 -> cập nhật thành 301
      if(!dupCheck.is301 || !dupCheck.sourceUrl){
        websites.splice(websites.indexOf(dupCheck), 1);
        websites.push(dupCheck);
        dupCheck.is301 = true;
        dupCheck.sourceUrl = sourceDomain;
        dupCheck.c301At = Date.now();
        if(source){
          dupCheck.brand = source.brand;
          dupCheck.admin = source.admin || '';
          dupCheck.account = source.account || '';
          dupCheck.password = source.password || '';
          dupCheck.status = source.status || status;
          dupCheck.team = source.team || team;
          dupCheck.owner = source.owner || owner;
        }
        updated++;
      } else {
        // Đã là 301 rồi -> bỏ qua
        skipped++;
      }
      continue;
    }

    let newBrand = newDomain.replace(/^www\./, '').split('.')[0];
    newBrand = newBrand.charAt(0).toUpperCase() + newBrand.slice(1);

    const entry = {
      id: wsNextId++,
      brand: source ? source.brand : newBrand,
      url: newDomain,
      admin: source ? (source.admin||'') : '',
      account: source ? (source.account||'') : '',
      password: source ? (source.password||'') : '',
      status: status,
      team: source ? (source.team||team) : team,
      owner: source ? (source.owner||owner) : owner,
      group: source ? (source.group||'') : '',
      note: '301 từ ' + sourceDomain,
      is301: true,
      sourceUrl: sourceDomain,
      c301At: Date.now()
    };

    websites.push(entry);
    added++;
    if(!source) notFound.push(sourceDomain);
  }

  saveAppData(); 
  renderWebsites(); 
  autoFillAnchors(); 
  updateWsIcons();
  closeWsImportModal();

  let msg = '✓ Nhập 301 hoàn tất: ' + added + ' thêm mới';
  if(updated) msg += ', ' + updated + ' cập nhật thành 301';
  if(skipped) msg += ', ' + skipped + ' bỏ qua (đã là 301)';
  if(notFound.length) msg += '. ⚠ ' + notFound.length + ' website gốc không khớp dữ liệu trong kho';
  toast(msg);
}


// =====================================================================
// GOOGLE SEARCH CONSOLE CONTROLLER (Bulletproof Spec v5.0)
// =====================================================================
let _gscCache = {};
let _gscActiveSiteId = null;
let _gscActiveTab = 'perf'; // 'perf' | 'queries' | 'pages'
let _gscChartInstance = null;

// Normalize URL helper
function wstNormalizeUrl(v) {
  let url = (v || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  url = url.replace(/^sc-domain:/i, '');
  return url.toLowerCase();
}

// Trace redirect chain backward (C -> B -> A)
function getWstRedirectChainBackward(site, depth = 0, visited = new Set()) {
  if (depth > 5 || !site || visited.has(site.id)) return [];
  visited.add(site.id);
  const chain = [site];
  
  if (site.is301 && site.sourceUrl) {
    const parentNorm = wstNormalizeUrl(site.sourceUrl);
    const parent = websites.find(w => {
      if (w.id === site.id) return false;
      return wstNormalizeUrl(w.url) === parentNorm;
    });
    if (parent) {
      chain.push(...getWstRedirectChainBackward(parent, depth + 1, visited));
    }
  }
  return chain;
}

// Sanitize websites to strip raw passwords
function sanitizeWebsitesForApi(rawWebsites) {
  if (!Array.isArray(rawWebsites)) return [];
  return rawWebsites.map(w => ({
    id: w.id,
    url: w.url,
    brand: w.brand,
    is301: !!w.is301,
    sourceUrl: w.sourceUrl || '',
    gscPropertyUrl: w.gscPropertyUrl || ''
  }));
}

// Load GSC Cache from Firebase RTDB
async function loadGscCache() {
  try {
    if (!window._fbDb || typeof firebase === 'undefined') return;
    const auth = firebase.auth();
    if (!auth.currentUser) {
      await new Promise(resolve => { const off = auth.onAuthStateChanged(u => { if (u) { off(); resolve(); } }); });
    }
    const snap = await window._fbDb.ref('gsc_cache').once('value');
    _gscCache = snap.val() || {};
    renderWsTrack();
  } catch (err) {
    console.error('Failed to load GSC Cache:', err);
  }
}

// =====================================================================
// GSC AUTO-SYNC ENGINE (Client-side Direct API v1.0)
// =====================================================================

// Cập nhật giao diện Badge trạng thái
function wstSetGscBadge(state, progress) {
  const badge = document.getElementById('gscSyncBadge');
  if (!badge) return;
  badge.style.display = 'inline-flex';
  const styles = {
    ready:    { text: '☁️ GSC: Sẵn sàng',         color: 'var(--t-fg-muted)', bg: 'rgba(139,148,158,0.1)', border: 'rgba(139,148,158,0.2)' },
    syncing:  { text: `🔄 Đang đồng bộ... (${progress||''})`, color: 'var(--t-accent)', bg: 'rgba(88,166,255,0.1)', border: 'rgba(88,166,255,0.3)' },
    done:     { text: '✅ GSC: Đã cập nhật',        color: 'var(--t-success)', bg: 'rgba(63,185,80,0.1)',  border: 'rgba(63,185,80,0.3)' },
    noscope:  { text: '⚠️ GSC: Thiếu quyền',        color: 'var(--t-warn)', bg: 'rgba(210,153,34,0.1)', border: 'rgba(210,153,34,0.3)' },
    nomatch:  { text: 'ℹ️ GSC: 0 web trùng khớp',   color: 'var(--t-fg-muted)', bg: 'rgba(139,148,158,0.1)', border: 'rgba(139,148,158,0.2)' },
    expired:  { text: '⚠️ GSC: Hết hạn token',      color: 'var(--t-warn)', bg: 'rgba(210,153,34,0.1)', border: 'rgba(210,153,34,0.3)' },
    error:    { text: '❌ GSC: Lỗi kết nối',        color: 'var(--t-danger)', bg: 'rgba(248,81,73,0.1)',  border: 'rgba(248,81,73,0.3)' }
  };
  const s = styles[state] || styles.ready;
  badge.textContent = s.text;
  badge.style.color = s.color;
  badge.style.background = s.bg;
  badge.style.borderColor = s.border;
}

// Gia hạn token hoặc đồng bộ lại khi người dùng click vào badge
async function wstTriggerGscReauth() {
  const badge = document.getElementById('gscSyncBadge');
  const currentText = badge ? badge.textContent : '';
  const token = sessionStorage.getItem('gsc_access_token');
  
  const isErrState = currentText.includes('Hết hạn') || currentText.includes('Thiếu quyền') || currentText.includes('Lỗi');
  
  if (!isErrState) {
    if (token) {
      if (confirm('Tài khoản GSC của bạn đã được đồng bộ hôm nay. Bạn có muốn đồng bộ lại dữ liệu GSC trong ngày hôm nay không?')) {
        await wstSyncGscRealtime(token, true);
      }
      return;
    }
  }

  // Đăng nhập Firebase popup (giống đăng nhập dashboard — client OAuth này đã khai báo domain);
  // chỉ khi trình duyệt chặn popup (AdsPower) mới quay về luồng chuyển trang.
  const tk = await wstGscPopupLogin({ type: 'global_sync' });
  if (tk) await wstSyncGscRealtime(tk, true);
}

// Đăng nhập Google lấy token GSC (đủ 3 quyền) bằng Firebase signInWithPopup.
// Trả token, hoặc null (người dùng đóng popup / lỗi). Popup bị chặn -> chuyển sang luồng redirect cũ với pendingState.
// PHẢI gọi ngay trong sự kiện click (trước mọi await) để trình duyệt không chặn popup.
async function wstGscPopupLogin(pendingState) {
  const scopes = [
    'https://www.googleapis.com/auth/webmasters.readonly',
    'https://www.googleapis.com/auth/webmasters',
    'https://www.googleapis.com/auth/siteverification'
  ];
  try {
    const provider = new firebase.auth.GoogleAuthProvider();
    scopes.forEach(sc => provider.addScope(sc));
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await firebase.auth().signInWithPopup(provider);
    const tk = result && result.credential && result.credential.accessToken;
    if (!tk) return null;
    sessionStorage.setItem('gsc_access_token', tk);
    sessionStorage.removeItem('gsc_user_sites');
    if (result.user && result.user.email) sessionStorage.setItem('gsc_user_email', result.user.email);
    wstSetGscBadge('done');
    if (typeof wstGscVerifiedBackfill === 'function') wstGscVerifiedBackfill();   // lần đầu có token: đối chiếu tích xanh web gốc
    return tk;
  } catch (e) {
    if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) {
      wstInitiateDirectGoogleOAuth(scopes, pendingState);
      return null;
    }
    if (e && (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request')) return null;
    alert('Lỗi đăng nhập Google: ' + (e && e.message || e));
    return null;
  }
}

// Hàm đồng bộ chính — chạy tự động sau khi đăng nhập Google
async function wstSyncGscRealtime(token, force = false) {
  const accessToken = token || sessionStorage.getItem('gsc_access_token');
  if (!accessToken) {
    wstSetGscBadge('noscope');
    return;
  }

  const today = todayVN();
  const lastSync = localStorage.getItem('gsc_last_global_sync_date');
  if (!force && lastSync === today) {
    console.log('[GSC Auto-Sync] Đã đồng bộ hôm nay. Bỏ qua tự động đồng bộ.');
    wstSetGscBadge('done');
    return;
  }

  // Hiện Badge trạng thái đang đồng bộ
  wstSetGscBadge('syncing', '...');

  let waitCount = 0;
  while (!window._fbDataLoaded && waitCount < 30) {
    await new Promise(r => setTimeout(r, 500));
    waitCount++;
  }

  try {
    // Bước 1: Lấy danh sách tất cả site trong tài khoản GSC của người dùng
    const sitesRes = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });

    if (sitesRes.status === 401) {
      sessionStorage.removeItem('gsc_access_token');
      wstSetGscBadge('expired');
      return;
    }
    if (!sitesRes.ok) {
      wstSetGscBadge('error');
      return;
    }

    const sitesData = await sitesRes.json();
    const gscSites = (sitesData.siteEntry || []).map(s => ({
      siteUrl: s.siteUrl,
      normalized: wstNormalizeUrl(s.siteUrl)
    }));

    if (gscSites.length === 0) {
      wstSetGscBadge('nomatch');
      localStorage.setItem('gsc_last_global_sync_date', todayVN());
      return;
    }

    // Bước 2: Lấy tất cả website đang tracking, dùng URL 301 hiện tại để match
    const trackedWs = siteTracking.map(s => websites.find(w => w.id === s.wsId)).filter(Boolean).filter(w => !wstIsCMB(w));   // CMB: không cào GSC

    const allDomains = trackedWs.map(w => {
      // Tìm URL 301 mới nhất (con 301 cuối cùng), nếu không có thì dùng URL gốc
      const kids = websites.filter(x => x.is301 && x.sourceUrl &&
        (x.sourceUrl === w.url || x.sourceUrl === (w.url || '').replace(/\/$/, '')));
      const latest301 = kids.length ? kids[kids.length - 1] : null;
      const matchUrl = latest301 ? (latest301.url || latest301.sourceUrl || w.url) : (w.url || '');
      return {
        id: w.id,
        normalized: wstNormalizeUrl(matchUrl),
        original: matchUrl,
        home: wstCurrentUrl(w),
        current301Url: latest301 ? matchUrl : null
      };
    }).filter(d => d.normalized);

    // Bước 3: Đối chiếu (match) domain
    const matched = [];
    allDomains.forEach(d => {
      const hit = gscSites.find(g => g.normalized === d.normalized || g.normalized.endsWith('.' + d.normalized) || d.normalized.endsWith('.' + g.normalized));
      const hn = wstNormalizeUrl(d.home || '');
      const hp = hn ? gscSites.find(g => g.normalized === hn || g.normalized.endsWith('.' + hn) || hn.endsWith('.' + g.normalized)) : null;
      if (hit) matched.push({ siteId: d.id, siteUrl: hit.siteUrl, home: hp ? d.home : '', homeProp: hp ? hp.siteUrl : '' });
    });

    // Cập nhật trạng thái kết nối GSC
    const currentEmail = sessionStorage.getItem('gsc_user_email') || (typeof firebase !== 'undefined' && firebase.auth().currentUser ? firebase.auth().currentUser.email : '') || 'konheodat01@gmail.com';
    if (currentEmail) {
      sessionStorage.setItem('gsc_user_email', currentEmail);
      allDomains.forEach(d => {
        const siteObj = getWstSite(d.id);
        if (siteObj) {
          const isMatched = matched.some(m => m.siteId === d.id);
          if (isMatched) {
            siteObj.gscConnectionStatus = 'connected';
            siteObj.gscEmail = currentEmail;
            siteObj.gscMatchedUrl = d.original;
          } else {
            if (siteObj.gscEmail === currentEmail && siteObj.gscConnectionStatus === 'connected') {
              siteObj.gscConnectionStatus = 'disconnected';
            }
          }
        }
      });
      saveWsTrack();
    }


    if (matched.length === 0) {
      wstSetGscBadge('nomatch');
      localStorage.setItem('gsc_last_global_sync_date', todayVN());
      return;
    }

    // Bước 4: Lấy dữ liệu Search Analytics cho từng domain khớp (theo đợt, có delay nhỏ)
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 28);
    const fmt = d => d.toISOString().split('T')[0];

    let done = 0;
    const updates = {};
    let skipped = 0;
    
    let report = {
      totalScanned: matched.length,
      totalSuccess: 0,
      notOnGsc: [],
      rateLimitAnalytics: [],
      rateLimitInspect: [],
      onGscNotOnTool: []
    };
    
    // Tìm các web trên tool nhưng không có trên GSC
    allDomains.forEach(d => {
      const isMatched = matched.some(m => m.siteId === d.id);
      if (!isMatched) report.notOnGsc.push({ id: d.id, url: d.original });
    });
    
    // Tìm các web trên GSC nhưng không tracking trên Tool
    gscSites.forEach(g => {
      const isTracked = allDomains.some(d => d.normalized === g.normalized || g.normalized.endsWith('.'+d.normalized) || d.normalized.endsWith('.'+g.normalized));
      if (!isTracked) report.onGscNotOnTool.push(g.siteUrl);
    });

    for (const item of matched) {
      wstSetGscBadge('syncing', `${done}/${matched.length}`);
      try {
        const analyticsRes = await fetch(
          `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(item.siteUrl)}/searchAnalytics/query`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              startDate: fmt(startDate),
              endDate: fmt(endDate),
              dimensions: ['date'],
              dataState: 'all',
              rowLimit: 28
            })
          }
        );

        if (analyticsRes.status === 401) {
          sessionStorage.removeItem('gsc_access_token');
          wstSetGscBadge('expired');
          return;
        }
        
        if (analyticsRes.status === 429) {
          report.rateLimitAnalytics.push(item.siteUrl);
        }

        if (analyticsRes.ok) {
          const analyticsData = await analyticsRes.json();
          const rows = analyticsData.rows || [];
          const performanceHistory = rows.map(r => ({
            date:        r.keys[0],
            clicks:      r.clicks || 0,
            impressions: r.impressions || 0,
            position:    r.position || 0,
            ctr:         r.ctr || 0
          }));
          
          let indexedStatus = '';
          const totalImps = performanceHistory.reduce((sum, r) => sum + (r.impressions || 0), 0);
          const homeImps = (totalImps > 0 && item.home) ? await wstGscHomeImps(item.homeProp, item.home, fmt(startDate), fmt(endDate), accessToken) : 0;

          if (homeImps > 0) {
            indexedStatus = 'Đã index';
          } else if (item.home) {
            try {
              await new Promise(r => setTimeout(r, 1500));
              const inspectResult = await wstInspectUrlGsc(item.homeProp, item.home);
              if (inspectResult) {
                indexedStatus = wstGetFriendlyIndexReason(inspectResult);
              }
            } catch (inspectErr) {
              if (inspectErr && inspectErr.toString().includes('429')) {
                report.rateLimitInspect.push(item.home);
              }
              console.warn('[GSC Inspect Auto-Sync Failed]', item.home, inspectErr);
            }
          }

          // --- FETCH MAIN KEYWORD GSC POSITION ---
          let keywordHistory = [];
          const siteObj = getWstSite(item.siteId);
          const mainKw = siteObj ? (siteObj.mainKeyword || '') : '';
          if (mainKw) {
            try {
              // Nghỉ nhỏ trước khi gọi request phụ
              await new Promise(r => setTimeout(r, 800));
              const kwRes = await fetch(
                `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(item.siteUrl)}/searchAnalytics/query`,
                {
                  method: 'POST',
                  headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                  },
                  body: JSON.stringify({
                    startDate: fmt(startDate),
                    endDate: fmt(endDate),
                    dimensions: ['date'],
                    dimensionFilterGroups: [
                      {
                        filters: [
                          {
                            dimension: 'query',
                            operator: 'equals',
                            expression: mainKw.trim()
                          }
                        ]
                      }
                    ],
                    rowLimit: 28
                  })
                }
              );
              if (kwRes.status === 429) {
                // Rate limit for keyword sync, though usually same quota as overall analytics
              }
              if (kwRes.ok) {
                const kwData = await kwRes.json();
                keywordHistory = (kwData.rows || []).map(r => ({
                  date: r.keys[0],
                  position: r.position || 0
                }));
              }
            } catch (kwErr) {
              console.warn('[GSC Keyword Position Sync Failed]', item.siteUrl, kwErr);
            }
          }

          updates[item.siteId] = { performanceHistory, syncedAt: fmt(endDate), indexedStatus, keywordHistory };
        } else {
          // 403 và các lỗi khác — đếm thầm, không log từng cái
          skipped++;
        }
      } catch (e) {
        skipped++;
      }
      done++;
      // TĂNG DELAY ĐỂ NÉ RATE LIMIT: 1500ms (1.5s) thay vì 150ms
      await new Promise(r => setTimeout(r, 1500));
    }

    if (skipped > 0) {
      console.log(`[GSC Sync] ${Object.keys(updates).length} site thành công, ${skipped} site không có quyền truy cập trong tài khoản Google này (bỏ qua).`);
    }

    // Lưu Báo cáo GSC
    report.totalSuccess = Object.keys(updates).length;
    report.date = new Date().toISOString();
    report.seen = false;
    let storedReports = [];
    try { storedReports = JSON.parse(localStorage.getItem('wst_gsc_reports')||'[]'); } catch(e){}
    storedReports.unshift(report);
    if (storedReports.length > 3) storedReports = storedReports.slice(0, 3);
    localStorage.setItem('wst_gsc_reports', JSON.stringify(storedReports));
    wstPollProcesses(); // Kích hoạt chấm đỏ ngay lập tức

    // Bước 5: Cập nhật vào Firebase gsc_cache và bộ nhớ cục bộ
    if (Object.keys(updates).length > 0) {
      try {
        await firebase.database().ref('gsc_cache').update(updates);
        // Cập nhật biến cục bộ _gscCache luôn để UI refresh ngay
        Object.assign(_gscCache, updates);
        
        // Touch ngày cập nhật cho tất cả site đã sync thành công
        Object.keys(updates).forEach(siteId => {
          const siteObj = getWstSite(parseInt(siteId));
          if (siteObj) {
            siteObj.lastUpdatedAt = nowVN();
            wstAddChangelog(siteObj.wsId, 'gsc_synced', 'Đồng bộ GSC tự động thành công');
            
            if (!siteObj.entries) siteObj.entries = [];

            // 1. Process keyword position history first
            const keywordHistory = updates[siteId].keywordHistory || [];
            keywordHistory.forEach(kh => {
              const targetDate = kh.date;
              const gscRank = kh.position > 0 ? kh.position.toFixed(1) : '';
              if (gscRank) {
                let entry = siteObj.entries.find(e => e.date === targetDate);
                if (entry) {
                  const hasSerper = entry.rank && (entry.rank.includes('(PC)') || entry.rank.includes('(MB)'));
                  if (!hasSerper) {
                    entry.rank = gscRank + ' (GSC)';
                  }
                } else {
                  siteObj.entries.push({
                    id: 'wste' + Date.now() + Math.random().toString().slice(2, 6),
                    date: targetDate,
                    rank: gscRank + ' (GSC)',
                    indexed: '',
                    moBot: siteObj.moBot || 'Mở',
                    note: ''
                  });
                }
              }
            });

            // 2. Process indexed status
            const lastEntry = siteObj.entries.slice().sort((a,b)=>b.date.localeCompare(a.date))[0];
            const oldIndexed = wstIdxGsc(lastEntry);

            const indexedStatus = updates[siteId].indexedStatus || oldIndexed;

            if (indexedStatus) {
              const todayStr = todayVN();
              if (lastEntry && lastEntry.date === todayStr) {
                wstIdxNorm(lastEntry);
                lastEntry.indexed = indexedStatus;
              } else {
                siteObj.entries.push({
                  id: 'wste'+Date.now(),
                  date: todayStr,
                  rank: (lastEntry && lastEntry.rank !== undefined) ? lastEntry.rank : 'Out 100',
                  backlinks: (lastEntry && lastEntry.backlinks !== undefined) ? lastEntry.backlinks : null,
                  indexed: indexedStatus,
                  moBot: siteObj.moBot || 'Mở',
                  note: ''
                });
              }
            }
          }
        });
        saveWsTrack(); // Lưu lại siteTracking lên Firebase
        
        renderWsTrack();
      } catch (fbErr) {
        console.warn('[GSC Sync] Firebase write failed:', fbErr.message);
        // Vẫn update local cache dù Firebase thất bại
        Object.assign(_gscCache, updates);
        renderWsTrack();
      }
      wstSetGscBadge('done');
      localStorage.setItem('gsc_last_global_sync_date', today);
      // Sau 5 giây tự chuyển về ready
      setTimeout(() => wstSetGscBadge('ready'), 5000);
    } else {
      wstSetGscBadge('nomatch');
      localStorage.setItem('gsc_last_global_sync_date', today);
    }

  } catch (err) {
    console.error('[GSC Sync] Critical error:', err);
    wstSetGscBadge('error');
  }
}

// Tự động phân giải định dạng property chính xác (sc-domain: vs https:// vs http://) từ GSC của người dùng
async function wstGetExactGscPropertyUrl(siteUrl) {
  let userSites = [];
  try {
    const cached = sessionStorage.getItem('gsc_user_sites');
    if (cached) {
      userSites = JSON.parse(cached);
    }
  } catch (e) {}

  if (!userSites || userSites.length === 0) {
    const token = sessionStorage.getItem('gsc_access_token');
    if (!token) throw new Error('No access token');
    const res = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok) {
      const data = await res.json();
      userSites = (data.siteEntry || []).map(s => ({
        siteUrl: s.siteUrl,
        normalized: wstNormalizeUrl(s.siteUrl)
      }));
      sessionStorage.setItem('gsc_user_sites', JSON.stringify(userSites));
    }
  }

  const normTarget = wstNormalizeUrl(siteUrl);
  // Tìm kiếm khớp chính xác hoặc khớp tương đối (ends with)
  const hit = userSites.find(g => g.normalized === normTarget || g.normalized.endsWith('.' + normTarget) || normTarget.endsWith('.' + g.normalized));
  if (hit) {
    return hit.siteUrl; // Trả về định dạng chuẩn của Google (sc-domain:kqbd88.co.com hoặc https://kqbd88.co.com/...)
  }
  
  // Fallback về mặc định
  return siteUrl.startsWith('http://') || siteUrl.startsWith('https://') || siteUrl.startsWith('sc-domain:') 
    ? siteUrl 
    : 'sc-domain:' + siteUrl;
}

// Gọi GSC URL Inspection API để lấy trạng thái Index chính xác từ Google Search Console
async function wstInspectUrlGsc(gscPropertyUrl, homepageUrl) {
  const token = sessionStorage.getItem('gsc_access_token');
  if (!token) return null;

  // Đảm bảo inspectionUrl bắt đầu bằng http:// hoặc https://
  let inspectionUrl = homepageUrl;
  if (!inspectionUrl.startsWith('http://') && !inspectionUrl.startsWith('https://')) {
    inspectionUrl = 'https://' + inspectionUrl;
  }
  // Thêm dấu gạch chéo cuối nếu không có
  if (!inspectionUrl.endsWith('/')) {
    inspectionUrl += '/';
  }

  const url = '/api/gsc-inspect';
  const headers = {
    'Content-Type': 'application/json'
  };
  const body = JSON.stringify({
    token: token,
    inspectionUrl: inspectionUrl,
    siteUrl: gscPropertyUrl
  });

  try {
    const res = await fetch(url, { method: 'POST', headers, body });
    if (res.ok) {
      const data = await res.json();
      return data.inspectionResult || null;
    } else {
      // Nếu lỗi do dùng https:// thì thử lại với http://
      if (inspectionUrl.startsWith('https://')) {
        const fallbackBody = JSON.stringify({
          token: token,
          inspectionUrl: inspectionUrl.replace('https://', 'http://'),
          siteUrl: gscPropertyUrl
        });
        const fallbackRes = await fetch(url, { method: 'POST', headers, body: fallbackBody });
        if (fallbackRes.ok) {
          const data = await fallbackRes.json();
          return data.inspectionResult || null;
        }
      }
      if (res.status === 401) {
        if (typeof toast === 'function') toast('⚠️ Lỗi: Token Google Search Console đã hết hạn (401). Vui lòng kết nối lại GSC!', '#e74c3c', 5000);
      }
      console.warn('[GSC Inspect] Failed for siteUrl:', gscPropertyUrl, 'status:', res.status);
    }
  } catch (err) {
    console.error('[GSC Inspect] Error:', err);
    if (typeof toast === 'function') toast('⚠️ Lỗi kết nối API GSC Inspect!', '#e74c3c');
  }
  return null;
}


// Phân tích kết quả kiểm tra URL từ GSC để trả về lý do cụ thể nếu chưa index
function wstGetFriendlyIndexReason(inspectResult) {
  if (!inspectResult || !inspectResult.indexStatusResult) return 'Chưa kiểm tra';
  const res = inspectResult.indexStatusResult;
  if (res.verdict === 'PASS') {
    return 'Đã index';
  }

  const indexingState = res.indexingState || '';
  const pageFetchState = res.pageFetchState || '';
  const coverageState = res.coverageState || '';

  // 1. Chặn bởi robots.txt
  if (indexingState === 'BLOCKED_BY_ROBOTS_TXT' || pageFetchState === 'BLOCKED_ROBOTS_TXT' || coverageState.toLowerCase().includes('robots.txt') || coverageState.toLowerCase().includes('robots')) {
    return 'Chưa index (robots.txt)';
  }
  // 2. Chặn bởi thẻ noindex
  if (indexingState === 'BLOCKED_BY_META_NOINDEX' || indexingState === 'BLOCKED_BY_HTTP_HEADER_NOINDEX' || coverageState.toLowerCase().includes('noindex')) {
    return 'Chưa index (Thẻ noindex)';
  }
  // 3. Lỗi 404
  if (pageFetchState === 'NOT_FOUND' || coverageState.toLowerCase().includes('404') || coverageState.toLowerCase().includes('not found')) {
    return 'Chưa index (Lỗi 404)';
  }
  // 4. Lỗi Server
  if (pageFetchState === 'SERVER_ERROR' || coverageState.toLowerCase().includes('server error') || coverageState.toLowerCase().includes('500')) {
    return 'Chưa index (Lỗi Server 5xx)';
  }
  // 5. Lỗi Redirect
  if (pageFetchState === 'REDIRECT_ERROR' || coverageState.toLowerCase().includes('redirect')) {
    return 'Chưa index (Lỗi redirect)';
  }
  // 6. Đã Crawl nhưng chưa Index
  if (coverageState.toLowerCase().includes('crawled - currently not indexed') || coverageState.toLowerCase().includes('crawled') || coverageState.includes('Đã thu thập dữ liệu')) {
    return 'Chưa index (Đã crawl, chưa index)';
  }
  // 7. Đã phát hiện nhưng chưa Crawl
  if (coverageState.toLowerCase().includes('discovered - currently not indexed') || coverageState.toLowerCase().includes('discovered') || coverageState.includes('Đã phát hiện')) {
    return 'Chưa index (Đã phát hiện, chưa crawl)';
  }

  // Fallback hiển thị coverageState thô nếu có
  if (coverageState) {
    let friendlyState = coverageState;
    if (friendlyState.includes('Excluded')) friendlyState = friendlyState.replace('Excluded by', 'Loại trừ bởi');
    return `Chưa index (${friendlyState})`;
  }

  return 'Chưa index';
}

// Helper sinh mã HTML cho Badge của trạng thái Index
function wstGetIndexBadgeHTML(v, isSmall = true) {
  if (!v) return '—';
  if (v === 'Đã index') {
    return `<span style="font-size:${isSmall?'10px':'11px'};background:#d4edda;color:#155724;padding:${isSmall?'1px 6px':'2px 7px'};border-radius:10px;font-weight:600">✅ Đã index</span>`;
  }
  if (v === 'Cần kiểm tra' || v === 'Một phần') {
    return `<span style="font-size:${isSmall?'10px':'11px'};background:#fff3cd;color:#856404;padding:${isSmall?'1px 6px':'2px 7px'};border-radius:10px;font-weight:600">⚠️ Cần kiểm tra</span>`;
  }
  if (v.startsWith('Chưa index')) {
    const label = isSmall ? '❌ Chưa' : '❌ Chưa index';
    return `<span style="font-size:${isSmall?'10px':'11px'};background:#f8d7da;color:#721c24;padding:${isSmall?'1px 6px':'2px 7px'};border-radius:10px;font-weight:600;cursor:help" title="${v}">${label}</span>`;
  }
  return v;
}



// Gọi API Search Console trực tiếp từ trình duyệt của Client
async function wstFetchGscDataDirect(siteUrl, body) {
  const token = sessionStorage.getItem('gsc_access_token');
  if (!token) {
    throw new Error('Chưa đăng nhập bằng Google hoặc thiếu token GSC.');
  }

  // Tự động giải mã định dạng chính xác mà Google hiểu đối với tài khoản này
  let targetUrl = siteUrl;
  try {
    targetUrl = await wstGetExactGscPropertyUrl(siteUrl);
  } catch (urlErr) {
    console.warn('[GSC URL Match Failed]', urlErr);
    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://') && !targetUrl.startsWith('sc-domain:')) {
      targetUrl = 'sc-domain:' + targetUrl;
    }
  }

  const res = await fetch(
    `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(targetUrl)}/searchAnalytics/query`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ ...body, dataState: 'all' })
    }
  );
  if (res.status === 401) {
    sessionStorage.removeItem('gsc_access_token');
    if (typeof wstSetGscBadge === 'function') wstSetGscBadge('expired');
    throw new Error('Phiên đăng nhập Google hết hạn. Vui lòng click vào Badge GSC ở thanh công cụ để đăng nhập lại.');
  }
  if (res.status === 403) {
    throw new Error('Tài khoản Google hiện tại không có quyền quản trị website này trong Search Console.');
  }
  if (!res.ok) {
    throw new Error(`Lỗi Google API (${res.status})`);
  }
  return await res.json();
}


// Open GSC Detail Modal
async function wstOpenGscModal(siteId) {
  _gscActiveSiteId = siteId;
  const site = websites.find(w => w.id === siteId);
  if (!site) return;
  
  const modal = document.getElementById('wstGscDetailModal');
  if (modal) modal.style.display = 'flex';
  
  // Header text
  document.getElementById('gscModalTitle').innerText = `${site.brand} Analytics (Google Search Console)`;
  
  const redirectChain = getWstRedirectChainBackward(site);
  let chainText = `Chuỗi chuyển hướng: ${redirectChain.map(s => s.brand).join(' ➜ ')}`;
  document.getElementById('gscModalSubtitle').innerText = chainText;
  
  _gscActiveTab = 'perf';
  document.getElementById('gscDateRange').value = '28d';
  
  wstSwitchGscTab('perf');
  wstLoadGscDetailData();
}

// Close Modal
function wstCloseGscModal() {
  const modal = document.getElementById('wstGscDetailModal');
  if (modal) modal.style.display = 'none';
  _gscActiveSiteId = null;
  if (_gscChartInstance) {
    _gscChartInstance.destroy();
    _gscChartInstance = null;
  }
}

// Switch Tabs
function wstSwitchGscTab(tab) {
  _gscActiveTab = tab;
  
  ['perf', 'queries', 'pages'].forEach(t => {
    const btn = document.getElementById(`gscTab${t.charAt(0).toUpperCase() + t.slice(1)}`);
    if (btn) {
      if (t === tab) {
        btn.style.background = 'var(--t-muted)';
        btn.style.color = '#fff';
      } else {
        btn.style.background = 'transparent';
        btn.style.color = 'var(--t-fg-muted)';
      }
    }
  });
  
  const panels = {
    perf: document.getElementById('gscPanelPerf'),
    queries: document.getElementById('gscPanelQueries'),
    pages: document.getElementById('gscPanelPages')
  };
  
  Object.keys(panels).forEach(p => {
    if (panels[p]) panels[p].style.display = (p === tab) ? 'block' : 'none';
  });
}

// Trigger load on date range change
function wstChangeGscRange() {
  wstLoadGscDetailData();
}

// Fetch details from GSC API directly from Client-side
async function wstLoadGscDetailData() {
  if (!_gscActiveSiteId) return;
  const site = websites.find(w => w.id === _gscActiveSiteId);
  if (!site) return;
  
  const range = document.getElementById('gscDateRange').value;
  
  // Show loading indicator
  document.getElementById('gscChartLoading').style.display = 'flex';
  
  // 1. Tải performance history (từ cache local trước)
  const cache = _gscCache[_gscActiveSiteId] || {};
  let history = cache.performanceHistory || [];
  
  let dateLimit = new Date();
  if (range === '7d') dateLimit.setDate(dateLimit.getDate() - 7);
  else if (range === '28d') dateLimit.setDate(dateLimit.getDate() - 28);
  else dateLimit.setDate(dateLimit.getDate() - 90);
  const limitStr = dateLimit.toISOString().split('T')[0];
  
  // Nếu cache không có dữ liệu cho khoảng thời gian yêu cầu, tự fetch trực tiếp từ Google
  if (history.length === 0) {
    try {
      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - 90); // Lấy tối đa 90 ngày
      const fmt = d => d.toISOString().split('T')[0];
      
      const gData = await wstFetchGscDataDirect(site.gscPropertyUrl || site.url, {
        startDate: fmt(startDate),
        endDate: fmt(endDate),
        dimensions: ['date'],
        rowLimit: 90
      });
      const rows = gData.rows || [];
      history = rows.map(r => ({
        date:        r.keys[0],
        clicks:      r.clicks || 0,
        impressions: r.impressions || 0,
        position:    r.position || 0,
        ctr:         r.ctr || 0
      }));
    } catch (e) {
      console.warn('[GSC Detail] Direct history fetch failed:', e.message);
    }
  }
  
  // Calculate summary stats
  let clicks = 0;
  let imps = 0;
  let totalPos = 0;
  
  const filteredHist = history.filter(h => h.date >= limitStr);
  filteredHist.forEach(h => {
    clicks += h.clicks || 0;
    imps += h.impressions || 0;
    totalPos += (h.position || 0) * (h.impressions || 0);
  });
  
  const ctr = imps > 0 ? (clicks / imps) * 100 : 0;
  const avgPos = imps > 0 ? (totalPos / imps) : 0;
  
  document.getElementById('gscSumClicks').innerText = clicks.toLocaleString();
  document.getElementById('gscSumImpressions').innerText = imps.toLocaleString();
  document.getElementById('gscSumCtr').innerText = ctr.toFixed(1) + '%';
  document.getElementById('gscSumPosition').innerText = avgPos > 0 ? avgPos.toFixed(1) : '—';
  
  wstDrawGscChart(filteredHist);
  document.getElementById('gscChartLoading').style.display = 'none';
  
  // 2. Fetch Top Queries and Pages dynamically directly from Google Search Console
  const queriesTbody = document.getElementById('gscQueriesTbody');
  const pagesTbody = document.getElementById('gscPagesTbody');
  
  if (queriesTbody) queriesTbody.innerHTML = '<tr><td colspan="5" style="padding: 24px; text-align: center; color: var(--t-fg-muted);">⏳ Đang tải cụm từ tìm kiếm...</td></tr>';
  if (pagesTbody) pagesTbody.innerHTML = '<tr><td colspan="5" style="padding: 24px; text-align: center; color: var(--t-fg-muted);">⏳ Đang tải danh sách trang...</td></tr>';
  
  let finalGscUrl = site.gscPropertyUrl || site.url;
  if (!finalGscUrl) {
    const errText = 'Chưa cấu hình GSC Property URL cho web này!';
    if (queriesTbody) queriesTbody.innerHTML = `<tr><td colspan="5" style="padding: 24px; text-align: center; color: #e74c3c;">${errText}</td></tr>`;
    if (pagesTbody) pagesTbody.innerHTML = `<tr><td colspan="5" style="padding: 24px; text-align: center; color: #e74c3c;">${errText}</td></tr>`;
    return;
  }
  
  const days = range === '7d' ? 7 : range === '28d' ? 28 : 90;
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  const fmt = d => d.toISOString().split('T')[0];
  
  // Fetch Queries
  try {
    const qData = await wstFetchGscDataDirect(finalGscUrl, {
      startDate: fmt(startDate),
      endDate: fmt(endDate),
      dimensions: ['query'],
      rowLimit: 100
    });
    
    const queries = qData.rows || [];
    if (queries.length === 0) {
      if (queriesTbody) queriesTbody.innerHTML = '<tr><td colspan="5" style="padding: 24px; text-align: center; color: var(--t-fg-muted);">Không tìm thấy dữ liệu từ khóa.</td></tr>';
    } else {
      if (queriesTbody) {
        queriesTbody.innerHTML = queries.map(q => `
          <tr style="border-bottom: 1px solid var(--t-border); height: 38px;">
            <td style="padding: 8px 16px; color: var(--t-fg); font-weight: 500;">${q.keys[0]}</td>
            <td style="padding: 8px 16px; text-align: right; color: var(--t-accent); font-weight: 600;">${q.clicks.toLocaleString()}</td>
            <td style="padding: 8px 16px; text-align: right; color: var(--t-fg-muted);">${q.impressions.toLocaleString()}</td>
            <td style="padding: 8px 16px; text-align: right; color: #f2a154;">${(q.ctr * 100).toFixed(1)}%</td>
            <td style="padding: 8px 16px; text-align: right; color: var(--t-done); font-weight: 600;">${q.position.toFixed(1)}</td>
          </tr>
        `).join('');
      }
    }
  } catch (err) {
    console.error('Error fetching queries:', err);
    if (queriesTbody) queriesTbody.innerHTML = `<tr><td colspan="5" style="padding: 24px; text-align: center; color: #e74c3c;">Lỗi: ${err.message}</td></tr>`;
  }
  
  // Fetch Pages
  try {
    const pData = await wstFetchGscDataDirect(finalGscUrl, {
      startDate: fmt(startDate),
      endDate: fmt(endDate),
      dimensions: ['page'],
      rowLimit: 100
    });
    
    const pages = pData.rows || [];
    if (pages.length === 0) {
      if (pagesTbody) pagesTbody.innerHTML = '<tr><td colspan="5" style="padding: 24px; text-align: center; color: var(--t-fg-muted);">Không tìm thấy dữ liệu trang.</td></tr>';
    } else {
      if (pagesTbody) {
        pagesTbody.innerHTML = pages.map(p => {
          const fullUrl = p.keys[0];
          let pagePath = '/';
          try {
            const urlObj = new URL(fullUrl);
            pagePath = urlObj.pathname;
          } catch(e) {
            pagePath = fullUrl.replace(/^https?:\/\/[^\/]+/i, '');
            if (!pagePath.startsWith('/')) pagePath = '/' + pagePath;
          }
          const isHome = pagePath === '/';
          return `
            <tr style="border-bottom: 1px solid var(--t-border); height: 38px; ${isHome ? 'background: rgba(88,166,255,0.06); font-weight: 600;' : ''}">
              <td style="padding: 8px 16px; color: ${isHome ? 'var(--t-accent)' : 'var(--t-fg)'}; max-width: 400px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${fullUrl}">
                ${isHome ? '🏠 ' : ''}${pagePath}
              </td>
              <td style="padding: 8px 16px; text-align: right; color: var(--t-accent);">${p.clicks.toLocaleString()}</td>
              <td style="padding: 8px 16px; text-align: right; color: var(--t-fg-muted);">${p.impressions.toLocaleString()}</td>
              <td style="padding: 8px 16px; text-align: right; color: #f2a154;">${(p.ctr * 100).toFixed(1)}%</td>
              <td style="padding: 8px 16px; text-align: right; color: var(--t-done);">${p.position.toFixed(1)}</td>
            </tr>
          `;
        }).join('');
      }
    }
  } catch (err) {
    console.error('Error fetching pages:', err);
    if (pagesTbody) pagesTbody.innerHTML = `<tr><td colspan="5" style="padding: 24px; text-align: center; color: #e74c3c;">Lỗi: ${err.message}</td></tr>`;
  }
}

// Sync Now via direct GSC API
async function wstSyncGscNow() {
  if (!_gscActiveSiteId) return;
  const site = websites.find(w => w.id === _gscActiveSiteId);
  if (!site) return;
  
  const syncBtn = document.getElementById('gscSyncBtn');
  if (syncBtn) {
    syncBtn.disabled = true;
    syncBtn.innerHTML = '<span>⏳ Đang đồng bộ...</span>';
  }
  
  try {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 28);
    const fmt = d => d.toISOString().split('T')[0];
    
    const gData = await wstFetchGscDataDirect(site.gscPropertyUrl || site.url, {
      startDate: fmt(startDate),
      endDate: fmt(endDate),
      dimensions: ['date'],
      rowLimit: 28
    });
    
    const rows = gData.rows || [];
    const performanceHistory = rows.map(r => ({
      date:        r.keys[0],
      clicks:      r.clicks || 0,
      impressions: r.impressions || 0,
      position:    r.position || 0,
      ctr:         r.ctr || 0
    }));
    
    // Lấy trạng thái Index chính xác từ GSC URL Inspection hoặc dùng heuristic fallback
    const totalImps = performanceHistory.reduce((sum, r) => sum + (r.impressions || 0), 0);
    let indexedStatus = '';
    const homeUrl = wstCurrentUrl(site);
    let homeProp = '';
    try {
      homeProp = await wstGetExactGscPropertyUrl(homeUrl);
      const inspectResult = await wstInspectUrlGsc(homeProp, homeUrl);
      if (inspectResult) {
        indexedStatus = wstGetFriendlyIndexReason(inspectResult);
      }
    } catch (gscErr) {
      console.warn('[GSC Inspect Single GSC Sync Failed]', homeUrl, gscErr);
    }
    if (!indexedStatus && totalImps > 0 && homeProp) {
      const homeImps = await wstGscHomeImps(homeProp, homeUrl, fmt(startDate), fmt(endDate), sessionStorage.getItem('gsc_access_token'));
      if (homeImps > 0) indexedStatus = 'Đã index';
    }

    // --- FETCH MAIN KEYWORD GSC POSITION ---
    const siteObj = getWstSite(_gscActiveSiteId);
    const mainKw = siteObj ? (siteObj.mainKeyword || '') : '';
    let keywordHistory = [];
    if (mainKw) {
      try {
        const kwData = await wstFetchGscDataDirect(site.gscPropertyUrl || site.url, {
          startDate: fmt(startDate),
          endDate: fmt(endDate),
          dimensions: ['date'],
          dimensionFilterGroups: [
            {
              filters: [
                {
                  dimension: 'query',
                  operator: 'equals',
                  expression: mainKw.trim()
                }
              ]
            }
          ],
          rowLimit: 28
        });
        keywordHistory = (kwData.rows || []).map(r => ({
          date: r.keys[0],
          position: r.position || 0
        }));
      } catch (kwErr) {
        console.warn('[GSC Direct keyword sync failed]', site.url, kwErr);
      }
    }

    const updates = {};
    updates[_gscActiveSiteId] = { performanceHistory, syncedAt: fmt(endDate), indexedStatus, keywordHistory };

    if (siteObj) {
      if (!siteObj.entries) siteObj.entries = [];

      // Write keyword positions
      if (keywordHistory.length > 0) {
        keywordHistory.forEach(kh => {
          const targetDate = kh.date;
          const gscRank = kh.position > 0 ? kh.position.toFixed(1) : '';
          if (gscRank) {
            let entry = siteObj.entries.find(e => e.date === targetDate);
            if (entry) {
              const hasSerper = entry.rank && (entry.rank.includes('(PC)') || entry.rank.includes('(MB)'));
              if (!hasSerper) {
                entry.rank = gscRank + ' (GSC)';
              }
            } else {
              siteObj.entries.push({
                id: 'wste' + Date.now() + Math.random().toString().slice(2, 6),
                date: targetDate,
                rank: gscRank + ' (GSC)',
                indexed: '',
                moBot: siteObj.moBot || 'Mở',
                note: ''
              });
            }
          }
        });
      }

      // Write indexed status
      const lastIdxEntry = siteObj.entries.slice().sort((a,b)=>b.date.localeCompare(a.date))[0];
      if (indexedStatus) {
        const todayStr = todayVN();
        const lastEntry = lastIdxEntry;
        if (lastEntry && lastEntry.date === todayStr) {
          wstIdxNorm(lastEntry);
          lastEntry.indexed = indexedStatus;
        } else {
          siteObj.entries.push({
            id: 'wste'+Date.now(),
            date: todayStr,
            rank: (lastEntry && lastEntry.rank !== undefined) ? lastEntry.rank : 'Out 100',
            backlinks: (lastEntry && lastEntry.backlinks !== undefined) ? lastEntry.backlinks : null,
            indexed: indexedStatus,
            moBot: siteObj.moBot || 'Mở',
            note: ''
          });
        }
      }
      // Cập nhật trạng thái kết nối GSC
      const currentSyncEmail = sessionStorage.getItem('gsc_user_email') || '';
      siteObj.gscConnectionStatus = 'connected';
      siteObj.gscEmail = currentSyncEmail;
      // Lưu URL 301 đã match để phát hiện khi 301 URL thay đổi
      const wOrigin = websites.find(w => w.id === siteObj.wsId);
      if (wOrigin) {
        const kids301 = websites.filter(x => x.is301 && x.sourceUrl &&
          (x.sourceUrl === wOrigin.url || x.sourceUrl === (wOrigin.url || '').replace(/\/$/, '')));
        const latest301 = kids301.length ? kids301[kids301.length - 1] : null;
        siteObj.gscMatchedUrl = latest301 ? (latest301.url || wOrigin.url) : (wOrigin.url || '');
      }
    }

    await firebase.database().ref('gsc_cache').update(updates);
    Object.assign(_gscCache, updates);
    saveWsTrack(_gscActiveSiteId); // Cập nhật ngày thay đổi cuối cho website này
    renderWsTrack();
    
    toast('Đồng bộ dữ liệu thành công!', '#27ae60');
    wstLoadGscDetailData();
  } catch (err) {
    console.error('Error in GSC direct sync now:', err);
    toast(`Lỗi: ${err.message}`, '#e74c3c');
    
    // Nếu có lỗi phân quyền hoặc không tìm thấy site, đánh dấu mất kết nối nếu trước đó đã từng kết nối
    const siteObj = getWstSite(_gscActiveSiteId);
    if (siteObj && siteObj.gscConnectionStatus === 'connected') {
      siteObj.gscConnectionStatus = 'disconnected';
      saveWsTrack(_gscActiveSiteId);
      renderWsTrack();
    }
  } finally {
    if (syncBtn) {
      syncBtn.disabled = false;
      syncBtn.innerHTML = '<span>🔁 Đồng bộ ngay</span>';
    }
  }
}

// Draw GSC performance chart using Chart.js
function wstDrawGscChart(history) {
  const canvasEl = document.getElementById('gscChart');
  if (!canvasEl) return;
  const ctx = canvasEl.getContext('2d');
  
  if (_gscChartInstance) {
    _gscChartInstance.destroy();
  }
  
  const labels = history.map(h => h.date);
  const clicksData = history.map(h => h.clicks);
  const impressionsData = history.map(h => h.impressions);
  
  _gscChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'Clicks',
          data: clicksData,
          borderColor: _tc('accent'),
          backgroundColor: 'rgba(88,166,255,0.1)',
          yAxisID: 'yClicks',
          borderWidth: 2.5,
          tension: 0.3,
          pointRadius: 3
        },
        {
          label: 'Impressions',
          data: impressionsData,
          borderColor: _tc('success'),
          backgroundColor: 'rgba(63,185,80,0.1)',
          yAxisID: 'yImps',
          borderWidth: 2.5,
          tension: 0.3,
          pointRadius: 3
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false
      },
      plugins: {
        legend: {
          labels: { color: _tc('fg'), font: { size: 11 } }
        }
      },
      scales: {
        x: {
          grid: { color: _tc('border') },
          ticks: { color: _tc('fg-muted'), font: { size: 10 } }
        },
        yClicks: {
          type: 'linear',
          display: true,
          position: 'left',
          grid: { color: _tc('border') },
          ticks: { color: _tc('accent'), font: { size: 10 } },
          title: { display: true, text: 'Clicks', color: _tc('accent') }
        },
        yImps: {
          type: 'linear',
          display: true,
          position: 'right',
          grid: { drawOnChartArea: false },
          ticks: { color: _tc('success'), font: { size: 10 } },
          title: { display: true, text: 'Impressions', color: _tc('success') }
        }
      }
    }
  });
}

// Automatically load GSC Cache when track page is opened
(function initGscCacheLoader() {
  const originShowPage = window.showPage;
  window.showPage = function(name) {
    if (typeof originShowPage === 'function') originShowPage(name);
    if (name === 'wstrack') {
      loadGscCache();
    }
  };
  
  // Chạy dọn dẹp task Done cũ khi mở trang
  setTimeout(wstCleanOldDoneTasks, 2000);
})();

// ==================== CODES FOR WST PROJECT DASHBOARD ====================
let _wstActiveSiteId = null;
let _wstDragCardId = null;
let _wstPendingCardObj = null;

// Tự động dọn dẹp task đã Done quá 3 ngày
function wstCleanOldDoneTasks() {
  if (!Array.isArray(siteTracking)) return;
  let hasChange = false;
  const today = new Date();
  
  siteTracking.forEach(site => {
    if (site.kanban && Array.isArray(site.kanban.done)) {
      const originalLength = site.kanban.done.length;
      site.kanban.done = site.kanban.done.filter(task => {
        if (!task.completedAt) return true; // Keep task if no completion date
        const compDate = new Date(task.completedAt);
        const diffTime = Math.abs(today - compDate);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        return diffDays <= 3; // Chỉ giữ lại các task hoàn thành trong 3 ngày qua
      });
      if (site.kanban.done.length !== originalLength) {
        hasChange = true;
      }
    }
  });
  
  if (hasChange) {
    console.log('[Dashboard clean] Auto removed done tasks older than 3 days.');
    saveWsTrack();
  }
}

function wstOpenDashboard(wsId) {
  wstOpenDashboardUI(wsId);
  if (sessionStorage.getItem('gsc_access_token') && localStorage.getItem('gsc_last_global_sync_date') !== todayVN() && !window._wstGscSyncing) {
    window._wstGscSyncing = true;
    wstSyncGscRealtime().finally(() => { window._wstGscSyncing = false; });
  }
}

function wstOpenDashboardUI(wsId) {
  const w = websites.find(x => x.id === wsId);
  const site = getWstSite(wsId);
  if (!w || !site) {
    toast('Không tìm thấy dữ liệu tracking của website!', '#e74c3c');
    return;
  }
  wstRestorePostsBody();   // render lại modal sẽ xoá tab cũ -> trả khối danh sách bài về popup trước
  _wstActiveSiteId = wsId;

  // Lấy dòng lịch sử kiểm tra gần nhất
  const last = site.entries && site.entries.length ? site.entries[site.entries.length - 1] : null;

  // Lấy dữ liệu Google Search Console & Bing mockup
  const cache = (typeof _gscCache !== 'undefined' ? _gscCache[wsId] : null) || {};
  const history = cache.performanceHistory || [];
  let clicksGoogle = 0, impsGoogle = 0, sumCtrGoogle = 0, avgPosGoogle = 0;
  if (history.length) {
    let totalWeighted = 0;
    history.forEach(h => {
      clicksGoogle += h.clicks || 0;
      impsGoogle += h.impressions || 0;
      totalWeighted += (h.position || 0) * (h.impressions || 0);
    });
    sumCtrGoogle = impsGoogle > 0 ? (clicksGoogle / impsGoogle) * 100 : 0;
    avgPosGoogle = impsGoogle > 0 ? (totalWeighted / impsGoogle) : 0;
  }

  // Định nghĩa dữ liệu Mockup cho Bing
  const clicksBing = Math.floor(clicksGoogle * 0.28);
  const impsBing = Math.floor(impsGoogle * 0.24);
  const ctrBing = clicksBing > 0 ? (clicksBing / impsBing) * 100 : 0;
  const avgPosBing = avgPosGoogle > 0 ? avgPosGoogle * 0.8 : 0;

  // Render khung Modal
  const modalContainer = document.getElementById('wstDashboardModalContainer');
  const modalContent = document.getElementById('wstDashboardModal');
  
  modalContent.innerHTML = `
    <!-- HEADER -->
    <div class="mh" id="wst-h">
      <div class="mh-icon">🌐</div>
      <div class="mh-info">
        <div class="mh-name">${wstBrandHtml(w)}</div>
        <div class="mh-url">${wstCurrentUrl(w) || w.url || '—'}${wstCurrentUrl(w) && wstCurrentUrl(w) !== String(w.url || '').replace(/^https?:\/\//, '').replace(/\/$/, '') ? ' <span style="color:var(--t-fg-muted)">(gốc: ' + w.url + ')</span>' : ''} · Team: ${getTeamLabel(w.team || 'Team 01')} · Nhóm: ${w.group || 'Chưa phân nhóm'} · Trạng thái: ${w.status || '—'}</div>
        <div class="mh-tags">
          <span class="tag tg">✅ ${w.status || 'Tốt'}</span>
          <span class="tag tb">📈 Đang theo dõi</span>
          <span class="tag to">🏆 Vị trí: ${avgPosGoogle > 0 ? avgPosGoogle.toFixed(1) : '—'}</span>
          <button type="button" class="tag tql" onclick="wstDashQuickLogin(${w.id})" title="Mở trang đăng nhập WordPress của site hiện tại, copy sẵn tài khoản + mật khẩu. Trình duyệt có tiện ích GG AI Mode Capture thì tự điền và bấm đăng nhập.">🔑 Đăng nhập nhanh</button>
        </div>
      </div>
      <button class="btn-x theme-toggle-mini" onclick="dashToggleTheme()" title="Đổi giao diện sáng / tối" style="margin-right:6px">${document.documentElement.dataset.theme === 'dark' ? '☀️' : '🌙'}</button>
      <button class="btn-x" onclick="wstCloseDashboard()">×</button>
    </div>

    <!-- QUICK STATS (Google & Bing Song Song) -->
    <div class="ms" id="wst-s">
      <div class="si">
        <div class="sl" id="wstClicksTitle">Clicks 28d</div>
        <div class="sv-group">
          <div class="sv-item"><span class="sv-num cb" id="wstClicksGoogleVal">${clicksGoogle.toLocaleString()}</span><span class="sv-source">Google</span></div>
          <div class="sv-item"><span class="sv-num cbing" id="wstClicksBingVal">${clicksBing.toLocaleString()}</span><span class="sv-source">Bing</span></div>
        </div>
      </div>
      <div class="si">
        <div class="sl">Impressions</div>
        <div class="sv-group">
          <div class="sv-item"><span class="sv-num cg" id="wstImpsGoogleVal">${impsGoogle >= 1000 ? (impsGoogle/1000).toFixed(1) + 'k' : impsGoogle}</span><span class="sv-source">Google</span></div>
          <div class="sv-item"><span class="sv-num cbing" id="wstImpsBingVal">${impsBing >= 1000 ? (impsBing/1000).toFixed(1) + 'k' : impsBing}</span><span class="sv-source">Bing</span></div>
        </div>
      </div>
      <div class="si">
        <div class="sl">CTR</div>
        <div class="sv-group">
          <div class="sv-item"><span class="sv-num co" id="wstCtrGoogleVal">${sumCtrGoogle.toFixed(1)}%</span><span class="sv-source">Google</span></div>
          <div class="sv-item"><span class="sv-num cbing" id="wstCtrBingVal">${ctrBing.toFixed(1)}%</span><span class="sv-source">Bing</span></div>
        </div>
      </div>
      <div class="si">
        <div class="sl">Vị trí TB</div>
        <div class="sv-group">
          <div class="sv-item"><span class="sv-num cp" id="wstPosGoogleVal">${avgPosGoogle > 0 ? avgPosGoogle.toFixed(1) : '—'}</span><span class="sv-source">Google</span></div>
          <div class="sv-item"><span class="sv-num cbing" id="wstPosBingVal">${avgPosBing > 0 ? avgPosBing.toFixed(1) : '—'}</span><span class="sv-source">Bing</span></div>
        </div>
      </div>
      <div class="si">
        <div class="sl">Index</div>
        <div class="sv-group">
          ${(() => {
            // Index trang chủ = lần kiểm tra mới nhất (trước đây ghi cứng ✅)
            const le = wstIdxLast(site, wstIdxGsc);
            const ix = le.v;
            const ic = !ix ? '—' : ix === 'Đã index' ? '✅' : '❌';
            return `<div class="sv-item"><span class="sv-num cg" title="${ix ? ix + ' (' + le.date + ')' : 'Chưa kiểm tra'}">${ic}</span><span class="sv-source">Google</span></div>
          <div class="sv-item"><span class="sv-num cbing" title="Chưa có nguồn dữ liệu index Bing">—</span><span class="sv-source">Bing</span></div>`;
          })()}
        </div>
      </div>
    </div>

    <!-- TABS BAR -->
    <div class="mt" id="wst-t">
      <button class="tb-btn on" data-group="overview" onclick="wstSwitchTab(this,'overview')">📊 Tổng quan</button>
      <button class="tb-btn" data-group="perf" onclick="wstSwitchTab(this,'rank')">📈 Hiệu suất</button>
      <button class="tb-btn" data-group="content" onclick="wstSwitchTab(this,'content')">✍️ Nội dung</button>
      <button class="tb-btn" data-group="ops" onclick="wstSwitchTab(this,'plan')">🗂 Vận hành</button>
    </div>
    <!-- TAB CON (Hiệu suất / Vận hành) — vẽ bởi wstSwitchTab -->
    <div class="wst-sub" id="wst-sub" style="display:none"></div>

    <!-- CONTAINER PANELS -->
    <div class="mc" id="wst-c">
      <!-- 0. PANEL TỔNG QUAN (wstRenderOverview) -->
      <div class="tp-panel on" id="wst-tab-overview"></div>

      <!-- 1. PANEL RANK -->
      <div class="tp-panel" id="wst-tab-rank">
        <div class="sh"><span class="st-title">📈 Lịch sử check Rank & Index</span></div>
        <div style="overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Ngày</th>
                <th>Từ khóa chính</th>
                <th class="c" style="width:100px">🏆 Rank</th>
                <th class="c">🔗 Backlinks</th>
                <th class="c">🔍 Index</th>
                <th>Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              ${(site.entries || []).slice().sort((a,b)=>b.date.localeCompare(a.date)).map((e, idx, arr) => {
                const prev = arr[idx+1];
                const valCurr = parseInt(e.rank);
                const valPrev = prev ? parseInt(prev.rank) : NaN;
                const rD = (!isNaN(valCurr) && !isNaN(valPrev)) ? valCurr - valPrev : null;
                const eix = wstIdxGsc(e);
                const indexIcon = eix === 'Đã index' ? 'iy' : eix === 'Chưa index' ? 'in' : 'ip';
                return `
                  <tr>
                    <td><strong>${e.date}</strong></td>
                    <td><span class="kw">${site.mainKeyword || w.brand || '—'}</span></td>
                    <td class="c">
                      <div class="rank-container">
                        <span class="rb r1">${e.rank || '—'}</span>
                        ${rD !== null ? `<span class="dt ${rD < 0 ? 'du' : 'dd'}">${rD < 0 ? '▲' + Math.abs(rD) : '▼' + rD}</span>` : ''}
                      </div>
                    </td>
                    <td class="c cp" style="font-weight:700">${e.backlinks || '—'}</td>
                    <td class="c"><span class="ib ${indexIcon}">${eix || 'Chưa index'}</span></td>
                    <td style="color:var(--t-fg-muted); font-size:11px">${e.note || '—'}</td>
                  </tr>`;
              }).join('') || '<tr><td colspan="6" style="text-align:center; padding:32px; color:var(--t-fg-muted)">Chưa ghi nhận lịch sử check rank. Bấm nút (+) ở bảng Web Tracking ngoài để thêm dữ liệu.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <!-- 2. PANEL GSC -->
      <div class="tp-panel" id="wst-tab-gsc">
        <div class="sh" style="display:flex; align-items:center; justify-content:space-between; margin-bottom:12px;">
          <span class="st-title" id="wstGscTitleRange">📊 Google Search Console — Chi tiết 28 ngày qua</span>
          <div style="display: flex; align-items: center; gap: 6px;">
            <a href="#" onclick="wstOpenManualActions(${wsId});return false" style="font-size:11px;color:var(--t-warn);text-decoration:none;margin-right:8px" title="Google không có API án phạt — mở báo cáo trong Search Console">⚠️ Án phạt thủ công ↗</a>
            <span style="font-size: 11px; color: var(--t-fg-muted);">Khoảng thời gian:</span>
            <select id="wstGscDateRangeDetail" onchange="wstChangeGscRangeDetail()" style="background: var(--t-muted); color: var(--t-fg); border: 1px solid var(--t-border); border-radius: 6px; padding: 4px 8px; font-size: 11px; cursor: pointer; outline: none;">
              <option value="24h">24 giờ qua</option>
              <option value="7d">7 ngày qua</option>
              <option value="28d" selected>28 ngày qua</option>
              <option value="3m">3 tháng qua</option>
              <option value="6m">6 tháng qua</option>
            </select>
          </div>
        </div>
        <div class="gsc-g" id="wstGscMetricCards">
          <div class="gsc-c">
            <div class="gc-l">Clicks</div><div class="gc-v cb">${clicksGoogle.toLocaleString()}</div>
            <div class="spark">
              ${history.slice(-8).map(h=>`<div class="bar" style="height:${Math.max(10, (h.clicks/Math.max(1, clicksGoogle))*400)}%; background:#1158bd80"></div>`).join('')}
            </div>
          </div>
          <div class="gsc-c">
            <div class="gc-l">Impressions</div><div class="gc-v cg">${impsGoogle.toLocaleString()}</div>
            <div class="spark">
              ${history.slice(-8).map(h=>`<div class="bar" style="height:${Math.max(10, (h.impressions/Math.max(1, impsGoogle))*400)}%; background:#1a7f3780"></div>`).join('')}
            </div>
          </div>
        </div>
        <div class="st-title" style="margin-bottom:8px">Top cụm từ khóa tìm kiếm (GSC)</div>
        <div id="wstGscQueriesBox" style="color:var(--t-fg-muted); font-size:11px; font-style:italic; padding:10px;">Đang tải dữ liệu Google Search Console...</div>
      </div>

      <!-- 3. PANEL BING -->
      <div class="tp-panel" id="wst-tab-bing">
        <div class="sh"><span class="st-title">🔍 Bing Webmaster Tools — Chỉ số Mockup tích hợp</span></div>
        <div class="gsc-g">
          <div class="gsc-c">
            <div class="gc-l">Bing Clicks</div><div class="gc-v" style="color:#008373">${clicksBing.toLocaleString()}</div>
            <div class="spark">
              <div class="bar bing-bar" style="height:30%"></div><div class="bar bing-bar" style="height:55%"></div><div class="bar bing-bar" style="height:80%"></div><div class="bar bing-bar" style="height:100%"></div>
            </div>
          </div>
          <div class="gsc-c">
            <div class="gc-l">Bing Impressions</div><div class="gc-v cg">${impsBing.toLocaleString()}</div>
            <div class="spark">
              <div class="bar bing-bar" style="height:40%"></div><div class="bar bing-bar" style="height:70%"></div><div class="bar bing-bar" style="height:100%"></div>
            </div>
          </div>
        </div>
        <div class="st-title" style="margin-bottom:8px">Top từ khóa phổ biến (Bing)</div>
        <table>
          <thead><tr><th>Từ khóa Bing</th><th class="c">Clicks</th><th class="c">Imps</th><th class="c">CTR</th><th class="c">Vị trí</th></tr></thead>
          <tbody>
            <tr><td><span class="kw">${site.mainKeyword || w.brand || 'nbet'} login</span></td><td class="c" style="color:#008373; font-weight:700">${Math.floor(clicksBing*0.6)}</td><td class="c cg">${Math.floor(impsBing*0.5)}</td><td class="c co">4.2%</td><td class="c"><span class="rb r1">2.4</span></td></tr>
            <tr><td><span class="kw">${site.mainKeyword || w.brand || 'nbet'} game bài</span></td><td class="c" style="color:#008373; font-weight:700">${Math.floor(clicksBing*0.3)}</td><td class="c cg">${Math.floor(impsBing*0.3)}</td><td class="c co">3.1%</td><td class="c"><span class="rb r2">5.3</span></td></tr>
          </tbody>
        </table>
      </div>

      <!-- 4. PANEL DỊCH VỤ -->
      <div class="tp-panel" id="wst-tab-dichvu">
        <div class="sh">
          <span class="st-title">🛠️ Nhật ký Dịch vụ SEO đã mua (Gõ tay)</span>
          <button class="btn-a" onclick="wstAddServicePrompt()">+ Ghi nhận dịch vụ</button>
        </div>
        <div class="sc-g" id="wstServiceSummary">
          <!-- Summary cards rendered by JS -->
        </div>
        <div style="overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Ngày</th>
                <th>Loại</th>
                <th>Mô tả / Đợt mua</th>
                <th class="c">Số lượng</th>
                <th>Ghi chú</th>
                <th></th>
              </tr>
            </thead>
            <tbody id="wstServiceListBody">
              <!-- Rendered dynamically -->
            </tbody>
          </table>
        </div>
      </div>

      <!-- 4.5. PANEL ÁN PHẠT GSC -->


      <!-- 4.9. PANEL QUẢN LÝ NỘI DUNG (wstRenderContentTab) -->
      <div class="tp-panel" id="wst-tab-content"></div>

      <!-- 4.10. PANEL LỊCH SỬ THAY ĐỔI (wstRenderHistoryTab) -->
      <div class="tp-panel" id="wst-tab-history"></div>

      <!-- 5. PANEL PLAN & KANBAN -->
      <div class="tp-panel" id="wst-tab-plan">
        <div class="plan-container">
          <!-- Kanban columns -->
          <div class="kanban-board" id="wstKanbanBoard">
            <!-- Rendered dynamically -->
          </div>

          <!-- Strategy Panel -->
          <div class="strategy-panel">
            <div class="sp-title">📝 Chiến lược & Định hướng</div>
            <textarea class="sp-textarea" id="wstStrategyText" onchange="wstSaveStrategyNote(this.value)" placeholder="Nhập chiến lược dài hạn, kế hoạch phát triển hoặc cảnh báo rủi ro cho website này...">${site.strategyNote || ''}</textarea>
          </div>
        </div>
      </div>
    </div>

    <!-- FOOTER -->
    <div class="mf" id="wst-f">
      ${(() => {
        const gscDate = cache.syncedAt || 'Chưa rõ';
        const rankDate = last?.date || 'Chưa rõ';
        const manualDate = site?.lastUpdatedAt || 'Chưa rõ';
        
        const dates = [site?.lastUpdatedAt, cache.syncedAt, last?.date].filter(Boolean);
        let finalDate = 'Chưa rõ';
        if (dates.length > 0) {
          dates.sort();
          finalDate = dates[dates.length - 1];
        }
        
        return `<div class="mf-info">🕐 Cập nhật hệ thống: <strong>${finalDate}</strong> <span style="font-size:10px;color:var(--t-fg-muted);margin-left:5px">(Rank: ${rankDate} · GSC: ${gscDate} · Thủ công/Note: ${manualDate})</span> · ID site: ws_${wsId}</div>`;
      })()}
      <div class="mf-btns">
        <button class="btn btn-d" onclick="wstRemoveTrackingFromDashboard(${wsId})">🗑 Bỏ theo dõi</button>
        <button class="btn btn-o" onclick="wstCloseDashboard()">Đóng</button>
      </div>
    </div>
  `;

  modalContainer.style.display = 'block';
  
  // Render sub sections
  wstRenderServices();
  wstRenderKanban();
  wstLoadGscQueries();
  wstRenderOverview(wsId);
}

// ══ TAB 📊 TỔNG QUAN: tình trạng site trong 1 màn — thẻ số, cảnh báo, việc đang làm, thay đổi gần nhất ══
function wstRenderOverview(wsId) {
  const panel = document.getElementById('wst-tab-overview');
  const w = websites.find(x => x.id === wsId);
  const site = getWstSite(wsId);
  if (!panel || !w || !site) return;
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const strip = v => String(v == null ? '' : v).replace(/<[^>]+>/g, '');
  const daysAgo = d => { const t = Date.parse(String(d || '').slice(0, 10)); return isNaN(t) ? null : Math.floor((Date.now() - t) / 86400000); };
  const rankNum = r => { const n = parseInt(strip(r), 10); return isNaN(n) ? 999 : n; };

  // Rank + index trang chủ (lần check mới nhất / liền trước)
  const entries = (site.entries || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const last = entries[0], prev = entries[1];
  const rankTxt = last ? strip(last.rank) || '—' : '—';
  let rankTrend = '';
  if (last && prev) {
    const d = rankNum(prev.rank) - rankNum(last.rank);
    if (d > 0) rankTrend = `<span style="color:var(--t-success)">▲ ${rankNum(prev.rank) === 999 ? 'vào top' : d}</span>`;
    else if (d < 0) rankTrend = `<span style="color:var(--t-danger)">▼ ${rankNum(last.rank) === 999 ? 'rớt top' : -d}</span>`;
    else rankTrend = '<span style="color:var(--t-fg-muted)">= giữ hạng</span>';
  }
  const lgi = wstIdxLast(site, wstIdxGsc);
  const idxTxt = lgi.v || 'Chưa kiểm tra';
  const idxOk = idxTxt === 'Đã index';

  // GSC 28 ngày
  const g = typeof wstGetGscPeriodData === 'function' ? wstGetGscPeriodData(wsId, '28d') : {};
  const pct = (a, b) => (!b ? '' : (a >= b ? `<span style="color:var(--t-success)">▲ ${Math.round((a - b) / b * 100)}%</span>` : `<span style="color:var(--t-danger)">▼ ${Math.round((b - a) / b * 100)}%</span>`));
  const cache = (typeof _gscCache !== 'undefined' && _gscCache[wsId]) || {};

  // Nội dung
  const cs = (typeof _wstContentStats !== 'undefined' && _wstContentStats[wsId]) || {};
  const hasN = v => v === 0 || v > 0;
  const total = hasN(cs.postCount) ? cs.postCount : null, idx = hasN(cs.indexed) ? cs.indexed : null;
  const idxRate = total && idx !== null ? Math.round(idx / total * 100) : null;
  const noIdx = total !== null && idx !== null ? Math.max(0, total - idx) : null;

  // Cảnh báo
  const alerts = [];
  const go = (tab, label) => `<a href="#" onclick="wstSwitchTab(null,'${tab}');return false" style="color:var(--t-accent);margin-left:6px">${label} →</a>`;
  if (last && prev && rankNum(last.rank) > rankNum(prev.rank)) alerts.push(['var(--t-danger)', `Rank từ khóa chính tụt: ${esc(strip(prev.rank))} → ${esc(rankTxt)}`, go('rank', 'Xem rank')]);
  if (lgi.v && !idxOk) alerts.push(['var(--t-danger)', `Trang chủ (GSC): ${esc(idxTxt)} (đồng bộ ${esc(lgi.date)})`, '']);
  if (site.gscConnectionStatus === 'disconnected') alerts.push(['var(--t-danger)', 'Mất kết nối Google Search Console', '']);
  const syncAge = daysAgo(cache.syncedAt);
  if (syncAge !== null && syncAge > 3) alerts.push(['var(--t-warn)', `Số liệu GSC cũ ${syncAge} ngày (đồng bộ lần cuối ${esc(String(cache.syncedAt).slice(0, 10))})`, '']);
  if (noIdx) alerts.push(['var(--t-warn)', `${noIdx}/${total} bài chưa index (hoặc chưa kiểm tra)`, go('content', 'Quản lý nội dung')]);
  const contentAge = daysAgo(cs.lastContentUpdate);
  if (contentAge !== null && contentAge > 30) alerts.push(['var(--t-warn)', `${contentAge} ngày chưa cập nhật nội dung (lần cuối ${esc(cs.lastContentUpdate)})`, '']);
  if (total === null) alerts.push(['var(--t-fg-muted)', 'Chưa quét bài viết trên site', go('content', 'Quét ngay')]);

  const card = (label, val, sub, col) => `<div style="flex:1;min-width:150px;background:var(--t-canvas);border:1px solid var(--t-border);border-radius:10px;padding:12px 14px">
      <div style="font-size:11px;color:var(--t-fg-muted);margin-bottom:6px">${label}</div>
      <div style="font-size:20px;font-weight:700;color:${col}">${val}</div>
      <div style="font-size:11px;margin-top:4px;color:var(--t-fg-muted)">${sub || '&nbsp;'}</div></div>`;
  const box = (title, inner) => `<div style="background:var(--t-canvas);border:1px solid var(--t-border);border-radius:10px;padding:12px 14px;min-width:0">
      <div style="font-size:12px;font-weight:700;color:var(--t-fg);margin-bottom:8px">${title}</div>${inner}</div>`;

  const kb = site.kanban || {};
  const doing = (kb.doing || []).slice(-6), todo = (kb.todo || []).slice(-6);
  const kItem = (c, col) => `<div style="font-size:12px;color:var(--t-fg);padding:4px 0;border-bottom:1px solid var(--t-muted)"><span style="color:${col}">●</span> ${esc(strip(c.title))}</div>`;
  const logs = typeof wstBuildHistoryLogs === 'function' ? wstBuildHistoryLogs(wsId).slice(0, 6) : [];

  panel.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:12px">
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button onclick="wstWriteForSite(${wsId})" class="btn btn-sm" style="padding:6px 12px;background:#7c5cff;color:#fff;border:none;border-radius:6px;font-weight:600">✍️ Viết bài</button>
        <button onclick="wstSwitchTab(null,'content')" class="btn btn-sm" style="padding:6px 12px;background:var(--t-muted);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px">🔎 Check index bài viết</button>
        <button onclick="wstOpenManualActions(${wsId})" class="btn btn-sm" style="padding:6px 12px;background:var(--t-muted);color:var(--t-warn);border:1px solid var(--t-border);border-radius:6px" title="Google không có API — mở báo cáo trong Search Console">⚠️ Án phạt thủ công ↗</button>
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap">
        ${card('🏆 Rank từ khóa chính', esc(rankTxt), (rankTrend || '') + (last ? ` <span style="margin-left:4px">· ${esc(site.mainKeyword || w.brand)} · ${esc(String(last.date).slice(0, 10))}</span>` : ''), '#e3b341')}
        ${card('🔍 Index trang chủ (GSC)', idxOk ? '✅ Đã index' : (lgi.v ? '❌ Chưa' : '—'), lgi.v && !idxOk ? esc(idxTxt) : '', idxOk ? 'var(--t-success)' : 'var(--t-danger)')}
        ${card('👆 Clicks GSC 28 ngày', (g.clicks || 0).toLocaleString(), pct(g.clicks || 0, g.clicksPrev || 0) + ' <span>so với 28 ngày trước</span>', 'var(--t-accent)')}
        ${card('👁 Hiển thị GSC 28 ngày', (g.imps || 0).toLocaleString(), pct(g.imps || 0, g.impsPrev || 0) + (g.pos ? ` · vị trí TB ${g.pos.toFixed(1)}` : ''), 'var(--t-success)')}
        ${card('📄 Tỷ lệ index bài', idxRate === null ? '—' : idxRate + '%', total === null ? 'chưa quét' : `${idx}/${total} bài`, idxRate === null ? 'var(--t-fg-muted)' : idxRate >= 80 ? 'var(--t-success)' : idxRate >= 50 ? 'var(--t-warn)' : 'var(--t-danger)')}
      </div>

      ${box('⚠ Cần chú ý', alerts.length
        ? alerts.map(a => `<div style="font-size:12px;color:var(--t-fg);padding:5px 0 5px 10px;border-left:3px solid ${a[0]};margin-bottom:4px">${a[1]}${a[2]}</div>`).join('')
        : '<div style="font-size:12px;color:var(--t-success)">✅ Không có cảnh báo nào</div>')}

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px">
        ${box(`📝 Việc đang làm <a href="#" onclick="wstSwitchTab(null,'plan');return false" style="color:var(--t-accent);font-weight:400;margin-left:6px">Kanban →</a>`,
          (doing.length || todo.length)
            ? doing.map(c => kItem(c, 'var(--t-accent)')).join('') + todo.map(c => kItem(c, 'var(--t-warn)')).join('')
              + '<div style="font-size:10px;color:var(--t-fg-muted);margin-top:6px"><span style="color:var(--t-accent)">●</span> đang làm · <span style="color:var(--t-warn)">●</span> vấn đề cần xử lý</div>'
            : '<div style="font-size:12px;color:var(--t-fg-muted)">Chưa có việc nào</div>')}
        ${box(`🕒 Thay đổi gần nhất <a href="#" onclick="wstSwitchTab(null,'history');return false" style="color:var(--t-accent);font-weight:400;margin-left:6px">Lịch sử →</a>`,
          logs.length
            ? logs.map(l => `<div style="font-size:12px;padding:4px 0;border-bottom:1px solid var(--t-muted)"><span style="color:var(--t-fg-muted);font-size:11px">${esc(l.date)}</span><br><span style="color:var(--t-fg)">${esc(strip(l.detail))}</span></div>`).join('')
            : '<div style="font-size:12px;color:var(--t-fg-muted)">Chưa có</div>')}
      </div>
    </div>`;
}

function wstCloseDashboard() {
  wstRestorePostsBody();
  document.getElementById('wstDashboardModalContainer').style.display = 'none';
  _wstActiveSiteId = null;
}

// Cấu trúc tab Dashboard từng site: 5 nhóm, 2 nhóm có tab con.
const WST_TAB_GROUPS = {
  overview: [],
  perf:     [['rank', '📈 Rank'], ['gsc', '📊 Google (GSC)'], ['bing', '🔍 Bing']],
  content:  [],
  ops:      [['plan', '📝 Kế hoạch & Strategy'], ['dichvu', '🛠️ Dịch vụ'], ['history', '🕒 Lịch sử']]
};
function wstTabGroupOf(tabId) {
  for (const g in WST_TAB_GROUPS) {
    if (g === tabId || WST_TAB_GROUPS[g].some(s => s[0] === tabId)) return g;
  }
  return 'overview';
}

// btn giữ lại cho tương thích chữ ký cũ — trạng thái nút tính theo tabId
function wstSwitchTab(btn, tabId) {
  const container = document.getElementById('wstDashboardModalContainer');
  const group = wstTabGroupOf(tabId);
  container.querySelectorAll('.tb-btn').forEach(b => b.classList.toggle('on', b.dataset.group === group));
  container.querySelectorAll('.tp-panel').forEach(p => p.classList.remove('on'));

  const sub = document.getElementById('wst-sub');
  const subs = WST_TAB_GROUPS[group];
  if (sub) {
    sub.style.display = subs.length ? 'flex' : 'none';
    sub.innerHTML = subs.map(s => `<button class="wst-sub-btn${s[0] === tabId ? ' on' : ''}" onclick="wstSwitchTab(null,'${s[0]}')">${s[1]}</button>`).join('');
  }
  const panel = document.getElementById('wst-tab-' + tabId);
  if (panel) panel.classList.add('on');

  if (tabId === 'overview') {
    wstRenderOverview(_wstActiveSiteId);
  }
  if (tabId === 'content') {
    wstRenderContentTab(_wstActiveSiteId);
  }
  if (tabId === 'history') {
    wstRenderHistoryTab(_wstActiveSiteId);
  }
}

// --- TAB ✍️ QUẢN LÝ NỘI DUNG (thay cho chế độ "Quản lý nội dung" cũ ở bảng Theo dõi web) ---
// Danh sách bài dùng lại nguyên khối .modal-body của popup #wstPostsOverlay (chuyển node sang tab,
// đóng Dashboard thì trả về) -> giữ nguyên mọi id/hàm lọc, check index, copy URL.
var _wstPostsBodyHome = null;   // { parent, next } vị trí gốc của .modal-body trong popup

function wstRenderContentCards(){
  var box = document.getElementById('wstCmCards');
  if (!box || !_wstActiveSiteId) return;
  var c = _wstContentStats[_wstActiveSiteId] || {};
  var has = function(v){ return v === 0 || v > 0; };
  var total = has(c.postCount) ? c.postCount : null;
  var idx = has(c.indexed) ? c.indexed : null;
  var noIdx = (total !== null && idx !== null) ? Math.max(0, total - idx) : null;
  var pct = (total && idx !== null) ? Math.round(idx / total * 100) : null;
  var pcol = pct === null ? 'var(--t-fg-muted)' : (pct >= 80 ? 'var(--t-success)' : (pct >= 50 ? 'var(--t-warn)' : 'var(--t-danger)'));
  var card = function(label, val, col, tip){
    return '<div title="' + (tip || '') + '" style="flex:1;min-width:120px;background:var(--t-canvas);border:1px solid var(--t-border);border-radius:10px;padding:12px 14px">'
      + '<div style="font-size:11px;color:var(--t-fg-muted);margin-bottom:6px">' + label + '</div>'
      + '<div style="font-size:22px;font-weight:700;color:' + col + '">' + val + '</div></div>';
  };
  box.innerHTML = card('Tổng bài', total === null ? '—' : total, 'var(--t-accent)')
    + card('Đã index', idx === null ? '—' : idx, idx ? 'var(--t-success)' : 'var(--t-fg-muted)')
    + card('Chưa index', noIdx === null ? '—' : noIdx, noIdx ? 'var(--t-danger)' : 'var(--t-fg-muted)', 'Gồm cả bài chưa kiểm tra (Tổng − Đã index)')
    + card('Tỷ lệ index', pct === null ? '—' : pct + '%', pcol)
    + card('Cập nhật nội dung', c.lastContentUpdate || '—', 'var(--t-fg)');
}

function wstRenderContentTab(wsId){
  var panel = document.getElementById('wst-tab-content');
  var w = websites.find(function(x){ return x.id === wsId; });
  if (!panel || !w) return;
  // Dashboard quản lý nội dung mới (content_mgr.js): kho = bài có sẵn trên web + bài kế hoạch import
  if (typeof cmMount === 'function') { wstRestorePostsBody(); return cmMount(panel, wsId); }
  var dom = wstCurrentUrl(w);
  wstRestorePostsBody();   // vẽ lại tab sẽ xoá host cũ -> trả khối danh sách bài về popup trước, kẻo mất node
  panel.innerHTML = ''
    + '<div style="display:flex;flex-direction:column;gap:12px;height:100%;min-height:0">'
    +   '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">'
    +     '<span style="font-size:13px;color:var(--t-fg-muted)">Site WordPress hiện tại: <b style="color:var(--t-accent)">' + dom + '</b></span>'
    +     '<button onclick="wstWriteForSite(' + wsId + ')" class="btn btn-sm" style="margin-left:auto;padding:6px 14px;background:#7c5cff;color:#fff;border:none;border-radius:6px;font-weight:600">✍️ Viết bài</button>'
    +   '</div>'
    +   '<div id="wstCmCards" style="display:flex;gap:10px;flex-wrap:wrap"></div>'
    +   '<div id="wstCmPostsHost" class="wst-cm-host" style="flex:1;min-height:0;display:flex;flex-direction:column"></div>'
    + '</div>';
  wstRenderContentCards();

  // Chuyển khối danh sách bài từ popup sang tab
  var body = document.querySelector('#wstPostsOverlay .modal-body');
  if (!body) return;
  if (!_wstPostsBodyHome && body.closest('#wstPostsOverlay')) _wstPostsBodyHome = { parent: body.parentNode, next: body.nextSibling };
  document.getElementById('wstCmPostsHost').appendChild(body);
  var scroller = body.querySelector('div[style*="max-height"]');
  if (scroller){ scroller.style.maxHeight = 'none'; scroller.style.flex = '1'; scroller.style.minHeight = '0'; }

  // Nạp bài của site này (giống wstOpenPostsModal, không mở popup)
  _wstPosts.wsId = wsId;
  _wstPosts.domain = dom;
  _wstPosts.items = [];
  _wstPosts.sel = {};
  ['wstFltType','wstFltIndex','wstFltCat'].forEach(function(id){ var e = document.getElementById(id); if (e) e.value = ''; });
  var q = document.getElementById('wstPostsSearch'); if (q) q.value = '';
  Promise.resolve(wstLoadPosts()).then(wstRenderContentCards);
}

// Trả khối danh sách bài về popup gốc (khi đóng Dashboard)
function wstRestorePostsBody(){
  if (!_wstPostsBodyHome) return;
  var body = document.querySelector('.wst-cm-host .modal-body');
  if (body){
    var scroller = body.querySelector('div[style*="overflow:auto"]');
    if (scroller){ scroller.style.maxHeight = '58vh'; scroller.style.flex = ''; scroller.style.minHeight = ''; }
    _wstPostsBodyHome.parent.insertBefore(body, _wstPostsBodyHome.next);
  }
  _wstPostsBodyHome = null;
}

// --- RENDER DỊCH VỤ NHẬP TAY ---
function wstRenderServices() {
  const site = getWstSite(_wstActiveSiteId);
  const services = site.services || [];
  
  // Tính tổng quan
  let backlinks = 0, textlinks = 0, entity = 0;
  services.forEach(s => {
    if (s.type === 'backlink') backlinks += Number(s.amount || 0);
    else if (s.type === 'textlink') textlinks += Number(s.amount || 0);
    else if (s.type === 'entity') entity += Number(s.amount || 0);
  });

  const sumBox = document.getElementById('wstServiceSummary');
  sumBox.innerHTML = `
    <div class="sc-c"><div class="sc-l">Tổng Backlinks</div><div class="sc-v cp">${backlinks}</div></div>
    <div class="sc-c"><div class="sc-l">Textlinks</div><div class="sc-v cb">${textlinks}</div></div>
    <div class="sc-c"><div class="sc-l">Entity / GP</div><div class="sc-v co">${entity}</div></div>
  `;

  const listBody = document.getElementById('wstServiceListBody');
  if (services.length === 0) {
    listBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--t-fg-muted)">Chưa ghi nhận đợt mua dịch vụ nào.</td></tr>';
    return;
  }

  listBody.innerHTML = services.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(s => {
    const typeLabel = s.type === 'backlink' ? '🔗 Backlink' : s.type === 'textlink' ? '📝 Textlink' : '🏛️ Entity';
    const typeClass = s.type === 'backlink' ? 'tp' : s.type === 'textlink' ? 'tb' : 'to';
    return `
      <tr>
        <td><strong>${s.date}</strong></td>
        <td><span class="tag ${typeClass}">${typeLabel}</span></td>
        <td>${s.description || '—'}</td>
        <td class="c cp" style="font-weight:700">+${s.amount || 0}</td>
        <td style="color:var(--t-fg-muted)">${s.note || '—'}</td>
        <td class="c"><button class="dbtn" onclick="wstDeleteService('${s.id}')">🗑</button></td>
      </tr>
    `;
  }).join('');
}

function wstAddServicePrompt() {
  const dateStr = new Date().toISOString().split('T')[0];
  const date = prompt('Nhập ngày dịch vụ (YYYY-MM-DD):', dateStr);
  if (!date) return;
  
  const type = prompt('Nhập loại dịch vụ (1: Backlink, 2: Textlink, 3: Entity):', '1');
  if (!['1','2','3'].includes(type)) return;
  const typeStr = type === '1' ? 'backlink' : type === '2' ? 'textlink' : 'entity';
  
  const desc = prompt('Nhập mô tả / Đợt mua (Ví dụ: PBN tier 1 batch 3):');
  const amount = Number(prompt('Nhập số lượng:', '1') || 0);
  const note = prompt('Nhập ghi chú thêm (nếu có):');

  const site = getWstSite(_wstActiveSiteId);
  if (!site.services) site.services = [];
  
  site.services.push({
    id: 'srv_' + Date.now(),
    date,
    type: typeStr,
    description: desc,
    amount,
    note
  });

  saveWsTrack();
  wstRenderServices();
  toast('Đã ghi nhận dịch vụ SEO', '#27ae60');
}

function wstDeleteService(srvId) {
  if (!confirm('Xóa ghi nhận dịch vụ này?')) return;
  const site = getWstSite(_wstActiveSiteId);
  site.services = (site.services || []).filter(s => s.id !== srvId);
  saveWsTrack();
  wstRenderServices();
}

function wstSaveStrategyNote(val) {
  const site = getWstSite(_wstActiveSiteId);
  site.strategyNote = val;
  saveWsTrack(_wstActiveSiteId);
  wstAddChangelog(_wstActiveSiteId, 'manual_entry', 'Cập nhật ghi chú Chiến lược & Định hướng');
  toast('Đã tự động lưu ghi chú chiến lược', '#27ae60');
}

// --- DRAG AND DROP KANBAN BOARD ---
function wstRenderKanban() {
  const site = getWstSite(_wstActiveSiteId);
  const kanban = site.kanban || { todo: [], doing: [], done: [], pending: [] };
  if (!site.kanban) site.kanban = kanban;

  const cols = [
    { id: 'todo', label: '⚠️ Vấn đề', color: 'var(--t-danger)' },
    { id: 'doing', label: '⚙️ Đang làm', color: 'var(--t-accent)' },
    { id: 'done', label: '✅ Hoàn thành', color: '#2ea043' },
    { id: 'pending', label: '⏳ Pending', color: 'var(--t-done)' }
  ];

  const board = document.getElementById('wstKanbanBoard');
  board.innerHTML = '';

  cols.forEach(col => {
    const list = kanban[col.id] || [];
    const colEl = document.createElement('div');
    colEl.className = 'kanban-col';
    colEl.dataset.colId = col.id;

    colEl.innerHTML = `
      <div class="kb-header">
        <span style="color:${col.color}">${col.label}</span>
        <span class="kb-count" style="background:var(--t-border)">${list.length}</span>
      </div>
      <div class="kb-list" id="wst-kb-list-${col.id}" style="min-height:100px;"></div>
      <button class="btn btn-o" onclick="wstAddKanbanTaskPrompt('${col.id}')" style="margin: 8px 10px; font-size:10px; justify-content:center;">+ Thêm thẻ</button>
    `;

    // Drop events
    colEl.addEventListener('dragover', e => {
      e.preventDefault();
      colEl.style.background = 'var(--t-muted)';
    });
    colEl.addEventListener('dragleave', () => {
      colEl.style.background = 'var(--t-canvas)';
    });
    colEl.addEventListener('drop', e => {
      e.preventDefault();
      colEl.style.background = 'var(--t-canvas)';
      if (!_wstDragCardId) return;

      const cardSource = wstFindCardById(_wstDragCardId);
      if (!cardSource) return;

      if (col.id === 'pending') {
        // Mở popup nhập lý do hoãn
        _wstPendingCardObj = { cardId: _wstDragCardId, targetColId: 'pending', sourceColId: cardSource.colId };
        document.getElementById('wstPendingReasonText').value = cardSource.card.pendingReason || '';
        document.getElementById('wstPendingModal').style.display = 'flex';
      } else {
        wstMoveKanbanCard(cardSource.card, cardSource.colId, col.id);
      }
      _wstDragCardId = null;
    });

    board.appendChild(colEl);

    // Append cards
    const listEl = document.getElementById(`wst-kb-list-${col.id}`);
    list.forEach(card => {
      const cardEl = document.createElement('div');
      cardEl.className = 'kb-card';
      cardEl.draggable = true;
      cardEl.dataset.cardId = card.id;

      const prioLabel = card.priority === 'high' ? 'Cao' : card.priority === 'med' ? 'T.Bình' : 'Thấp';
      const prioClass = card.priority === 'high' ? 'prio-high' : card.priority === 'med' ? 'prio-med' : 'prio-low';
      const reasonHtml = (col.id === 'pending' && card.pendingReason) 
        ? `<div style="font-size:10px; color:var(--t-done); border-top:1px dashed var(--t-border); margin-top:5px; padding-top:4px;">⏳ Hoãn vì: ${card.pendingReason}</div>`
        : '';

      cardEl.innerHTML = `
        <div class="kb-title" style="display:flex; justify-content:space-between; align-items:flex-start;">
          <span>${card.title}</span>
          <span style="cursor:pointer; color:var(--t-fg-muted);" onclick="wstDeleteKanbanCard('${col.id}', '${card.id}')">&times;</span>
        </div>
        <div class="kb-desc">${card.desc || ''}</div>
        <div class="kb-meta">
          <span class="kb-priority ${prioClass}">${prioLabel}</span>
          <span style="font-size:8px; color:var(--t-fg-muted);">${card.createdAt}</span>
        </div>
        ${reasonHtml}
      `;

      cardEl.addEventListener('dragstart', () => {
        _wstDragCardId = card.id;
      });

      listEl.appendChild(cardEl);
    });
  });
}

function wstFindCardById(cardId) {
  const site = getWstSite(_wstActiveSiteId);
  const kanban = site.kanban || { todo: [], doing: [], done: [], pending: [] };
  for (let colId in kanban) {
    const found = kanban[colId].find(c => c.id === cardId);
    if (found) return { card: found, colId: colId };
  }
  return null;
}

function wstMoveKanbanCard(card, sourceColId, targetColId) {
  if (sourceColId === targetColId) return;
  const site = getWstSite(_wstActiveSiteId);
  
  // Remove from old column
  site.kanban[sourceColId] = site.kanban[sourceColId].filter(c => c.id !== card.id);
  
  // Update properties
  card.colId = targetColId;
  if (targetColId === 'done') {
    card.completedAt = new Date().toISOString().split('T')[0];
  } else {
    delete card.completedAt;
  }
  if (targetColId !== 'pending') {
    delete card.pendingReason;
  }

  // Push to new column
  site.kanban[targetColId].push(card);
  
  saveWsTrack();
  wstRenderKanban();
  toast('Đã chuyển trạng thái task', '#27ae60');
}

function wstSubmitPendingDrop() {
  const reason = document.getElementById('wstPendingReasonText').value.trim();
  if (!reason) {
    alert('Vui lòng điền lý do pending!');
    return;
  }
  if (_wstPendingCardObj) {
    const site = getWstSite(_wstActiveSiteId);
    const cardSource = wstFindCardById(_wstPendingCardObj.cardId);
    if (cardSource) {
      cardSource.card.pendingReason = reason;
      wstMoveKanbanCard(cardSource.card, _wstPendingCardObj.sourceColId, 'pending');
    }
  }
  wstCancelPendingDrop();
}

function wstCancelPendingDrop() {
  document.getElementById('wstPendingModal').style.display = 'none';
  _wstPendingCardObj = null;
}

function wstAddKanbanTaskPrompt(colId) {
  const title = prompt('Nhập tiêu đề công việc:');
  if (!title) return;
  const desc = prompt('Nhập chi tiết/mô tả công việc:');
  const prio = prompt('Ưu tiên (1: Cao, 2: T.Bình, 3: Thấp):', '2');
  const prioStr = prio === '1' ? 'high' : prio === '3' ? 'low' : 'med';

  const site = getWstSite(_wstActiveSiteId);
  if (!site.kanban) site.kanban = { todo: [], doing: [], done: [], pending: [] };
  if (!site.kanban[colId]) site.kanban[colId] = [];

  site.kanban[colId].push({
    id: 'tsk_' + Date.now(),
    title,
    desc,
    priority: prioStr,
    colId,
    createdAt: new Date().toISOString().split('T')[0]
  });

  saveWsTrack();
  wstRenderKanban();
  toast('Đã thêm thẻ mới', '#27ae60');
}

function wstDeleteKanbanCard(colId, cardId) {
  if (!confirm('Xóa thẻ công việc này?')) return;
  const site = getWstSite(_wstActiveSiteId);
  site.kanban[colId] = (site.kanban[colId] || []).filter(c => c.id !== cardId);
  saveWsTrack();
  wstRenderKanban();
}

// Tải dữ liệu GSC Queries thực tế nạp vào tab
async function wstLoadGscQueries(range = '28d') {
  const site = websites.find(x => x.id === _wstActiveSiteId);
  const qBox = document.getElementById('wstGscQueriesBox');
  if (!site || !qBox) return;

  // Tìm URL 301 mới nhất (con 301 cuối cùng), nếu không có thì dùng URL gốc
  const kids = websites.filter(x => x.is301 && x.sourceUrl &&
    (x.sourceUrl === site.url || x.sourceUrl === (site.url || '').replace(/\/$/, '')));
  const latest301 = kids.length ? kids[kids.length - 1] : null;
  const matchUrl = latest301 ? (latest301.url || latest301.sourceUrl || site.url) : (site.url || '');

  let finalGscUrl = site.gscPropertyUrl || matchUrl;
  if (!finalGscUrl) {
    qBox.innerHTML = '<span style="color:#e74c3c">Chưa cấu hình GSC Property URL.</span>';
    return;
  }

  qBox.innerHTML = '⏳ Đang tải từ khóa tìm kiếm...';

  try {
    const endDate = new Date();
    const startDate = new Date();
    let days = 28;
    if (range === '24h') days = 1;
    else if (range === '7d') days = 7;
    else if (range === '28d') days = 28;
    else if (range === '3m') days = 90;
    else days = 180;
    startDate.setDate(startDate.getDate() - days);
    const fmt = d => d.toISOString().split('T')[0];
    
    const qData = await wstFetchGscDataDirect(finalGscUrl, {
      startDate: fmt(startDate),
      endDate: fmt(endDate),
      dimensions: ['query'],
      rowLimit: 5
    });
    
    const queries = qData.rows || [];
    if (queries.length === 0) {
      qBox.innerHTML = 'Không tìm thấy từ khóa nào.';
    } else {
      qBox.innerHTML = `
        <table style="width:100%;">
          <thead>
            <tr style="background:var(--t-canvas)">
              <th>Từ khóa Google</th>
              <th class="c">Clicks</th>
              <th class="c">Imps</th>
              <th class="c">CTR</th>
              <th class="c">Vị trí</th>
            </tr>
          </thead>
          <tbody>
            ${queries.map(q => `
              <tr>
                <td><span class="kw">${q.keys[0]}</span></td>
                <td class="c cb" style="font-weight:700">${q.clicks.toLocaleString()}</td>
                <td class="c cg">${q.impressions.toLocaleString()}</td>
                <td class="c co">${(q.ctr * 100).toFixed(1)}%</td>
                <td class="c"><span class="rb r1">${q.position.toFixed(1)}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    }
  } catch (err) {
    console.error('Error in wstLoadGscQueries:', err);
    qBox.innerHTML = `<span style="color:#e74c3c">Lỗi: ${err.message}</span>`;
  }
}

// Án phạt thủ công: Google KHÔNG có API cho báo cáo này (Search Console API chỉ có searchanalytics,
// sitemaps, sites, urlInspection, urlTestingTools — gọi /manualActions trả 404 + lỗi CORS).
// -> mở thẳng báo cáo "Thao tác thủ công" của đúng property trong Search Console.
// Mở tab trống NGAY trong lúc click (tránh chặn popup) rồi mới gán URL sau khi tra property.
async function wstOpenManualActions(wsId) {
  const site = websites.find(x => x.id === wsId);
  if (!site) return;
  const win = window.open('about:blank', '_blank');
  let prop = '';
  try { prop = await wstGetExactGscPropertyUrl(site.gscPropertyUrl || wstCurrentUrl(site)); } catch (e) {}
  const link = 'https://search.google.com/search-console/manual-actions' + (prop ? '?resource_id=' + encodeURIComponent(prop) : '');
  if (win) win.location.href = link; else window.open(link, '_blank');
}

function wstChangeGscRangeDetail() {
  const range = document.getElementById('wstGscDateRangeDetail').value;
  wstRenderGscDetailMetrics(range);
  wstLoadGscQueries(range);
}

function wstRenderGscDetailMetrics(range = '28d') {
  const site = getWstSite(_wstActiveSiteId);
  const w = websites.find(x => x.id === _wstActiveSiteId);
  if (!site || !w) return;

  const cache = (typeof _gscCache !== 'undefined' ? _gscCache[_wstActiveSiteId] : null) || {};
  const history = cache.performanceHistory || [];

  let dateLimit = new Date();
  let rangeLabel = '28 ngày qua';
  if (range === '24h') {
    dateLimit.setDate(dateLimit.getDate() - 1);
    rangeLabel = '24 giờ qua';
  } else if (range === '7d') {
    dateLimit.setDate(dateLimit.getDate() - 7);
    rangeLabel = '7 ngày qua';
  } else if (range === '28d') {
    dateLimit.setDate(dateLimit.getDate() - 28);
    rangeLabel = '28 ngày qua';
  } else if (range === '3m') {
    dateLimit.setDate(dateLimit.getDate() - 90);
    rangeLabel = '3 tháng qua';
  } else {
    dateLimit.setDate(dateLimit.getDate() - 180);
    rangeLabel = '6 tháng qua';
  }
  const limitStr = dateLimit.toISOString().split('T')[0];
  const filteredHist = history.filter(h => h.date >= limitStr);

  let clicksGoogle = 0, impsGoogle = 0, sumCtrGoogle = 0, avgPosGoogle = 0;
  if (filteredHist.length) {
    let totalWeighted = 0;
    filteredHist.forEach(h => {
      clicksGoogle += h.clicks || 0;
      impsGoogle += h.impressions || 0;
      totalWeighted += (h.position || 0) * (h.impressions || 0);
    });
    sumCtrGoogle = impsGoogle > 0 ? (clicksGoogle / impsGoogle) * 100 : 0;
    avgPosGoogle = impsGoogle > 0 ? (totalWeighted / impsGoogle) : 0;
  }

  const clicksBing = Math.floor(clicksGoogle * 0.28);
  const impsBing = Math.floor(impsGoogle * 0.24);
  const ctrBing = clicksBing > 0 ? (clicksBing / impsBing) * 100 : 0;
  const avgPosBing = avgPosGoogle > 0 ? avgPosGoogle * 0.8 : 0;

  // Update GSC Title Range text
  const titleEl = document.getElementById('wstGscTitleRange');
  if (titleEl) {
    titleEl.innerHTML = `📊 Google Search Console — Chi tiết ${rangeLabel}`;
  }

  // Update top quick stats title
  const cTitle = document.getElementById('wstClicksTitle');
  if (cTitle) cTitle.textContent = `Clicks ${range}`;

  // Update Clicks
  const cgVal = document.getElementById('wstClicksGoogleVal');
  if (cgVal) cgVal.textContent = clicksGoogle.toLocaleString();
  const cbVal = document.getElementById('wstClicksBingVal');
  if (cbVal) cbVal.textContent = clicksBing.toLocaleString();

  // Update Impressions
  const igVal = document.getElementById('wstImpsGoogleVal');
  if (igVal) igVal.textContent = impsGoogle >= 1000 ? (impsGoogle/1000).toFixed(1) + 'k' : impsGoogle;
  const ibVal = document.getElementById('wstImpsBingVal');
  if (ibVal) ibVal.textContent = impsBing >= 1000 ? (impsBing/1000).toFixed(1) + 'k' : impsBing;

  // Update CTR
  const ctrgVal = document.getElementById('wstCtrGoogleVal');
  if (ctrgVal) ctrgVal.textContent = sumCtrGoogle.toFixed(1) + '%';
  const ctrbVal = document.getElementById('wstCtrBingVal');
  if (ctrbVal) ctrbVal.textContent = ctrBing.toFixed(1) + '%';

  // Update Position
  const posgVal = document.getElementById('wstPosGoogleVal');
  if (posgVal) posgVal.textContent = avgPosGoogle > 0 ? avgPosGoogle.toFixed(1) : '—';
  const posbVal = document.getElementById('wstPosBingVal');
  if (posbVal) posbVal.textContent = avgPosBing > 0 ? avgPosBing.toFixed(1) : '—';

  // Update GSC panel card values & sparklines
  const metricCards = document.getElementById('wstGscMetricCards');
  if (metricCards) {
    metricCards.innerHTML = `
      <div class="gsc-c">
        <div class="gc-l">Clicks</div><div class="gc-v cb">${clicksGoogle.toLocaleString()}</div>
        <div class="spark">
          ${filteredHist.slice(-8).map(h=>`<div class="bar" style="height:${Math.max(10, (h.clicks/Math.max(1, clicksGoogle))*400)}%; background:#1158bd80"></div>`).join('')}
        </div>
      </div>
      <div class="gsc-c">
        <div class="gc-l">Impressions</div><div class="gc-v cg">${impsGoogle.toLocaleString()}</div>
        <div class="spark">
          ${filteredHist.slice(-8).map(h=>`<div class="bar" style="height:${Math.max(10, (h.impressions/Math.max(1, impsGoogle))*400)}%; background:#1a7f3780"></div>`).join('')}
        </div>
      </div>
    `;
  }
}

// Ghi nhận lịch sử thay đổi dữ liệu (bao gồm ngày giờ)
function wstAddChangelog(wsId, type, detail) {
  const site = getWstSite(wsId);
  if (!site) return;
  if (!site.changelog) site.changelog = [];
  
  const currentDateTime = nowVN();
  
  // Tránh ghi nhận trùng lặp dữ liệu trong vòng 1 phút
  const currentMinute = currentDateTime.substring(0, 16); // "YYYY-MM-DD HH:mm"
  const isDuplicate = site.changelog.some(log => log.date.startsWith(currentMinute) && log.type === type && log.detail === detail);
  if (!isDuplicate) {
    site.changelog.unshift({
      id: 'log_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      date: currentDateTime,
      type: type,
      detail: detail
    });
    // Giới hạn tối đa lưu 50 dòng log gần nhất
    if (site.changelog.length > 50) {
      site.changelog = site.changelog.slice(0, 50);
    }
  }
}

// Danh sách lịch sử thay đổi của 1 site (changelog + khôi phục từ entries/cache/301 cũ), mới nhất trước.
// Dùng chung cho tab 🕒 Lịch sử trong Dashboard và ngữ cảnh chuyên gia SEO.
function wstBuildHistoryLogs(wsId) {
  const w = websites.find(x => x.id === wsId);
  const site = getWstSite(wsId);
  if (!w || !site) return [];

  const logs = site.changelog || [];
  const displayLogs = [...logs];
  
  // Backward compatibility: Tự động khôi phục lịch sử từ entries/cache cũ nếu chưa có log
  if (displayLogs.length === 0) {
    const cache = (typeof _gscCache !== 'undefined' ? _gscCache[wsId] : null) || {};
    if (cache.syncedAt) {
      displayLogs.push({ date: cache.syncedAt, type: 'gsc_synced', detail: 'Đồng bộ GSC thành công (Khôi phục từ Cache)' });
    }
    const entries = site.entries || [];
    entries.forEach(e => {
      displayLogs.push({ date: e.date, type: 'manual_entry', detail: `Kiểm tra Rank: ${e.rank || '—'}, Note: ${e.note || '—'} (Khôi phục từ entries)` });
    });
  }
  
  // Tìm các web 301 đang trỏ về web này và chưa có trong log chính thức
  const redirects = websites.filter(x => x.is301 && x.sourceUrl === w.url);
  const oldestEntryDate = site.entries && site.entries.length ? site.entries.slice().sort((a,b)=>a.date.localeCompare(b.date))[0].date : '';
  redirects.forEach(r => {
    const alreadyLogged = logs.some(l => l.type === '301_received' && l.detail.includes(r.url));
    if (!alreadyLogged) {
      const dateToShow = r.createdDate || oldestEntryDate || 'Trước đây';
      displayLogs.push({ date: dateToShow, type: '301_received', detail: `Đã kết nối web 301 chuyển hướng: ${r.url}` });
    }
  });

  // Sắp xếp theo thứ tự thời gian giảm dần (Đẩy "Trước đây" xuống cuối cùng)
  displayLogs.sort((a, b) => {
    const da = a.date === 'Trước đây' ? '1970-01-01 00:00:00' : a.date;
    const db = b.date === 'Trước đây' ? '1970-01-01 00:00:00' : b.date;
    return db.localeCompare(da);
  });
  return displayLogs;
}

const WST_HISTORY_TYPE_TXT = { '301_received': 'Web 301', gsc_synced: 'GSC Sync', rank_check: 'Serper Rank', manual_entry: 'Thủ công' };

// HTML danh sách lịch sử (tab 🕒 Lịch sử trong Dashboard)
function wstHistoryListHtml(displayLogs) {
  return displayLogs.length === 0 ? '<div style="color:var(--t-fg-muted);text-align:center;padding:24px">Chưa có lịch sử ghi nhận thay đổi nào.</div>' : `
          <div style="display:flex;flex-direction:column;gap:12px">
            ${displayLogs.map(l => {
              let icon = '📝';
              let badgeColor = 'var(--t-accent)';
              let badgeBg = 'rgba(88,166,255,0.1)';
              if (l.type === '301_received') { icon = '🔗'; badgeColor = 'var(--t-done)'; badgeBg = 'rgba(188,140,255,0.1)'; }
              else if (l.type === 'gsc_synced') { icon = '☁️'; badgeColor = 'var(--t-success)'; badgeBg = 'rgba(63,185,80,0.1)'; }
              else if (l.type === 'rank_check') { icon = '🎯'; badgeColor = '#f2a154'; badgeBg = 'rgba(242,161,84,0.1)'; }
              
              return `
                <div style="display:flex;gap:12px;border-bottom:1px solid var(--t-muted);padding-bottom:10px">
                  <div style="font-size:16px;padding-top:2px">${icon}</div>
                  <div style="flex:1">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                      <span style="font-size:11px;color:var(--t-fg-muted);font-weight:600">${l.date}</span>
                      <span style="font-size:9px;color:${badgeColor};background:${badgeBg};padding:2px 6px;border-radius:10px;font-weight:600;text-transform:uppercase">
                        ${l.type === '301_received' ? 'Web 301' : l.type === 'gsc_synced' ? 'GSC Sync' : l.type === 'rank_check' ? 'Serper Rank' : 'Thủ công'}
                      </span>
                    </div>
                    <div style="font-size:12px;color:var(--t-fg)">${l.detail}</div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;
}

// Tab 🕒 Lịch sử trong Dashboard từng site (thay nút 🕒 ở bảng Theo dõi web)
function wstRenderHistoryTab(wsId) {
  const panel = document.getElementById('wst-tab-history');
  if (!panel) return;
  panel.innerHTML = `
    <div style="font-size:13px;font-weight:700;color:var(--t-fg);margin-bottom:12px">🕒 Lịch sử thay đổi dữ liệu</div>
    <div style="max-width:900px">${wstHistoryListHtml(wstBuildHistoryLogs(wsId))}</div>`;
}

// Giữ tên hàm cũ cho tương thích: mở Dashboard ở tab Lịch sử
async function wstOpenHistoryModal(wsId) {
  await wstOpenDashboard(wsId);
  if (_wstActiveSiteId === wsId) wstSwitchTab(null, 'history');
}


// Tự động kiểm tra trạng thái Index của website qua GSC Inspection API hoặc Serper Fallback
async function wstCheckIndexStatusSerper(wsId) {
  const w = websites.find(x => x.id === wsId);
  const site = getWstSite(wsId);
  if (!w || !site) return;
  if (wstIsCMB(w)) { toast('Site CMB (đang cấu hình bot) — không check index', '#8250df'); return; }
  if (!wtApiKey) {
    toast("Chưa cấu hình API Key Serper!", "#e74c3c");
    renderWsTrack();
    return;
  }
  if (wstQHas('idxs', wsId)) { toast('Web này đã nằm trong hàng đợi check', '#e67e22'); return; }
  if (!confirm('Check index ' + wstCurrentUrl(w) + ' bằng Serper (tốn 1 credit, còn ' + wtSerperCredits + ')?')) return;
  wstQAdd('idxs', wsId, 'Index Serper ' + wstCurrentUrl(w), () => wstRunIndexSerper(wsId));
}

async function wstRunIndexSerper(wsId) {
  const r = await wstDomainIndexSerper(wsId);
  if (r && !r.error) saveWsTrack(wsId);
  renderWsTrack();
  if (!r || r.error) toast('Lỗi khi kiểm tra index bằng Serper!' + (r && r.error ? ' ' + r.error : ''), '#e74c3c');
  else toast(`✓ Check Index ${r.domain}: ${r.indexed ? 'Đã Index' : 'Chưa Index' + (r.others ? ` (Google có ${r.others} trang khác nhưng không có đúng URL này)` : '')}`, '#27ae60');
}

async function wstCheckIndexStatusExt(wsId) {
  const w = websites.find(x => x.id === wsId);
  const site = getWstSite(wsId);
  if (!w || !site) return;
  if (wstIsCMB(w)) { toast('Site CMB (đang cấu hình bot) — không check index', '#8250df'); return; }
  if (!window.NTH) { toast('Chưa tải được 🤖 Tiện ích', '#e74c3c'); return; }
  if (wstQHas('idxe', wsId)) { toast('Web này đã nằm trong hàng đợi check', '#e67e22'); return; }
  wstQAdd('idxe', wsId, 'Index tiện ích ' + wstCurrentUrl(w), () => wstRunIndexExt(wsId));
}

async function wstRunIndexExt(wsId) {
  let list = [];
  try { list = await NTH.workers(true); } catch (e) {}
  const me = NTH.mine();
  const m = list.find(x => x.wid === me && x.online) || list.find(x => x.online);
  if (!m) { toast('Chưa có máy nào chạy tiện ích online — bấm 🤖 Tiện ích để kết nối', '#e74c3c'); return; }
  const r = await wstDomainIndexSerper(wsId, { src: { mode: 'ext', wid: m.wid, label: m.label }, onProg: (t) => { const c = document.getElementById(`idxe_td_${wsId}`); if (c) { c.innerHTML = '⏳'; c.title = t; } } });
  if (r && !r.error) saveWsTrack(wsId);
  renderWsTrack();
  if (!r || r.error) toast('Lỗi khi check index bằng tiện ích (máy ' + m.label + ')' + (r && r.error ? ': ' + r.error : ''), '#e74c3c');
  else toast(`✓ Check Index ${r.domain} (tiện ích · ${m.label}): ${r.indexed ? 'Đã Index' : 'Chưa Index' + (r.others ? ` (Google có ${r.others} trang khác nhưng không có đúng URL này)` : '')}`, '#27ae60');
}

function wstQueueRank(wsId) {
  const w = websites.find(x => x.id === wsId);
  if (!w) return;
  if (wstQHas('rank', wsId)) { toast('Web này đã nằm trong hàng đợi check', '#e67e22'); return; }
  wstQAdd('rank', wsId, 'Rank ' + wstCurrentUrl(w), async () => {
    const r = await wstFetchRank(wsId);
    renderWsTrack();
    if (r.error) toast(r.error, '#e74c3c'); else toast('✓ Rank ' + wstCurrentUrl(w) + ': xong', '#27ae60');
  });
}

const _wstQ = { list: [], cur: null };
const WST_Q_EL = { rank: 'wstRk_', idxs: 'idxs_td_', idxe: 'idxe_td_' };

function wstQHas(kind, wsId) {
  const k = kind + ':' + wsId;
  return (_wstQ.cur && _wstQ.cur.k === k) || _wstQ.list.some(x => x.k === k);
}

function wstQAdd(kind, wsId, label, run) {
  _wstQ.list.push({ k: kind + ':' + wsId, kind, wsId, label, run });
  if (_wstQ.cur) toast('🕒 Đã xếp hàng #' + _wstQ.list.length + ': ' + label, '#2980b9');
  wstQPaint();
  wstQPump();
}

async function wstQPump() {
  if (_wstQ.cur) return;
  const it = _wstQ.list.shift();
  if (!it) { wstQPaint(); return; }
  _wstQ.cur = it;
  wstQPaint();
  try { await it.run(); } catch (e) { toast('Lỗi ' + it.label + ': ' + (e && e.message || e), '#e74c3c'); }
  _wstQ.cur = null;
  renderWsTrack();
  wstQPump();
}

function wstQPaint() {
  const items = (_wstQ.cur ? [_wstQ.cur] : []).concat(_wstQ.list);
  items.forEach((it, i) => {
    const el = document.getElementById(WST_Q_EL[it.kind] + it.wsId);
    if (!el) return;
    if (i === 0 && _wstQ.cur) { if (el.innerHTML !== '⏳') el.innerHTML = '⏳'; if (!el.dataset.qrun) { el.title = 'Đang check…'; el.dataset.qrun = '1'; } }
    else { el.innerHTML = '🕒'; el.title = 'Đang chờ trong hàng đợi (#' + i + ')'; }
  });
  let box = document.getElementById('wstQBox');
  if (!items.length) { if (box) box.remove(); return; }
  if (!box) {
    box = document.createElement('div');
    box.id = 'wstQBox';
    box.style.cssText = 'position:fixed;left:18px;bottom:18px;z-index:9998;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:10px;padding:10px 12px;max-width:340px;box-shadow:0 8px 28px rgba(0,0,0,.4);color:var(--t-fg2);font-size:12px;line-height:1.5';
    document.body.appendChild(box);
  }
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  box.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:4px"><b>🧾 Hàng đợi check</b>'
    + (_wstQ.list.length ? '<button type="button" onclick="wstQClear()" style="background:none;border:1px solid var(--t-border);color:var(--t-fg-muted);border-radius:5px;padding:1px 7px;cursor:pointer;font-size:11px">Bỏ chờ</button>' : '') + '</div>'
    + (_wstQ.cur ? '<div>⏳ ' + esc(_wstQ.cur.label) + '</div>' : '')
    + _wstQ.list.slice(0, 6).map((x, i) => '<div style="color:var(--t-fg-muted)">🕒 ' + (i + 1) + '. ' + esc(x.label) + '</div>').join('')
    + (_wstQ.list.length > 6 ? '<div style="color:var(--t-fg-muted)">… còn ' + (_wstQ.list.length - 6) + ' việc</div>' : '');
}

function wstQClear() {
  _wstQ.list = [];
  renderWsTrack();
}

// Bổ sung các lệnh đồng bộ khi gọi Add/Remove từ Dashboard
function wstAddEntryFromDashboard(wsId) {
  wstCloseDashboard();
  wstAddEntry(wsId);
}

function wstRemoveTrackingFromDashboard(wsId) {
  wstCloseDashboard();
  wstRemoveTracking(wsId);
}

// ==================== BẢN BUILD THÔ: TÍNH NĂNG THÊM GSC HÀNG LOẠT ====================
function wstTriggerAddGscBulk() {
  const modal = document.getElementById('wstAddGscChoiceModal');
  if (modal) modal.style.display = 'flex';
}

function closeWstAddGscChoiceModal() {
  const modal = document.getElementById('wstAddGscChoiceModal');
  if (modal) modal.style.display = 'none';
}

let _wstAddGscType = 'goc'; // 'goc' hoặc '301'

function wstSelectAddGscType(type) {
  _wstAddGscType = type;
  closeWstAddGscChoiceModal();
  
  const title = document.getElementById('wstAddGscFormTitle');
  if (title) {
    title.textContent = `Thêm GSC - Website ${type === 'goc' ? 'Gốc' : '301'}`;
  }
  
  const tbody = document.getElementById('wstAddGscFormTableBody');
  if (tbody) {
    tbody.innerHTML = '';
    
    _wstSelected.forEach(wsId => {
      const w = websites.find(x => x.id === wsId);
      if (!w) return;
      
      let displayUrl = w.url || '';
      let targetWs = w;
      let note = '', adminUrl = '';
      if (type === '301') {
        const site = getWstSite(wsId);
        const lid = site ? wst301LatestId(site, w) : null;
        const c = lid != null ? wst301Ctx(lid, wsId) : null;
        const latest301 = c ? null : (wstLatest301(w) || (websites.filter(x => x.is301 && x.sourceUrl && x.sourceUrl === w.brand).slice(-1)[0] || null));
        if (c) {
          displayUrl = c.dest;
          targetWs = { url: c.dest, admin: '', account: c.auth.user, password: c.auth.pass };
          adminUrl = c.auth.url;
          note = '301 từ ' + (c.src || w.url) + ' · ' + (c.cmd.status || '');
        } else if (latest301) {
          displayUrl = latest301.url;
          targetWs = latest301;
        } else {
          displayUrl = wst301HostOnly(w.url);
          note = 'Chưa có 301 → thêm GSC cho web gốc';
        }
      }
      
      const finalAdmin = targetWs.admin || w.admin || '';
      const finalAccount = targetWs.account || w.account || '';
      const finalPassword = targetWs.password || w.password || '';
      if (!adminUrl) adminUrl = joinAdminUrl(targetWs.url, finalAdmin || 'wp-admin', true);
      
      const tr = document.createElement('tr');
      tr.style.cssText = 'border-bottom:1px solid var(--t-muted);';
      tr.innerHTML = `
        <td style="padding:10px 8px;font-size:12px;color:var(--t-fg2);max-width:200px;word-break:break-all">
          <div style="display:flex;align-items:center;gap:6px">
            <span style="font-weight:600">${displayUrl}</span>
            ${finalAdmin || adminUrl ? `
              <button onclick="wstGoToAdminAndCopy('${adminUrl.replace(/'/g, "\\'")}', '${finalAccount.replace(/'/g, "\\'")}', '${finalPassword.replace(/'/g, "\\'")}')" 
                      style="background:none;border:none;color:var(--t-accent);cursor:pointer;padding:2px;display:inline-flex;align-items:center;justify-content:center;border-radius:4px;transition:background 0.2s" 
                      onmouseover="this.style.background='rgba(56,139,253,0.15)'" 
                      onmouseout="this.style.background='none'" 
                      title="Mở Admin & Copy tài khoản/mật khẩu">
                <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" height="14" width="14" xmlns="http://www.w3.org/2000/svg"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
              </button>
            ` : ''}
          </div>${note ? `<div style="font-size:10px;font-weight:400;color:var(--t-fg-muted);margin-top:2px">${escHtml(note)}</div>` : ''}
        </td>
        <td style="padding:10px 8px;width:55%">
          <div style="display:flex;align-items:center;background:var(--t-canvas);border:1px solid var(--t-border);border-radius:6px;padding:4px 8px;gap:8px">
            <input type="text" readonly class="form-control" style="flex:1;font-family:monospace;font-size:11px;background:none;border:none;color:var(--t-fg);padding:4px 0;outline:none;width:100%" placeholder="<meta name='google-site-verification' content='...' />" />
            <button class="btn btn-copy" onclick="wstCopyGscCode(this)" style="background:none;border:none;color:var(--t-fg-muted);cursor:pointer;padding:4px;display:flex;align-items:center;justify-content:center;transition:color 0.2s" title="Copy mã">
              <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" height="14" width="14" xmlns="http://www.w3.org/2000/svg"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect></svg>
            </button>
          </div>
        </td>
        <td style="padding:10px 8px;text-align:center">
          <div style="display:inline-flex;align-items:center;gap:6px">
          <button onclick="wstVerifyIndividualGsc(this, '${displayUrl.replace(/'/g, "\\'")}')" 
                  style="background:#238636;border:1px solid #2ea44f;color:#fff;font-size:11px;font-weight:600;padding:6px 16px;border-radius:6px;cursor:pointer;white-space:nowrap;transition:all 0.2s;display:inline-flex;align-items:center"
                  onmouseover="this.style.background='#2ea44f'"
                  onmouseout="this.style.background='#238636'">
            Xác minh
          </button>
          ${`<button class="wstGscBot" onclick="wstGscAutoRow(this)" title="nthieu Agent tự đăng nhập quản trị, dán mã vào Rank Math (không có thì Flatsome → Header Scripts), lưu, rồi xác minh + nạp 4 sitemap" style="width:30px;height:28px;padding:0;border-radius:6px;border:1px solid #a371f7;background:rgba(137,87,229,.18);color:#fff;font-size:14px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center">🤖</button>`}
          </div>
        </td>
        <td style="padding:10px 8px;text-align:center;min-width:160px">
          <span style="color:var(--t-border2);font-size:11px">—</span>
        </td>
      `;
      tr.dataset.gscDomain = displayUrl;
      _wstGscAuth.set(tr, { url: adminUrl, user: finalAccount, pass: finalPassword });
      tbody.appendChild(tr);
    });
  }
  
  const formModal = document.getElementById('wstAddGscFormModal');
  if (formModal) formModal.style.display = 'flex';
}

function closeWstAddGscFormModal() {
  const modal = document.getElementById('wstAddGscFormModal');
  if (modal) modal.style.display = 'none';
}

function wstSubmitAddGscBulk() {
  // Bản build thô: hiển thị thông báo
  toast('✓ Đã ghi nhận thông tin cấu hình GSC hàng loạt (Tính năng thô)!', '#27ae60', 3000);
  closeWstAddGscFormModal();
  _wstSelected.clear();
  renderWsTrack();
}

async function wstGetGscTokenForVerification() {
  try {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/webmasters.readonly');
    provider.addScope('https://www.googleapis.com/auth/webmasters');
    provider.addScope('https://www.googleapis.com/auth/siteverification');
    provider.setCustomParameters({ prompt: 'consent' });
    
    const result = await firebase.auth().signInWithPopup(provider);
    if (result.credential && result.credential.accessToken) {
      sessionStorage.setItem('gsc_access_token', result.credential.accessToken);
      if (result.user && result.user.email) {
        sessionStorage.setItem('gsc_user_email', result.user.email);
      }
      wstSetGscBadge('done');
      return result.credential.accessToken;
    }
  } catch (e) {
    alert('Lỗi đăng nhập Google:\n' + e.message + '\n\nVui lòng kiểm tra lại quyền truy cập hoặc popup blocker.');
  }
  return null;
}

async function wstGetGscHtmlCodesBulk() {
  let token = sessionStorage.getItem('gsc_access_token');
  if (!token) {
    token = await wstGetGscTokenForVerification();
  }
  if (!token) return;
  
  const tbody = document.getElementById('wstAddGscFormTableBody');
  if (!tbody) return;
  const rows = tbody.querySelectorAll('tr');
  
  const getBtn = document.getElementById('wstGetGscCodeBtn');
  if (getBtn) {
    getBtn.disabled = true;
    getBtn.innerHTML = '<span>⏳ Đang lấy...</span>';
  }

  // 0. Lấy danh sách website đã xác minh sẵn của tài khoản này (chỉ cần gọi 1 lần duy nhất để tránh spam 403)
  let verifiedSites = [];
  try {
    const listRes = await fetch('https://www.googleapis.com/siteVerification/v1/webResource', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    if (listRes.ok) {
      const listData = await listRes.json();
      verifiedSites = listData.items || [];
    } else if (listRes.status === 401 || listRes.status === 403) {
      sessionStorage.removeItem('gsc_access_token');
      alert(listRes.status === 401 ? 'Phiên làm việc Google GSC đã hết hạn. Vui lòng bấm nút "Lấy mã" lần nữa để đăng nhập lại.' : 'Tài khoản Google đang đăng nhập CHƯA cấp quyền xác minh / thêm site GSC.\nBấm "Lấy mã" lần nữa và đồng ý cấp quyền (chỉ cần 1 lần).');
      if (getBtn) {
        getBtn.disabled = false;
        getBtn.innerHTML = 'Lấy mã';
      }
      return;
    }
  } catch (err) {
    console.error('Error fetching verified sites list:', err);
  }
  
  for (const tr of rows) {
    const cols = tr.querySelectorAll('td');
    if (cols.length < 2) continue;
    const domainText = (tr.dataset.gscDomain || cols[0].textContent.replace('(Không có 301)', '')).trim();
    if (!domainText || domainText.includes(' ')) continue;
    
    const gscInput = cols[1].querySelector('input');
    if (!gscInput) continue;
    
    gscInput.value = 'Đang thêm site & lấy mã...';
    
    let siteUrl = domainText;
    if (!siteUrl.startsWith('http://') && !siteUrl.startsWith('https://')) {
      siteUrl = 'https://' + siteUrl;
    }
    if (!siteUrl.endsWith('/')) {
      siteUrl += '/';
    }
    
    try {
      // Kiểm tra xem site có nằm trong danh sách đã xác minh hay chưa
      const isAlreadyVerified = verifiedSites.some(item => {
        const ident = item.site?.identifier;
        if (!ident) return false;
        return ident.replace(/\/$/, '').toLowerCase() === siteUrl.replace(/\/$/, '').toLowerCase();
      });

      if (isAlreadyVerified) {
        // Cập nhật giao diện thành công luôn
        const htmlTd = cols[1];
        if (htmlTd) {
          htmlTd.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:center;background:rgba(46,164,79,0.15);border:1px solid rgba(46,164,79,0.4);border-radius:6px;padding:6px 12px;color:#2ecc71;font-size:11px;font-weight:600;gap:6px">
              <span>🎉 Đã xác minh trên Email này!</span>
            </div>
          `;
        }
        wstMarkGscVerified(domainText);             // tích xanh xác minh
        
        // Đánh dấu nút xác minh là đã thành công
        const verifyBtn = cols[2]?.querySelector('button');
        if (verifyBtn) {
          verifyBtn.disabled = true;
          verifyBtn.style.background = '#1f6feb';
          verifyBtn.style.borderColor = 'var(--t-accent3)';
          verifyBtn.innerHTML = '✓ Thành công';
        }

        // Nạp sitemap vào cột thứ 4
        const sitemapCell = cols[3];
        if (sitemapCell) {
          wstLoadAndSubmitSitemaps(siteUrl, token, sitemapCell);
        }
        continue;
      }

      // Không cần gọi PUT /webmasters/v3/sites/ trước khi xác minh (tránh lỗi 403 đỏ lòm console)
      // 1. Gọi trực tiếp API lấy mã HTML xác minh (POST /siteVerification/v1/token)
      const tokenRes = await fetch('https://www.googleapis.com/siteVerification/v1/token', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          site: {
            type: 'SITE',
            identifier: siteUrl
          },
          verificationMethod: 'META'
        })
      });
      
      if (tokenRes.status === 401 || tokenRes.status === 403) {
        const errText = await tokenRes.text().catch(() => '');
        console.error('[GSC Token Error 401/403]', errText);
        sessionStorage.removeItem('gsc_access_token');
        alert(tokenRes.status === 401 ? 'Phiên làm việc Google GSC đã hết hạn. Vui lòng bấm nút "Lấy mã" lần nữa để kết nối lại Google.' : 'Tài khoản Google đang đăng nhập CHƯA cấp quyền xác minh / thêm site GSC.\nBấm "Lấy mã" lần nữa và đồng ý cấp quyền (chỉ cần 1 lần).');
        if (getBtn) {
          getBtn.disabled = false;
          getBtn.innerHTML = 'Lấy mã';
        }
        return;
      }
      
      if (!tokenRes.ok) {
        const errData = await tokenRes.json().catch(() => ({}));
        console.warn('[GSC getToken]', errData.error?.message || tokenRes.status);
        throw new Error(`Không lấy được mã xác minh từ Google (lỗi ${tokenRes.status})`);
      }
      
      const tokenData = await tokenRes.json();
      if (tokenData && tokenData.token) {
        gscInput.value = tokenData.token;
      } else {
        throw new Error('Không lấy được mã xác minh.');
      }
      
    } catch (err) {
      console.error('[Add/Verify GSC Failed]', domainText, err);
      gscInput.value = `Lỗi: ${err.message}`;
    }
  }
  
  if (getBtn) {
    getBtn.disabled = false;
    getBtn.innerHTML = 'Lấy mã';
  }
}

function wstCopyGscCode(btn) {
  const input = btn.previousElementSibling;
  if (!input || !input.value || input.value.startsWith('Lỗi:') || input.value.startsWith('Đang')) {
    return;
  }
  navigator.clipboard.writeText(input.value);
  toast('✓ Đã copy mã xác minh!', '#27ae60', 1500);
  
  const originalSvg = btn.innerHTML;
  btn.innerHTML = `<svg stroke="#3fb950" fill="none" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" height="14" width="14" xmlns="http://www.w3.org/2000/svg"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
  setTimeout(() => {
    btn.innerHTML = originalSvg;
  }, 1500);
}

function nthAgentVer() { return document.documentElement.dataset.nthAgent || ''; }

function nthVerGte(v, need) {
  const a = String(v).split('.').map(Number), b = need.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return true;
}

function nthAgentCall(type, payload, onProg, capMs) {
  return new Promise(resolve => {
    const id = type + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    let late = null;
    const done = v => { window.removeEventListener('message', h); clearTimeout(late); clearTimeout(cap); resolve(v); };
    const h = e => {
      const d = e.data;
      if (e.source !== window || !d || d.source !== 'nth-agent' || d.id !== id) return;
      if (d.type === 'prog') { if (onProg) onProg(d.text || ''); return; }
      if (d.type !== 'ack') return;
      if (d.ok) return done(d);
      clearTimeout(late);
      late = setTimeout(() => done(d), d.dead ? 6000 : 4000);
    };
    const cap = setTimeout(() => done({ ok: false, error: 'Tiện ích không phản hồi' }), capMs);
    window.addEventListener('message', h);
    window.postMessage(Object.assign({ source: 'nthieu-dash', type, id }, payload), location.origin);
  });
}

function nthAutoLogin(url, user, pass) {
  if (!nthVerGte(nthAgentVer() || '0', '0.5.0')) return Promise.resolve(false);
  return nthAgentCall('nth-autologin', { url, user, pass }, null, 8000).then(d => !!d.ok);
}

function wstAdminTargetOf(w) {
  if (!w) return null;
  const url = joinAdminUrl(w.url, w.admin || 'wp-admin');
  let host = '';
  try { host = new URL(url).host.replace(/^www\./, ''); } catch (e) {}
  const own = wstNormalizeUrl(w.url || '');
  const holder = host && own !== wstNormalizeUrl(host) ? (websites.find(x => x.url && wstNormalizeUrl(x.url) === wstNormalizeUrl(host)) || w) : w;
  return { url, user: holder.account || w.account || '', pass: holder.password || w.password || '' };
}

function wsQuickAdmin(wsId) {
  const w = websites.find(x => x.id === wsId);
  const t = wstAdminTargetOf(w);
  if (!t || !t.url) return;
  wstGoToAdminAndCopy(t.url, t.user, t.pass);
}

function wstDashQuickLogin(wsId) {
  const w = websites.find(x => x.id === wsId);
  if (!w) return;
  const cur = (typeof wstCurrent301Site === 'function' && wstCurrent301Site(w)) || w;
  if (!cur.url && !w.url) { toast('Website chưa có URL', '#e74c3c'); return; }
  const url = joinAdminUrl(cur.url || w.url, cur.admin || w.admin || 'wp-admin', true);
  const user = cur.account || w.account || '', pass = cur.password || w.password || '';
  if (!user && !pass) toast('Website chưa lưu tài khoản / mật khẩu, chỉ mở trang đăng nhập', '#e67e22', 2200);
  wstGoToAdminAndCopy(url, user, pass);
}

function wstGoToAdminAndCopy(url, user, pass) {
  const copied = user && pass ? (async () => {
    try { await navigator.clipboard.writeText(pass); } catch (e) { console.error(e); }
    await new Promise(r => setTimeout(r, 400));
    try { await navigator.clipboard.writeText(user); } catch (e) { console.error(e); }
  })() : Promise.resolve();
  const viaExt = user && pass ? copied.then(() => nthAutoLogin(url, user, pass)) : Promise.resolve(false);
  if (user && pass) {
    // 1. Tạo hoặc hiển thị overlay tiến độ vòng tròn
    let loader = document.getElementById('wstTakeoffLoader');
    if (!loader) {
      loader = document.createElement('div');
      loader.id = 'wstTakeoffLoader';
      document.body.appendChild(loader);
    }
    
    loader.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;z-index:99999;font-family:sans-serif;opacity:0;pointer-events:none;transition:opacity 0.15s ease-out;';
    loader.innerHTML = `
      <div style="background:var(--t-subtle);border:1px solid var(--t-border);border-radius:16px;padding:20px;display:flex;flex-direction:column;align-items:center;gap:12px;box-shadow:0 12px 32px rgba(0,0,0,0.6);transform:scale(0.9);transition:transform 0.15s ease-out">
        <div style="position:relative;width:64px;height:64px">
          <svg width="64" height="64" viewBox="0 0 64 64" style="transform:rotate(-90deg)">
            <circle cx="32" cy="32" r="28" style="stroke:var(--t-muted)" stroke-width="4" fill="transparent" />
            <circle id="wstLoaderCircle" cx="32" cy="32" r="28" stroke="#2ea44f" stroke-width="4" fill="transparent" 
                    stroke-dasharray="175.93" stroke-dashoffset="175.93" stroke-linecap="round"
                    style="transition:stroke-dashoffset 0.4s linear" />
          </svg>
          <div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:22px">🚀</div>
        </div>
        <div style="color:var(--t-fg2);font-size:11px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase">Nạp Clipboard...</div>
      </div>
    `;
    
    loader.style.display = 'flex';
    // Kích hoạt transition
    setTimeout(() => {
      loader.style.opacity = '1';
      loader.style.pointerEvents = 'auto';
      loader.querySelector('div').style.transform = 'scale(1)';
      const circle = document.getElementById('wstLoaderCircle');
      if (circle) circle.style.strokeDashoffset = '0';
    }, 10);

    try {
      // 2. Copy mật khẩu ngay lập tức
      
      // 3. Chờ 400ms để vòng quay hoàn thành và copy tiếp tài khoản
      setTimeout(() => {
        viaExt.then(ok => {
          if (!ok) window.open(url, '_blank');
          loader.style.opacity = '0';
          loader.style.pointerEvents = 'none';
          loader.querySelector('div').style.transform = 'scale(0.9)';
          setTimeout(() => {
            loader.style.display = 'none';
          }, 150);
          const av = nthAgentVer();
          if (!ok && av && nthVerGte(av, '0.5.0')) toast('⚠️ nthieu Agent không nhận lệnh tự đăng nhập (thường do vừa Reload tiện ích) — tải lại trang Dashboard (F5) rồi bấm lại. Đã copy User & Pass và mở Admin.', '#e67e22', 5000);
          else if (!ok && av) toast('✓ Đã copy User & Pass và mở Admin · cập nhật nthieu Agent lên 0.5.0+ để tự đăng nhập', '#e67e22', 3500);
          else toast(ok ? '✓ Đã copy User & Pass · nthieu Agent đang tự đăng nhập' : '✓ Đã copy riêng User & Pass (Win + V) và mở Admin!', '#27ae60', 2200);
        });
      }, 400);
    } catch (e) {
      console.error(e);
      window.open(url, '_blank');
      loader.style.display = 'none';
    }
  } else {
    const text = user || pass || '';
    if (text) {
      navigator.clipboard.writeText(text).catch(console.error);
      toast(`✓ Đã copy: ${user ? 'Tài khoản' : 'Mật khẩu'}!`, '#27ae60', 1500);
    }
    window.open(url, '_blank');
  }
}

const _wstGscAuth = new WeakMap();
let _wstGscChain = Promise.resolve();

function wstGscAgentOk() {
  const v = nthAgentVer();
  if (!v) { toast('Cần cài tiện ích nthieu Agent trên trình duyệt này để tự gắn mã', '#e74c3c', 3500); return false; }
  if (!nthVerGte(v, '0.5.0')) { toast(`nthieu Agent ${v} đã cũ — cập nhật lên 0.5.0+, Reload tiện ích rồi F5 Dashboard`, '#e74c3c', 4500); return false; }
  return true;
}

function wstGscMeta(tr) {
  const i = tr.querySelectorAll('td')[1]?.querySelector('input');
  const v = i ? i.value.trim() : '';
  return /^<meta\b/i.test(v) ? v : '';
}

function wstGscRowDone(tr) {
  const b = tr.querySelectorAll('td')[2]?.querySelector('button');
  return !!b && /Thành công/.test(b.textContent);
}

function wstGscRowSt(tr, html, color) {
  const c = tr.querySelectorAll('td')[3];
  if (c) c.innerHTML = `<div style="font-size:11px;line-height:1.45;text-align:left;color:${color || 'var(--t-fg-muted)'}">${html}</div>`;
}

function wstGscBotSt(tr, st) {
  const b = tr.querySelector('.wstGscBot');
  if (!b) return;
  b.disabled = st !== 'idle';
  b.style.opacity = st === 'idle' ? '' : '.45';
  b.style.cursor = st === 'idle' ? 'pointer' : 'default';
  b.textContent = st === 'wait' ? '🕒' : st === 'run' ? '⏳' : '🤖';
}

function wstGscAutoRow(btn) {
  const tr = btn.closest('tr');
  if (!tr || tr.dataset.gscAuto || !_wstGscAuth.has(tr)) return;
  wstGscEnq([tr]);
}

function wstGscAutoAll() {
  const trs = [...document.querySelectorAll('#wstAddGscFormTableBody tr')].filter(tr => _wstGscAuth.has(tr) && !tr.dataset.gscAuto && !wstGscRowDone(tr));
  if (!trs.length) { toast('Không còn dòng nào cần gắn mã', '#e67e22', 2200); return; }
  wstGscEnq(trs);
}

async function wstGscEnq(trs) {
  if (!wstGscAgentOk()) return;
  const token = sessionStorage.getItem('gsc_access_token') || await wstGetGscTokenForVerification();
  if (!token) { toast('❌ Vui lòng đăng nhập Google GSC trước!', '#e74c3c', 2500); return; }
  trs.forEach(tr => { tr.dataset.gscAuto = 'wait'; wstGscBotSt(tr, 'wait'); wstGscRowSt(tr, '🕒 Chờ nthieu Agent…'); });
  if (trs.some(tr => !wstGscMeta(tr) && !wstGscRowDone(tr))) await wstGetGscHtmlCodesBulk();
  trs.forEach(tr => { _wstGscChain = _wstGscChain.then(() => wstGscRunRow(tr)).catch(e => console.error('[GSC auto]', e)); });
}

async function wstGscRunRow(tr) {
  const fin = (html, color) => { delete tr.dataset.gscAuto; wstGscBotSt(tr, wstGscRowDone(tr) ? 'done' : 'idle'); if (html) wstGscRowSt(tr, html, color); };
  if (!tr.isConnected) return;
  if (wstGscRowDone(tr)) return fin('');
  const meta = wstGscMeta(tr);
  if (!meta) return fin('❌ Chưa lấy được mã xác minh', '#f85149');
  const a = _wstGscAuth.get(tr) || {};
  if (!a.user || !a.pass) return fin('❌ Website chưa lưu tài khoản / mật khẩu quản trị', '#f85149');
  const domain = tr.dataset.gscDomain;
  tr.dataset.gscAuto = 'run';
  wstGscBotSt(tr, 'run');
  wstGscRowSt(tr, '⏳ nthieu Agent đang chạy…');
  const r = await nthAgentCall('nth-gscwp', { job: { url: a.url, user: a.user, pass: a.pass, meta } }, t => wstGscRowSt(tr, '⏳ ' + escHtml(t)), 360000);
  const res = r.res || {};
  if (!r.ok) return fin('❌ ' + escHtml(res.error || r.error || 'Tiện ích không phản hồi'), '#f85149');
  const where = res.via === 'rankmath' ? 'Rank Math' : 'Flatsome → Header Scripts';
  const got = `✓ Đã gắn mã vào ${where}${res.same ? ' (đã có sẵn)' : res.replaced ? ' (thay mã cũ)' : ''}`;
  wstGscRowSt(tr, got + ' · đang xác minh…');
  const vb = tr.querySelectorAll('td')[2].querySelector('button');
  await wstVerifyIndividualGsc(vb, domain);
  if (!wstGscRowDone(tr) && tr.isConnected) {
    wstGscRowSt(tr, got + ' · Google chưa thấy mã, thử lại sau 20 giây…');
    await new Promise(r2 => setTimeout(r2, 20000));
    if (tr.isConnected && !wstGscRowDone(tr)) await wstVerifyIndividualGsc(vb, domain);
  }
  if (wstGscRowDone(tr)) return fin('');
  fin(got + ' · nhưng Google chưa thấy mã (trang có thể đang bị cache) — xoá cache rồi bấm Thử lại', '#e3b341');
}

async function wstVerifyIndividualGsc(btn, domain) {
  let token = sessionStorage.getItem('gsc_access_token');
  if (!token) {
    // Nếu hết phiên / chưa đăng nhập, kích hoạt đăng nhập
    token = await wstGetGscTokenForVerification();
  }
  if (!token) {
    toast('❌ Vui lòng đăng nhập Google GSC trước!', '#e74c3c', 2500);
    return;
  }
  
  // Trạng thái loading trên button
  const originalHtml = btn.innerHTML;
  const originalBg = btn.style.background;
  btn.disabled = true;
  btn.style.background = 'var(--t-muted)';
  btn.style.borderColor = 'var(--t-border)';
  btn.innerHTML = '<span style="display:inline-block;animation:spin 1s linear infinite;margin-right:4px">⏳</span> Check...';
  
  let siteUrl = domain.replace('(Không có 301)', '').trim();
  if (!siteUrl.startsWith('http://') && !siteUrl.startsWith('https://')) {
    siteUrl = 'https://' + siteUrl;
  }
  if (!siteUrl.endsWith('/')) {
    siteUrl += '/';
  }
  
  try {
    const res = await fetch(`https://www.googleapis.com/siteVerification/v1/webResource?verificationMethod=META`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        site: {
          type: 'SITE',
          identifier: siteUrl
        }
      })
    });
    
    // Case 3: Hết phiên đăng nhập (401 hoặc 403)
    if (res.status === 401 || res.status === 403) {
      sessionStorage.removeItem('gsc_access_token');
      toast(res.status === 401 ? '❌ Hết phiên đăng nhập Google GSC! Vui lòng đăng nhập lại.' : '❌ Tài khoản Google chưa cấp quyền xác minh site — bấm Xác minh lần nữa và đồng ý cấp quyền.', '#e74c3c', 4000);
      btn.disabled = false;
      btn.style.background = originalBg;
      btn.style.borderColor = '#2ea44f';
      btn.innerHTML = originalHtml;
      return;
    }
    
    // Case 2: Xác minh thất bại do mã html chưa tồn tại trên website
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      // Lỗi gốc của Google (tiếng Anh) chỉ ghi ra console; người dùng thấy câu tiếng Việt dễ hiểu
      console.warn('[GSC verify] ' + domain + ':', errData.error?.message || res.status);
      toast(`❌ ${domain}: Không khớp mã xác minh — trên trang chưa có đúng mã này (hoặc trang đang bị cache). Dán lại mã, xoá cache rồi bấm Thử lại.`, '#e74c3c', 6000);
      btn.disabled = false;
      btn.style.background = '#d90429';
      btn.style.borderColor = '#ef233c';
      btn.innerHTML = 'Thử lại';
      btn.title = 'Không khớp mã xác minh: trang chủ chưa có đúng thẻ meta google-site-verification đang hiện ở ô bên cạnh, hoặc trang bị cache (LiteSpeed / Cloudflare) giữ bản cũ.';
      return;
    }
    
    // Case 1: Xác minh thành công
    const data = await res.json();
    toast('✅ Xác minh thành công! Đã thêm tài sản vào GSC.', '#27ae60', 3000);
    wstMarkGscVerified(domain);                     // tích xanh xác minh
    btn.disabled = true;
    btn.style.background = '#1f6feb';
    btn.style.borderColor = 'var(--t-accent3)';
    btn.innerHTML = 'Thành công';
    
    // Thay thế ô nhập mã HTML thành nhãn xác minh thành công
    const tr = btn.closest('tr');
    if (tr) {
      const htmlTd = tr.querySelectorAll('td')[1]; // Cột Mã HTML (index 1)
      if (htmlTd) {
        htmlTd.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:center;background:rgba(46,164,79,0.15);border:1px solid rgba(46,164,79,0.4);border-radius:6px;padding:6px 12px;color:#2ecc71;font-size:11px;font-weight:600;gap:6px">
            <span>🎉 Xác minh thành công!</span>
          </div>
        `;
      }
    }
    
    // Thêm website vào danh sách Search Console của người dùng (sau khi đã xác minh thành công)
    try {
      await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      console.log('Site added to Search Console list successfully');
    } catch (addErr) {
      console.error('Failed to add site to Search Console list:', addErr);
    }
    
    // Tự động nộp 4 sitemaps và hiển thị trạng thái lên cột sitemap (cột thứ 4)
    const verifyTd = btn.closest('td');
    const sitemapCell = verifyTd ? verifyTd.nextElementSibling : null;
    if (sitemapCell) {
      sitemapCell.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:center;gap:6px;color:var(--t-fg-muted);font-size:11px">
          <span style="display:inline-block;animation:spin 1s linear infinite">⏳</span> Chờ đồng bộ...
        </div>
      `;
      // Delay 3 giây để Google GSC cập nhật quyền sở hữu trước khi nạp sitemap
      setTimeout(() => {
        wstLoadAndSubmitSitemaps(siteUrl, token, sitemapCell);
      }, 3000);
    }
    
  } catch (err) {
    console.error(err);
    toast(`❌ Lỗi kết nối: ${err.message}`, '#e74c3c', 3000);
    btn.disabled = false;
    btn.style.background = originalBg;
    btn.style.borderColor = '#2ea44f';
    btn.innerHTML = originalHtml;
  }
}

async function wstLoadAndSubmitSitemaps(siteUrl, token, cell) {
  cell.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:center;gap:6px;color:var(--t-fg-muted);font-size:11px">
      <span style="display:inline-block;animation:spin 1s linear infinite">⏳</span> Đang nạp...
    </div>
  `;
  
  const targetSitemaps = [
    'sitemap_index.xml',
    'category-sitemap.xml',
    'page-sitemap.xml',
    'post-sitemap.xml'
  ];
  
  let sitemapsStatus = targetSitemaps.map(name => ({ name, submitted: false }));
  
  try {
    // 1. Lấy danh sách sitemap đã nạp từ GSC
    let existingSitemaps = [];
    const listRes = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/sitemaps`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    if (listRes.ok) {
      const data = await listRes.json();
      existingSitemaps = data.sitemap || [];
    }
    
    // Helper sleep
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    // 2. Kiểm tra sitemap mục tiêu. Nếu thiếu thì submit.
    let successCount = 0;
    for (let i = 0; i < sitemapsStatus.length; i++) {
      const sm = sitemapsStatus[i];
      const fullUrl = `${siteUrl}${sm.name}`;
      const exists = existingSitemaps.some(item => {
        const itemPath = item.path || '';
        return itemPath.toLowerCase() === fullUrl.toLowerCase();
      });
      
      if (exists) {
        sm.submitted = true;
        successCount++;
      } else {
        // Nạp sitemap
        const submitRes = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/sitemaps/${encodeURIComponent(fullUrl)}`, {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
        if (submitRes.ok) {
          sm.submitted = true;
          successCount++;
        } else {
          console.error(`Sitemap submit failed for ${fullUrl}:`, await submitRes.text().catch(() => ''));
        }
        
        // Nghỉ 1.5 giây giữa các lượt nộp sitemap (tránh Google block do spam/request quá nhanh)
        if (i < sitemapsStatus.length - 1) {
          await sleep(1500);
        }
      }
    }
    
    // 3. Hiển thị kết quả lên UI
    const isFull = successCount === 4;
    const badgeBg = isFull ? 'rgba(46,164,79,0.15)' : 'rgba(217,119,6,0.15)';
    const badgeBorder = isFull ? 'rgba(46,164,79,0.4)' : 'rgba(217,119,6,0.4)';
    const badgeColor = isFull ? '#2ecc71' : '#f59e0b';
    
    cell.innerHTML = `
      <div class="sitemap-badge" 
           onmouseover="const t=this.querySelector('.sitemap-tooltip'); if(t){t.style.visibility='visible';t.style.opacity='1'}"
           onmouseout="const t=this.querySelector('.sitemap-tooltip'); if(t){t.style.visibility='hidden';t.style.opacity='0'}"
           style="position:relative;display:inline-flex;align-items:center;justify-content:center;background:${badgeBg};border:1px solid ${badgeBorder};border-radius:6px;padding:6px 12px;color:${badgeColor};font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;user-select:none">
        Đã nạp ${successCount}/4 sitemap
        
        <div class="sitemap-tooltip" style="visibility:hidden;width:230px;background:var(--t-subtle);border:1px solid var(--t-border);box-shadow:0 8px 24px rgba(0,0,0,0.5);color:var(--t-fg);text-align:left;border-radius:8px;padding:12px;position:absolute;z-index:9999;bottom:125%;left:50%;transform:translateX(-50%);opacity:0;transition:opacity 0.2s;font-weight:normal;font-family:sans-serif;pointer-events:none">
          <div style="font-weight:600;margin-bottom:8px;color:var(--t-fg2);font-size:11px;border-bottom:1px solid var(--t-border);padding-bottom:6px">Chi tiết sitemap:</div>
          <ul style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:6px;font-size:11px">
            ${sitemapsStatus.map(item => `
              <li style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                <span style="font-family:monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1" title="${item.name}">${item.name}</span>
                <span style="color:${item.submitted ? '#2ecc71' : '#e74c3c'}">${item.submitted ? '✅ Đã nạp' : '❌ Lỗi'}</span>
              </li>
            `).join('')}
          </ul>
          <!-- Arrow -->
          <div style="position:absolute;top:100%;left:50%;margin-left:-5px;border-width:5px;border-style:solid;border-color:var(--t-border) transparent transparent transparent"></div>
        </div>
      </div>
    `;
    
  } catch (err) {
    console.error(err);
    cell.innerHTML = `<span style="color:#e74c3c;font-size:11px">Lỗi nạp sitemap</span>`;
  }
}


// ==========================================
// 💳 QUẢN LÝ HÓA ĐƠN PHẦN MỀM (BILLING)
// ==========================================

// Khởi tạo hóa đơn mặc định
function initDefaultBillingsIfNeeded() {
  if (!Array.isArray(billings) || billings.length === 0) {
    billings = [
      {
        id: 1,
        name: "VPS CloudFly (nthieucloud.shop)",
        category: "VPS",
        billingType: "prepaid",
        balance: 99797,
        balanceUnit: "VND",
        burnRate: 151, // 151đ/giờ
        warningThreshold: 11000, // Đủ dùng dưới 3 ngày
        lastUpdated: Date.now(),
        note: "Đơn giá 151đ/giờ. Tự động đồng bộ số dư từ tài khoản CloudFly."
      },
      {
        id: 2,
        name: "Serper API",
        category: "API",
        billingType: "prepaid",
        balance: wtSerperCredits || 0,
        balanceUnit: "Token",
        burnRate: 0, // Trừ theo lượt check
        warningThreshold: 5000,
        lastUpdated: Date.now(),
        note: "API check rank từ khóa chính. Tự động đồng bộ qua Serper API Key."
      },
      {
        id: 3,
        name: "Antigravity AI",
        category: "AI Tool",
        billingType: "recurring",
        price: 200000,
        currency: "VND",
        cycle: "monthly",
        nextBillingDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        note: "Gia hạn hàng tháng cho AI Code Assistant."
      }
    ];
    saveAppData();
  }
}

// Xử lý tự động trừ tiền VPS theo thời gian thực (realtime)
function autoBurnPrepaidBillings() {
  let changed = false;
  const now = Date.now();
  billings.forEach(b => {
    if (b.billingType === 'prepaid' && b.burnRate > 0 && b.lastUpdated) {
      const elapsedMs = now - b.lastUpdated;
      if (elapsedMs >= 60000) { // Cứ mỗi phút trôi qua thì cập nhật trừ tiền
        const hours = elapsedMs / (1000 * 60 * 60);
        const cost = hours * b.burnRate;
        b.balance = Math.max(0, b.balance - cost);
        b.lastUpdated = now;
        changed = true;
      }
    }
  });
  if (changed) {
    localStorage.setItem('wt_billings', JSON.stringify(billings));
  }
}

// Chạy vòng lặp kiểm tra trừ tiền realtime mỗi 10 giây
setInterval(() => {
  if (document.querySelector('.page.active')?.id === 'page-billing') {
    autoBurnPrepaidBillings();
    renderBilling(true);
  } else {
    autoBurnPrepaidBillings();
  }
}, 10000);

// Đồng bộ số dư từ tất cả API ngoại vi (CloudFly & Serper)
async function wstSyncBillingAll() {
  const btn = document.querySelector("#page-billing button[onclick='wstSyncBillingAll()']");
  if(btn) btn.innerHTML = '⏳ Đang đồng bộ...';
  
  try {
    // 1. Đồng bộ Serper
    if (typeof wstUpdateAPIUsage === 'function') {
      await wstUpdateAPIUsage();
      const serperBill = billings.find(b => b.name.includes("Serper"));
      if (serperBill) {
        serperBill.balance = wtSerperCredits || 0;
        serperBill.lastUpdated = Date.now();
      }
    }

    // 2. Đồng bộ CloudFly qua Backend Proxy của VPS
    const token = wtCloudflyToken || localStorage.getItem('wt_cloudfly_token') || "";
    if (token) {
      const res = await fetch(`/api/vps-balance?token=${encodeURIComponent(token)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.ok) {
          const vpsBill = billings.find(b => b.name.includes("CloudFly") || b.category === "VPS");
          if (vpsBill) {
            vpsBill.balance = data.balance || 0;
            vpsBill.lastUpdated = Date.now();
          }
        }
      } else {
        console.error("CloudFly API sync failed:", await res.text());
      }
    }
    
    saveToLocalStorage();
    renderBilling();
    toast("✓ Đồng bộ API thành công!", "#27ae60");
  } catch (e) {
    console.error(e);
    toast("❌ Lỗi khi đồng bộ API", "#e74c3c");
  } finally {
    if(btn) btn.innerHTML = '🔄 Đồng bộ API';
  }
}

// Render trang Hóa đơn
function renderBilling(silent = false) {
  const prepaidTbody = document.getElementById("billing-prepaid-tbody");
  const recurringTbody = document.getElementById("billing-recurring-tbody");
  if (!prepaidTbody || !recurringTbody) return;

  const serperBill = billings.find(b => b.name.includes("Serper"));
  if (serperBill) {
    serperBill.balance = wtSerperCredits || 0;
  }

  // 1. NHÓM 1: TRỪ THEO THỜI LƯỢNG (Prepaid / Usage-based)
  const prepaidList = billings.filter(b => b.billingType === 'prepaid');
  
  // Tính tổng chi phí định kỳ hàng tháng từ cả prepaid (nếu có monthlyCostVnd)
  let totalCostVND = 0;
  prepaidList.forEach(b => {
    if (b.monthlyCostVnd > 0) {
      totalCostVND += b.monthlyCostVnd;
    }
  });

  prepaidTbody.innerHTML = prepaidList.map(b => {
    let warning = false;
    let expired = false;
    
    // Kiểm tra cảnh báo số dư thấp
    if (b.balance < (b.warningThreshold || 0)) warning = true;
    if (b.balance === 0) expired = true;
    
    let timeRemainingText = "—";
    
    // Nếu có Ngày nạp và Thời hạn sử dụng (số tháng) -> Ưu tiên tính hạn sử dụng theo thời gian trước
    if (b.refillDate && b.durationMonths > 0) {
      const today = new Date();
      today.setHours(0,0,0,0);
      const refill = new Date(b.refillDate);
      refill.setMonth(refill.getMonth() + b.durationMonths);
      refill.setHours(0,0,0,0);
      
      const diff = refill - today;
      const daysLeft = Math.ceil(diff / (1000 * 60 * 60 * 24));
      
      if (daysLeft < 0) {
        expired = true;
        timeRemainingText = `Hết hạn dùng (${Math.abs(daysLeft)} ngày trước)`;
      } else {
        timeRemainingText = `Hạn: ${refill.toISOString().split('T')[0]} (Còn ${daysLeft} ngày)`;
        if (daysLeft <= 7) warning = true;
      }
    } else if (b.burnRate > 0 && b.balance > 0) {
      // Tính theo tốc độ tiêu thụ/giờ nếu không có hạn dùng cố định
      const hoursLeft = b.balance / b.burnRate;
      const days = Math.floor(hoursLeft / 24);
      const hours = Math.floor(hoursLeft % 24);
      timeRemainingText = days > 0 ? `~ ${days} ngày ${hours} giờ` : `~ ${hours} giờ`;
    } else if (b.burnRate === 0) {
      timeRemainingText = `~ ${b.balance.toLocaleString()} lượt dùng`;
    }

    const statusBadge = expired 
      ? `<span class="badge badge-red">Hết hạn / Cần nạp</span>` 
      : warning 
        ? `<span class="badge badge-yellow">Sắp hết hạn/tiền</span>` 
        : `<span class="badge badge-green">Đang hoạt động</span>`;

    const formattedBalance = b.balanceUnit === 'VND' 
      ? fmt(Math.round(b.balance)) 
      : `${Math.round(b.balance).toLocaleString()} ${b.balanceUnit || 'credits'}`;

    const burnRateText = b.burnRate > 0 ? `${b.burnRate}đ/giờ` : "Trực tiếp qua API";
    
    // Hiển thị thêm chi phí cố định/tháng nếu có cấu hình
    const noteCostText = b.monthlyCostVnd > 0 ? ` | Chi phí: ${fmt(b.monthlyCostVnd)}/tháng` : "";

    return `<tr style="border-bottom:1px solid var(--t-border)">
      <td style="padding:10px;font-weight:600">
        ${b.name} 
        <div style="font-size:10px;color:var(--t-fg-muted);font-weight:normal">
          ${b.note || ''}${noteCostText}
        </div>
      </td>
      <td style="padding:10px">${burnRateText}</td>
      <td style="padding:10px;text-align:center;font-weight:bold;color:${expired ? 'var(--red)' : warning ? '#f2a154' : 'var(--t-accent)'}">${formattedBalance}</td>
      <td style="padding:10px;text-align:center;color:var(--t-fg-muted)">${timeRemainingText}</td>
      <td style="padding:10px;text-align:center">${statusBadge}</td>
      <td style="padding:10px;text-align:center">
        <div style="display:flex;gap:4px;justify-content:center;align-items:center;flex-wrap:nowrap">
          <button onclick="openEditBillingModal(${b.id})" class="btn btn-sm btn-outline" style="padding:4px 8px;font-size:11px;white-space:nowrap">✏️ Sửa</button>
          <button onclick="quickRefillBilling(${b.id})" class="btn btn-sm btn-outline" style="color:#27ae60;border-color:#27ae60;padding:4px 8px;font-size:11px;white-space:nowrap">➕ Nạp</button>
          <button onclick="deleteBilling(${b.id})" class="btn btn-sm btn-outline" style="color:#e74c3c;border-color:#e74c3c;padding:4px 6px;font-size:11px;line-height:1" title="Xóa">🗑️</button>
        </div>
      </td>
    </tr>`;
  }).join('');

  // 2. NHÓM 2: GIA HẠN ĐỊNH KỲ (Recurring)
  const recurringList = billings.filter(b => b.billingType === 'recurring');
  recurringTbody.innerHTML = recurringList.map(b => {
    if (b.currency === 'VND') totalCostVND += (b.price || 0);

    const nextDate = b.nextBillingDate ? new Date(b.nextBillingDate) : null;
    const today = new Date();
    today.setHours(0,0,0,0);
    
    let daysLeft = null;
    let timeRemainingText = "—";
    let warning = false;
    let expired = false;

    if (nextDate) {
      nextDate.setHours(0,0,0,0);
      const diffTime = nextDate - today;
      daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      if (daysLeft < 0) {
        expired = true;
        timeRemainingText = `Quá hạn ${Math.abs(daysLeft)} ngày`;
      } else {
        timeRemainingText = `Còn ${daysLeft} ngày`;
        if (daysLeft <= 7) warning = true;
      }
    }

    const statusBadge = expired 
      ? `<span class="badge badge-red">Quá hạn</span>` 
      : warning 
        ? `<span class="badge badge-yellow">Sắp đến hạn</span>` 
        : `<span class="badge badge-green">Đang hoạt động</span>`;

    const cycleText = b.cycle === 'monthly' ? "Hàng tháng" : b.cycle === 'yearly' ? "Hàng năm" : "Một lần";
    const formattedPrice = b.currency === 'VND' ? fmt(b.price) : `$${b.price}`;

    return `<tr style="border-bottom:1px solid var(--t-border)">
      <td style="padding:10px;font-weight:600">${b.name} <div style="font-size:10px;color:var(--t-fg-muted);font-weight:normal">${b.note || ''}</div></td>
      <td style="padding:10px;font-weight:bold">${formattedPrice}</td>
      <td style="padding:10px;text-align:center">${cycleText}</td>
      <td style="padding:10px;text-align:center;color:${expired ? 'var(--red)' : warning ? '#f2a154' : 'var(--t-fg)'}">${b.nextBillingDate || '—'}</td>
      <td style="padding:10px;text-align:center;color:var(--t-fg-muted)">${timeRemainingText}</td>
      <td style="padding:10px;text-align:center">${statusBadge}</td>
      <td style="padding:10px;text-align:center">
        <div style="display:flex;gap:4px;justify-content:center;align-items:center;flex-wrap:nowrap">
          <button onclick="openEditBillingModal(${b.id})" class="btn btn-sm btn-outline" style="padding:4px 8px;font-size:11px;white-space:nowrap">✏️ Sửa</button>
          <button onclick="quickRenewBilling(${b.id})" class="btn btn-sm btn-outline" style="color:#2ecc71;border-color:#2ecc71;padding:4px 8px;font-size:11px;white-space:nowrap" title="Gia hạn thêm 1 chu kỳ">🔄 Đã đóng</button>
          <button onclick="deleteBilling(${b.id})" class="btn btn-sm btn-outline" style="color:#e74c3c;border-color:#e74c3c;padding:4px 6px;font-size:11px;line-height:1" title="Xóa">🗑️</button>
        </div>
      </td>
    </tr>`;
  }).join('');

  // 3. CẬP NHẬT METRIC CARDS
  const vps = billings.find(b => b.name.includes("CloudFly") || b.category === "VPS");
  const metricVpsBal = document.getElementById("metric-vps-balance");
  const metricVpsTime = document.getElementById("metric-vps-time");
  if (vps && metricVpsBal && metricVpsTime) {
    metricVpsBal.innerText = fmt(Math.round(vps.balance));
    if (vps.burnRate > 0 && vps.balance > 0) {
      const hoursLeft = vps.balance / vps.burnRate;
      const days = Math.floor(hoursLeft / 24);
      const hours = Math.floor(hoursLeft % 24);
      metricVpsTime.innerText = `Ước tính dùng: ${days} ngày ${hours} giờ`;
      if (vps.balance < vps.warningThreshold) {
        metricVpsBal.style.color = '#f59e0b';
      } else {
        metricVpsBal.style.color = 'var(--t-accent)';
      }
    } else {
      metricVpsTime.innerText = `Ước tính dùng: 0 ngày`;
      metricVpsBal.style.color = 'var(--red)';
    }
  }

  const serper = billings.find(b => b.name.includes("Serper"));
  const metricSerperBal = document.getElementById("metric-serper-balance");
  const metricSerperTime = document.getElementById("metric-serper-time");
  if (serper && metricSerperBal && metricSerperTime) {
    metricSerperBal.innerText = `${Math.round(serper.balance).toLocaleString()} credits`;
    metricSerperTime.innerText = `Ước tính: ~ ${Math.round(serper.balance).toLocaleString()} lượt check`;
    if (serper.balance < serper.warningThreshold) {
      metricSerperBal.style.color = '#f59e0b';
    } else {
      metricSerperBal.style.color = '#fbbf24';
    }
  }

  const metricRecurCost = document.getElementById("metric-recurring-cost");
  const metricRecurCount = document.getElementById("metric-recurring-count");
  if (metricRecurCost && metricRecurCount) {
    metricRecurCost.innerText = fmt(totalCostVND);
    metricRecurCount.innerText = `${recurringList.length} dịch vụ đang hoạt động`;
  }
}

// Thao tác với Modal Hóa đơn
function openAddBillingModal() {
  document.getElementById("billingModalTitle").innerText = "➕ Thêm hóa đơn mới";
  document.getElementById("bm_id").value = "";
  document.getElementById("bm_name").value = "";
  document.getElementById("bm_billingType").value = "recurring";
  document.getElementById("bm_price").value = "";
  document.getElementById("bm_currency").value = "VND";
  document.getElementById("bm_cycle").value = "monthly";
  document.getElementById("bm_nextBillingDate").value = "";
  document.getElementById("bm_balance").value = "";
  document.getElementById("bm_balanceUnit").value = "VND";
  document.getElementById("bm_burnRate").value = "";
  document.getElementById("bm_warningThreshold").value = "";
  document.getElementById("bm_refillDate").value = "";
  document.getElementById("bm_durationMonths").value = "";
  document.getElementById("bm_monthlyCostVnd").value = "";
  document.getElementById("bm_note").value = "";
  
  toggleBillingTypeForm("recurring");
  document.getElementById("billingModal").classList.add("open");
}

function openEditBillingModal(id) {
  const b = billings.find(x => x.id === id);
  if (!b) return;
  
  document.getElementById("billingModalTitle").innerText = "✏️ Sửa hóa đơn";
  document.getElementById("bm_id").value = b.id;
  document.getElementById("bm_name").value = b.name;
  document.getElementById("bm_billingType").value = b.billingType;
  document.getElementById("bm_note").value = b.note || "";
  
  if (b.billingType === 'recurring') {
    document.getElementById("bm_price").value = b.price || "";
    document.getElementById("bm_currency").value = b.currency || "VND";
    document.getElementById("bm_cycle").value = b.cycle || "monthly";
    document.getElementById("bm_nextBillingDate").value = b.nextBillingDate || "";
  } else {
    document.getElementById("bm_balance").value = b.balance || "";
    document.getElementById("bm_balanceUnit").value = b.balanceUnit || "VND";
    document.getElementById("bm_burnRate").value = b.burnRate || "";
    document.getElementById("bm_warningThreshold").value = b.warningThreshold || "";
    document.getElementById("bm_refillDate").value = b.refillDate || "";
    document.getElementById("bm_durationMonths").value = b.durationMonths || "";
    document.getElementById("bm_monthlyCostVnd").value = b.monthlyCostVnd || "";
  }
  
  toggleBillingTypeForm(b.billingType);
  document.getElementById("billingModal").classList.add("open");
}

function closeBillingModal() {
  document.getElementById("billingModal").classList.remove("open");
}

function toggleBillingTypeForm(type) {
  if (type === 'recurring') {
    document.getElementById("bm_group_recurring").style.display = "flex";
    document.getElementById("bm_group_prepaid").style.display = "none";
  } else {
    document.getElementById("bm_group_recurring").style.display = "none";
    document.getElementById("bm_group_prepaid").style.display = "flex";
  }
}

// Lưu dữ liệu Hóa đơn
function saveBilling() {
  const idVal = document.getElementById("bm_id").value;
  const name = document.getElementById("bm_name").value.trim();
  const billingType = document.getElementById("bm_billingType").value;
  const note = document.getElementById("bm_note").value.trim();
  
  if (!name) {
    toast("⚠️ Vui lòng điền tên dịch vụ!", "#e74c3c");
    return;
  }

  let item = {};
  if (idVal) {
    item = billings.find(x => x.id === parseInt(idVal));
  } else {
    item.id = Date.now();
    billings.push(item);
  }

  item.name = name;
  item.billingType = billingType;
  item.note = note;
  item.lastUpdated = Date.now();

  if (billingType === 'recurring') {
    item.price = parseFloat(document.getElementById("bm_price").value) || 0;
    item.currency = document.getElementById("bm_currency").value;
    item.cycle = document.getElementById("bm_cycle").value;
    item.nextBillingDate = document.getElementById("bm_nextBillingDate").value;
    
    delete item.balance;
    delete item.balanceUnit;
    delete item.burnRate;
    delete item.warningThreshold;
    delete item.refillDate;
    delete item.durationMonths;
    delete item.monthlyCostVnd;
  } else {
    item.balance = parseFloat(document.getElementById("bm_balance").value) || 0;
    item.balanceUnit = document.getElementById("bm_balanceUnit").value.trim() || "VND";
    item.burnRate = parseFloat(document.getElementById("bm_burnRate").value) || 0;
    item.warningThreshold = parseFloat(document.getElementById("bm_warningThreshold").value) || 0;
    item.refillDate = document.getElementById("bm_refillDate").value;
    item.durationMonths = parseInt(document.getElementById("bm_durationMonths").value) || 0;
    item.monthlyCostVnd = parseFloat(document.getElementById("bm_monthlyCostVnd").value) || 0;

    delete item.price;
    delete item.currency;
    delete item.cycle;
    delete item.nextBillingDate;
  }

  saveAppData();
  closeBillingModal();
  renderBilling();
  toast("✓ Đã lưu hóa đơn thành công!");
}

// Xóa hóa đơn
function deleteBilling(id) {
  if (confirm("Bạn có chắc chắn muốn xóa hóa đơn này không?")) {
    billings = billings.filter(b => b.id !== id);
    saveAppData();
    renderBilling();
    toast("✓ Đã xóa hóa đơn!");
  }
}

// Nạp tiền nhanh cho dịch vụ Prepaid
function quickRefillBilling(id) {
  const b = billings.find(x => x.id === id);
  if (!b) return;
  const amountStr = prompt(`Nhập số tiền/tokens nạp thêm cho ${b.name}:`, "100000");
  if (amountStr === null) return;
  const amount = parseFloat(amountStr);
  if (isNaN(amount) || amount <= 0) {
    alert("Số tiền nạp không hợp lệ!");
    return;
  }
  b.balance = (b.balance || 0) + amount;
  b.lastUpdated = Date.now();
  saveAppData();
  renderBilling();
  toast(`✓ Đã nạp thành công ${amount.toLocaleString()} into ${b.name}!`);
}

// Gia hạn nhanh 1 chu kỳ cho dịch vụ Định kỳ (Đã đóng tiền)
function quickRenewBilling(id) {
  const b = billings.find(x => x.id === id);
  if (!b) return;
  if (!b.nextBillingDate) {
    alert("Dịch vụ không có ngày gia hạn để cộng dồn!");
    return;
  }

  const d = new Date(b.nextBillingDate);
  if (b.cycle === 'monthly') {
    d.setMonth(d.getMonth() + 1);
  } else if (b.cycle === 'yearly') {
    d.setFullYear(d.getFullYear() + 1);
  }
  
  b.nextBillingDate = d.toISOString().split('T')[0];
  b.lastUpdated = Date.now();
  saveAppData();
  renderBilling();
  toast(`✓ Đã gia hạn thành công! Ngày đóng tiếp theo: ${b.nextBillingDate}`);
}

// Mở cài đặt hệ thống & điền Token CloudFly
function openSettings() {
  const tokInput = document.getElementById("sett_cloudflyToken");
  if (tokInput) {
    tokInput.value = wtCloudflyToken || localStorage.getItem('wt_cloudfly_token') || "";
  }
  renderTeamSettings();
  document.getElementById("settingsModal").classList.add("open");
}

function closeSettings() {
  document.getElementById("settingsModal").classList.remove("open");
}

// Lưu cài đặt Token CloudFly
function saveSystemSettings() {
  const tokVal = document.getElementById("sett_cloudflyToken").value.trim();
  wtCloudflyToken = tokVal;
  localStorage.setItem('wt_cloudfly_token', wtCloudflyToken);
  saveAppData();
  closeSettings();
  toast("✓ Cài đặt hệ thống đã được lưu!");
  
  if (document.querySelector('.page.active')?.id === 'page-billing') {
    wstSyncBillingAll();
  }
}

// ==========================================
// MODULE: LỊCH SỬ PHIÊN BẢN & AUTO-BACKUP
// ==========================================

let _backupDb = null;

// Khởi tạo IndexedDB lưu trữ backup cục bộ
function dbInitBackup() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("DashboardBackupDB", 1);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("versions")) {
        db.createObjectStore("versions", { keyPath: "ts" });
      }
    };
    request.onsuccess = (e) => {
      _backupDb = e.target.result;
      resolve(_backupDb);
    };
    request.onerror = (e) => {
      console.error("IndexedDB error:", e);
      reject(e);
    };
  });
}

// Lưu backup cục bộ (Giới hạn 10 bản ghi)
function dbSaveBackup(payload) {
  if (!_backupDb) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const tx = _backupDb.transaction("versions", "readwrite");
    const store = tx.objectStore("versions");
    
    // Lưu bản ghi hiện tại
    store.put({ ts: payload._ts || Date.now(), payload });
    
    tx.oncomplete = () => {
      // Giới hạn 10 bản ghi gần nhất: Đọc và xoá bản ghi cũ
      const cleanTx = _backupDb.transaction("versions", "readwrite");
      const cleanStore = cleanTx.objectStore("versions");
      const req = cleanStore.getAllKeys();
      req.onsuccess = () => {
        const keys = req.result.sort((a, b) => b - a); // Sort giảm dần (mới nhất lên đầu)
        if (keys.length > 10) {
          const keysToDelete = keys.slice(10);
          keysToDelete.forEach(k => cleanStore.delete(k));
        }
        resolve();
      };
    };
    tx.onerror = (e) => reject(e);
  });
}

// Lấy tất cả backups cục bộ
function dbGetBackups() {
  if (!_backupDb) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const tx = _backupDb.transaction("versions", "readonly");
    const store = tx.objectStore("versions");
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = (e) => reject(e);
  });
}

// Đẩy bản sao lưu lên Cloud Firebase (Giới hạn 20 bản ghi trên Cloud)
function cloudSaveBackup(payload) {
  if (!window._fbReady || !window._fbDb) return Promise.resolve();
  const ts = payload._ts || Date.now();
  const bPath = currentMember === 'admin' ? 'backups' : 'backups_staff';
  
  // 1. Ghi bản sao lưu mới
  return window._fbDb.ref(`${bPath}/${ts}`).set(payload).then(() => {
    // 2. Dọn dẹp Cloud: Chỉ giữ lại 20 bản gần nhất
    return window._fbDb.ref(bPath).once("value").then(snap => {
      const allBackups = snap.val();
      if (!allBackups) return;
      const keys = Object.keys(allBackups).map(Number).sort((a, b) => b - a); // Mới nhất lên đầu
      if (keys.length > 20) {
        const keysToDelete = keys.slice(20);
        const updates = {};
        keysToDelete.forEach(k => {
          updates[k] = null; // Set null để xoá trên Firebase
        });
        return window._fbDb.ref(bPath).update(updates);
      }
    });
  }).catch(err => {
    console.error("Cloud backup auto-cleanup failed:", err);
  });
}

// Tự động sao lưu tích hợp vào hàm saveAppData gốc
// Đè/Ghi đè hàm saveAppData hiện tại để gọi backup tự động
const _originalSaveAppData = saveAppData;
saveAppData = function() {
  return _originalSaveAppData().then(() => {
    // Tạo payload và lưu backup bất đồng bộ
    const ts = Date.now();
    const payload = fbPayload(ts);
    
    // Đảm bảo DB được init
    if (!_backupDb) {
      dbInitBackup().then(() => {
        dbSaveBackup(payload);
        cloudSaveBackup(payload);
      });
    } else {
      dbSaveBackup(payload);
      cloudSaveBackup(payload);
    }
  });
};

// Mở modal Lịch sử phiên bản và tải dữ liệu
async function openBackupModal() {
  document.getElementById("backupModal").style.display = "flex";
  const tbody = document.getElementById("backupListTbody");
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="6" style="padding:24px;text-align:center;color:var(--t-fg-muted)"><i class="fa fa-spinner fa-spin"></i> Đang tải dữ liệu lịch sử sao lưu...</td></tr>`;
  }
  
  try {
    // Init IndexedDB nếu chưa
    if (!_backupDb) await dbInitBackup();
    
    // Lấy backups từ Local
    const localBackups = await dbGetBackups();
    
    // Lấy backups từ Cloud (Firebase)
    let cloudBackups = [];
    if (window._fbReady && window._fbDb) {
      const bPath = currentMember === 'admin' ? 'backups' : 'backups_staff';
      const snap = await window._fbDb.ref(bPath).once("value");
      const val = snap.val();
      if (val && typeof val === "object") {
        cloudBackups = Object.keys(val).map(k => ({
          ts: Number(k),
          payload: val[k]
        }));
      }
    }
    
    // Gộp và sắp xếp (Mới nhất lên đầu)
    const map = new Map();
    // Ưu tiên nạp Local trước
    localBackups.forEach(b => {
      map.set(b.ts, { ts: b.ts, source: "Local", payload: b.payload });
    });
    // Cloud nạp đè/thêm mới
    cloudBackups.forEach(b => {
      const exist = map.get(b.ts);
      if (exist) {
        exist.source = "Local + Cloud";
      } else {
        map.set(b.ts, { ts: b.ts, source: "Cloud", payload: b.payload });
      }
    });
    
    const sorted = Array.from(map.values()).sort((a, b) => b.ts - a.ts);
    
    renderBackupList(sorted);
  } catch (err) {
    console.error("Failed to load backups:", err);
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="6" style="padding:24px;text-align:center;color:var(--t-danger)">❌ Không thể tải danh sách sao lưu. Chi tiết: ${err.message}</td></tr>`;
    }
  }
}

function closeBackupModal() {
  document.getElementById("backupModal").style.display = "none";
}

// Render danh sách backups
function renderBackupList(list) {
  const tbody = document.getElementById("backupListTbody");
  if (!tbody) return;
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="padding:24px;text-align:center;color:var(--t-fg-muted)">Chưa có phiên bản sao lưu nào được tạo</td></tr>`;
    return;
  }
  
  tbody.innerHTML = list.map(b => {
    const d = new Date(b.ts);
    const timeStr = `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:${String(d.getSeconds()).padStart(2,'0')}`;
    
    const p = b.payload || {};
    const wCount = Array.isArray(p.websites) ? p.websites.length : 0;
    const tCount = Array.isArray(p.tasks) ? p.tasks.length : 0;
    const bCount = Array.isArray(p.billings) ? p.billings.length : 0;
    
    let badgeColor = "var(--t-accent)"; // Cloud (Blue)
    if (b.source === "Local") badgeColor = "var(--t-fg-muted)"; // Local (Gray)
    else if (b.source === "Local + Cloud") badgeColor = "#238636"; // Cả hai (Green)
    
    const badgeHtml = `<span style="font-size:10px;padding:2px 8px;border-radius:10px;background:color-mix(in srgb,${badgeColor} 13%,transparent);color:${badgeColor};border:1px solid color-mix(in srgb,${badgeColor} 27%,transparent);font-weight:600">${b.source}</span>`;
    
    return `<tr style="border-bottom:1px solid var(--t-border);transition:background .15s" onmouseover="this.style.background='var(--t-muted)'" onmouseout="this.style.background='transparent'">
      <td style="padding:10px 12px;font-weight:600;color:var(--t-fg3)">${timeStr}</td>
      <td style="padding:10px 12px;text-align:center">${badgeHtml}</td>
      <td style="padding:10px 12px;text-align:center;color:var(--t-accent);font-weight:bold">${wCount}</td>
      <td style="padding:10px 12px;text-align:center;color:#f2a154">${bCount}</td>
      <td style="padding:10px 12px;text-align:center;color:var(--t-fg-muted)">${tCount}</td>
      <td style="padding:10px 12px;text-align:center">
        <button class="btn btn-sm" style="background:#1f6feb;border:none;color:#fff;font-size:11px;padding:3px 8px" onclick="restoreBackupVersion('${b.source}', ${b.ts})">🔄 Khôi phục</button>
      </td>
    </tr>`;
  }).join('');
}

// Tạo điểm sao lưu thủ công
function createManualBackup() {
  const ind = document.getElementById("syncIndicator");
  if (ind) {
    ind.textContent = "⚡ Đang tạo sao lưu...";
    ind.style.opacity = "1";
    ind.style.color = "#ffaa00";
  }
  
  const ts = Date.now();
  const payload = fbPayload(ts);
  
  // Khởi chạy đồng thời cả hai loại backup
  const p1 = dbInitBackup().then(() => dbSaveBackup(payload));
  const p2 = cloudSaveBackup(payload);
  
  Promise.all([p1, p2]).then(() => {
    toast("✓ Đã tạo điểm sao lưu thủ công thành công!", "#27ae60");
    openBackupModal(); // Refresh list
  }).catch(err => {
    toast("❌ Lỗi tạo sao lưu: " + err.message, "#e74c3c");
  });
}

// Khôi phục dữ liệu từ mốc cụ thể
async function restoreBackupVersion(source, timestamp) {
  const confirmMsg = `CẢNH BÁO!\n\nBạn đang khôi phục dữ liệu về phiên bản ngày [${new Date(timestamp).toLocaleString()}] từ [${source}].\n\nToàn bộ dữ liệu hiện tại trên Dashboard sẽ bị ghi đè hoàn toàn bởi phiên bản này.\n\nBạn có chắc chắn muốn khôi phục không?`;
  if (!confirm(confirmMsg)) return;
  
  try {
    let payload = null;
    
    // 1. Tải payload dựa trên nguồn
    if (source === "Local" || source === "Local + Cloud") {
      if (!_backupDb) await dbInitBackup();
      const tx = _backupDb.transaction("versions", "readonly");
      const store = tx.objectStore("versions");
      const res = await new Promise((resolve, reject) => {
        const req = store.get(timestamp);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (res) payload = res.payload;
    } 
    
    // Fallback sang Cloud nếu Local bị lỗi hoặc chỉ có Cloud
    if (!payload && (source === "Cloud" || source === "Local + Cloud")) {
      if (window._fbReady && window._fbDb) {
        const bPath = currentMember === 'admin' ? 'backups' : 'backups_staff';
        const snap = await window._fbDb.ref(`${bPath}/${timestamp}`).once("value");
        payload = snap.val();
      }
    }
    
    if (!payload) {
      toast("❌ Không thể tải dữ liệu phiên bản sao lưu này!", "#e74c3c");
      return;
    }
    
    // 2. Ghi đè các biến toàn cục trong hệ thống
    if (Array.isArray(payload.websites)) websites = payload.websites;
    if (Array.isArray(payload.wsGroups)) wsGroups = payload.wsGroups;
    if (Array.isArray(payload.tasks)) tasks = payload.tasks;
    if (Array.isArray(payload.deletedTasks)) deletedTasks = payload.deletedTasks;
    if (Array.isArray(payload.links)) links = payload.links;
    if (Array.isArray(payload.linkCategories)) linkCategories = payload.linkCategories;
    if (Array.isArray(payload.assignees)) assignees = payload.assignees;
    if (Array.isArray(payload.prompts)) prompts = payload.prompts;
    if (Array.isArray(payload.recurringTasksV2)) recurringTasks = payload.recurringTasksV2;
    if (Array.isArray(payload.khoId)) khoIdList = payload.khoId;
    if (Array.isArray(payload.siteTracking)) siteTracking = payload.siteTracking;
    if (Array.isArray(payload.billings)) billings = payload.billings;
    if (payload.wtCloudflyToken !== undefined) wtCloudflyToken = payload.wtCloudflyToken;
    if (payload.wtApiKey !== undefined) wtApiKey = payload.wtApiKey;
    if (payload.wtSerperCredits !== undefined) wtSerperCredits = payload.wtSerperCredits;
    if (payload.settings && typeof payload.settings === "object") _settings = payload.settings;
    
    // 3. Lưu vào LocalStorage
    saveToLocalStorage();
    
    // 4. Đồng bộ đè lên nhánh chính Firebase /appData
    if (window._fbReady && window._fbDb) {
      const cleanTs = Date.now();
      const dbPath = currentMember === 'admin' ? 'appData' : 'appData_staff';
      await window._fbDb.ref(dbPath).set(fbPayload(cleanTs));
    }
    
    // 5. Đóng modal và render lại toàn bộ giao diện của tab hiện tại
    closeBackupModal();
    toast("✓ Khôi phục phiên bản thành công!", "#27ae60");
    
    // Reload lại trang hiện tại để áp dụng dữ liệu
    setTimeout(() => {
      window.location.reload();
    }, 1000);
    
  } catch (err) {
    console.error("Restore failed:", err);
    toast("❌ Lỗi khôi phục: " + err.message, "#e74c3c");
  }
}


// --- REDIRECT 301 COMMANDS LOGIC ---
let _wst301ActiveSiteId = null;

function wstOpenRedirect301Modal(wsId) {
  _wst301ActiveSiteId = wsId;
  const modal = document.getElementById('wstRedirect301Modal');
  if (!modal) return;
  
  const input = document.getElementById('wst301DestUrl');
  if (input) input.value = '';
  
  modal.style.display = 'flex';
  wstRenderRedirect301Table();
  // Nút MẪU 301: chỉ nhóm có mẫu thiết lập sẵn (M7 = Team 02, Chaewon = Team 01)
  const w = websites.find(x => x.id === wsId);
  const tb = document.getElementById('wst301TplBtn');
  if (tb) tb.style.display = w ? '' : 'none';
  let mb = document.getElementById('wst301MergeBtn');
  if (!mb && tb) {
    mb = document.createElement('button');
    mb.id = 'wst301MergeBtn';
    mb.type = 'button';
    mb.className = 'btn';
    mb.style.cssText = 'background:#8957e5 !important;border:1px solid #8957e5 !important;color:#fff !important;height:34px;white-space:nowrap;';
    mb.textContent = '🔀 Gộp vào site';
    mb.title = 'Trỏ mọi domain của site này về domain đang chạy của 1 site khác (lấy src site đó, không clone src site này) — site này đóng lại, xem trong Thông tin Website của site đích';
    mb.onclick = () => wst301OpenMerge();
    tb.after(mb);
  }
  if (mb) mb.style.display = w && !w.mergeInto ? '' : 'none';
  const hdr = modal.querySelector('.modal-header');
  if (hdr && !document.getElementById('wst301HistBtn')) {
    const hb = document.createElement('button');
    hb.id = 'wst301HistBtn';
    hb.className = 'btn btn-outline btn-sm';
    hb.style.cssText = 'margin-left:auto;margin-right:12px;font-size:11px;padding:2px 8px';
    hb.textContent = '🕘 Lịch sử';
    hb.title = 'Lịch sử lệnh 301 — khôi phục khi lên lệnh sai';
    hb.onclick = wst301OpenHistory;
    hdr.insertBefore(hb, hdr.lastElementChild);
  }
}

// ══ MẪU 301 theo nhóm ══
// A = website gốc · B = mọi site trung gian trong lịch sử 301 (cũ → mới) · C = đích · src = B mới nhất (site gần nhất trước C).
// Ô "Nhập website đích" có giá trị -> C = giá trị đó (lệnh sắp tạo); trống -> C = đích của lệnh mới nhất.
const WST_301_VI = { 'Set vi-vn': 'Cài plugin VI-VN Canonical và kích hoạt', 'Gỡ vi-vn': 'Gỡ plugin VI-VN Canonical', 'Không set vi-vn': 'Không cài plugin VI-VN Canonical' };
const WST_301_RM = 'ngắt chuỗi dài';
const WST_301_TPL = (d, bot, vi, rm) => ['Trỏ'].concat((L => L.filter(h => wst301Key(h) !== wst301Key(d.src)).concat(L.filter(h => wst301Key(h) === wst301Key(d.src))))([d.A].concat(d.B).filter(h => !(rm || []).some(x => wst301Key(x) === wst301Key(h)))), ['===========', 'Qua ' + d.C + ' (lấy src ' + d.src + ')'], bot ? [bot] : [], vi ? [WST_301_VI[vi] || vi] : [], (rm || []).map(h => 'Tắt trỏ & xóa src ' + h)).join('\n');
const wst301Host = u => String(u || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
function wst301Esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
function wst301Day(t) { if (!t) return '—'; const d = new Date(t); return d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear(); }
function wst301CmdAt(c) { return parseInt(String(c.id).slice(0, 13), 10) || 0; }
function wst301IsCut(x) { return !!(x && x.cut301 && x.cut301.length && !(x.is301 && x.sourceUrl)); }

function wst301CutSet(root) {
  const rk = new Set([wst301Key(root.url)].concat((root.prevRoots || []).map(wst301Key))), out = new Set();
  websites.forEach(x => { if (wst301IsCut(x) && rk.has(wst301Key(x.cut301[x.cut301.length - 1].from))) out.add(wst301Key(x.url)); });
  return out;
}

function wst301TemplateData(wsId, cOverride, cmdId) {
  const w = websites.find(x => x.id === wsId);
  const site = getWstSite(wsId);
  if (!w || !site) return null;
  const all = wst301Items(site, w);
  const at = cmdId ? all.findIndex(c => c.id === cmdId) : -1;
  const cmds = at >= 0 ? all.slice(0, at + 1) : all;
  const cmd = at >= 0 ? all[at] : null;
  const srcMap = wst301SourceMap(site, w);
  const typed = wst301Host(cOverride || (document.getElementById('wst301DestUrl') || {}).value);
  const chain = cmds.map(c => srcMap[c.id]);                   // nguồn của từng lệnh, cũ -> mới
  if (!typed) return { needC: true, team: w.team || 'Team 01' };   // mẫu dùng cho lệnh SẮP tạo -> bắt buộc có C
  const C = typed;
  if (at < 0) chain.push(wst301NextSource(site, w));
  const A = wst301Host(w.url);
  const cut = wst301CutSet(w);
  const seen = new Set([A.toLowerCase(), wst301Host(C).toLowerCase()]);
  const B = [];
  chain.map(wst301Host).forEach(x => { if (x && !seen.has(x.toLowerCase()) && !cut.has(wst301Key(x))) { seen.add(x.toLowerCase()); B.push(x); } });
  const defSrc = B.length ? B[B.length - 1] : A;
  const cutoff = (cmd && (wst301CmdAt(cmd) || cmd._t)) || Infinity;
  wst301Merged(w).forEach(M => {
    if ((M.mergeInto.at || 0) > cutoff) return;
    wst301MergeHosts(M, M.mergeInto.rm).forEach(h => { if (!seen.has(h.toLowerCase()) && !cut.has(wst301Key(h))) { seen.add(h.toLowerCase()); B.push(h); } });
  });
  const kids = wst301Kids(w).map(k => ({ id: k.id, h: wst301Host(k.url), at: k.c301At || 0 }));
  const pool = [A];
  kids.forEach(k => { if (!pool.some(p => p.toLowerCase() === k.h.toLowerCase())) pool.push(k.h); });
  const rmList = kids.length ? [{ id: w.id, h: A, root: true }].concat(kids) : [];
  return { A, B, C: wst301Host(C), src: (cmd && cmd.srcPick) || defSrc, defSrc, pool, kids, rmList, rm: cmd && cmd.rm ? cmd.rm.map(r => r.h) : [], rmWhy: cmd && cmd.rm ? cmd.rm : [], team: w.team || 'Team 01' };
}

function wst301Snap(site, w, label, destUrl) {
  const touched = new Map();
  const add = x => { if (x) touched.set(x.id, x); };
  add(w);
  wst301Kids(w).forEach(add);
  if (destUrl) websites.filter(x => x && x.url && wst301Key(x.url) === wst301Key(destUrl)).forEach(add);
  const snap = {
    id: Date.now() + Math.random().toString(36).substr(2, 5), at: Date.now(), label, wsId: site.wsId,
    cmds: JSON.parse(JSON.stringify(site.redirectCommands || [])),
    ws: Array.from(touched.values()).map(x => {
      const e = { id: x.id };
      if (x.is301 !== undefined) e.is301 = x.is301;
      if (x.sourceUrl !== undefined) e.sourceUrl = x.sourceUrl;
      if (x.c301At !== undefined) e.c301At = x.c301At;
      if (x.cut301 !== undefined) e.cut301 = JSON.parse(JSON.stringify(x.cut301));
      if (x.prevRoots !== undefined) e.prevRoots = x.prevRoots.slice();
      if (x.mergeInto !== undefined) e.mergeInto = JSON.parse(JSON.stringify(x.mergeInto));
      return e;
    })
  };
  site.cmdHistory = (site.cmdHistory || []).concat(snap).slice(-10);
  return snap;
}

function wst301DupLines(destUrl, w) {
  const key = wst301Key(destUrl), out = [], seen = new Set();
  const lab = r => (r && r.brand ? r.brand + ' ' : '') + '(' + wst301Host(r && r.url) + ')';
  const push = (type, r, at, why) => {
    const k = type + '|' + (r ? r.id : '') + (type === 'cut' ? '|' + at : '');
    if (seen.has(k)) return;
    seen.add(k);
    const when = ' — ' + wst301Day(at);
    out.push(type === 'active' ? 'đang 301 cho web ' + lab(r) + when : type === 'done' ? 'đã 301 cho web ' + lab(r) + when : 'web gỡ trỏ khỏi web ' + lab(r) + when + ' — lý do: ' + why);
  };
  siteTracking.forEach(s => {
    const ow = websites.find(x => x.id === s.wsId);
    if (!ow || ow.id === w.id) return;
    (s.redirectCommands || []).forEach(c => { if (wst301Key(c.destUrl) === key) push(c.status === 'Đang 301' ? 'active' : 'done', ow, wst301CmdAt(c)); });
  });
  websites.forEach(x => {
    if (!x || !x.url || wst301Key(x.url) !== key) return;
    if (x.is301 && x.sourceUrl) {
      const root = getWstRedirectChainBackward(x).find(r => !r.is301);
      if (root && root.id !== w.id) push('done', root, x.c301At || 0);
    }
    (x.cut301 || []).forEach(e => {
      const r = websites.find(p => !p.is301 && wst301Key(p.url) === wst301Key(e.from)) || { id: e.from, brand: e.brand, url: e.from };
      push('cut', r, e.at, e.reason || WST_301_RM);
    });
  });
  return out;
}

function wst301ApplyRemoval(site, root, cmd) {
  const now = Date.now(), hs = new Set();
  const rootKey = wst301Key(root.url);
  const isRoot = r => !!(r.root || r.id === root.id || wst301Key(r.h) === rootKey);
  const rootCut = cmd.rm.find(isRoot);
  cmd.rm.forEach(r => {
    if (isRoot(r)) return;
    const rec = websites.find(x => x.id === r.id) || websites.find(x => x.is301 && x.url && wst301Key(x.url) === wst301Key(r.h));
    if (!rec) return;
    hs.add(wst301Key(rec.url));
    rec.cut301 = (rec.cut301 || []).concat({ from: root.url, brand: root.brand, at: now, reason: r.reason || WST_301_RM, cmd: cmd.id });
    rec.sourceUrl = '';
  });
  if (!hs.size && !rootCut) return root;
  const srcMap = wst301SourceMap(site, root);
  site.redirectCommands.forEach(c => { if (!c.source) c.source = srcMap[c.id]; });
  if (hs.size) site.redirectCommands = site.redirectCommands.filter(c => c.id === cmd.id || !hs.has(wst301Key(c.destUrl)));
  return rootCut ? wst301PromoteRoot(site, root, cmd, rootCut, now) : root;
}

function wst301PromoteRoot(site, A, cmd, r, now) {
  const order = wst301Items(site, A).map(c => wst301Key(c.destUrl));
  const pos = x => { const i = order.indexOf(wst301Key(x.url)); return i < 0 ? 1e9 + (x.id || 0) : i; };
  const B = wst301Kids(A).filter(x => x.url && x.id !== A.id).sort((a, b) => pos(a) - pos(b))[0];
  if (!B) { toast('⚠️ Không còn web 301 nào trong chuỗi để làm gốc mới — giữ nguyên web gốc ' + wst301Host(A.url), '#f2a154', 6000); return A; }
  const aKey = wst301Key(A.url);
  websites.forEach(x => { if (x !== B && x.is301 && x.sourceUrl && (wst301Key(x.sourceUrl) === aKey || (A.brand && x.sourceUrl === A.brand))) x.sourceUrl = B.url; });
  ['account', 'password', 'appwppass', 'admin', 'team', 'owner', 'difficulty'].forEach(k => { if (!B[k] && A[k]) B[k] = A[k]; });
  if ((!B.tags || !B.tags.length) && A.tags && A.tags.length) B.tags = A.tags.slice();
  B.is301 = false;
  B.sourceUrl = '';
  B.prevRoots = (A.prevRoots || []).concat(A.url);
  A.cut301 = (A.cut301 || []).concat({ from: B.url, brand: B.brand, at: now, reason: r.reason || WST_301_RM, cmd: cmd.id, root: true });
  A.sourceUrl = '';
  const bKey = wst301Key(B.url);
  site.redirectCommands = site.redirectCommands.filter(c => c.id === cmd.id || wst301Key(c.destUrl) !== bKey);
  for (let i = siteTracking.length - 1; i >= 0; i--) if (siteTracking[i] !== site && siteTracking[i].wsId === B.id) siteTracking.splice(i, 1);
  site.wsId = B.id;
  if (_wstSelected.has(A.id)) { _wstSelected.delete(A.id); _wstSelected.add(B.id); }
  wstAddChangelog(B.id, '301_root', 'Tắt trỏ & xóa src web gốc ' + wst301Host(A.url) + ' (lý do: ' + (r.reason || WST_301_RM) + ') → ' + wst301Host(B.url) + ' thành web gốc mới');
  return B;
}

function wst301Restore(snapId) {
  const site = getWstSite(_wst301ActiveSiteId);
  if (!site || !site.cmdHistory) return;
  const idx = site.cmdHistory.findIndex(s => s.id === snapId);
  if (idx < 0) return;
  const later = site.cmdHistory.slice(idx);
  if (!confirm('Khôi phục về trạng thái TRƯỚC "' + later[0].label + '"?\n' + (later.length > 1 ? 'Các thao tác sau đó (' + (later.length - 1) + ') cũng bị bỏ.' : '') + '\nChuỗi 301 và các web trong lệnh quay về như lúc đó.')) return;
  const created = new Set(later.map(s => s.created).filter(Boolean));
  for (let i = later.length - 1; i >= 0; i--) {
    (later[i].gone || []).forEach(r => { if (!websites.some(x => x.id === r.id)) websites.push(JSON.parse(JSON.stringify(r))); });
    later[i].ws.forEach(e => {
      const rec = websites.find(x => x.id === e.id);
      if (!rec) return;
      ['is301', 'sourceUrl', 'c301At', 'cut301', 'prevRoots', 'mergeInto'].forEach(k => { if (k in e) rec[k] = JSON.parse(JSON.stringify(e[k])); else delete rec[k]; });
    });
  }
  for (let i = websites.length - 1; i >= 0; i--) if (created.has(websites[i].id)) websites.splice(i, 1);
  site.redirectCommands = JSON.parse(JSON.stringify(later[0].cmds || []));
  site.cmdHistory = site.cmdHistory.slice(0, idx);
  if (later[0].wsId && later[0].wsId !== site.wsId && websites.some(x => x.id === later[0].wsId)) {
    if (_wstSelected.has(site.wsId)) { _wstSelected.delete(site.wsId); _wstSelected.add(later[0].wsId); }
    site.wsId = later[0].wsId;
    _wst301ActiveSiteId = site.wsId;
  }
  saveWsTrack(_wst301ActiveSiteId);
  const ov = document.getElementById('wst301HistOverlay');
  if (ov) ov.remove();
  wstRenderRedirect301Table();
  renderWsTrack();
  if (typeof renderWebsites === 'function') renderWebsites();
  toast('✓ Đã khôi phục chuỗi 301 về trước "' + later[0].label + '"', '#27ae60');
}

function wst301OpenHistory() {
  const site = getWstSite(_wst301ActiveSiteId);
  const old = document.getElementById('wst301HistOverlay');
  if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'wst301HistOverlay';
  ov.style.cssText = 'position:fixed;inset:0;z-index:100010;background:rgba(1,4,9,.7);display:flex;align-items:center;justify-content:center;padding:16px';
  const hist = ((site && site.cmdHistory) || []).slice().reverse();
  const rows = hist.length ? hist.map(s => '<div style="display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--t-border)"><div style="flex:1"><div style="font-weight:600">' + wst301Esc(s.label) + '</div><div style="font-size:11px;color:var(--t-fg-muted)">' + new Date(s.at).toLocaleString('vi-VN') + '</div></div><button class="btn btn-sm wst301-restore" data-id="' + wst301Esc(s.id) + '" style="background:#1f6feb;color:#fff;border:none">↩ Khôi phục về trước</button></div>').join('') : '<div style="color:var(--t-fg-muted)">Chưa có thao tác nào được lưu.</div>';
  ov.innerHTML = '<div style="width:100%;max-width:520px;max-height:85vh;overflow:auto;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,.7)"><div style="padding:12px 16px;border-bottom:1px solid var(--t-muted);font-weight:700;color:var(--t-fg3)">🕘 Lịch sử lệnh 301 (10 thao tác gần nhất)</div><div style="padding:6px 16px">' + rows + '</div><div style="padding:10px 16px;border-top:1px solid var(--t-muted);display:flex;justify-content:flex-end"><button class="btn btn-outline btn-sm" onclick="document.getElementById(\'wst301HistOverlay\').remove()">Đóng</button></div></div>';
  document.body.appendChild(ov);
  ov.querySelectorAll('.wst301-restore').forEach(b => { b.onclick = () => wst301Restore(b.dataset.id); });
}

// Hỏi website đích (C) trước khi vào mẫu; điền luôn vào ô "Nhập website đích" để bấm Tạo lệnh 301 ngay sau đó
function wst301AskDest() {
  const ov = document.createElement('div');
  ov.id = 'wst301TplOverlay';
  ov.style.cssText = 'position:fixed;inset:0;z-index:100010;background:rgba(1,4,9,.7);display:flex;align-items:center;justify-content:center;padding:16px';
  // chỉ đóng bằng nút (click ra ngoài KHÔNG đóng)
  ov.innerHTML = `<div style="width:100%;max-width:420px;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,.7)">
    <div style="padding:12px 16px;border-bottom:1px solid var(--t-muted);font-weight:700;color:var(--t-fg3)">📝 Mẫu 301 — website đích (C)</div>
    <div style="padding:14px 16px">
      <input id="wst301AskC" placeholder="vd: site-moi.com" style="width:100%;box-sizing:border-box;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:8px 10px;font-size:13px">
      <div id="wst301AskErr" style="color:var(--t-danger);font-size:12px;margin-top:6px;min-height:14px"></div>
    </div>
    <div style="padding:10px 16px;border-top:1px solid var(--t-muted);display:flex;justify-content:flex-end;gap:8px">
      <button class="btn btn-outline btn-sm" onclick="document.getElementById('wst301TplOverlay').remove()">Huỷ</button>
      <button class="btn btn-sm" id="wst301AskGo" style="background:#238636;color:#fff;border:none">Tiếp →</button>
    </div></div>`;
  document.body.appendChild(ov);
  const inp = document.getElementById('wst301AskC');
  const go = () => {
    const v = wst301Host(inp.value);
    if (!v || !/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(v)) { document.getElementById('wst301AskErr').textContent = 'Nhập website đích hợp lệ (vd: site-moi.com)'; inp.focus(); return; }
    const dest = document.getElementById('wst301DestUrl');
    if (dest) dest.value = v;
    ov.remove();
    wst301OpenTemplate();
  };
  document.getElementById('wst301AskGo').onclick = go;
  inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  inp.focus();
}

function wst301PrevDest(site, cmd) {
  if (!cmd || cmd.type === 'merge') return '';
  if (cmd.prevDest) return cmd.prevDest;
  if (cmd.derived || cmd.status !== 'Đang 301') return '';
  const L = site && Array.isArray(site.fail301) ? site.fail301 : [];
  if (!L.length) return '';
  const link = L.find(e => e && e.next && (e.next.cmd === cmd.id || wst301Key(e.next.dest) === wst301Key(cmd.destUrl)));
  if (link) return link.dest || '';
  const tsOf = c => parseInt(String(c.id).slice(0, 13), 10) || 0;
  const ts = tsOf(cmd);
  if (!ts) return '';
  const prev = L.filter(e => e && !e.next && (e.at || 0) <= ts).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  if (!prev || wst301Key(prev.dest) === wst301Key(cmd.destUrl)) return '';
  const between = (site.redirectCommands || []).some(c => c !== cmd && tsOf(c) > (prev.at || 0) && tsOf(c) < ts);
  return between ? '' : (prev.dest || '');
}

function wst301ViewCmd(cmdId) {
  const site = getWstSite(_wst301ActiveSiteId);
  const w = websites.find(x => x.id === _wst301ActiveSiteId);
  const c = wst301Items(site, w).find(x => x.id === cmdId);
  if (!c) return;
  if (c.type === 'merge') return wst301OpenMerge(c);
  if (!c.prevDest && !c.derived) { const pd = wst301PrevDest(site, c); if (pd) c.prevDest = pd; }
  wst301OpenTemplate(c.destUrl, c);
}

let _wst301Sel = { src: '', rm: {} };
let _wst301Retry = null;

function wst301OpenTemplate(cCreated, view) {
  const d = wst301TemplateData(_wst301ActiveSiteId, cCreated, view && view.id);
  const old = document.getElementById('wst301TplOverlay');
  if (old) old.remove();
  if (d && d.needC) return wst301AskDest();
  const ov = document.createElement('div');
  ov.id = 'wst301TplOverlay';
  ov.style.cssText = 'position:fixed;inset:0;z-index:100010;background:rgba(1,4,9,.7);display:flex;align-items:center;justify-content:center;padding:16px';
  const tpl = d ? WST_301_TPL : null;
  const teamName = typeof getTeamLabel === 'function' ? getTeamLabel(d ? d.team : '') : '';
  const sel = 'background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:6px 8px;font-size:13px';
  const editable = !!(d && !d.empty && !view && !cCreated);
  _wst301Sel = { src: '', rm: {} };
  let body;
  if (!d) body = '<div style="color:var(--t-danger)">Không tìm thấy website</div>';
  else if (!tpl) body = `<div style="color:var(--t-fg-muted)">Chưa thiết lập mẫu 301 cho nhóm <b>${teamName}</b>.</div>`;
  else if (d.empty) body = '<div style="color:var(--t-fg-muted)">Site chưa có lệnh 301 nào — nhập website đích ở ô "Tạo Lệnh 301 Mới" để lấy mẫu cho lệnh sắp tạo.</div>';
  else {
    const srcBox = editable ? `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:13px;color:var(--t-fg2)">
        <span>Src: <b id="wst301SrcShow"></b></span>
        <button type="button" id="wst301SrcBtn" class="btn btn-outline btn-sm" style="font-size:11px;padding:2px 8px">⚙ Tuỳ chọn src</button>
      </div>
      <div id="wst301SrcList" style="display:none;border:1px solid var(--t-border);border-radius:6px;padding:6px 10px;margin-bottom:8px;background:var(--t-canvas)">
        ${d.pool.map(h => `<label style="display:flex;align-items:center;gap:6px;margin:3px 0;cursor:pointer;font-size:13px"><input type="radio" name="wst301Src" class="wst301SrcRd" value="${wst301Esc(h)}"> <span>${wst301Esc(h)}</span>${h === d.defSrc ? '<span style="color:var(--t-fg-muted);font-size:11px">(mặc định)</span>' : ''}${h.toLowerCase() === d.A.toLowerCase() ? '<span style="color:var(--t-fg-muted);font-size:11px">(web gốc)</span>' : ''}</label>`).join('')}
      </div>
      <button type="button" id="wst301RmBtn" class="btn btn-outline btn-sm" style="font-size:12px;margin-bottom:8px;width:100%;text-align:left">▸ Tắt trỏ &amp; xóa src <span id="wst301RmCnt" style="color:var(--t-fg-muted)"></span></button>
      <div id="wst301RmPanel" style="display:none;border:1px solid var(--t-border);border-radius:6px;padding:8px 10px;margin-bottom:8px;background:var(--t-canvas)">
        ${d.rmList.length ? d.rmList.map(k => `<div style="display:flex;gap:8px;align-items:center;margin:4px 0"><label style="display:flex;align-items:center;gap:6px;min-width:200px;cursor:pointer;font-size:13px"${k.root ? ' title="Tắt trỏ &amp; xóa src web gốc: web 301 đầu tiên còn lại trong chuỗi sẽ thành web gốc mới"' : ''}><input type="checkbox" class="wst301RmCk" data-h="${wst301Esc(k.h)}" data-id="${k.id}"> <span>${wst301Esc(k.h)}</span>${k.root ? '<span style="color:var(--t-fg-muted);font-size:11px">(web gốc)</span>' : ''}${window.BUD ? BUD.icon(k.id) : ''}${wstIdxIc(k.h)}</label><input type="text" class="wst301RmWhy" data-h="${wst301Esc(k.h)}" value="${WST_301_RM}" disabled placeholder="Lý do ngắt trỏ" style="${sel};flex:1;min-width:0"></div>`).join('') : '<div style="color:var(--t-fg-muted);font-size:12px">Chuỗi chưa có web 301 nào — chưa thể tắt trỏ &amp; xóa src (kể cả web gốc).</div>'}
      </div>` : '';
    const why = view && d.rmWhy.length ? '<div style="font-size:11px;color:var(--t-fg-muted);margin-top:8px">' + d.rmWhy.map(r => 'Lý do gỡ ' + wst301Esc(r.h) + ': ' + wst301Esc(r.reason || WST_301_RM)).join('<br>') + '</div>' : '';
    body = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <select id="wst301TplBot" style="${sel}"><option value="">— Bot —</option><option>Đóng bot</option><option selected>Mở bot</option></select>
      <select id="wst301TplVi" style="${sel}"><option value="">— vi-vn —</option><option>Set vi-vn</option><option>Gỡ vi-vn</option><option>Không set vi-vn</option></select>
    </div>
    ${srcBox}
    <pre id="wst301TplText" style="white-space:pre-wrap;background:var(--t-canvas);border:1px solid var(--t-border);border-radius:6px;padding:12px;font-size:13px;color:var(--t-fg2);margin:0;font-family:inherit"></pre>${why}`;
  }
  ov.innerHTML = `<div style="width:100%;max-width:520px;max-height:92vh;overflow:auto;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,.7)">
    <div style="padding:12px 16px;border-bottom:1px solid var(--t-muted);font-weight:700;color:var(--t-fg3)">📝 Mẫu 301 — ${teamName}</div>
    <div style="padding:14px 16px">${body}</div>
    <div style="padding:10px 16px;border-top:1px solid var(--t-muted);display:flex;justify-content:flex-end;gap:8px">
      <button class="btn btn-outline btn-sm" onclick="document.getElementById('wst301TplOverlay').remove()">Đóng</button>
      ${tpl && !d.empty && view ? '<span style="color:var(--t-fg-muted);font-size:12px;align-self:center;margin-right:auto">👁 Lệnh 301 tới <b>' + d.C + '</b> · ' + (view.status || '') + (view.createdAt ? ' · ' + view.createdAt : '') + '</span>' : ''}
      ${tpl && !d.empty && cCreated && !view ? '<span style="color:#3fb950;font-size:12px;align-self:center;margin-right:auto">✓ Đã tạo lệnh 301 tới ' + d.C + '</span>' : ''}
      ${tpl && !d.empty ? (cCreated ? '' : '<button class="btn btn-sm" id="wst301TplCreate" style="background:#238636;color:#fff;border:none" title="Lên lệnh 301 tới C (đưa vào hàng chờ Đang 301), kèm gỡ trỏ nếu có chọn">Lên lệnh</button>') + (view && view.prevDest ? '<button class="btn btn-sm" id="wst301ChgCopy" style="background:#d9822b !important;color:#fff !important;border:1px solid #d9822b !important;white-space:nowrap" title="' + wst301Esc('Copy: Đã đổi ' + wst301Host(view.prevDest) + ' >>> ' + wst301Host(view.destUrl)) + '">📋 Copy thay đổi</button>' : '') + '<button class="btn btn-sm" id="wst301TplCopy" style="background:#1f6feb;color:#fff;border:none">📋 Copy</button>' : ''}
    </div></div>`;
  document.body.appendChild(ov);
  if (!tpl || d.empty) return;
  const byId = id => document.getElementById(id);
  const rmHosts = () => d.rmList.filter(k => _wst301Sel.rm[k.h] !== undefined).map(k => k.h);
  const curSrc = () => _wst301Sel.src || d.defSrc;
  const paint = () => {
    const src = editable ? curSrc() : d.src;
    byId('wst301TplText').textContent = tpl(Object.assign({}, d, { src }), byId('wst301TplBot').value, byId('wst301TplVi').value, editable ? rmHosts() : d.rm);
    if (!editable) return;
    byId('wst301SrcShow').textContent = src;
    const n = rmHosts().length;
    byId('wst301RmCnt').textContent = n ? '(' + n + ' web)' : '';
    ov.querySelectorAll('.wst301SrcRd').forEach(r => { r.checked = r.value.toLowerCase() === src.toLowerCase(); r.disabled = _wst301Sel.rm[r.value] !== undefined; });
    ov.querySelectorAll('.wst301RmCk').forEach(c => {
      const isSrc = c.dataset.h.toLowerCase() === src.toLowerCase();
      c.disabled = isSrc;
      c.title = isSrc ? 'Đang là src của lệnh này — chọn src khác trước nếu muốn gỡ web này' : '';
    });
  };
  byId('wst301TplBot').onchange = paint;
  byId('wst301TplVi').onchange = paint;
  if (editable) {
    byId('wst301SrcBtn').onclick = () => { const l = byId('wst301SrcList'); l.style.display = l.style.display === 'none' ? 'block' : 'none'; };
    ov.querySelectorAll('.wst301SrcRd').forEach(r => { r.onchange = () => { _wst301Sel.src = r.value; paint(); }; });
    byId('wst301RmBtn').onclick = () => {
      const p = byId('wst301RmPanel'), open = p.style.display === 'none';
      p.style.display = open ? 'block' : 'none';
      byId('wst301RmBtn').firstChild.nodeValue = (open ? '▾' : '▸') + ' Tắt trỏ & xóa src ';
    };
    ov.querySelectorAll('.wst301RmCk').forEach(c => {
      c.onchange = () => {
        const h = c.dataset.h, why = ov.querySelector('.wst301RmWhy[data-h="' + h + '"]');
        const apply = () => {
          if (c.checked) { _wst301Sel.rm[h] = why.value; why.disabled = false; } else { delete _wst301Sel.rm[h]; why.disabled = true; }
          paint();
        };
        if (c.checked && window.BUD) {
          c.disabled = true;
          BUD.warnCut(Number(c.dataset.id), h).then(ok => { c.disabled = false; if (!ok) c.checked = false; apply(); });
          return;
        }
        apply();
      };
    });
    ov.querySelectorAll('.wst301RmWhy').forEach(i => { i.oninput = () => { if (_wst301Sel.rm[i.dataset.h] !== undefined) _wst301Sel.rm[i.dataset.h] = i.value; }; });
  }
  const _tc = byId('wst301TplCreate');
  if (_tc) _tc.onclick = () => {
    const site = getWstSite(_wst301ActiveSiteId);
    const before = ((site && site.redirectCommands) || []).length;
    const rm = d.rmList.filter(k => _wst301Sel.rm[k.h] !== undefined).map(k => Object.assign({ h: k.h, id: k.id, reason: String(_wst301Sel.rm[k.h] || '').trim() || WST_301_RM }, k.root ? { root: true } : {}));
    const ex0 = { rm, srcPick: curSrc(), bot: byId('wst301TplBot').value, vi: byId('wst301TplVi').value };
    if (_wst301Retry && wst301Key(_wst301Retry.dest) === wst301Key(d.C)) ex0.prevDest = _wst301Retry.entry.dest;
    wstCreateRedirect301(true, ex0);
    if (((site && site.redirectCommands) || []).length > before) {
      const re = _wst301Retry;
      _wst301Retry = null;
      const made = site.redirectCommands[site.redirectCommands.length - 1];
      const isRe = !!(re && made && wst301Key(made.destUrl) === wst301Key(re.dest));
      if (isRe) { re.entry.next = { dest: made.destUrl, at: Date.now(), cmd: made.id }; saveWsTrack(_wst301ActiveSiteId); wstRenderRedirect301Table(); }
      toast('✓ Đã lên lệnh 301 tới ' + d.C + ' (Đang 301)' + (rm.length ? ' + gỡ ' + rm.length + ' web' : ''), '#27ae60');
      byId('wst301TplOverlay').remove();
      if (isRe) wst301ViewCmd(made.id);
    }
  };
  byId('wst301TplCopy').onclick = () => {
    navigator.clipboard.writeText(byId('wst301TplText').textContent).then(() => toast('✓ Đã copy mẫu 301', '#27ae60'));
  };
  if (view) {
    if (view.bot !== undefined) byId('wst301TplBot').value = view.bot;
    if (view.vi !== undefined) byId('wst301TplVi').value = view.vi;
  }
  const chgBtn = byId('wst301ChgCopy');
  if (chgBtn && view && view.prevDest) {
    const chg = 'Đã đổi ' + wst301Host(view.prevDest) + ' >>> ' + wst301Host(view.destUrl);
    const line = document.createElement('div');
    line.id = 'wst301ChgLine';
    line.style.cssText = 'margin-top:8px;padding:6px 10px;border:1px dashed #d9822b;border-radius:6px;font-size:13px;color:#f2a154';
    line.textContent = chg;
    byId('wst301TplText').after(line);
    chgBtn.onclick = () => { navigator.clipboard.writeText(chg).then(() => toast('✓ Đã copy: ' + chg, '#27ae60')); };
  }
  paint();
}

function wstCloseRedirect301Modal() {
  const modal = document.getElementById('wstRedirect301Modal');
  if (modal) modal.style.display = 'none';
  _wst301ActiveSiteId = null;
}

// Source của từng lệnh 301 = site ĐANG CHẠY ngay trước lệnh đó = đích của lệnh liền trước (lệnh đầu tiên = website gốc).
// Lệnh tạo từ 30/9/2026 lưu sẵn cmd.source lúc tạo; lệnh cũ tính lại theo thứ tự tạo.
const wst301Key = u => wstNormalizeUrl(u).replace(/^www\./, '');
function wst301Kids(w) {
  const out = [], seen = new Set([w.id]);
  let front = [w];
  while (front.length) {
    const urls = new Set(front.map(x => wst301Key(x.url)));
    const brands = new Set(front.filter(x => !x.is301 && x.brand).map(x => x.brand));
    const next = websites.filter(x => x && x.is301 && x.sourceUrl && x.url && !seen.has(x.id) && (urls.has(wst301Key(x.sourceUrl)) || brands.has(x.sourceUrl)));
    next.forEach(x => { seen.add(x.id); out.push(x); });
    front = next;
  }
  return out.sort((a, b) => a.id - b.id);
}
function wst301ChainHosts(w) {
  if (!w) return [];
  const site = getWstSite(w.id), kids = wst301Kids(w), cur = wstCurrent301Site(w);
  const byKey = new Map(kids.map(k => [wst301Key(k.url), k]));
  const out = [wst301Host(w.url)], seen = new Set([wst301Key(w.url)]);
  const add = u => { const k = wst301Key(u); if (!byKey.has(k) || seen.has(k)) return; seen.add(k); out.push(wst301Host(byKey.get(k).url)); };
  wst301Items(site, w).forEach(c => { if (c.type !== 'merge' && c.status === 'Hoàn thành' && c.destUrl) add(c.destUrl); });
  kids.forEach(k => add(k.url));
  if (cur && cur !== w) {
    const i = out.findIndex(x => wst301Key(x) === wst301Key(cur.url));
    if (i > 0) out.push(out.splice(i, 1)[0]);
  }
  return out;
}

function wst301CopyChain(btn) {
  const list = wst301ChainHosts(websites.find(x => x.id === _wst301ActiveSiteId));
  if (!list.length) return toast('⚠️ Không có chuỗi 301 để copy', '#d9822b');
  const text = list.join('\n');
  const done = () => {
    if (btn) { const o = btn.textContent; btn.textContent = '✓ Đã copy'; setTimeout(() => { btn.textContent = o; }, 1500); }
    toast('✓ Đã copy chuỗi ' + list.length + ' domain', '#27ae60', 2500);
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, null, done));
  else fallbackCopy(text, null, done);
}

function wst301Items(site, w) {
  const cmds = (site && site.redirectCommands) || [];
  if (!w) return cmds.slice();
  const have = new Set(cmds.map(c => wst301Key(c.destUrl)));
  const kids = wst301Kids(w).filter(x => !have.has(wst301Key(x.url)));
  const item = x => {
    const d = x.c301At ? new Date(x.c301At) : null;
    return { id: 'ws' + x.id, derived: true, destUrl: x.url, status: 'Hoàn thành', createdAt: d ? d.toLocaleString('vi-VN') : '', dateText: d ? d.getDate() + '/' + (d.getMonth() + 1) : '', _t: x.c301At || 0 };
  };
  const out = kids.filter(x => !x.c301At).map(item);
  const dated = kids.filter(x => x.c301At).map(item);
  cmds.forEach(c => {
    const t = parseInt(String(c.id).slice(0, 13), 10) || 0;
    while (dated.length && t && dated[0]._t < t) out.push(dated.shift());
    out.push(c);
  });
  return out.concat(dated);
}
function wst301SourceMap(site, w) {
  const out = {};
  let prev = (w && w.url) || '';
  wst301Items(site, w).forEach(c => { out[c.id] = c.source || prev; prev = c.destUrl || prev; });
  return out;
}
function wst301SrcOf(w, cmd, srcMap) {
  if (cmd.srcPick) return cmd.srcPick;
  const d = cmd.status === 'Đang 301' && cmd.destUrl ? wst301TemplateData(w.id, cmd.destUrl, cmd.id) : null;
  return (d && d.src) || srcMap[cmd.id] || '';
}

function wst301NextSource(site, w) {
  const items = wst301Items(site, w);
  return items.length ? (items[items.length - 1].destUrl || '') : ((w && w.url) || '');
}

function wstRenderRedirect301Table() {
  const tbody = document.getElementById('wst301TableBody');
  if (!tbody || !_wst301ActiveSiteId) return;
  wst301RenderFailLog();

  const site = getWstSite(_wst301ActiveSiteId);
  const w = websites.find(x => x.id === _wst301ActiveSiteId);
  
  if (!site || !w) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--text-muted);">Không tìm thấy thông tin website</td></tr>';
    return;
  }

  const redirectCmds = wst301Items(site, w).reverse();
  if (redirectCmds.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--text-muted);">Chưa có lệnh 301 nào được tạo</td></tr>';
    return;
  }

  const srcMap = wst301SourceMap(site, w);
  const latestId = String(wst301LatestId(site, w));
  const pend = {};
  (site.redirectCommands || []).forEach(c => { if (c.status === 'Đang 301') (c.rm || []).forEach(r => { pend[wst301Key(r.h)] = true; }); });
  const siteUrlGoc = (w.url || '—') + (window.BUD ? BUD.icon(w.id) : '') + (pend[wst301Key(w.url)] ? '<div style="font-size:10px;color:#f2a154;margin-top:2px" title="Hoàn thành lệnh thì web 301 kế tiếp còn trong chuỗi thành web gốc mới">Đang gỡ lệnh (web gốc)</div>' : '');

  tbody.innerHTML = redirectCmds.map(cmd => {
    const isRunning = cmd.status === 'Đang 301';
    const pd = wst301PrevDest(site, cmd);
    const goingOff = !!pend[wst301Key(cmd.destUrl)];
    const statusBg = goingOff ? 'rgba(242,161,84,0.15)' : isRunning ? 'rgba(16,185,129,0.15)' : 'rgba(56,139,253,0.15)';
    const statusColor = goingOff ? '#f2a154' : isRunning ? '#10b981' : 'var(--t-accent)';
    const rmNames = (cmd.rm || []).map(r => wst301Esc(r.h)).join(', ');
    const warnIcon = cmd.warn && cmd.warn.length ? ' <span style="cursor:help;color:#f2a154" title="' + wst301Esc('Mất src do: ' + cmd.warn.join(' · ')) + '">⚠️</span>' : '';

    return '<tr style="border-bottom:1px solid var(--t-border);">' +
      '<td style="padding:10px;">' + (cmd.createdAt || '—') + (cmd.derived ? '<div style="font-size:10px;color:var(--t-fg-muted);margin-top:2px" title="Web 301 thêm ở Link quan trọng (nút + 301)">từ Link quan trọng</div>' : '') + '</td>' +
      '<td style="padding:10px;word-break:break-all;">' + siteUrlGoc + '</td>' +
      '<td style="padding:10px;word-break:break-all;">' + wst301Esc(wst301Host(wst301SrcOf(w, cmd, srcMap)) || '—') + '</td>' +
      '<td style="padding:10px;word-break:break-all;"><a href="https://' + wst301Esc(normalizeUrl(cmd.destUrl)) + '" target="_blank" style="color:var(--blue);text-decoration:none;">' + wst301Esc(normalizeUrl(cmd.destUrl)) + '</a>' + (window.BUD ? BUD.iconHost(cmd.destUrl) : '') + warnIcon + (cmd.type === 'merge' ? '<div style="font-size:10px;color:#a371f7;margin-top:2px" title="Lệnh gộp site: trỏ mọi domain của site này về domain đang chạy của site đích">🔀 gộp vào ' + wst301Esc(cmd.intoBrand || '') + (cmd.split ? ' · đã tách' : '') + '</div>' : '') + (pd ? '<div style="font-size:10px;color:#f2a154;margin-top:2px" title="Lên lại sau khi lệnh tới ' + wst301Esc(wst301Host(pd)) + ' bị fail">↻ thay cho ' + wst301Esc(wst301Host(pd)) + '</div>' : '') + (rmNames && !isRunning ? '<div style="font-size:10px;color:var(--t-fg-muted);margin-top:2px">đã gỡ: ' + rmNames + '</div>' : '') + '</td>' +
      '<td style="padding:10px;text-align:center;">' +
        '<span style="padding:3px 8px;border-radius:12px;font-size:10px;font-weight:700;background:' + statusBg + ';color:' + statusColor + ';">' +
          (goingOff ? 'Đang gỡ lệnh' : cmd.status) +
        '</span>' +
        (rmNames && isRunning ? '<div style="font-size:10px;color:#f2a154;margin-top:3px">Đang gỡ lệnh: ' + rmNames + '</div>' : '') +
        ((ck => ck && String(cmd.id) === latestId ? '<div style="font-size:10px;margin-top:3px;cursor:help;color:' + (ck.ok ? '#3fb950' : '#f85149') + '" title="' + wst301Esc(ck.msg || '') + '">Check ' + (ck.ok ? '✓' : '✗') + ' ' + wst301ChkTime(ck.at) + '</div>' : '')(wst301ChkOf(site, cmd))) +
      '</td>' +
      '<td style="padding:10px;text-align:center;white-space:nowrap;">' +
        wst301Ic('wst301-view', 'rgba(31,111,235,0.15)', 'var(--t-accent)', 'rgba(31,111,235,0.45)', 'Xem lệnh — xem lại mẫu 301 của lệnh này (copy được)', 'wst301ViewCmd', cmd.id, '👁') +
        (String(cmd.id) === latestId ? wst301Ic('wst301-chk', 'rgba(137,87,229,0.18)', '#a371f7', 'rgba(163,113,247,0.55)', 'Check — nthieu Agent kiểm src đã 301 đúng đích chưa (time out / 404); tuỳ chọn sửa tiêu đề + H1 + Rank Math trang chủ và thêm GSC cho đích. Chỉ lệnh gần nhất mới check được', 'wst301OpenCheck', cmd.id, '🔍') : '') +
        (cmd.derived ? wst301Ic('wst301-del', 'rgba(248,81,73,0.15)', 'var(--t-danger)', 'rgba(248,81,73,0.4)', 'Gỡ khỏi chuỗi — web 301 thêm ở Link quan trọng: bỏ khỏi chuỗi 301 của web này (bản ghi vẫn giữ, có ghi Lịch sử)', 'wst301RemoveDerived', cmd.id, '🗑') :
        (isRunning ? wst301Ic('wst301-ok', 'rgba(35,134,54,0.18)', '#3fb950', 'rgba(46,164,79,0.55)', 'Hoàn thành — 301 chạy được, ghi domain đích vào chuỗi 301 của web', 'wstCompleteRedirect301', cmd.id, '✔') +
          wst301Ic('wst301-fail', 'rgba(242,161,84,0.15)', '#f2a154', 'rgba(242,161,84,0.5)', cmd.type === 'merge' ? 'Fail — gộp không thành công: nhập lý do, rút lệnh gộp (không đụng Kho domain, site đích giữ nguyên)' : 'Fail — 301 không thành công: nhập lý do, domain đích về Kho domain (nhãn 301 Fail), không ghi vào chuỗi 301', cmd.type === 'merge' ? 'wst301MergeFail' : 'wstFailRedirect301', cmd.id, '⛔') : '') +
        wst301Ic('wst301-del', 'rgba(248,81,73,0.15)', 'var(--t-danger)', 'rgba(248,81,73,0.4)', 'Hủy lệnh — rút lệnh này khỏi chuỗi 301 (có ghi Lịch sử)', 'wstCancelRedirect301', cmd.id, '🗑')) +
      '</td>' +
    '</tr>';
  }).join('');
}

const WST301_SUF2 = new Set(['co.com', 'us.com', 'uk.com', 'eu.com', 'br.com', 'cn.com', 'de.com', 'ru.com', 'sa.com', 'za.com', 'mex.com', 'jp.net', 'gb.net', 'se.net', 'in.net', 'us.org', 'com.vn', 'net.vn', 'org.vn', 'edu.vn', 'gov.vn', 'info.vn', 'co.uk', 'org.uk', 'com.au', 'net.au', 'co.in', 'com.br', 'com.co', 'net.co', 'com.ph', 'com.my', 'co.id', 'com.sg', 'co.nl', 'com.de', 'co.kr', 'co.jp', 'com.tw', 'com.hk', 'com.cn', 'co.th', 'com.kh', 'com.la']);
const _wst301Chk = {};

function wst301ChkTime(t) { if (!t) return ''; const d = new Date(t); return d.getDate() + '/' + (d.getMonth() + 1) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

function wst301HostOnly(u) { return String(u || '').trim().replace(/^https?:\/\//i, '').split(/[\/?#]/)[0].toLowerCase().replace(/^www\./, '').replace(/:\d+$/, ''); }

function wst301Label(u) {
  const parts = wst301HostOnly(u).split('.').filter(Boolean);
  if (parts.length < 2) return parts[0] || '';
  return parts.length >= 3 && WST301_SUF2.has(parts.slice(-2).join('.')) ? parts[parts.length - 3] : parts[parts.length - 2];
}

function wst301Tok(word) {
  const e = String(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(?<![\\p{L}\\p{N}_.-])' + e + '(?![\\p{L}\\p{N}_-]|\\.[\\p{L}\\p{N}])', 'giu');
}

function wst301Url(label) {
  const e = String(label).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(?<![\\p{L}\\p{N}_-])' + e + '\\.[\\p{L}\\p{N}]', 'iu');
}

function wst301Cnt(t, k) {
  const v = String(t || '');
  const n = [...v].length, wd = (v.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’._-]*/gu) || []).length;
  const max = k === 'rmTitle' ? 60 : k === 'rmDesc' ? 160 : 0;
  return `<span style="color:${max && n > max ? '#f85149' : 'var(--t-fg-muted)'}">${n}${max ? '/' + max : ''} ký tự · ${wd} từ</span>`;
}

function wst301Case(m, v) {
  if (/\p{L}/u.test(m) && m === m.toUpperCase()) return v.toUpperCase();
  if (m[0] && m[0] !== m[0].toLowerCase()) return v.charAt(0).toUpperCase() + v.slice(1);
  return v;
}

function wst301Rename(text, oldL, newL, brand) {
  const t = String(text || '');
  if (!t.trim()) return { v: t, how: 'empty' };
  if (oldL && wst301Tok(oldL).test(t)) return { v: t.replace(wst301Tok(oldL), m => wst301Case(m, newL)), how: 'replace' };
  if (wst301Tok(newL).test(t)) return { v: t, how: 'same' };
  if ([oldL, newL].some(l => l && wst301Url(l).test(t))) return { v: t, how: 'url' };
  if (brand) {
    const re = wst301Tok(brand);
    const m = re.exec(t);
    if (m) { const end = m.index + m[0].length; return { v: t.slice(0, end) + ' ' + newL + t.slice(end), how: 'insert' }; }
  }
  return { v: t, how: 'none' };
}

function wst301LatestId(site, w) {
  const run = ((site && site.redirectCommands) || []).find(c => c.status === 'Đang 301');
  if (run) return run.id;
  const items = wst301Items(site, w);
  return items.length ? items[items.length - 1].id : null;
}

function wst301ChkOf(site, cmd) {
  if (!site || !cmd) return null;
  return cmd.derived ? ((site.chk301 || {})[cmd.id] || null) : (cmd.chk || null);
}

function wst301SaveChk(c, chk) {
  if (c.cmd.derived) { c.site.chk301 = c.site.chk301 || {}; c.site.chk301[c.cmd.id] = chk; }
  else { const cmd = (c.site.redirectCommands || []).find(x => String(x.id) === String(c.cmd.id)); if (cmd) cmd.chk = chk; }
  saveWsTrack(c.siteId);
}

function wst301Ctx(cmdId, siteId) {
  if (siteId == null) siteId = _wst301ActiveSiteId;
  const site = getWstSite(siteId);
  const w = websites.find(x => x.id === siteId);
  if (!site || !w) return null;
  if (String(wst301LatestId(site, w)) !== String(cmdId)) return null;
  const cmd = wst301Items(site, w).find(c => String(c.id) === String(cmdId));
  if (!cmd || !cmd.destUrl) return null;
  const src = wst301HostOnly(wst301SrcOf(w, cmd, wst301SourceMap(site, w)));
  const dest = wst301HostOnly(cmd.destUrl);
  const chain = new Set(wst301Kids(w).map(x => x.id));
  const live = x => !x.is301 || chain.has(x.id);
  const own = websites.find(x => x && x.url && x.account && x.password && wst301HostOnly(x.url) === dest && live(x));
  const holder = own || websites.find(x => x && x.url && x.account && wst301HostOnly(x.url) === src && live(x)) || w;
  const auth = { url: joinAdminUrl('https://' + dest, holder.admin || w.admin || 'wp-admin', true), user: holder.account || w.account || '', pass: holder.password || w.password || '', from: own ? dest : wst301HostOnly(holder.url || w.url) };
  return { siteId, site, w, cmd, src, dest, auth, brand: String(w.brand || '').trim(), merge: cmd.type === 'merge' };
}

function wst301AgentOk() {
  const v = nthAgentVer();
  if (!v) { toast('Cần cài tiện ích nthieu Agent trên trình duyệt này để Check 301', '#e74c3c', 3500); return false; }
  if (!nthVerGte(v, '0.6.0')) { toast(`nthieu Agent ${v} đã cũ — cập nhật lên 0.6.0+, Reload tiện ích rồi F5 Dashboard`, '#e74c3c', 4500); return false; }
  return true;
}

function wst301ChkEl() {
  let ov = document.getElementById('wst301ChkOv');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'wst301ChkOv';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:3200;display:none;align-items:center;justify-content:center;padding:20px';
    ov.innerHTML = '<div id="wst301ChkBox" style="background:var(--t-subtle);color:var(--t-fg);border:1px solid var(--t-border);border-radius:10px;width:760px;max-width:96vw;max-height:90vh;display:flex;flex-direction:column;box-shadow:0 12px 40px rgba(0,0,0,.5)"></div>';
    document.body.appendChild(ov);
  }
  return ov;
}

function wst301CloseCheck() { const ov = document.getElementById('wst301ChkOv'); if (ov) ov.style.display = 'none'; }

function wst301OpenCheck(cmdId) {
  const c = wst301Ctx(cmdId);
  if (!c) { toast('Chỉ check được lệnh 301 gần nhất', '#e74c3c'); return; }
  if (!wst301AgentOk()) return;
  const ov = wst301ChkEl();
  const box = document.getElementById('wst301ChkBox');
  const busy = Object.keys(_wst301Chk)[0];
  if (busy) { ov.style.display = 'flex'; if (busy !== String(cmdId)) toast('Đang chạy check khác — chờ xong rồi check tiếp', '#e67e22', 3000); return; }
  box.style.width = '760px';
  if (!c.src) { toast('Lệnh này chưa xác định được domain src', '#e74c3c'); return; }
  const E = wst301Esc;
  box.innerHTML = `
    <div style="padding:14px 18px;border-bottom:1px solid var(--t-border);display:flex;align-items:center;gap:10px">
      <div style="font-weight:700;font-size:15px">🔍 Check lệnh 301</div>
      <div style="font-size:12px;color:var(--t-fg-muted);word-break:break-all">${E(c.src)} → ${E(c.dest)}</div>
      <button onclick="wst301CloseCheck()" style="margin-left:auto;background:none;border:none;color:var(--t-fg-muted);font-size:20px;cursor:pointer">&times;</button>
    </div>
    <div style="padding:14px 18px;overflow:auto;flex:1" id="w3cBody">
      <div id="w3cOpts" style="display:flex;flex-direction:column;gap:10px;font-size:13px">
        <div style="color:var(--t-fg-muted)">Bước 1 luôn chạy: truy cập <b>https://${E(c.src)}/</b> xem đã chuyển đúng về <b>${E(c.dest)}</b> chưa, có time out / 404 không. Bước 1 không đạt thì dừng.</div>
        <label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer${c.merge ? ';opacity:.5' : ''}"><input type="checkbox" id="w3cHome" ${c.merge ? 'disabled' : ''} style="margin-top:2px"> <span><b>Bước 2 · Sửa tiêu đề + H1 + Rank Math trang chủ</b><br><span style="font-size:11px;color:var(--t-fg-muted)">${c.merge ? 'Lệnh gộp site: không đổi tên trang chủ site đích' : `Đăng nhập ${E(c.dest)} bằng tài khoản ${E(c.auth.from)}; đổi <b>${E(wst301Label(c.src))}</b> → <b>${E(wst301Label(c.dest))}</b> (dạng không đuôi). Không thấy ${E(wst301Label(c.src))} thì đề xuất chèn sau brand "${E(c.brand)}" và chờ bạn duyệt.`}</span></span></label>
        <label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer"><input type="checkbox" id="w3cGsc" style="margin-top:2px"> <span><b>Bước 3 · Thêm GSC cho ${E(c.dest)}</b><br><span style="font-size:11px;color:var(--t-fg-muted)">Lấy mã, gắn vào Rank Math (không có thì Flatsome Header Scripts), xác minh + nạp 4 sitemap</span></span></label>
        ${wst301GscLine()}
        ${c.auth.user && c.auth.pass ? '' : '<div style="color:#f85149;font-size:12px">⚠️ Chưa có tài khoản / mật khẩu quản trị — bước 2, 3 sẽ lỗi</div>'}
      </div>
      <div id="w3cSteps" style="display:none;flex-direction:column;gap:10px;font-size:13px"></div>
      <div id="w3cAppr"></div>
    </div>
    <div style="padding:12px 18px;border-top:1px solid var(--t-border);display:flex;justify-content:flex-end;gap:8px" id="w3cFoot">
      <button class="btn btn-outline" onclick="wst301CloseCheck()">Đóng</button>
      <button class="btn btn-primary" id="w3cGo" style="background:#8957e5 !important;border-color:#a371f7 !important" onclick="wst301StartCheck('${E(String(cmdId))}', ${c.siteId})">🔍 Bắt đầu check</button>
    </div>`;
  ov.style.display = 'flex';
}

function wst301StepRow(n, title) {
  return `<div style="display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border:1px solid var(--t-border);border-radius:8px;background:var(--t-canvas)"><span id="w3cI${n}" style="width:20px;text-align:center">🕒</span><div style="flex:1;min-width:0"><div style="font-weight:600">${title}</div><div id="w3cM${n}" style="font-size:12px;color:var(--t-fg-muted);word-break:break-word;margin-top:2px">Chờ…</div><div id="w3cX${n}"></div></div></div>`;
}

async function wst301StartCheck(cmdId, siteId) {
  const c = wst301Ctx(cmdId, siteId);
  if (!c || Object.keys(_wst301Chk).length) return;
  const box = document.getElementById('wst301ChkBox');
  const opts = { home: !!document.getElementById('w3cHome')?.checked && !c.merge, gsc: !!document.getElementById('w3cGsc')?.checked };
  if (opts.gsc && !sessionStorage.getItem('gsc_access_token')) {
    const t = await wstGetGscTokenForVerification();
    if (!t) { toast('❌ Chưa đăng nhập Google GSC — bỏ chọn Bước 3 hoặc đăng nhập lại', '#e74c3c', 3500); return; }
  }
  const run = _wst301Chk[cmdId] = { box };
  document.getElementById('w3cOpts').style.display = 'none';
  const steps = document.getElementById('w3cSteps');
  steps.style.display = 'flex';
  steps.innerHTML = wst301StepRow(1, `Bước 1 · ${wst301Esc(c.src)} có 301 đúng về ${wst301Esc(c.dest)}?`) + wst301StepRow(2, 'Bước 2 · Sửa tiêu đề + H1 + Rank Math trang chủ') + wst301StepRow(3, `Bước 3 · Thêm GSC cho ${wst301Esc(c.dest)}`);
  document.getElementById('w3cGo').style.display = 'none';
  const q = id => box.querySelector('#' + id);
  const st = (n, ic, msg, color) => { const i = q('w3cI' + n), m = q('w3cM' + n); if (i && ic) i.textContent = ic; if (m && msg != null) { m.innerHTML = msg; m.style.color = color || 'var(--t-fg-muted)'; } };
  const sum = [];
  let ok1 = false;
  try {
    st(1, '⏳', 'nthieu Agent đang truy cập…');
    const r = await nthAgentCall('nth-wpjob', { kind: 'chk301', job: { src: c.src, dest: c.dest } }, t => st(1, null, '⏳ ' + escHtml(t)), 90000);
    const k = r.res && r.res.check;
    if (!r.ok || !k) { st(1, '❌', escHtml((r.res && r.res.error) || r.error || 'Tiện ích không phản hồi'), '#f85149'); sum.push('Bước 1 lỗi tiện ích'); }
    else if (!k.ok) { st(1, '❌', escHtml(k.msg), '#f85149'); sum.push('✗ ' + k.msg); }
    else { ok1 = true; st(1, '✅', escHtml(k.msg) + (k.warn ? '<br><span style="color:#e3b341">⚠️ ' + escHtml(k.warn) + '</span>' : ''), '#3fb950'); sum.push('✓ ' + k.msg + (k.warn ? ' · ⚠️ ' + k.warn : '')); }
    if (!ok1) {
      st(2, '⏭', 'Bỏ qua — bước 1 chưa đạt');
      st(3, '⏭', 'Bỏ qua — bước 1 chưa đạt');
    } else {
      if (!opts.home) st(2, '⏭', c.merge ? 'Bỏ qua — lệnh gộp site' : 'Không chọn');
      else {
        try { sum.push(await wst301DoHome(c, box, (ic, m, col) => st(2, ic, m, col))); }
        catch (e) { st(2, '❌', escHtml(e.message), '#f85149'); sum.push('Bước 2 ✗ ' + e.message); }
      }
      if (!opts.gsc) st(3, '⏭', 'Không chọn');
      else {
        for (;;) {
          try {
            st(3, '⏳', 'Đang chạy…');
            await wst301Gsc(c, t => st(3, '⏳', escHtml(t)), q('w3cX3'));
            st(3, '✅', `Đã xác minh ${wst301Esc(c.dest)} trên GSC · nạp sitemap ở dưới`, '#3fb950');
            sum.push('GSC ✓');
          } catch (e) {
            if (e.auth) {
              st(3, '🔑', escHtml(e.message), '#e3b341');
              if (await wst301WaitAuth(q('w3cX3'), e.message + ' — đăng nhập lại để chạy tiếp bước 3')) continue;
              st(3, '⏭', 'Bỏ qua — mất phiên GSC (' + escHtml(e.message) + ')');
              sum.push('GSC bỏ qua (mất phiên)');
            } else { st(3, '❌', escHtml(e.message), '#f85149'); sum.push('GSC ✗ ' + e.message); }
          }
          break;
        }
      }
    }
  } finally {
    wst301SaveChk(c, { at: Date.now(), ok: ok1, msg: sum.join(' · ').slice(0, 600) });
    delete _wst301Chk[cmdId];
    if (_wst301ActiveSiteId === c.siteId) wstRenderRedirect301Table();
    const foot = q('w3cFoot');
    if (foot) foot.innerHTML = '<span style="margin-right:auto;font-size:12px;color:' + (ok1 ? '#3fb950' : '#f85149') + '">' + (ok1 ? '✓ 301 đúng đích — xem kết quả rồi tự bấm ✔ Hoàn thành' : '✗ 301 chưa đạt') + '</span><button class="btn btn-outline" onclick="wst301CloseCheck()">Đóng</button>';
  }
}

function wst301H1(content) {
  const m = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(content || '');
  if (!m) return null;
  const start = m.index + m[0].indexOf('>') + 1;
  return { inner: m[1], start, end: start + m[1].length };
}

async function wst301HomeRead(c, st) {
  const oldL = wst301Label(c.src), newL = wst301Label(c.dest);
  st('⏳', 'nthieu Agent đăng nhập ' + escHtml(c.dest) + '…');
  const r = await nthAgentCall('nth-wpjob', { kind: 'homeRead', job: { url: c.auth.url, user: c.auth.user, pass: c.auth.pass } }, t => st('⏳', escHtml(t)), 300000);
  if (!r.ok) throw new Error((r.res && r.res.error) || r.error || 'Tiện ích không phản hồi');
  const h = r.res;
  const h1 = wst301H1(h.content);
  const F = [
    { k: 'title', label: 'Tiêu đề trang', cur: h.title },
    { k: 'h1', label: 'H1 trong nội dung', cur: h1 ? h1.inner : null, miss: 'Không có thẻ H1 trong nội dung' },
    { k: 'rmTitle', label: 'Rank Math · tiêu đề SEO', cur: h.rm ? h.rmTitle : null, miss: h.rm ? '' : 'Không đọc được Rank Math' },
    { k: 'rmDesc', label: 'Rank Math · mô tả', cur: h.rm ? h.rmDesc : null, miss: h.rm ? '' : 'Không đọc được Rank Math' },
  ];
  F.forEach(f => {
    if (f.cur == null) { f.how = 'skip'; return; }
    if (!String(f.cur).trim()) { f.how = 'skip'; f.miss = (f.k.startsWith('rm') ? 'Để trống (Rank Math dùng mẫu mặc định)' : 'Trống'); return; }
    const x = wst301Rename(f.cur, oldL, newL, c.brand);
    f.how = x.how; f.next = x.v;
  });
  return { h, h1, F, oldL, newL };
}

async function wst301HomeSave(c, H, st) {
  const { h, h1, F, newL } = H;
  const ch = F.filter(f => f.how !== 'skip' && f.next != null && f.next !== f.cur);
  if (!ch.length) { st('✅', `Trang chủ không cần sửa (đã có "${escHtml(newL)}" hoặc giữ nguyên)`, '#3fb950'); return 'Bước 2 không cần sửa'; }
  const data = {};
  const g = k => ch.find(f => f.k === k);
  if (g('title')) { data.title = g('title').next; data.expTitle = h.title; }
  if (g('h1')) { data.content = h.content.slice(0, h1.start) + g('h1').next + h.content.slice(h1.end); data.expContent = h.content; }
  if (g('rmTitle') || g('rmDesc')) { data.rm = {}; if (g('rmTitle')) data.rm.rank_math_title = g('rmTitle').next; if (g('rmDesc')) data.rm.rank_math_description = g('rmDesc').next; }
  st('⏳', 'Đang lưu ' + ch.map(f => f.label).join(', ') + '…');
  const s2 = await nthAgentCall('nth-wpjob', { kind: 'homeSave', job: { url: c.auth.url, user: c.auth.user, pass: c.auth.pass, id: h.id, data } }, t => st('⏳', escHtml(t)), 300000);
  if (!s2.ok) throw new Error((s2.res && s2.res.error) || s2.error || 'Tiện ích không phản hồi');
  const a = s2.res.after || {};
  const ah1 = wst301H1(a.content);
  const got = { title: a.title, h1: ah1 && ah1.inner, rmTitle: a.rmTitle, rmDesc: a.rmDesc };
  const bad = ch.filter(f => got[f.k] !== f.next);
  const lines = ch.map(f => `<div style="margin-top:3px"><b>${escHtml(f.label)}:</b> <span style="color:var(--t-fg-muted);text-decoration:line-through">${escHtml(f.cur)}</span> → <span style="color:var(--t-fg)">${escHtml(f.next)}</span>${bad.includes(f) ? ' <span style="color:#f85149">(đọc lại không khớp: ' + escHtml(got[f.k] == null ? '—' : got[f.k]) + ')</span>' : ''}</div>`).join('');
  st(bad.length ? '⚠️' : '✅', (bad.length ? 'Đã lưu nhưng đọc lại có ô không khớp' : 'Đã lưu ' + ch.length + ' ô') + lines, bad.length ? '#e3b341' : '#3fb950');
  return 'Bước 2 ' + (bad.length ? '⚠️ đọc lại không khớp' : '✓ sửa ' + ch.map(f => f.label).join(', '));
}

async function wst301DoHome(c, box, st) {
  const H = await wst301HomeRead(c, st);
  if (H.F.some(f => f.how === 'insert' || f.how === 'none')) {
    st('✋', `Không thấy "${escHtml(H.oldL)}" ở một số ô — duyệt Trước → Sau rồi bấm Lưu`, '#e3b341');
    const yes = await wst301ApproveMany(box.querySelector('#w3cAppr'), [{ F: H.F, oldL: H.oldL, newL: H.newL }], false);
    if (!yes) { st('⏭', 'Đã bỏ qua bước 2 (không lưu gì)'); return 'Bước 2 bỏ qua'; }
  }
  return wst301HomeSave(c, H, st);
}

function wst301ApproveMany(el, groups, many) {
  const E = escHtml;
  const tagOf = (f, g) => ({ replace: ['Thay ' + g.oldL + ' → ' + g.newL, '#3fb950'], insert: ['Đề xuất chèn sau brand', '#e3b341'], none: ['Không thấy domain src / brand — sửa tay', '#f85149'], same: ['Đã có ' + g.newL, 'var(--t-fg-muted)'], url: ['Đã có URL — giữ nguyên', 'var(--t-fg-muted)'] })[f.how];
  const row = (f, gi, i, g) => `<div style="display:grid;grid-template-columns:150px 1fr;gap:6px 10px;padding:6px 0;border-top:1px solid var(--t-border)">
      <div style="font-size:12px;font-weight:600">${E(f.label)}${f.how !== 'skip' ? `<div style="font-size:10px;font-weight:400;color:${tagOf(f, g)[1]}">${E(tagOf(f, g)[0])}</div>` : ''}</div>
      ${f.how === 'skip' ? `<div style="font-size:12px;color:var(--t-fg-muted)">${E(f.miss || 'Bỏ qua')}</div>` : `<div style="display:flex;flex-direction:column;gap:4px">
        <div style="font-size:12px;color:var(--t-fg-muted);word-break:break-word">${E(f.cur)} <span style="font-size:10px;white-space:nowrap">(${wst301Cnt(f.cur, f.k)})</span></div>
        <textarea data-g="${gi}" data-i="${i}" data-k="${f.k}" rows="2" oninput="this.nextElementSibling.innerHTML=wst301Cnt(this.value,this.dataset.k)" style="width:100%;box-sizing:border-box;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:6px;font-size:12px;resize:vertical">${E(f.next)}</textarea><div style="font-size:10px;text-align:right">${wst301Cnt(f.next, f.k)}</div></div>`}
    </div>`;
  el.innerHTML = `<div style="margin-top:12px;border:1px solid #e3b341;border-radius:8px;padding:10px">
    <div style="font-weight:700;margin-bottom:8px">Duyệt Trước → Sau${many ? ' cho ' + groups.length + ' web' : ''} (sửa ô Sau nếu cần)</div>
    ${groups.map((g, gi) => (g.title ? `<div style="margin-top:${gi ? 14 : 4}px;padding:4px 8px;border-radius:6px;background:rgba(56,139,253,.12);font-weight:700;font-size:12px;color:var(--t-accent)">${E(g.title)}</div>` : '') + g.F.map((f, i) => row(f, gi, i, g)).join('')).join('')}
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
      <button class="btn btn-outline" data-a="skip">${many ? 'Không sửa web nào' : 'Bỏ qua bước 2'}</button>
      <button class="btn btn-primary" data-a="save" style="background:#238636 !important;border-color:#2ea44f !important">💾 ${many ? 'Lưu tất cả' : 'Lưu'}</button>
    </div></div>`;
  return new Promise(resolve => {
    el.querySelectorAll('button[data-a]').forEach(b => b.onclick = () => {
      if (b.dataset.a === 'save') el.querySelectorAll('textarea[data-i]').forEach(t => { groups[+t.dataset.g].F[+t.dataset.i].next = t.value; });
      el.innerHTML = '';
      resolve(b.dataset.a === 'save');
    });
  });
}

function wst301BulkOpen() {
  if (!wst301AgentOk()) return;
  const ov = wst301ChkEl();
  if (Object.keys(_wst301Chk).length) { ov.style.display = 'flex'; toast('Đang chạy check khác — chờ xong rồi chạy tiếp', '#e67e22', 3000); return; }
  const L = [], skip = [];
  wstB301Ids().forEach(id => {
    const site = getWstSite(id), w = websites.find(x => x.id === id);
    const lid = site && w ? wst301LatestId(site, w) : null;
    const c = lid != null ? wst301Ctx(lid, id) : null;
    if (c && c.src) L.push(c); else skip.push((w && (w.url || w.brand)) || String(id));
  });
  if (!L.length) { toast('Các web đã chọn chưa có lệnh 301 nào', '#e67e22', 3000); return; }
  _wst301BulkL = L;
  const E = wst301Esc;
  const box = document.getElementById('wst301ChkBox');
  box.style.width = '1040px';
  box.innerHTML = `
    <div style="padding:14px 18px;border-bottom:1px solid var(--t-border);display:flex;align-items:center;gap:10px">
      <div style="font-weight:700;font-size:15px">🔍 Check lệnh 301 hàng loạt · ${L.length} web</div>
      <button onclick="wst301CloseCheck()" style="margin-left:auto;background:none;border:none;color:var(--t-fg-muted);font-size:20px;cursor:pointer">&times;</button>
    </div>
    <div style="padding:14px 18px;overflow:auto;flex:1" id="w3cBody">
      <div id="w3cOpts" style="display:flex;flex-direction:column;gap:10px;font-size:13px;margin-bottom:12px">
        <div style="color:var(--t-fg-muted)">Mỗi web check lệnh đang 301 (không có thì lệnh hoàn thành gần nhất). Bước 1 luôn chạy; web nào không đạt thì bỏ qua bước 2, 3 của web đó.</div>
        <label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer"><input type="checkbox" id="w3cHome" style="margin-top:2px"> <span><b>Bước 2 · Sửa tiêu đề + H1 + Rank Math trang chủ cho tất cả</b><br><span style="font-size:11px;color:var(--t-fg-muted)">Đọc trang chủ đích của mọi web đạt bước 1 rồi hiện 1 bảng Trước → Sau chung để duyệt → Lưu tất cả / Không sửa web nào. Lệnh gộp site không sửa.</span></span></label>
        <label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer"><input type="checkbox" id="w3cGsc" style="margin-top:2px"> <span><b>Bước 3 · Thêm GSC cho domain đích của tất cả</b><br><span style="font-size:11px;color:var(--t-fg-muted)">Gắn mã, xác minh, nạp 4 sitemap — lần lượt từng web. Mất phiên giữa chừng thì dừng chờ đăng nhập lại rồi chạy tiếp</span></span></label>
        ${wst301GscLine()}
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr style="border-bottom:1px solid var(--t-border);color:var(--t-fg-muted);text-align:left"><th style="padding:6px">#</th><th style="padding:6px">Lệnh (src → đích)</th><th style="padding:6px;width:24%">B1 · 301</th><th style="padding:6px;width:26%">B2 · Trang chủ</th><th style="padding:6px;width:22%">B3 · GSC</th></tr></thead>
        <tbody>${L.map((c, i) => `<tr style="border-bottom:1px solid var(--t-border);vertical-align:top"><td style="padding:6px">${i + 1}</td><td style="padding:6px;word-break:break-all"><b>${E(c.src)}</b> → <b>${E(c.dest)}</b><div style="font-size:10px;color:var(--t-fg-muted)">${E(c.w.brand || '')} · ${E(c.cmd.status || '')}${c.merge ? ' · gộp site' : ''}</div></td>${[1, 2, 3].map(n => `<td style="padding:6px;word-break:break-word" id="w3b${i}_${n}"><span style="color:var(--t-fg-muted)">🕒</span></td>`).join('')}</tr>`).join('')}</tbody>
      </table>
      ${skip.length ? `<div style="margin-top:8px;font-size:11px;color:var(--t-fg-muted)">Bỏ qua ${skip.length} web chưa có lệnh 301: ${E(skip.join(', '))}</div>` : ''}
      <div id="w3cAppr"></div>
    </div>
    <div style="padding:12px 18px;border-top:1px solid var(--t-border);display:flex;justify-content:flex-end;gap:8px" id="w3cFoot">
      <button class="btn btn-outline" onclick="wst301CloseCheck()">Đóng</button>
      <button class="btn btn-primary" id="w3cGo" style="background:#8957e5 !important;border-color:#a371f7 !important" onclick="wst301BulkStart()">🔍 Bắt đầu check ${L.length} web</button>
    </div>`;
  ov.style.display = 'flex';
}

let _wst301BulkL = null;

async function wst301BulkStart() {
  const L = _wst301BulkL;
  if (!L || Object.keys(_wst301Chk).length) return;
  const box = document.getElementById('wst301ChkBox');
  const q = id => box.querySelector('#' + id);
  const opts = { home: !!q('w3cHome')?.checked, gsc: !!q('w3cGsc')?.checked };
  if (opts.gsc && !sessionStorage.getItem('gsc_access_token')) {
    const t = await wstGetGscTokenForVerification();
    if (!t) { toast('❌ Chưa đăng nhập Google GSC — bỏ chọn Bước 3 hoặc đăng nhập lại', '#e74c3c', 3500); return; }
  }
  _wst301Chk.bulk = { box };
  q('w3cOpts').style.display = 'none';
  q('w3cGo').style.display = 'none';
  const cell = (i, n, ic, msg, color) => { const el = q(`w3b${i}_${n}`); if (el) el.innerHTML = `<span>${ic}</span> <span style="color:${color || 'var(--t-fg-muted)'}">${msg}</span>` + (n === 3 ? `<div id="w3bS${i}" style="margin-top:4px"></div>` : ''); };
  const R = L.map(c => ({ c, ok1: false, bad: false, sum: [] }));
  try {
    for (let i = 0; i < R.length; i++) {
      const x = R[i];
      cell(i, 1, '⏳', 'Đang truy cập…');
      try {
        const r = await nthAgentCall('nth-wpjob', { kind: 'chk301', job: { src: x.c.src, dest: x.c.dest } }, t => cell(i, 1, '⏳', escHtml(t)), 90000);
        const k = r.res && r.res.check;
        if (!r.ok || !k) { cell(i, 1, '❌', escHtml((r.res && r.res.error) || r.error || 'Tiện ích không phản hồi'), '#f85149'); x.sum.push('Bước 1 lỗi tiện ích'); }
        else if (!k.ok) { cell(i, 1, '❌', escHtml(k.msg), '#f85149'); x.sum.push('✗ ' + k.msg); }
        else { x.ok1 = true; cell(i, 1, '✅', escHtml(k.msg) + (k.warn ? '<br><span style="color:#e3b341">⚠️ ' + escHtml(k.warn) + '</span>' : ''), '#3fb950'); x.sum.push('✓ ' + k.msg + (k.warn ? ' · ⚠️ ' + k.warn : '')); }
      } catch (e) { cell(i, 1, '❌', escHtml(e.message), '#f85149'); x.sum.push('Bước 1 lỗi ' + e.message); }
      if (!x.ok1) { cell(i, 2, '⏭', 'Bỏ qua — bước 1 chưa đạt'); cell(i, 3, '⏭', 'Bỏ qua — bước 1 chưa đạt'); }
    }
    const pass = R.map((x, i) => i).filter(i => R[i].ok1);
    if (!opts.home) pass.forEach(i => cell(i, 2, '⏭', 'Không chọn'));
    else {
      const G = [];
      for (const i of pass) {
        const x = R[i];
        if (x.c.merge) { cell(i, 2, '⏭', 'Lệnh gộp site — không sửa'); continue; }
        try { x.H = await wst301HomeRead(x.c, (ic, m, col) => cell(i, 2, ic, m, col)); G.push(i); cell(i, 2, '✋', 'Chờ duyệt bảng Trước → Sau', '#e3b341'); }
        catch (e) { x.bad = true; cell(i, 2, '❌', escHtml(e.message), '#f85149'); x.sum.push('Bước 2 ✗ ' + e.message); }
      }
      if (G.length) {
        const yes = await wst301ApproveMany(q('w3cAppr'), G.map(i => ({ title: R[i].c.src + ' → ' + R[i].c.dest, F: R[i].H.F, oldL: R[i].H.oldL, newL: R[i].H.newL })), true);
        for (const i of G) {
          const x = R[i];
          if (!yes) { cell(i, 2, '⏭', 'Không sửa (đã chọn Không sửa web nào)'); x.sum.push('Bước 2 không sửa'); continue; }
          try { x.sum.push(await wst301HomeSave(x.c, x.H, (ic, m, col) => cell(i, 2, ic, m, col))); }
          catch (e) { x.bad = true; cell(i, 2, '❌', escHtml(e.message), '#f85149'); x.sum.push('Bước 2 ✗ ' + e.message); }
        }
      }
    }
    if (!opts.gsc) pass.forEach(i => cell(i, 3, '⏭', 'Không chọn'));
    else {
      let noAuth = false;
      for (const i of pass) {
        const x = R[i];
        if (noAuth) { x.bad = true; cell(i, 3, '⏭', 'Bỏ qua — mất phiên GSC'); x.sum.push('GSC bỏ qua (mất phiên)'); continue; }
        for (;;) {
          cell(i, 3, '⏳', 'Đang chạy…');
          try {
            await wst301Gsc(x.c, t => cell(i, 3, '⏳', escHtml(t)), null);
            cell(i, 3, '✅', 'Đã xác minh · nạp sitemap…', '#3fb950');
            await wstLoadAndSubmitSitemaps('https://' + x.c.dest + '/', sessionStorage.getItem('gsc_access_token'), q(`w3bS${i}`));
            x.sum.push('GSC ✓');
          } catch (e) {
            if (e.auth) {
              cell(i, 3, '🔑', escHtml(e.message) + ' — chờ đăng nhập lại', '#e3b341');
              const el = q('w3cAppr');
              el.scrollIntoView({ block: 'center' });
              if (await wst301WaitAuth(el, e.message + ' ở web ' + (i + 1) + ' (' + x.c.dest + ') — đăng nhập lại để chạy tiếp từ web này', 'Bỏ qua bước 3 các web còn lại')) continue;
              noAuth = true;
              x.bad = true;
              cell(i, 3, '⏭', 'Bỏ qua — mất phiên GSC');
              x.sum.push('GSC bỏ qua (mất phiên)');
            } else { x.bad = true; cell(i, 3, '❌', escHtml(e.message), '#f85149'); x.sum.push('GSC ✗ ' + e.message); }
          }
          break;
        }
      }
    }
  } finally {
    R.forEach(x => wst301SaveChk(x.c, { at: Date.now(), ok: x.ok1, msg: x.sum.join(' · ').slice(0, 600) }));
    delete _wst301Chk.bulk;
    if (_wst301ActiveSiteId != null && document.getElementById('wst301TableBody')) wstRenderRedirect301Table();
    const n = R.filter(x => x.ok1).length;
    const foot = q('w3cFoot');
    const run = x => ((x.c.site.redirectCommands || []).find(c => String(c.id) === String(x.c.cmd.id) && c.status === 'Đang 301'));
    _wst301BulkDone = R.filter(x => x.ok1 && !x.bad && run(x)).map(x => ({ siteId: x.c.siteId, id: x.c.cmd.id, dest: x.c.dest }));
    const nr = R.filter(run).length, k = _wst301BulkDone.length;
    const note = nr ? (k < nr ? ` · ${nr - k} web lỗi giữ Đang 301` : '') : ' · không có lệnh nào đang 301';
    if (foot) foot.innerHTML = `<span id="w3cDoneMsg" style="margin-right:auto;font-size:12px;color:${n === R.length ? '#3fb950' : '#e3b341'}">Xong: ${n}/${R.length} web 301 đúng đích${note}</span><button class="btn btn-outline" onclick="wst301CloseCheck()">Đóng</button>${k ? `<button class="btn btn-primary" id="w3cDone" style="background:#238636 !important;border-color:#2ea44f !important" onclick="wst301BulkDoneGo()">✔ Hoàn thành ${k} web không lỗi</button>` : ''}`;
  }
}

let _wst301BulkDone = [];

function wst301BulkDoneGo() {
  const L = _wst301BulkDone || [];
  if (!L.length) return;
  const btn = document.getElementById('w3cDone');
  if (btn) btn.disabled = true;
  let keep = _wst301ActiveSiteId;
  const ok = [], fail = [];
  for (const d of L) {
    try {
      _wst301ActiveSiteId = d.siteId;
      wstCompleteRedirect301(d.id);
      if (keep === d.siteId) keep = _wst301ActiveSiteId;
      const c = ((getWstSite(d.siteId) || {}).redirectCommands || []).find(x => String(x.id) === String(d.id));
      (c && c.status === 'Hoàn thành' ? ok : fail).push(d.dest);
    } catch (e) { fail.push(d.dest); }
  }
  _wst301ActiveSiteId = keep;
  _wst301BulkDone = [];
  if (_wst301ActiveSiteId != null && document.getElementById('wst301TableBody')) wstRenderRedirect301Table();
  renderWsTrack();
  if (btn) btn.remove();
  const m = document.getElementById('w3cDoneMsg');
  if (m) m.innerHTML += ` · <b style="color:#3fb950">✔ Đã Hoàn thành ${ok.length} web</b>` + (fail.length ? ` · <span style="color:#e3b341">chưa hoàn thành ${fail.length}: ${wst301Esc(fail.join(', '))}</span>` : '');
  toast('✔ Đã Hoàn thành ' + ok.length + '/' + L.length + ' lệnh 301' + (fail.length ? ' — ' + fail.length + ' lệnh chưa (bị huỷ/lỗi)' : ''), fail.length ? '#e67e22' : '#27ae60', 5000);
}

function wst301AuthErr(m) { const e = new Error(m || 'Phiên Google GSC đã hết hạn'); e.auth = true; return e; }

function wst301GscLine() {
  const em = sessionStorage.getItem('gsc_access_token') ? (sessionStorage.getItem('gsc_user_email') || 'đã đăng nhập') : 'chưa đăng nhập';
  return `<div style="display:flex;align-items:center;gap:8px;margin:-4px 0 0 24px;font-size:11px;color:var(--t-fg-muted)">GSC: <span class="w3cGscEm">${wst301Esc(em)}</span><button class="btn btn-sm btn-outline w3cRelog" style="font-size:11px;padding:2px 8px" onclick="wst301Relogin()">🔑 Đăng nhập lại GSC</button></div>`;
}

async function wst301Relogin() {
  sessionStorage.removeItem('gsc_access_token');
  const t = await wstGetGscTokenForVerification();
  const em = t ? (sessionStorage.getItem('gsc_user_email') || 'đã đăng nhập') : 'chưa đăng nhập';
  document.querySelectorAll('#wst301ChkBox .w3cGscEm').forEach(x => { x.textContent = em; });
  return t;
}

function wst301WaitAuth(el, msg, skipLabel) {
  el.innerHTML = `<div style="margin-top:8px;padding:10px;border:1px solid #e3b341;border-radius:8px">
    <div style="font-size:12px;color:#e3b341;margin-bottom:8px">🔑 ${wst301Esc(msg)}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn btn-sm btn-primary" data-a="login" style="font-size:12px;background:#238636 !important;border-color:#2ea44f !important">🔑 Đăng nhập lại GSC rồi chạy tiếp</button>
      <button class="btn btn-sm btn-outline" data-a="skip" style="font-size:12px">${wst301Esc(skipLabel || 'Bỏ qua bước 3')}</button>
    </div><div data-n style="font-size:11px;color:#f85149;margin-top:6px"></div></div>`;
  return new Promise(resolve => {
    el.querySelector('[data-a=skip]').onclick = () => { el.innerHTML = ''; resolve(false); };
    el.querySelector('[data-a=login]').onclick = async () => {
      const t = await wst301Relogin();
      if (t) { el.innerHTML = ''; resolve(true); }
      else el.querySelector('[data-n]').textContent = 'Chưa đăng nhập được — thử lại';
    };
  });
}

async function wst301Gsc(c, st, cell) {
  const token = sessionStorage.getItem('gsc_access_token');
  if (!token) throw wst301AuthErr('Chưa đăng nhập Google GSC');
  const siteUrl = 'https://' + c.dest + '/';
  const G = (u, o) => fetch('https://www.googleapis.com' + u, Object.assign({}, o || {}, { headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } }));
  const ls = await G('/siteVerification/v1/webResource');
  if (ls.status === 401 || ls.status === 403) { sessionStorage.removeItem('gsc_access_token'); throw wst301AuthErr('Phiên Google GSC hết hạn / chưa cấp quyền xác minh'); }
  const key = siteUrl.replace(/\/$/, '').toLowerCase();
  let verified = ls.ok && ((await ls.json()).items || []).some(i => String(i.site && i.site.identifier || '').replace(/\/$/, '').toLowerCase() === key);
  let where = '';
  if (verified) st('Site đã xác minh sẵn trên email này');
  else {
    st('Đang lấy mã xác minh…');
    const tr = await G('/siteVerification/v1/token', { method: 'POST', body: JSON.stringify({ site: { type: 'SITE', identifier: siteUrl }, verificationMethod: 'META' }) });
    if (tr.status === 401) { sessionStorage.removeItem('gsc_access_token'); throw wst301AuthErr(); }
    if (!tr.ok) throw new Error('Không lấy được mã xác minh từ Google (mã ' + tr.status + ')');
    const meta = (await tr.json()).token;
    const r = await nthAgentCall('nth-gscwp', { job: { url: c.auth.url, user: c.auth.user, pass: c.auth.pass, meta } }, t => st(t), 360000);
    if (!r.ok) throw new Error((r.res && r.res.error) || r.error || 'Tiện ích không phản hồi');
    where = r.res.via === 'rankmath' ? 'Rank Math' : 'Flatsome → Header Scripts';
    for (let i = 0; i < 2 && !verified; i++) {
      if (i) { st('Đã gắn mã vào ' + where + ' · Google chưa thấy mã, thử lại sau 20 giây…'); await new Promise(x => setTimeout(x, 20000)); }
      else st('Đã gắn mã vào ' + where + ' · đang xác minh…');
      const v = await G('/siteVerification/v1/webResource?verificationMethod=META', { method: 'POST', body: JSON.stringify({ site: { type: 'SITE', identifier: siteUrl } }) });
      if (v.status === 401) { sessionStorage.removeItem('gsc_access_token'); throw wst301AuthErr('Phiên Google GSC hết hạn lúc xác minh (mã đã gắn vào ' + where + ')'); }
      verified = v.ok;
    }
    if (!verified) throw new Error('Đã gắn mã vào ' + where + ' nhưng Google chưa thấy mã (trang có thể đang bị cache) — xoá cache rồi chạy lại');
  }
  wstMarkGscVerified(c.dest);
  try { await G('/webmasters/v3/sites/' + encodeURIComponent(siteUrl), { method: 'PUT' }); } catch (e) {}
  st('Đã xác minh · chờ đồng bộ rồi nạp 4 sitemap…');
  await new Promise(x => setTimeout(x, 3000));
  if (cell) await wstLoadAndSubmitSitemaps(siteUrl, token, cell);
}

function wst301Prep(wsId, destUrl, extra) {
  const site = getWstSite(wsId);
  const rootW = websites.find(x => x.id === wsId);
  if (!site || !rootW) return { err: 'Không tìm thấy website' };
  if (rootW.mergeInto) return { err: '⚠️ Site này đã gộp vào ' + (rootW.mergeInto.brand || 'site khác') + ' — tách ra (Thông tin Website của site đích) rồi mới lên lệnh 301.', long: true };
  if ((site.redirectCommands || []).some(cmd => cmd.status === 'Đang 301')) return { err: '⚠️ Đang có lệnh 301 đang chạy! Vui lòng hoàn thành hoặc hủy trước.' };
  const rm = (extra && extra.rm) || [];
  const srcPick = (extra && extra.srcPick) || '';
  const destKey = wst301Key(destUrl);
  const bad = rm.find(r => wst301Key(r.h) === destKey || (srcPick && wst301Key(r.h) === wst301Key(srcPick)));
  if (bad) return { err: '⚠️ Web ' + bad.h + ' vừa là đích/src vừa bị gỡ — bỏ tick hoặc đổi src.' };
  const rmRoot = rm.find(r => r.root || r.id === rootW.id || wst301Key(r.h) === wst301Key(rootW.url));
  if (rmRoot) {
    const gone = new Set(rm.map(r => wst301Key(r.h)));
    if (!wst301Kids(rootW).some(k => k.url && !gone.has(wst301Key(k.url)) && wst301Key(k.url) !== destKey)) return { err: '⚠️ Muốn tắt trỏ & xóa src web gốc thì chuỗi phải còn ít nhất 1 web 301 (không bị gỡ) để làm gốc mới.', long: true };
  }
  return { site, rootW, rm, srcPick, rmRoot, curOwner: wst301CurOwner(destUrl, wsId), warn: wst301DupLines(destUrl, rootW) };
}

function wst301Push(destUrl, extra, p) {
  const { site, rootW, rm, srcPick, rmRoot, curOwner, warn } = p;
  site.redirectCommands = site.redirectCommands || [];
  wst301Snap(site, rootW, 'Lên lệnh 301 tới ' + wst301Host(destUrl) + (rm.length ? ' + gỡ ' + rm.length + ' web' : ''));
  const now = new Date();
  const newCmd = {
    id: Date.now() + Math.random().toString(36).substr(2, 9),
    createdAt: now.toLocaleString('vi-VN'),
    dateText: now.getDate() + '/' + (now.getMonth() + 1),
    source: wst301NextSource(site, rootW),
    destUrl: destUrl,
    status: 'Đang 301'
  };
  if (srcPick) newCmd.srcPick = srcPick;
  if (extra && extra.bot !== undefined) newCmd.bot = extra.bot;
  if (extra && extra.vi !== undefined) newCmd.vi = extra.vi;
  if (extra && extra.prevDest) newCmd.prevDest = extra.prevDest;
  if (rm.length) newCmd.rm = rm.map(r => Object.assign({ h: r.h, id: r.id, reason: String(r.reason || '').trim() || WST_301_RM }, r === rmRoot ? { root: true } : {}));
  if (warn.length) newCmd.warn = warn;
  if (curOwner) newCmd.take = curOwner.id;
  site.redirectCommands.push(newCmd);
  return newCmd;
}

function wstCreateRedirect301(noTpl, extra) {
  if (!_wst301ActiveSiteId) return;
  const destInput = document.getElementById('wst301DestUrl');
  const destUrl = destInput ? normalizeUrl(destInput.value) : '';

  if (!destUrl) {
    alert("Vui lòng điền website đích!");
    return;
  }
  if (!getWstSite(_wst301ActiveSiteId)) return;
  const p = wst301Prep(_wst301ActiveSiteId, destUrl, extra);
  if (p.err) {
    toast(p.err, '#f2a154', p.long ? 6000 : undefined);
    return;
  }
  if (p.curOwner && !confirm(wst301TakeMsg(p.curOwner, p.rootW, destUrl))) return;
  if (p.warn.length && !p.curOwner && !confirm('⚠️ Website ' + wst301Host(destUrl) + ' đã/đang được dùng:\n\n• ' + p.warn.join('\n• ') + '\n\nVẫn dùng làm đích? (sẽ hiện ⚠️ trong chuỗi 301 của web này)')) return;

  wst301Push(destUrl, extra, p);
  saveWsTrack(_wst301ActiveSiteId);

  destInput.value = '';
  wstRenderRedirect301Table();
  renderWsTrack();
  toast("✓ Tạo lệnh 301 thành công!", "#27ae60");
  if (noTpl !== true) wst301OpenTemplate(destUrl);
}

function wstCompleteRedirect301(cmdId) {
  if (!_wst301ActiveSiteId) return;
  const site = getWstSite(_wst301ActiveSiteId);
  if (!site || !site.redirectCommands) return;

  const cmd = site.redirectCommands.find(c => c.id === cmdId);
  if (cmd && cmd.type === 'merge') return wst301MergeDone(site, cmd);
  const takeOwner = cmd ? wst301CurOwner(cmd.destUrl, _wst301ActiveSiteId) : null;
  if (takeOwner && cmd.take !== takeOwner.id && !confirm(wst301TakeMsg(takeOwner, websites.find(x => x.id === _wst301ActiveSiteId), cmd.destUrl))) return;
  if (cmd) {
    const parentWs = websites.find(x => x.id === _wst301ActiveSiteId);
    const snap = parentWs ? wst301Snap(site, parentWs, 'Hoàn thành lệnh 301 tới ' + wst301Host(cmd.destUrl) + (cmd.rm && cmd.rm.length ? ' + gỡ ' + cmd.rm.length + ' web' : ''), cmd.destUrl) : null;
    if (snap && takeOwner) snap.ws.push(wst301SnapRec(takeOwner));
    cmd.status = 'Hoàn thành';

    // --- TỰ ĐỘNG TẠO WEBSITE 301 MỚI TRONG LINK QUAN TRỌNG ---
    if (parentWs) {
      // Gọi đúng hàm normalizeUrl chuẩn của sếp để làm sạch thành domain trơn
      const destUrl = normalizeUrl(cmd.destUrl);
      
      const dup = websites.find(x => x.url && normalizeUrl(x.url) === destUrl);
      if (dup) {
        dup.is301 = true;
        dup.sourceUrl = parentWs.url;
        websites.splice(websites.indexOf(dup), 1); websites.push(dup);
        console.log('Automated 301 link linked to existing site:', destUrl);
      } else {
        const newSiteId = wsNextId++;
        const cleanParentDomain = normalizeUrl(parentWs.url);
        const newSiteObj = {
          id: newSiteId,
          brand: parentWs.brand, // Không còn thêm [301] đằng trước nữa
          url: destUrl,
          admin: parentWs.admin || '',
          account: parentWs.account || '',
          password: parentWs.password || '',
          appwppass: parentWs.appwppass || '',
          status: parentWs.status || 'Tốt',
          owner: 'Công ty',
          group: '',
          note: '301 từ ' + cleanParentDomain,
          is301: true,
          sourceUrl: parentWs.url
        };
        websites.push(newSiteObj);
        if (snap) snap.created = newSiteId;

        // Thêm log vào lịch sử thay đổi (changelog) của website gốc
        wstAddChangelog(parentWs.id, '301_received', `Tự động tạo web chuyển hướng 301 mới khi hoàn thành lệnh: ${destUrl}`);
        console.log('Automated 301 site created successfully:', destUrl);
      }
      const newRoot = (cmd.rm && cmd.rm.length) ? (wst301ApplyRemoval(site, parentWs, cmd) || parentWs) : parentWs;

      // Đồng bộ các thuộc tính từ web gốc xuống các con 301
      wstSync301Children(newRoot);
      if (takeOwner) wst301TakeDone(takeOwner, newRoot, cmd);
      if (newRoot !== parentWs) {
        _wst301ActiveSiteId = newRoot.id;
        toast('✓ Đã tắt trỏ & xóa src web gốc ' + wst301Host(parentWs.url) + ' — ' + wst301Host(newRoot.url) + ' thành web gốc mới', '#27ae60', 6000);
      }
    }

    saveWsTrack(_wst301ActiveSiteId);
    wstRenderRedirect301Table();
    renderWsTrack();
    
    // Render lại tab Link quan trọng nếu người dùng đang mở
    if (typeof renderWebsites === 'function') {
      renderWebsites();
    }
    
    toast("✓ Hoàn thành lệnh 301 & tự động liên kết site!", "#27ae60");
  }
}

function wst301Ic(cls, bg, color, bd, tip, fn, id, ic) {
  return '<button class="btn btn-sm ' + cls + '" style="background:' + bg + ' !important;color:' + color + ' !important;border:1px solid ' + bd + ' !important;margin:0 2px;width:28px;height:26px;padding:0 !important;font-size:13px;line-height:24px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;" title="' + wst301Esc(tip) + '" aria-label="' + wst301Esc(tip.split(' — ')[0]) + '" onclick="' + fn + '(\'' + id + '\')">' + ic + '</button>';
}

function wst301CutRec(root, rec, reason, cmdId) {
  const k = wst301Key(rec.url), up = rec.sourceUrl;
  websites.forEach(x => { if (x !== rec && x.is301 && x.sourceUrl && wst301Key(x.sourceUrl) === k) x.sourceUrl = up; });
  rec.cut301 = (rec.cut301 || []).concat({ from: root.url, brand: root.brand, at: Date.now(), reason, cmd: cmdId || '' });
  rec.sourceUrl = '';
}

function wst301UnCut(root, cmdId) {
  let n = 0;
  websites.forEach(x => {
    const e = x && !(x.is301 && x.sourceUrl) && x.cut301 && x.cut301[x.cut301.length - 1];
    if (!e || e.root || !cmdId || String(e.cmd) !== String(cmdId) || wst301Key(e.from) !== wst301Key(root.url)) return;
    x.cut301.pop();
    if (!x.cut301.length) delete x.cut301;
    x.is301 = true;
    x.sourceUrl = root.url;
    n++;
  });
  return n;
}

function wst301RemoveDerived(id) {
  const root = websites.find(x => x.id === _wst301ActiveSiteId), site = getWstSite(_wst301ActiveSiteId);
  if (!root || !site) return;
  const rec = wst301Kids(root).find(x => 'ws' + x.id === String(id));
  if (!rec) return;
  const h = wst301Host(rec.url);
  if (!confirm('Gỡ ' + h + ' khỏi chuỗi 301 của ' + wst301Host(root.url) + '?\nBản ghi web vẫn giữ, chỉ không còn trong chuỗi. Muốn quay lại: 🕘 Lịch sử → Khôi phục.')) return;
  wst301Snap(site, root, 'Gỡ khỏi chuỗi 301 ' + h);
  wst301CutRec(root, rec, 'Gỡ khỏi chuỗi 301', '');
  saveWsTrack(root.id);
  wstRenderRedirect301Table();
  renderWsTrack();
  if (typeof window.dhUsageReport === 'function') window.dhUsageReport(websites);
  toast('✓ Đã gỡ ' + h + ' khỏi chuỗi — URL 301 hiện tại: ' + wst301Host((wstCurrent301Site(root) || root).url), '#e74c3c', 6000);
}

function wst301Merged(A) {
  return websites.filter(x => x && x.mergeInto && A && x.mergeInto.id === A.id).sort((a, b) => (a.mergeInto.at || 0) - (b.mergeInto.at || 0));
}

function wst301MergeHosts(M, skip) {
  const cut = wst301CutSet(M);
  const gone = new Set((skip || []).map(wst301Key));
  const out = [];
  [M].concat(wst301Kids(M)).forEach(x => {
    const h = wst301Host(x && x.url);
    if (h && !cut.has(wst301Key(h)) && !gone.has(wst301Key(h)) && !out.some(o => wst301Key(o) === wst301Key(h))) out.push(h);
  });
  return out;
}

function wst301CurOwner(u, exceptId) {
  const k = wst301Key(u);
  if (!k) return null;
  return siteTracking.map(s => websites.find(w => w.id === s.wsId)).find(w => w && w.id !== exceptId && !w.is301 && !w.mergeInto && wst301Key((wstCurrent301Site(w) || w).url) === k) || null;
}

function wst301TakeMsg(A, B, u) {
  const h = wst301Host(u), bn = B ? B.brand : 'site này';
  return '⚠️ ' + h + ' đang là domain chạy của site ' + A.brand + '.\n\nLệnh 301 thường tới domain này = lấy src ' + bn + ' đè lên ' + A.brand + ':\n• Hoàn thành: ' + h + ' chuyển sang chuỗi ' + bn + ', ' + A.brand + ' đóng lại (ẩn khỏi Theo dõi web, xem trong Thông tin Website của ' + bn + ')\n• Lệnh 301 sau này của ' + bn + ' tự liệt kê các domain còn lại của ' + A.brand + '\n• Muốn giữ src ' + A.brand + ' thì bấm Hủy và dùng 🔀 Gộp vào site\n\nVẫn tiếp tục?';
}

function wst301SnapRec(x) {
  const e = { id: x.id };
  ['is301', 'sourceUrl', 'c301At', 'cut301', 'prevRoots', 'mergeInto'].forEach(k => { if (x[k] !== undefined) e[k] = JSON.parse(JSON.stringify(x[k])); });
  return e;
}

function wst301TakeDone(A, B, cmd) {
  const h = wst301Host(cmd.destUrl);
  A.mergeInto = { id: B.id, brand: B.brand, at: Date.now(), via: cmd.destUrl, dest: cmd.destUrl, cmd: cmd.id, rm: [], take: true };
  wstAddChangelog(A.id, '301_received', 'Đóng lại: ' + h + ' chuyển sang ' + B.brand + ' (lấy src ' + B.brand + ')');
  wstAddChangelog(B.id, '301_received', 'Lấy domain ' + h + ' của ' + A.brand + ' (' + A.brand + ' đóng lại, gộp vào ' + B.brand + ')');
  _wstSelected.delete(A.id);
  setTimeout(() => toast('🔀 ' + A.brand + ' đã đóng lại, gộp vào ' + B.brand + ' — xem trong Thông tin Website của ' + B.brand, '#8957e5', 6000), 600);
}

function wst301MergeTargets(B) {
  return siteTracking.map(s => websites.find(w => w.id === s.wsId)).filter(w => w && w.id !== B.id && !w.is301 && !w.mergeInto).sort((a, b) => String(a.brand || '').localeCompare(String(b.brand || '')));
}

function wst301MergeText(m, bot, vi) {
  const rm = (m.rm || []).map(r => r.h || r);
  const gone = new Set(rm.map(wst301Key));
  const dest = wst301Host(m.dest);
  return ['Trỏ'].concat((m.hosts || []).filter(h => !gone.has(wst301Key(h))), ['===========', 'Qua ' + dest + ' (lấy src ' + dest + ', không clone src ' + wst301Host(m.src) + ')'], bot ? [bot] : [], vi ? [WST_301_VI[vi] || vi] : [], rm.map(h => 'Tắt trỏ & xóa src ' + h)).join('\n');
}

function wst301MergeChg(m) {
  return 'Đã gộp ' + (m.fromBrand || '') + ' (' + wst301Host(m.src) + ') >>> ' + (m.intoBrand || '') + ' (' + wst301Host(m.dest) + ')';
}

function wst301OpenMerge(view) {
  const B = websites.find(x => x.id === _wst301ActiveSiteId);
  const site = getWstSite(_wst301ActiveSiteId);
  if (!B || !site) return;
  if (!view && B.mergeInto) { toast('⚠️ Site này đã gộp vào ' + (B.mergeInto.brand || 'site khác'), '#f2a154'); return; }
  if (!view && (site.redirectCommands || []).some(c => c.status === 'Đang 301')) { toast('⚠️ Đang có lệnh 301 đang chạy! Hoàn thành hoặc hủy trước khi gộp.', '#f2a154', 5000); return; }
  const old = document.getElementById('wst301MergeOv');
  if (old) old.remove();
  const sel = 'background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:6px 8px;font-size:13px';
  const src = view ? view.source : ((wstCurrent301Site(B) || B).url || '');
  const hosts = view ? (view.hosts || []) : wst301MergeHosts(B);
  const targets = view ? [] : wst301MergeTargets(B);
  const st = { into: view ? view.into : null, rm: {} };
  if (view) (view.rm || []).forEach(r => { st.rm[r.h || r] = 1; });
  const ov = document.createElement('div');
  ov.id = 'wst301MergeOv';
  ov.style.cssText = 'position:fixed;inset:0;z-index:100010;background:rgba(1,4,9,.7);display:flex;align-items:center;justify-content:center;padding:16px';
  const opt = w => '<option value="' + w.id + '">' + wst301Esc(w.brand || '') + ' · ' + wst301Esc(wstCurrentUrl(w)) + '</option>';
  const pick = view
    ? '<div style="font-size:13px;color:var(--t-fg2);margin-bottom:10px">Gộp <b>' + wst301Esc(view.fromBrand || B.brand) + '</b> vào <b>' + wst301Esc(view.intoBrand || '') + '</b> · ' + wst301Esc(view.status || '') + (view.createdAt ? ' · ' + wst301Esc(view.createdAt) : '') + (view.split ? ' · <span style="color:#f2a154">đã tách</span>' : '') + '</div>'
    : '<input type="text" id="wst301MgFind" placeholder="Tìm site đích (brand / domain)…" style="' + sel + ';width:100%;box-sizing:border-box;margin-bottom:6px">'
      + '<select id="wst301MgTo" size="6" style="' + sel + ';width:100%;margin-bottom:8px">' + targets.map(opt).join('') + '</select>'
      + '<div style="font-size:12px;color:var(--t-fg-muted);line-height:1.5;margin-bottom:10px">Mọi domain của <b>' + wst301Esc(B.brand) + '</b> trỏ thẳng về domain đang chạy của site đích, <b>lấy src site đích, không clone src ' + wst301Esc(wst301Host(src)) + '</b>. Hoàn thành thì <b>' + wst301Esc(B.brand) + '</b> đóng lại: ẩn khỏi Theo dõi web, xem trong Thông tin Website của site đích; lệnh 301 sau này của site đích tự liệt kê domain của ' + wst301Esc(B.brand) + '.</div>';
  const rmBox = view ? '' : '<button type="button" id="wst301MgRmBtn" class="btn btn-outline btn-sm" style="font-size:12px;margin-bottom:8px;width:100%;text-align:left">▸ Tắt trỏ &amp; xóa src <span id="wst301MgRmCnt" style="color:var(--t-fg-muted)"></span></button>'
    + '<div id="wst301MgRmPanel" style="display:none;border:1px solid var(--t-border);border-radius:6px;padding:8px 10px;margin-bottom:8px;background:var(--t-canvas)">'
    + hosts.map(h => '<label style="display:flex;align-items:center;gap:6px;margin:3px 0;cursor:pointer;font-size:13px"><input type="checkbox" class="wst301MgRmCk" data-h="' + wst301Esc(h) + '"> <span>' + wst301Esc(h) + '</span>' + wstIdxIc(h) + '</label>').join('') + '</div>';
  ov.innerHTML = '<div style="width:100%;max-width:520px;max-height:92vh;overflow:auto;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,.7)">'
    + '<div style="padding:12px 16px;border-bottom:1px solid var(--t-muted);font-weight:700;color:var(--t-fg3)">🔀 Gộp site — ' + wst301Esc(B.brand) + '</div>'
    + '<div style="padding:14px 16px">' + pick
    + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><select id="wst301MgBot" style="' + sel + '"><option value="">— Bot —</option><option>Đóng bot</option><option>Mở bot</option></select><select id="wst301MgVi" style="' + sel + '"><option value="">— vi-vn —</option><option>Set vi-vn</option><option>Gỡ vi-vn</option><option>Không set vi-vn</option></select></div>'
    + rmBox
    + '<pre id="wst301MgText" style="white-space:pre-wrap;background:var(--t-canvas);border:1px solid var(--t-border);border-radius:6px;padding:12px;font-size:13px;color:var(--t-fg2);margin:0;font-family:inherit"></pre>'
    + (view ? '<div id="wst301MgChgLine" style="margin-top:8px;padding:6px 10px;border:1px dashed #a371f7;border-radius:6px;font-size:13px;color:#a371f7"></div>' : '')
    + '</div>'
    + '<div style="padding:10px 16px;border-top:1px solid var(--t-muted);display:flex;justify-content:flex-end;gap:8px">'
    + '<button class="btn btn-outline btn-sm" id="wst301MgClose">Đóng</button>'
    + (view ? '' : '<button class="btn btn-sm" id="wst301MgCreate" style="background:#8957e5 !important;color:#fff !important;border:1px solid #8957e5 !important">Lên lệnh gộp</button>')
    + (view ? '<button class="btn btn-sm" id="wst301MgChg" style="background:#8957e5 !important;color:#fff !important;border:1px solid #8957e5 !important;white-space:nowrap">📋 Copy thay đổi</button>' : '')
    + '<button class="btn btn-sm" id="wst301MgCopy" style="background:#1f6feb;color:#fff;border:none">📋 Copy</button>'
    + '</div></div>';
  document.body.appendChild(ov);
  const byId = id => document.getElementById(id);
  const target = () => st.into ? websites.find(x => x.id === st.into) : null;
  const rmList = () => hosts.filter(h => st.rm[h]);
  const data = () => {
    const A = target();
    if (view) return { hosts, src, dest: view.destUrl, rm: view.rm || [], fromBrand: view.fromBrand || B.brand, intoBrand: view.intoBrand || (A && A.brand) || '' };
    if (!A) return null;
    return { hosts, src, dest: (wstCurrent301Site(A) || A).url || '', rm: rmList(), fromBrand: B.brand, intoBrand: A.brand };
  };
  const paint = () => {
    const m = data();
    byId('wst301MgText').textContent = m ? wst301MergeText(m, byId('wst301MgBot').value, byId('wst301MgVi').value) : 'Chọn site đích để xem mẫu lệnh gộp.';
    if (byId('wst301MgCreate')) byId('wst301MgCreate').disabled = !m;
    byId('wst301MgCopy').disabled = !m;
    if (byId('wst301MgRmCnt')) byId('wst301MgRmCnt').textContent = rmList().length ? '(' + rmList().length + ' web)' : '';
    if (byId('wst301MgChgLine') && m) byId('wst301MgChgLine').textContent = wst301MergeChg(m);
  };
  if (view) {
    if (view.bot !== undefined) byId('wst301MgBot').value = view.bot;
    if (view.vi !== undefined) byId('wst301MgVi').value = view.vi;
  }
  byId('wst301MgBot').onchange = paint;
  byId('wst301MgVi').onchange = paint;
  byId('wst301MgClose').onclick = () => ov.remove();
  if (!view) {
    const to = byId('wst301MgTo');
    to.onchange = () => { st.into = Number(to.value) || null; paint(); };
    byId('wst301MgFind').oninput = () => {
      const q = byId('wst301MgFind').value.trim().toLowerCase();
      const L = targets.filter(w => !q || String(w.brand || '').toLowerCase().includes(q) || wstCurrentUrl(w).toLowerCase().includes(q) || String(w.url || '').toLowerCase().includes(q));
      to.innerHTML = L.map(opt).join('');
      if (st.into && L.some(w => w.id === st.into)) to.value = String(st.into);
    };
    byId('wst301MgRmBtn').onclick = () => {
      const p = byId('wst301MgRmPanel'), open = p.style.display === 'none';
      p.style.display = open ? 'block' : 'none';
      byId('wst301MgRmBtn').firstChild.nodeValue = (open ? '▾' : '▸') + ' Tắt trỏ & xóa src ';
    };
    ov.querySelectorAll('.wst301MgRmCk').forEach(c => { c.onchange = () => { if (c.checked) st.rm[c.dataset.h] = 1; else delete st.rm[c.dataset.h]; paint(); }; });
    byId('wst301MgCreate').onclick = () => {
      const A = target(), m = data();
      if (!A || !m) { toast('⚠️ Chọn site đích trước', '#f2a154'); return; }
      if (!m.dest) { toast('⚠️ Site đích chưa có domain đang chạy', '#f2a154'); return; }
      if (m.hosts.length && m.hosts.every(h => st.rm[h])) { toast('⚠️ Phải còn ít nhất 1 domain trỏ về site đích', '#f2a154'); return; }
      if ((site.redirectCommands || []).some(c => c.status === 'Đang 301')) { toast('⚠️ Đang có lệnh 301 đang chạy!', '#f2a154'); return; }
      wst301Snap(site, B, 'Lên lệnh gộp vào ' + A.brand);
      const now = new Date();
      const cmd = {
        id: Date.now() + Math.random().toString(36).substr(2, 9),
        createdAt: now.toLocaleString('vi-VN'),
        dateText: now.getDate() + '/' + (now.getMonth() + 1),
        type: 'merge',
        into: A.id,
        intoBrand: A.brand,
        fromBrand: B.brand,
        source: m.src,
        srcPick: m.dest,
        destUrl: m.dest,
        hosts: m.hosts.slice(),
        status: 'Đang 301',
        bot: byId('wst301MgBot').value,
        vi: byId('wst301MgVi').value
      };
      if (m.rm.length) cmd.rm = m.rm.map(h => ({ h, id: (websites.find(x => wst301Key(x.url) === wst301Key(h)) || {}).id, reason: WST_301_RM }));
      site.redirectCommands = site.redirectCommands || [];
      site.redirectCommands.push(cmd);
      saveWsTrack(B.id);
      wstRenderRedirect301Table();
      renderWsTrack();
      ov.remove();
      toast('✓ Đã lên lệnh gộp ' + B.brand + ' vào ' + A.brand + ' (Đang 301)', '#27ae60');
      wst301OpenMerge(cmd);
    };
  } else {
    byId('wst301MgChg').onclick = () => { const t = wst301MergeChg(data()); navigator.clipboard.writeText(t).then(() => toast('✓ Đã copy: ' + t, '#27ae60')); };
  }
  byId('wst301MgCopy').onclick = () => { navigator.clipboard.writeText(byId('wst301MgText').textContent).then(() => toast('✓ Đã copy mẫu gộp', '#27ae60')); };
  paint();
}

function wst301MergeDone(site, cmd) {
  const B = websites.find(x => x.id === site.wsId);
  const A = websites.find(x => x.id === cmd.into);
  if (!B || !A) { toast('⚠️ Không tìm thấy site đích của lệnh gộp', '#f2a154'); return; }
  if (A.mergeInto) { toast('⚠️ Site ' + A.brand + ' đã gộp vào site khác — hủy lệnh này rồi gộp lại', '#f2a154', 6000); return; }
  if (!confirm('Hoàn thành gộp ' + B.brand + ' vào ' + A.brand + '?\n\n• ' + B.brand + ' đóng lại: ẩn khỏi Theo dõi web, xem trong Thông tin Website của ' + A.brand + '\n• Lệnh 301 sau này của ' + A.brand + ' tự liệt kê domain của ' + B.brand + ' trong danh sách Trỏ')) return;
  wst301Snap(site, B, 'Hoàn thành gộp vào ' + A.brand);
  const now = Date.now();
  cmd.status = 'Hoàn thành';
  cmd.doneAt = now;
  B.mergeInto = { id: A.id, brand: A.brand, at: now, via: cmd.source, dest: cmd.destUrl, cmd: cmd.id, rm: (cmd.rm || []).map(r => r.h) };
  wstAddChangelog(B.id, '301_received', 'Gộp vào ' + A.brand + ': ' + wst301Host(cmd.source) + ' → ' + wst301Host(cmd.destUrl));
  wstAddChangelog(A.id, '301_received', 'Nhận gộp site ' + B.brand + ': ' + wst301Host(cmd.source) + ' → ' + wst301Host(cmd.destUrl));
  saveWsTrack(B.id);
  const ov = document.getElementById('wst301MergeOv');
  if (ov) ov.remove();
  wstCloseRedirect301Modal();
  _wstSelected.delete(B.id);
  renderWsTrack();
  if (typeof renderWebsites === 'function') renderWebsites();
  toast('✓ Đã gộp ' + B.brand + ' vào ' + A.brand + ' — xem trong Thông tin Website của ' + A.brand, '#27ae60', 6000);
}

function wst301MergeFail(cmdId) {
  const site = getWstSite(_wst301ActiveSiteId);
  const B = websites.find(x => x.id === _wst301ActiveSiteId);
  const cmd = site && (site.redirectCommands || []).find(c => c.id === cmdId);
  if (!cmd || !B || cmd.status !== 'Đang 301') return;
  const old = document.getElementById('wst301MgFailOv');
  if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'wst301MgFailOv';
  ov.style.cssText = 'position:fixed;inset:0;z-index:100012;background:rgba(1,4,9,.7);display:flex;align-items:center;justify-content:center;padding:16px';
  ov.innerHTML = '<div style="width:100%;max-width:440px;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,.7)">'
    + '<div style="padding:12px 16px;border-bottom:1px solid var(--t-muted);font-weight:700;color:#f2a154">⛔ Gộp fail — ' + wst301Esc(B.brand) + ' → ' + wst301Esc(cmd.intoBrand || '') + '</div>'
    + '<div style="padding:14px 16px"><div style="font-size:12px;color:var(--t-fg-muted);margin-bottom:8px">Rút lệnh gộp. ' + wst301Esc(B.brand) + ' vẫn là site riêng, site đích và Kho domain giữ nguyên.</div>'
    + '<textarea id="wst301MgFailWhy" rows="3" placeholder="Lý do fail (bắt buộc)" style="width:100%;box-sizing:border-box;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:8px;font-size:13px"></textarea></div>'
    + '<div style="padding:10px 16px;border-top:1px solid var(--t-muted);display:flex;justify-content:flex-end;gap:8px"><button class="btn btn-outline btn-sm" id="wst301MgFailNo">Đóng</button><button class="btn btn-sm" id="wst301MgFailOk" style="background:#f2a154 !important;color:#fff !important;border:1px solid #f2a154 !important">Xác nhận fail</button></div></div>';
  document.body.appendChild(ov);
  document.getElementById('wst301MgFailNo').onclick = () => ov.remove();
  document.getElementById('wst301MgFailOk').onclick = () => {
    const why = document.getElementById('wst301MgFailWhy').value.trim();
    if (!why) { toast('⚠️ Nhập lý do fail', '#f2a154'); document.getElementById('wst301MgFailWhy').focus(); return; }
    wst301Snap(site, B, 'Gộp vào ' + (cmd.intoBrand || '') + ' fail');
    site.redirectCommands = site.redirectCommands.filter(c => c.id !== cmdId);
    wstAddChangelog(B.id, '301_received', 'Gộp vào ' + (cmd.intoBrand || '') + ' fail: ' + why);
    saveWsTrack(B.id);
    ov.remove();
    wstRenderRedirect301Table();
    renderWsTrack();
    toast('⛔ Đã rút lệnh gộp vào ' + (cmd.intoBrand || ''), '#e67e22');
  };
  setTimeout(() => { const t = document.getElementById('wst301MgFailWhy'); if (t) t.focus(); }, 30);
}

function wst301Unmerge(id) {
  const M = websites.find(x => x.id === id);
  if (!M || !M.mergeInto) return;
  const A = websites.find(x => x.id === M.mergeInto.id);
  const an = A ? A.brand : (M.mergeInto.brand || 'site đích');
  if (!confirm('Tách ' + M.brand + ' ra khỏi ' + an + '?\n\n• ' + M.brand + ' hiện lại ở Theo dõi web\n• Lệnh 301 sau này của ' + an + ' không còn liệt kê domain của ' + M.brand + (M.mergeInto.take ? '\n• ' + wst301Host(M.mergeInto.dest) + ' vẫn thuộc ' + an : '') + '\n\nChỉ đổi trên tool, trỏ domain thật thì tự đổi lại.')) return;
  const site = getWstSite(M.id);
  if (site) {
    wst301Snap(site, M, 'Tách khỏi ' + an);
    const c = (site.redirectCommands || []).find(x => x.id === M.mergeInto.cmd);
    if (c) c.split = Date.now();
  }
  delete M.mergeInto;
  wstAddChangelog(M.id, '301_received', 'Tách khỏi ' + an);
  if (A) wstAddChangelog(A.id, '301_received', 'Tách site ' + M.brand + ' ra');
  saveWsTrack(M.id);
  renderWsTrack();
  const tg = typeof websiteInfoTarget !== 'undefined' ? websiteInfoTarget : null;
  const tr = tg && tg.is301 ? getWstRedirectChainBackward(tg).find(x => !x.is301) : tg;
  if (A && tr && tr.id === A.id) showWebsiteInfo(tg, true);
  toast('✓ Đã tách ' + M.brand + ' khỏi ' + an, '#27ae60');
}

function wst301MergeRow(w0) {
  const w = w0 && w0.is301 ? getWstRedirectChainBackward(w0).find(x => !x.is301) : w0;
  if (!w || w.is301) return null;
  const mi = w.mergeInto;
  if (mi) {
    const A = websites.find(x => x.id === mi.id);
    return ['🔀 Đã gộp', 'Gộp vào <b>' + wst301Esc(A ? A.brand : mi.brand) + '</b> · ' + wst301Day(mi.at) + ' · ' + (mi.take ? wst301Esc(wst301Host(mi.dest)) + ' chuyển sang ' + wst301Esc(A ? A.brand : mi.brand) + ' (lấy src ' + wst301Esc(A ? A.brand : mi.brand) + ')' : wst301Esc(wst301Host(mi.via)) + ' → ' + wst301Esc(wst301Host(mi.dest)))];
  }
  const L = wst301Merged(w);
  if (!L.length) return null;
  const b = 'font-size:11px;padding:2px 8px';
  return ['🔀 Site gộp vào', '<div id="wiMergeList">' + L.map(M => {
    const m = M.mergeInto;
    const rm = (m.rm || []).length ? '<div style="font-size:11px;color:var(--text-muted)">Đã tắt trỏ: ' + m.rm.map(wst301Esc).join(', ') + '</div>' : '';
    return '<div class="wi-merge" data-id="' + M.id + '" style="padding:6px 0;border-bottom:1px dashed var(--gray-border)">'
      + '<div><b>' + wst301Esc(M.brand) + '</b> · gộp ' + wst301Day(m.at) + ' · ' + (m.take ? 'lấy domain ' + wst301Esc(wst301Host(m.dest)) + ' (chạy src ' + wst301Esc(w.brand) + ')' : wst301Esc(wst301Host(m.via)) + ' → ' + wst301Esc(wst301Host(m.dest))) + '</div>'
      + '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;word-break:break-all">Domain: ' + wst301MergeHosts(M, m.rm).map(wst301Esc).join(', ') + '</div>' + rm
      + '<div style="margin-top:4px;display:flex;gap:6px;flex-wrap:wrap">'
      + '<button class="btn btn-sm btn-outline wi-merge-301" style="' + b + '" onclick="closeWebsiteInfo();wstOpenRedirect301Modal(' + M.id + ')">🔗 Lệnh 301 &amp; lịch sử</button>'
      + (typeof wstOpenDashboard === 'function' ? '<button class="btn btn-sm btn-outline" style="' + b + '" onclick="closeWebsiteInfo();wstOpenDashboard(' + M.id + ')">📊 GSC cũ</button>' : '')
      + '<button class="btn btn-sm btn-outline wi-merge-split" style="' + b + ';color:#f2a154 !important;border-color:#f2a154 !important" onclick="wst301Unmerge(' + M.id + ')">Tách ra</button>'
      + '</div></div>';
  }).join('') + '</div>'];
}

function wst301Legacy(e) { return !!e && !('rm' in e); }

function wst301FailLog(site) { return (site && Array.isArray(site.fail301) ? site.fail301 : []).slice(-5); }

function wst301RenderFailLog() {
  const tbody = document.getElementById('wst301TableBody');
  if (!tbody) return;
  const wrap = tbody.closest('div[style*="max-height"]') || tbody.parentElement;
  let box = document.getElementById('wst301FailLog');
  if (!box) { box = document.createElement('div'); box.id = 'wst301FailLog'; wrap.parentElement.insertBefore(box, wrap.nextSibling); }
  const site = _wst301ActiveSiteId ? getWstSite(_wst301ActiveSiteId) : null;
  const L = wst301FailLog(site).slice().reverse();
  if (!L.length) { box.innerHTML = ''; return; }
  const running = ((site && site.redirectCommands) || []).some(c => c.status === 'Đang 301');
  const t = x => { try { return new Date(x).toLocaleString('vi-VN'); } catch (e) { return ''; } };
  box.innerHTML = '<h4 style="margin:16px 0 8px;font-size:13px;color:var(--t-fg3)">⛔ Log lệnh fail <span style="font-weight:400;color:var(--t-fg-muted);font-size:11px">(' + L.length + '/5 gần nhất · lệnh đã hủy vẫn tạo lệnh mới với đích mới được)</span></h4>'
    + '<div style="border:1px solid var(--t-border);border-radius:6px;overflow:hidden">' + L.map(x => {
      const rm = (x.rm || []).map(r => r.h).join(', ');
      return '<div class="wst301-flog" data-fid="' + wst301Esc(x.id || x.at) + '" style="display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border-bottom:1px solid var(--t-border);font-size:12px">'
        + '<div style="flex:1;min-width:0;line-height:1.5"><b style="text-decoration:line-through;color:var(--t-danger)">' + wst301Esc(wst301Host(x.dest)) + '</b> <span style="color:var(--t-fg-muted)">· fail ' + t(x.at) + (x.by ? ' · ' + wst301Esc(x.by) : '') + '</span>'
        + '<div style="color:#f2a154">Lý do: ' + wst301Esc(x.why || '') + '</div>'
        + '<div style="color:var(--t-fg-muted)">' + (x.source || x.srcPick ? 'Source: ' + wst301Esc(wst301Host(x.srcPick || x.source)) : '') + (rm ? ' · Gỡ (chưa gỡ): ' + wst301Esc(rm) : '') + (x.createdAt ? ' · lên lệnh ' + wst301Esc(x.createdAt) : '') + '</div>'
        + (wst301Legacy(x) ? '<div style="color:var(--t-warn)">⚠ Log cũ: không lưu source / web tick gỡ — ↻ Lệnh mới sẽ mở mẫu để chọn lại</div>' : '')
        + (x.next ? '<div style="color:#3fb950">↻ Đã lên lệnh mới tới <b>' + wst301Esc(wst301Host(x.next.dest)) + '</b> · ' + t(x.next.at) + '</div>' : '<div style="color:var(--t-fg-muted)">Đã hủy lệnh</div>')
        + '</div>'
        + '<button class="btn btn-sm wst301-retry" style="background:rgba(35,134,54,0.18) !important;color:#3fb950 !important;border:1px solid rgba(46,164,79,0.55) !important;font-size:11px;padding:3px 8px;white-space:nowrap" ' + (running ? 'disabled title="Đang có lệnh 301 chạy — hoàn thành / fail / hủy lệnh đó trước"' : 'title="Tạo lệnh 301 mới (giữ source + web tick gỡ của lệnh này), nhập domain đích mới"') + ' onclick="wst301RetryFromLog(\'' + wst301Esc(x.id || x.at) + '\')">↻ Lệnh mới</button>'
        + '</div>';
    }).join('') + '</div>';
}

function wst301NewCmd(entry, dest) {
  const site = getWstSite(_wst301ActiveSiteId);
  const root = websites.find(x => x.id === _wst301ActiveSiteId);
  if (!site || !root) return false;
  const kids = new Set(wst301Kids(root).map(k => wst301Key(k.url)).concat([wst301Key(root.url)]));
  const rm = (entry.rm || []).filter(r => kids.has(wst301Key(r.h)));
  const srcOk = entry.srcPick && kids.has(wst301Key(entry.srcPick)) ? entry.srcPick : '';
  const input = document.getElementById('wst301DestUrl');
  if (input) input.value = dest;
  if (wst301Legacy(entry)) {
    _wst301Retry = { entry, dest };
    wst301OpenTemplate();
    return false;
  }
  const before = (site.redirectCommands || []).length;
  const ex = { rm, srcPick: srcOk, prevDest: entry.dest };
  if (entry.bot !== undefined) ex.bot = entry.bot;
  if (entry.vi !== undefined) ex.vi = entry.vi;
  wstCreateRedirect301(true, ex);
  const made = (site.redirectCommands || []).length > before ? site.redirectCommands[site.redirectCommands.length - 1] : null;
  if (made) {
    entry.next = { dest: made.destUrl, at: Date.now(), cmd: made.id };
    saveWsTrack(_wst301ActiveSiteId);
    wstRenderRedirect301Table();
    wst301ViewCmd(made.id);
    toast('✓ Đã lên lệnh mới tới ' + wst301Host(made.destUrl) + ' — giữ nguyên lệnh cũ, chỉ đổi đích', '#27ae60');
  }
  return !!made;
}

function wst301DestErr(dest, failed) {
  const h = wst301Host(dest);
  if (!h || !/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i.test(h)) return 'Nhập domain đích mới (vd: https://m.site-moi.com)';
  if (failed && wst301Key(h) === wst301Key(failed)) return 'Domain đích mới phải khác domain vừa fail';
  return '';
}

function wst301RetryFromLog(fid) {
  const site = getWstSite(_wst301ActiveSiteId);
  const entry = wst301FailLog(site).find(x => String(x.id || x.at) === String(fid));
  if (!entry) return;
  if ((site.redirectCommands || []).some(c => c.status === 'Đang 301')) { toast('⚠️ Đang có lệnh 301 chạy — hoàn thành / fail / hủy lệnh đó trước', '#f2a154'); return; }
  const old = document.getElementById('wst301RetryOv');
  if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'wst301RetryOv';
  ov.style.cssText = 'position:fixed;inset:0;z-index:100060;background:rgba(1,4,9,.65);display:flex;align-items:flex-start;justify-content:center;padding:80px 16px';
  const rm = (entry.rm || []).map(r => r.h).join(', ');
  ov.innerHTML = '<div style="background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.45);width:460px;max-width:100%;padding:16px 18px">'
    + '<div style="font-size:15px;font-weight:700;margin-bottom:6px">↻ Lệnh mới thay cho lệnh fail → ' + wst301Esc(wst301Host(entry.dest)) + '</div>'
    + '<div style="font-size:12px;color:var(--t-fg-muted);margin-bottom:8px;line-height:1.5">' + (wst301Legacy(entry) ? '<span style="color:var(--t-warn)">⚠ Log cũ không lưu source / web tick gỡ của lệnh cũ.</span> Nhập đích mới rồi chọn lại src / web gỡ trong mẫu trước khi Lên lệnh.' : 'Giữ nguyên lệnh cũ (' + (entry.srcPick ? 'src <b>' + wst301Esc(wst301Host(entry.srcPick)) + '</b>' : 'src mặc định') + (rm ? ', gỡ <b>' + wst301Esc(rm) + '</b>' : '') + (entry.bot ? ', ' + wst301Esc(entry.bot) : '') + (entry.vi ? ', ' + wst301Esc(entry.vi) : '') + '), chỉ đổi domain đích.') + '</div>'
    + '<label style="display:block;font-size:12px;color:var(--t-fg-muted);margin-bottom:3px">Domain đích mới</label>'
    + '<div style="display:flex;gap:8px;align-items:center"><input id="wst301RetryDest" placeholder="https://m.site-moi.com" style="flex:1;min-width:0;box-sizing:border-box;padding:7px 9px;border:1px solid var(--t-border);border-radius:6px;background:var(--t-subtle);color:var(--t-fg);font:inherit;font-size:13px"><button type="button" class="btn btn-sm wst301-pick" onclick="dhPickTo(\'wst301RetryDest\')" title="Chọn URL từ Săn domain → Kho của tôi" style="flex:none;white-space:nowrap;background:var(--t-muted) !important;color:var(--t-fg) !important;border:1px solid var(--t-border) !important">📦 Chọn từ kho</button></div>'
    + '<div id="wst301RetryErr" style="color:var(--t-danger);font-size:12px;min-height:16px;margin-top:4px"></div>'
    + '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px"><button type="button" class="btn btn-sm" data-x="no" style="background:var(--t-muted) !important;color:var(--t-fg) !important;border:1px solid var(--t-border) !important">Hủy</button><button type="button" class="btn btn-sm" data-x="ok" style="background:#238636 !important;color:#fff !important;border:1px solid #2ea44f !important">↻ Tạo lệnh mới</button></div></div>';
  document.body.appendChild(ov);
  const inp = ov.querySelector('#wst301RetryDest'), err = ov.querySelector('#wst301RetryErr');
  setTimeout(() => inp.focus(), 20);
  inp.oninput = () => { err.textContent = ''; };
  inp.onkeydown = e => { if (e.key === 'Enter') ov.querySelector('[data-x="ok"]').click(); };
  ov.querySelector('[data-x="no"]').onclick = () => ov.remove();
  ov.querySelector('[data-x="ok"]').onclick = () => {
    const dest = inp.value.trim();
    const m = wst301DestErr(dest, entry.dest);
    if (m) { err.textContent = m; inp.focus(); return; }
    ov.remove();
    wst301NewCmd(entry, dest);
  };
}

function wstFailRedirect301(cmdId) {
  if (!_wst301ActiveSiteId) return;
  const site = getWstSite(_wst301ActiveSiteId);
  const root = websites.find(x => x.id === _wst301ActiveSiteId);
  if (!site || !site.redirectCommands || !root) return;
  const cmd = site.redirectCommands.find(c => c.id === cmdId);
  if (!cmd || cmd.status !== 'Đang 301') return;
  const host = wst301Host(cmd.destUrl);
  const old = document.getElementById('wst301FailOv');
  if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'wst301FailOv';
  ov.style.cssText = 'position:fixed;inset:0;z-index:100060;background:rgba(1,4,9,.65);display:flex;align-items:flex-start;justify-content:center;padding:80px 16px';
  const rb = (v, t, d, on) => '<label style="display:flex;gap:8px;align-items:flex-start;padding:7px 9px;border:1px solid var(--t-border);border-radius:6px;cursor:pointer;flex:1"><input type="radio" name="wst301FailMode" value="' + v + '"' + (on ? ' checked' : '') + ' style="margin-top:2px"><span><b style="font-size:13px">' + t + '</b><br><span style="font-size:11px;color:var(--t-fg-muted)">' + d + '</span></span></label>';
  ov.innerHTML = '<div style="background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.45);width:500px;max-width:100%;padding:16px 18px">'
    + '<div style="font-size:15px;font-weight:700;margin-bottom:6px">⛔ Fail lệnh 301 → ' + wst301Esc(host) + '</div>'
    + '<div style="font-size:12px;color:var(--t-fg-muted);margin-bottom:8px;line-height:1.5">Fail cả lệnh: rút lệnh khỏi chuỗi 301 của <b>' + wst301Esc(wst301Host(root.url)) + '</b>' + (cmd.rm && cmd.rm.length ? ', <b>không gỡ</b> ' + cmd.rm.length + ' web đã tick gỡ (' + wst301Esc(cmd.rm.map(r => r.h).join(', ')) + ')' : '') + ', xoá dòng lên lệnh khỏi Lịch sử 301, lưu vào Log lệnh fail (giữ 5 log gần nhất). Domain <b>' + wst301Esc(host) + '</b> về Kho domain với nhãn <b>301 Fail</b> kèm lý do.</div>'
    + '<label style="display:block;font-size:12px;color:var(--t-fg-muted);margin-bottom:3px">Lý do fail</label>'
    + '<textarea id="wst301FailWhy" rows="2" maxlength="300" placeholder="vd: domain bị Google phạt, 301 không nhận, hosting chặn…" style="width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid var(--t-border);border-radius:6px;background:var(--t-subtle);color:var(--t-fg);font:inherit;font-size:13px;resize:vertical"></textarea>'
    + '<div style="font-size:12px;color:var(--t-fg-muted);margin:8px 0 4px">Sau khi fail</div>'
    + '<div style="display:flex;gap:8px">' + rb('cancel', 'Hủy lệnh', 'Dừng ở đây. Sau này vẫn tạo lệnh mới từ log được.', true) + rb('new', 'Lệnh mới', 'Lên lệnh mới ngay với domain đích mới (giữ source + web tick gỡ).', false) + '</div>'
    + '<div id="wst301FailNewBox" style="display:none;margin-top:8px"><label style="display:block;font-size:12px;color:var(--t-fg-muted);margin-bottom:3px">Domain đích mới</label><div style="display:flex;gap:8px;align-items:center"><input id="wst301FailNewDest" placeholder="https://m.site-moi.com" style="flex:1;min-width:0;box-sizing:border-box;padding:7px 9px;border:1px solid var(--t-border);border-radius:6px;background:var(--t-subtle);color:var(--t-fg);font:inherit;font-size:13px"><button type="button" class="btn btn-sm wst301-pick" onclick="dhPickTo(\'wst301FailNewDest\')" title="Chọn URL từ Săn domain → Kho của tôi" style="flex:none;white-space:nowrap;background:var(--t-muted) !important;color:var(--t-fg) !important;border:1px solid var(--t-border) !important">📦 Chọn từ kho</button></div></div>'
    + '<div id="wst301FailErr" style="color:var(--t-danger);font-size:12px;min-height:16px;margin-top:4px"></div>'
    + '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px"><button type="button" class="btn btn-sm" data-x="no" style="background:var(--t-muted) !important;color:var(--t-fg) !important;border:1px solid var(--t-border) !important">Đóng</button><button type="button" class="btn btn-sm" data-x="ok" style="background:#d9822b !important;color:#fff !important;border:1px solid #d9822b !important">⛔ Xác nhận Fail</button></div></div>';
  document.body.appendChild(ov);
  const ta = ov.querySelector('#wst301FailWhy'), errEl = ov.querySelector('#wst301FailErr'), nb = ov.querySelector('#wst301FailNewBox'), nd = ov.querySelector('#wst301FailNewDest'), okBtn = ov.querySelector('[data-x="ok"]');
  const mode = () => (ov.querySelector('input[name="wst301FailMode"]:checked') || {}).value || 'cancel';
  ov.querySelectorAll('input[name="wst301FailMode"]').forEach(r => r.onchange = () => {
    const n = mode() === 'new';
    nb.style.display = n ? '' : 'none';
    okBtn.textContent = n ? '⛔ Fail + ↻ Tạo lệnh mới' : '⛔ Xác nhận Fail';
    errEl.textContent = '';
    if (n) nd.focus();
  });
  setTimeout(() => ta.focus(), 20);
  ov.querySelector('[data-x="no"]').onclick = () => ov.remove();
  ta.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) okBtn.click(); };
  ta.oninput = nd.oninput = () => { errEl.textContent = ''; };
  nd.onkeydown = e => { if (e.key === 'Enter') okBtn.click(); };
  okBtn.onclick = async () => {
    const why = ta.value.trim();
    if (!why) { errEl.textContent = 'Nhập lý do fail'; ta.focus(); return; }
    const isNew = mode() === 'new', dest = nd.value.trim();
    if (isNew) { const m = wst301DestErr(dest, cmd.destUrl); if (m) { errEl.textContent = m; nd.focus(); return; } }
    okBtn.disabled = true;
    const srcMap = wst301SourceMap(site, root);
    site.redirectCommands.forEach(c => { if (!c.source) c.source = srcMap[c.id]; });
    site.redirectCommands = site.redirectCommands.filter(c => c.id !== cmdId);
    const cTs = parseInt(String(cmd.id).slice(0, 13), 10) || 0;
    if (site.cmdHistory) site.cmdHistory = site.cmdHistory.filter(h => !(String(h.label || '').indexOf('Lên lệnh 301 tới ' + host) === 0 && Math.abs((h.at || 0) - cTs) < 15000));
    const entry = { id: 'f' + Date.now() + Math.random().toString(36).slice(2, 6), at: Date.now(), by: typeof currentMember !== 'undefined' ? currentMember : '', why, dest: cmd.destUrl, source: cmd.source || srcMap[cmd.id] || '', srcPick: cmd.srcPick || '', rm: JSON.parse(JSON.stringify(cmd.rm || [])), createdAt: cmd.createdAt || '' };
    if (cmd.bot !== undefined) entry.bot = cmd.bot;
    if (cmd.vi !== undefined) entry.vi = cmd.vi;
    site.fail301 = (site.fail301 || []).concat([entry]).slice(-5);
    wstAddChangelog(root.id, 'manual_entry', 'Fail lệnh 301 tới ' + host + ': ' + why);
    saveWsTrack(_wst301ActiveSiteId);
    ov.remove();
    wstRenderRedirect301Table();
    renderWsTrack();
    let msg = '✓ Đã fail lệnh 301 tới ' + host;
    try {
      const r = await fetch('/api/domain-hunt/fail301', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ h: host, why, r: wst301Host(root.url), b: root.brand || '' }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.error) msg += ' · ⚠️ Kho domain: ' + (d.error || ('lỗi ' + r.status));
      else msg += d.found ? ' · domain về Kho (nhãn 301 Fail)' : ' · domain không có trong Kho domain, chỉ gỡ lệnh';
    } catch (e) { msg += ' · ⚠️ không gọi được Kho domain'; }
    if (typeof window.dhUsageReport === 'function') window.dhUsageReport(websites);
    toast(msg, '#d9822b', 5000);
    if (isNew) wst301NewCmd(entry, dest);
  };
}

function wstCancelRedirect301(cmdId) {
  if (!_wst301ActiveSiteId) return;
  const site = getWstSite(_wst301ActiveSiteId);
  if (!site || !site.redirectCommands) return;

  // Huỷ = CHỈ rút lệnh này khỏi chuỗi. Chốt cứng Source của mọi lệnh trước khi xoá để lệnh liền sau
  // vẫn giữ nguyên Source cũ (lệnh cũ chưa lưu source thì trước đây bị tính lại theo lệnh liền trước).
  const rootCancel = websites.find(x => x.id === _wst301ActiveSiteId);
  const cancelled = site.redirectCommands.find(c => c.id === cmdId);
  if (rootCancel) wst301Snap(site, rootCancel, 'Hủy lệnh 301' + (cancelled ? ' tới ' + wst301Host(cancelled.destUrl) : ''));
  const srcMap = wst301SourceMap(site, rootCancel);
  site.redirectCommands.forEach(c => { if (!c.source) c.source = srcMap[c.id]; });
  site.redirectCommands = site.redirectCommands.filter(c => c.id !== cmdId);
  let msg = '✓ Đã hủy lệnh 301!', col = '#e74c3c', ms = 3000;
  if (cancelled && cancelled.status === 'Hoàn thành' && cancelled.type !== 'merge') {
    if (wst301UndoCancelled(site)) {
      const cur = wst301PinLast(site, websites.find(x => x.id === site.wsId));
      msg = '✓ Đã hủy & hoàn tác lệnh 301 tới ' + wst301Host(cancelled.destUrl) + (cur ? ' — URL 301 hiện tại: ' + cur : '');
      ms = 6000;
      if (typeof window.dhUsageReport === 'function') window.dhUsageReport(websites);
    } else {
      const R = websites.find(x => x.id === site.wsId), dk = wst301Key(cancelled.destUrl);
      const rec = R && !site.redirectCommands.some(c => c.status === 'Hoàn thành' && c.type !== 'merge' && wst301Key(c.destUrl) === dk) ? wst301Kids(R).filter(x => wst301Key(x.url) === dk).pop() : null;
      const back = R ? wst301UnCut(R, cancelled.id) : 0;
      if (rec) wst301CutRec(R, rec, 'Hủy lệnh 301', cancelled.id);
      const cur = R ? wst301Host((wstCurrent301Site(R) || R).url) : '';
      msg = '✓ Đã hủy lệnh 301 tới ' + wst301Host(cancelled.destUrl) + (rec ? ' và gỡ khỏi chuỗi' : '') + (back ? ', trả lại ' + back + ' web lệnh này đã gỡ' : '') + (cur ? ' — URL 301 hiện tại: ' + cur : '');
      ms = 6000;
      if (typeof window.dhUsageReport === 'function') window.dhUsageReport(websites);
    }
  }
  saveWsTrack(_wst301ActiveSiteId);
  wstRenderRedirect301Table();
  renderWsTrack();
  toast(msg, col, ms);
}


// --- HELPER RENDER 301 CELL TO PREVENT NESTED TEMPLATE LITERAL ERROR ---
function wstRender301Cell(w, site) {
  if (_wstMode === 'content' || _wstMode === 'budget' || _wstMode === 'ga4') return '';
  const redirectCmds = wst301Items(site, w);
  const hasActiveRedirect = redirectCmds.some(cmd => cmd.status === 'Đang 301');
  const reCmd = redirectCmds.find(cmd => cmd.status === 'Đang 301' && wst301PrevDest(site, cmd));
  const rePd = reCmd ? wst301PrevDest(site, reCmd) : '';
  const mgCmd = redirectCmds.find(cmd => cmd.status === 'Đang 301' && cmd.type === 'merge');
  const btnBg = mgCmd ? '#8957e5' : reCmd ? '#d9822b' : hasActiveRedirect ? '#10b981' : 'var(--t-muted)';
  const btnColor = hasActiveRedirect ? '#ffffff' : 'var(--t-fg-muted)';
  const btnBorder = mgCmd ? '1px solid #8957e5' : reCmd ? '1px solid #d9822b' : hasActiveRedirect ? '1px solid #10b981' : '1px solid var(--t-border)';
  
  let dateText = '';
  if (redirectCmds.length > 0) {
    const latestCmd = redirectCmds[redirectCmds.length - 1];
    if (latestCmd.dateText) {
      dateText = ' - ' + latestCmd.dateText;
    } else {
      // Fallback cho các bản ghi cũ chưa có sẵn dateText
      try {
        const datePart = (latestCmd.createdAt || '').split(' ')[1] || (latestCmd.createdAt || '').split(' ')[0];
        const cleanDate = datePart.replace(',', '').trim();
        const dParts = cleanDate.split('/');
        if (dParts.length >= 2) {
          dateText = ' - ' + dParts[0] + '/' + dParts[1];
        }
      } catch(e){}
    }
  }
  
  return '<td style="padding:8px 6px;text-align:center;vertical-align:middle;width:70px;">' +
    '<div style="display:flex;justify-content:center;align-items:center;height:100%;">' +
      '<button onclick="wstOpenRedirect301Modal(' + w.id + ')" class="btn btn-sm" style="font-size:10px;padding:2px 6px;background:' + btnBg + ' !important;color:' + btnColor + ' !important;border:' + btnBorder + ' !important;border-radius:4px;height:24px;line-height:20px;margin:0 auto;white-space:nowrap;" title="' + wst301Esc(mgCmd ? 'Đang gộp vào ' + (mgCmd.intoBrand || '') + ': ' + wst301Host(mgCmd.source) + ' → ' + wst301Host(mgCmd.destUrl) : reCmd ? 'Đang chạy lệnh 301 lên lại sau fail: ' + wst301Host(rePd) + ' → ' + wst301Host(reCmd.destUrl) : hasActiveRedirect ? 'Đang chạy lệnh 301' : 'Tạo lệnh 301') + '">🔗 301' + dateText + (redirectCmds.some(c => c.warn && c.warn.length) ? ' ⚠️' : '') + '</button>' +
    '</div>' +
  '</td>';
}

// Khởi chạy IndexedDB lúc khởi động trang
document.addEventListener("DOMContentLoaded", () => {
  dbInitBackup().catch(err => console.warn("Failed to auto-init backup DB:", err));
});




// ===== BULK 301 FUNCTIONS =====
function wstExecuteBulkCopy() {
  const mode = document.getElementById('wstBulkCopySelect')?.value || 'source';
  wstCopySelected(mode);
}

const WB = { ids: [], dest: {}, src: {}, rm: {}, open: {}, paste: false, bot: 'Mở bot', vi: '', made: [], skipped: [], view: 'le', copied: {} };
const WB_COL = { ok: '#3fb950', warn: '#f2a154', bad: 'var(--t-danger)', mut: 'var(--t-fg-muted)' };

function wstB301Css() {
  if (document.getElementById('wstB301Css')) return;
  const st = document.createElement('style');
  st.id = 'wstB301Css';
  st.textContent = `
#wstB301Ov .wb-info{border-left:3px solid #10b981;background:var(--t-canvas);border-radius:6px;padding:8px 12px;margin-bottom:10px;font-size:12px;color:var(--t-fg2)}
#wstB301Ov .wb-opts{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
#wstB301Ov .wb-note{font-size:12px;color:var(--t-fg-muted)}
#wstB301Ov .wb-sel,#wstB301Ov .wb-in{background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:5px 8px;font:inherit;font-size:12px;outline:none}
#wstB301Ov .wb-in:focus{border-color:var(--t-accent)}
#wstB301Ov .wb-paste{margin-bottom:10px;border:1px dashed var(--t-border);border-radius:6px;padding:8px}
#wstB301Ov .wb-paste textarea{width:100%;box-sizing:border-box;height:96px;resize:vertical;background:var(--t-canvas);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;padding:6px 8px;font:12px Consolas,monospace;outline:none}
#wstB301Ov table.wb-t{width:100%;border-collapse:collapse;font-size:12px}
#wstB301Ov .wb-t th{font-size:11px;color:var(--t-fg-muted);text-align:left;padding:6px 8px;border-bottom:1px solid var(--t-border);font-weight:600}
#wstB301Ov .wb-t td{padding:7px 8px;border-bottom:1px solid var(--t-muted);vertical-align:top;color:var(--t-fg)}
#wstB301Ov .wb-t tr.off td{opacity:.5}
#wstB301Ov .wb-t tr.has td{border-bottom:none}
#wstB301Ov .wb-t tr.opt td{background:var(--t-canvas);padding:8px 10px 10px 40px}
#wstB301Ov .wb-sub{color:var(--t-fg-muted);font-size:11px}
#wstB301Ov .wb-h{color:#ff7b72;word-break:break-all}
#wstB301Ov .wb-dest{display:flex;gap:4px}
#wstB301Ov .wb-dest .wb-in{flex:1;min-width:0}
#wstB301Ov .wb-srcc{display:flex;flex-direction:column;gap:3px;align-items:flex-start;word-break:break-all}
#wstB301Ov .wb-badge{font-size:10px;padding:1px 6px;border-radius:10px;border:1px solid #f2a154;color:#f2a154}
#wstB301Ov .wb-optg{display:grid;grid-template-columns:minmax(220px,300px) 1fr;gap:16px}
#wstB301Ov .wb-optg h4{margin:0 0 4px;font-size:12px;color:var(--t-fg2)}
#wstB301Ov .wb-lb{display:flex;align-items:center;gap:6px;margin:3px 0;cursor:pointer;font-size:12px;color:var(--t-fg)}
#wstB301Ov .wb-rmr{display:flex;gap:8px;align-items:center;margin:3px 0}
#wstB301Ov .wb-rmr .wb-lb{min-width:230px}
#wstB301Ov .wb-rmr .wb-in{flex:1;min-width:0;padding:3px 8px}
#wstB301Ov .wb-rmr .wb-in:disabled{opacity:.5}
#wstB301Ov .wb-seg{display:inline-flex;border:1px solid var(--t-border);border-radius:6px;overflow:hidden}
#wstB301Ov .wb-seg button{background:transparent;border:none;color:var(--t-fg2);padding:5px 12px;cursor:pointer;font:inherit;font-size:12px}
#wstB301Ov .wb-seg button.on{background:#1f6feb;color:#fff}
#wstB301Ov .wb-tpls{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:10px}
#wstB301Ov .wb-tp{background:var(--t-canvas);border:1px solid var(--t-border);border-radius:8px}
#wstB301Ov .wb-tp.done{border-color:#2ea043;opacity:.75}
#wstB301Ov .wb-tp .wb-tt{display:flex;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid var(--t-muted);font-weight:600;color:var(--t-fg)}
#wstB301Ov .wb-tp .wb-tt button{margin-left:auto}
#wstB301Ov .wb-stt{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:20px;padding:0 5px;border-radius:10px;background:#1f6feb;color:#fff;font-size:11px;font-weight:700}
#wstB301Ov .wb-tp.done .wb-stt{background:#2ea043}
#wstB301Ov .wb-okc{font-size:11px;color:#3fb950;font-weight:600}
#wstB301Ov pre.wb-pre{margin:0;padding:8px 10px;white-space:pre-wrap;font-family:inherit;font-size:12px;line-height:1.5;color:var(--t-fg2)}
#wstB301Ov .wb-tp .wb-w{padding:0 10px 8px;color:#f2a154;font-size:11px}
#wstB301Ov .wb-all{background:var(--t-canvas);border:1px solid var(--t-border);border-radius:8px}
#wstB301Ov .wb-all.done{border-color:#2ea043}
#wstB301Ov .wb-all pre.wb-pre{padding:12px;font-size:13px}
#wstB301Cf ul{margin:6px 0 0;padding-left:18px}
#wstB301Cf li{margin:4px 0}`;
  document.head.appendChild(st);
}

function wstB301Ids() {
  const onPage = [...document.querySelectorAll('.wst-chk')].map(c => parseInt(c.dataset.id)).filter(id => _wstSelected.has(id));
  return [...new Set([...onPage, ..._wstSelected])].filter(id => websites.some(x => x.id === id));
}
function wstB301W(id) { return websites.find(x => x.id === id); }
function wstB301Block(id) {
  const w = wstB301W(id), site = getWstSite(id);
  if (!w || !site) return 'chưa có trong Theo dõi web';
  if (w.mergeInto) return 'đã gộp vào ' + (w.mergeInto.brand || 'site khác') + ' — tách ra rồi mới lên lệnh';
  const a = (site.redirectCommands || []).find(c => c.status === 'Đang 301');
  if (a) return (a.type === 'merge' ? 'đang có lệnh gộp site' : 'đang 301 tới ' + normalizeUrl(a.destUrl)) + ' — hoàn thành hoặc hủy lệnh đó trước';
  return '';
}
function wstB301D(id) { return wst301TemplateData(id, wst301Host(WB.dest[id] || '') || 'chua-nhap-dich.invalid'); }
function wstB301Src(id, d) {
  const s = WB.src[id], R = WB.rm[id] || {};
  return s && d.pool.some(h => wst301Key(h) === wst301Key(s)) && R[s] === undefined ? s : d.defSrc;
}
function wstB301Extra(id, d) {
  const R = WB.rm[id] || {};
  const rm = d.rmList.filter(k => R[k.h] !== undefined).map(k => Object.assign({ h: k.h, id: k.id, reason: String(R[k.h] || '').trim() || WST_301_RM }, k.root ? { root: true } : {}));
  return { rm, srcPick: wstB301Src(id, d), bot: WB.bot, vi: WB.vi };
}
function wstB301Check(id) {
  const b = wstB301Block(id);
  if (b) return { c: 'mut', t: '⏸ ' + b, skip: true };
  const raw = String(WB.dest[id] || '').trim();
  if (!raw) return { c: 'mut', t: 'Chưa nhập đích', empty: true };
  if (wst301DestErr(raw)) return { c: 'bad', t: '✕ Sai định dạng domain', err: true };
  const dest = normalizeUrl(raw), k = wst301Key(dest), d = wstB301D(id);
  if (d.pool.some(h => wst301Key(h) === k)) return { c: 'bad', t: '✕ Đích nằm sẵn trong chuỗi của web này', err: true };
  const twin = WB.ids.find(o => o !== id && !wstB301Block(o) && String(WB.dest[o] || '').trim() && wst301Key(normalizeUrl(WB.dest[o])) === k);
  if (twin) return { c: 'bad', t: '✕ Trùng đích với ' + (wstB301W(twin).brand || '') + ' trong lô', err: true };
  const p = wst301Prep(id, dest, wstB301Extra(id, d));
  if (p.err) return { c: 'bad', t: '✕ ' + p.err.replace(/^⚠️\s*/, ''), err: true };
  if (p.curOwner) return { c: 'warn', t: '⚠ Lấy domain: đang là domain chạy của ' + (p.curOwner.brand || '') + ' (' + wst301Host(p.curOwner.url) + ')', warn: true };
  if (p.warn.length) return { c: 'warn', t: '⚠ ' + p.warn.join(' · '), warn: true };
  return { c: 'ok', t: '✓ Hợp lệ' };
}

function wstOpenBulk301Modal() {
  if (!_wstSelected.size) { toast('⚠️ Chưa chọn website nào', '#f2a154'); return; }
  wstB301Css();
  Object.assign(WB, { ids: wstB301Ids(), dest: {}, src: {}, rm: {}, open: {}, paste: false, made: [], skipped: [], view: 'le', copied: {} });
  const old = document.getElementById('wstB301Ov');
  if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'wstB301Ov';
  ov.style.cssText = 'position:fixed;inset:0;z-index:100005;background:rgba(1,4,9,.72);display:flex;align-items:center;justify-content:center;padding:16px';
  ov.innerHTML = '<div style="width:100%;max-width:1180px;max-height:94vh;display:flex;flex-direction:column;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,.7)">'
    + '<div style="padding:12px 16px;border-bottom:1px solid var(--t-muted);font-weight:700;font-size:15px;color:var(--t-fg3);display:flex;align-items:center;gap:8px">🔗 Tạo lệnh 301 hàng loạt <span id="wstB301Step" style="font-weight:400;font-size:12px;color:var(--t-fg-muted)"></span><button type="button" onclick="wstCloseBulk301Modal()" style="margin-left:auto;background:none;border:none;color:var(--t-fg-muted);font-size:20px;cursor:pointer">×</button></div>'
    + '<div id="wstB301Bd" style="padding:12px 16px;overflow:auto"></div>'
    + '<div id="wstB301Ft" style="padding:10px 16px;border-top:1px solid var(--t-muted);display:flex;gap:8px;align-items:center;justify-content:flex-end;flex-wrap:wrap"></div></div>';
  document.body.appendChild(ov);
  wstB301Draw();
}

function wstCloseBulk301Modal() {
  const n = WB.made.filter(m => !WB.copied[m.cmd]).length;
  if (n && !confirm('Còn ' + n + ' mẫu 301 chưa copy. Vẫn đóng?')) return;
  const ov = document.getElementById('wstB301Ov');
  if (ov) ov.remove();
}

const WST_IDX_KEEP = 15;
let _wstIdxRun = null;

function wstIdxKey(h) { return wst301HostOnly(h).toLowerCase().replace(/^www\./, ''); }

function wstIdxSk(k) { return String(k).replace(/[.#$\/\[\]]/g, ','); }

function wstIdxFixKeys() {
  const m = typeof _settings === 'object' && _settings && _settings.idxHost;
  if (!m || typeof m !== 'object') return;
  Object.keys(m).forEach(k => {
    const sk = wstIdxSk(k);
    if (sk === k) return;
    m[sk] = Array.isArray(m[sk]) && m[sk].length >= (m[k] || []).length ? m[sk] : m[k];
    delete m[k];
  });
}

function wstIdxHist(h) {
  const m = (typeof _settings === 'object' && _settings && _settings.idxHost) || {};
  const k = wstIdxKey(h);
  return m[wstIdxSk(k)] || m[k] || [];
}

function wstIdxLinks(k, x) { return (x.links || []).map(u => u[0] === '/' ? 'https://' + k + u : u); }

function wstIdxWhen(t) { const d = new Date(t); return d.getDate() + '/' + (d.getMonth() + 1) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

function wstIdxIcHtml(k) {
  const H = wstIdxHist(k), L = H[H.length - 1];
  const b = 'display:inline-flex;align-items:center;justify-content:center;width:22px;height:20px;padding:0;margin-left:4px;border-radius:4px;border:1px solid var(--t-border);background:var(--t-canvas);cursor:pointer;font-size:11px;line-height:1;vertical-align:middle';
  return '<button type="button" class="wst-idx-run" style="' + b + '" title="Check index ' + wst301Esc(k) + ' (site:)" onclick="wstIdxIcClick(event,this,0)">🔎</button>'
    + (L ? '<button type="button" class="wst-idx-rep" style="' + b + ';border-color:' + (L.home ? 'rgba(63,185,80,.6)' : 'rgba(248,81,73,.6)') + '" title="Báo cáo index ' + wst301Esc(k) + ' · lần cuối ' + wstIdxWhen(L.at) + ': ' + L.n + (L.more ? '+' : '') + ' link, trang chủ ' + (L.home ? '✓' : '✗') + ' · ' + H.length + ' lần check" onclick="wstIdxIcClick(event,this,1)">📊</button>' : '');
}

function wstIdxIc(h) {
  const k = wstIdxKey(h);
  return k ? '<span class="wst-idxic" data-h="' + wst301Esc(k) + '" style="display:inline-flex;align-items:center">' + wstIdxIcHtml(k) + '</span>' : '';
}

function wstIdxIcRefresh(k) {
  document.querySelectorAll('.wst-idxic').forEach(el => { if (el.dataset.h === k) el.innerHTML = wstIdxIcHtml(k); });
}

function wstIdxIcClick(e, btn, rep) {
  e.preventDefault();
  e.stopPropagation();
  const k = btn.closest('.wst-idxic').dataset.h;
  if (rep) wstIdxReport(k); else wstIdxOpen(k);
}

function wstIdxOv() {
  let ov = document.getElementById('wstIdxHOv');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'wstIdxHOv';
    ov.style.cssText = 'position:fixed;inset:0;z-index:100070;background:rgba(1,4,9,.72);display:flex;align-items:center;justify-content:center;padding:16px';
    ov.innerHTML = '<div id="wstIdxHBox" style="width:100%;max-width:860px;max-height:92vh;display:flex;flex-direction:column;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,.7);color:var(--t-fg)"></div>';
    ov.addEventListener('click', ev => { if (ev.target === ov) wstIdxClose(); });
    document.body.appendChild(ov);
  }
  ov.style.display = 'flex';
  return ov.querySelector('#wstIdxHBox');
}

function wstIdxClose() {
  const ov = document.getElementById('wstIdxHOv');
  if (ov) ov.style.display = 'none';
}

function wstIdxHead(k, t) {
  return '<div style="padding:12px 16px;border-bottom:1px solid var(--t-border);display:flex;align-items:center;gap:10px"><div style="font-weight:700;font-size:15px">' + t + '</div><div style="font-size:12px;color:var(--t-fg-muted);word-break:break-all">' + wst301Esc(k) + '</div><button onclick="wstIdxClose()" style="margin-left:auto;background:none;border:none;color:var(--t-fg-muted);font-size:20px;cursor:pointer">&times;</button></div>';
}

function wstIdxOpen(k) {
  if (_wstIdxRun) { wstIdxOv(); toast('Đang check index ' + _wstIdxRun.k + ' — chờ xong rồi check tiếp', '#e67e22', 3000); return; }
  const box = wstIdxOv();
  box.innerHTML = wstIdxHead(k, '🔎 Check index')
    + '<div style="padding:14px 16px;overflow:auto;font-size:13px">'
    + '<div style="color:var(--t-fg-muted);line-height:1.5">Tìm <b>site:' + wst301Esc(k) + '</b> trên Google, chỉ lấy kết quả trang 1 (tối đa 10 link), xem trang chủ có trong đó không. Kết quả lưu theo ngày để so sánh.</div>'
    + NTH.srcBox('idxh', 'Serper: 1 lượt lấy trang 1 (1 credit, còn ' + wtSerperCredits + ' credit). Tiện ích: tìm Google thật trên máy đã chọn, chỉ trang 1, không tốn credit.')
    + '<div id="wstIdxHMsg" style="margin-top:10px;font-size:12px;color:var(--t-fg-muted)"></div></div>'
    + '<div style="padding:12px 16px;border-top:1px solid var(--t-border);display:flex;justify-content:flex-end;gap:8px" id="wstIdxHFoot">'
    + (wstIdxHist(k).length ? '<button class="btn btn-outline" style="margin-right:auto" onclick="wstIdxReport(\'' + wst301Esc(k) + '\')">📊 Xem báo cáo cũ</button>' : '')
    + '<button class="btn btn-outline" onclick="wstIdxClose()">Huỷ</button><button class="btn btn-primary" id="wstIdxHGo" onclick="wstIdxStart(\'' + wst301Esc(k) + '\')">🔎 Bắt đầu check</button></div>';
  NTH.fillSrc('idxh');
}

async function wstIdxFetch(k, src, onProg, isCancel) {
  if (src.mode === 'ext') {
    const r = await NTH.serp(src.wid, { q: 'site:' + k, pages: 1 }, onProg, isCancel);
    if (r.error) return { error: r.error };
    return { links: r.items.map(x => x.url) };
  }
  if (!wtApiKey) return { error: 'Chưa có Serper API Key' };
  const res = await fetch('https://google.serper.dev/search', { method: 'POST', headers: { 'X-API-KEY': wtApiKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ q: 'site:' + k, gl: 'vn', hl: 'vi', num: 10 }) });
  const data = await res.json().catch(() => ({}));
  if (data.message === 'Unauthorized.' || data.statusCode === 403 || res.status === 403) return { error: 'API Key sai hoặc hết lượt!' };
  if (!res.ok) return { error: 'Serper lỗi (mã ' + res.status + ')' };
  wtSerperCredits = Math.max(0, wtSerperCredits - (data.credits || 1));
  try { localStorage.setItem('wt_serper_credits_left', wtSerperCredits); } catch (e) {}
  if (typeof wstUpdateAPIUsage === 'function') wstUpdateAPIUsage();
  return { links: (data.organic || []).map(o => o.link) };
}

async function wstIdxStart(k) {
  if (_wstIdxRun) return;
  const src = NTH.readSrc('idxh');
  if (src.mode === 'serper' && !wtApiKey) { toast('Chưa có Serper API Key — thiết lập trước', '#e74c3c'); return; }
  if (src.mode === 'ext' && !src.wid) { toast('Chưa có máy nào chạy tiện ích — bấm 🤖 Tiện ích để kết nối', '#e74c3c'); return; }
  const run = _wstIdxRun = { k, stop: false };
  const msg = t => { const m = document.getElementById('wstIdxHMsg'); if (m && _wstIdxRun === run) m.innerHTML = t; };
  const foot = document.getElementById('wstIdxHFoot');
  if (foot) foot.innerHTML = '<button class="btn btn-outline" onclick="if(_wstIdxRun)_wstIdxRun.stop=true;this.textContent=\'Đang dừng…\'">Dừng</button>';
  msg('⏳ Đang tìm site:' + wst301Esc(k) + (src.mode === 'ext' ? ' bằng tiện ích máy ' + wst301Esc(src.label || '') : ' bằng Serper') + '…');
  let r;
  try { r = await wstIdxFetch(k, src, t => msg('⏳ ' + escHtml(t)), () => run.stop); }
  catch (e) { r = { error: e.message }; }
  _wstIdxRun = null;
  if (r.error) {
    msg('<span style="color:#f85149">❌ ' + escHtml(r.error) + '</span>');
    if (foot) foot.innerHTML = '<button class="btn btn-outline" onclick="wstIdxClose()">Đóng</button><button class="btn btn-primary" onclick="wstIdxOpen(\'' + wst301Esc(k) + '\')">Thử lại</button>';
    return;
  }
  const seen = new Set(), links = [];
  r.links.forEach(u => { const p = _wstPageKey(u); if (!p || seen.has(p)) return; const hh = p.split('/')[0]; if (hh !== k && !hh.endsWith('.' + k)) return; seen.add(p); links.push(String(u).trim()); });
  const hk = _wstPageKey(k);
  const rec = { at: Date.now(), by: src.mode === 'ext' ? 'ext' : 'serper', lab: src.mode === 'ext' ? (src.label || '') : '', n: links.length, more: links.length >= 10, p1: 1, home: links.some(u => _wstPageKey(u) === hk), links: links.slice(0, 100).map(u => { const m = /^https?:\/\/(?:www\.)?([^/?#]+)(.*)$/i.exec(u); return m && m[1].toLowerCase() === k ? (m[2] || '/') : u; }) };
  if (typeof _settings === 'object' && _settings) {
    const m = _settings.idxHost && typeof _settings.idxHost === 'object' ? _settings.idxHost : (_settings.idxHost = {});
    wstIdxFixKeys();
    const sk = wstIdxSk(k);
    const H = Array.isArray(m[sk]) ? m[sk] : (m[sk] = []);
    H.push(rec);
    if (H.length > WST_IDX_KEEP) H.splice(0, H.length - WST_IDX_KEEP);
    try { localStorage.setItem('wt_settings', JSON.stringify(_settings)); } catch (e) {}
    saveAppData();
  }
  wstIdxIcRefresh(k);
  wstIdxReport(k, 0);
}

function wstIdxDiff(k, H, i) {
  const cur = wstIdxLinks(k, H[i]), prev = H[i - 1] ? wstIdxLinks(k, H[i - 1]) : null;
  if (!prev) return null;
  if (!H[i].p1 !== !H[i - 1].p1) return { add: [], lost: [], skip: true };
  const a = new Set(prev.map(_wstPageKey)), b = new Set(cur.map(_wstPageKey));
  return { add: cur.filter(u => !a.has(_wstPageKey(u))), lost: prev.filter(u => !b.has(_wstPageKey(u))) };
}

function wstIdxReport(k, sel) {
  const H = wstIdxHist(k);
  const box = wstIdxOv();
  if (!H.length) { box.innerHTML = wstIdxHead(k, '📊 Báo cáo index') + '<div style="padding:16px">Chưa check lần nào.</div>'; return; }
  const idx = sel == null ? H.length - 1 : H.length - 1 - sel;
  const E = wst301Esc;
  const rows = H.map((x, i) => ({ x, i })).reverse().map(({ x, i }, j) => {
    const d = wstIdxDiff(k, H, i);
    return '<tr data-j="' + j + '" style="cursor:pointer;border-bottom:1px solid var(--t-border);' + (i === idx ? 'background:rgba(56,139,253,.14)' : '') + '" onclick="wstIdxReport(\'' + E(k) + '\',' + j + ')">'
      + '<td style="padding:6px 8px;white-space:nowrap">' + wstIdxWhen(x.at) + '</td>'
      + '<td style="padding:6px 8px;color:var(--t-fg-muted)">' + (x.by === 'ext' ? '🤖 ' + E(x.lab || 'tiện ích') : 'Serper') + '</td>'
      + '<td style="padding:6px 8px;text-align:right;font-weight:700">' + x.n + (x.more ? '+' : '') + '</td>'
      + '<td style="padding:6px 8px;text-align:center;color:' + (x.home ? '#3fb950' : '#f85149') + '">' + (x.home ? '✓ có' : '✗ không') + '</td>'
      + '<td style="padding:6px 8px;white-space:nowrap">' + (d && d.skip ? '<span style="color:var(--t-fg-muted)" title="Lần trước lấy tới 100 link, lần này chỉ trang 1 — không so">—</span>' : d ? '<span style="color:#3fb950">+' + d.add.length + '</span> / <span style="color:#f85149">−' + d.lost.length + '</span>' : '<span style="color:var(--t-fg-muted)">lần đầu</span>') + '</td></tr>';
  }).join('');
  const cur = H[idx], d = wstIdxDiff(k, H, idx), curL = wstIdxLinks(k, cur);
  const addK = new Set(d ? d.add.map(_wstPageKey) : []);
  const hk = _wstPageKey(k);
  const li = (u, cls) => '<div style="padding:3px 0;word-break:break-all;' + (cls === 'add' ? 'color:#3fb950' : cls === 'lost' ? 'color:#f85149;text-decoration:line-through' : '') + '">' + (_wstPageKey(u) === hk ? '🏠 ' : '') + '<a href="' + E(u) + '" target="_blank" rel="noopener" style="color:inherit">' + E(u) + '</a>' + (cls === 'add' ? ' <span style="font-size:10px">mới</span>' : cls === 'lost' ? ' <span style="font-size:10px">mất</span>' : '') + '</div>';
  box.innerHTML = wstIdxHead(k, '📊 Báo cáo index')
    + '<div style="padding:14px 16px;overflow:auto;font-size:13px;flex:1">'
    + '<div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:10px"><div>Lần check <b>' + wstIdxWhen(cur.at) + '</b></div><div>Link đang index: <b>' + cur.n + (cur.more ? '+' : '') + '</b></div><div>Trang chủ: <b style="color:' + (cur.home ? '#3fb950' : '#f85149') + '">' + (cur.home ? '✓ đang index' : '✗ không thấy') + '</b></div>' + (d ? '<div><span style="color:#3fb950">+' + d.add.length + ' mới</span> · <span style="color:#f85149">−' + d.lost.length + ' mất</span> so với ' + wstIdxWhen(H[idx - 1].at) + '</div>' : '') + '</div>'
    + '<table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:12px"><thead><tr style="color:var(--t-fg-muted);text-align:left;border-bottom:1px solid var(--t-border)"><th style="padding:6px 8px">Ngày giờ</th><th style="padding:6px 8px">Nguồn</th><th style="padding:6px 8px;text-align:right">Số link</th><th style="padding:6px 8px;text-align:center">Trang chủ</th><th style="padding:6px 8px">So lần trước</th></tr></thead><tbody>' + rows + '</tbody></table>'
    + '<div style="font-weight:600;margin-bottom:4px">Danh sách link · ' + wstIdxWhen(cur.at) + '</div>'
    + '<div style="font-size:12px">' + (curL.length ? curL.map(u => li(u, addK.has(_wstPageKey(u)) ? 'add' : '')).join('') : '<div style="color:var(--t-fg-muted)">Không có link nào đang index.</div>') + (d ? d.lost.map(u => li(u, 'lost')).join('') : '') + '</div>'
    + '</div><div style="padding:12px 16px;border-top:1px solid var(--t-border);display:flex;justify-content:flex-end;gap:8px"><button class="btn btn-outline" onclick="wstIdxClose()">Đóng</button><button class="btn btn-primary" onclick="wstIdxOpen(\'' + E(k) + '\')">🔎 Check lại</button></div>';
}

function wstB301Opt(id, d, src) {
  const R = WB.rm[id] || {};
  const srcs = d.pool.map(h => '<label class="wb-lb"><input type="radio" name="wbsrc' + id + '" data-src="' + id + '" value="' + wst301Esc(h) + '"' + (wst301Key(h) === wst301Key(src) ? ' checked' : '') + (R[h] !== undefined ? ' disabled' : '') + '> <span>' + wst301Esc(h) + '</span>' + (wst301Key(h) === wst301Key(d.defSrc) ? '<span class="wb-sub">(mặc định)</span>' : '') + (wst301Key(h) === wst301Key(d.A) ? '<span class="wb-sub">(web gốc)</span>' : '') + '</label>').join('');
  const rms = d.rmList.length ? d.rmList.map(k => {
    const on = R[k.h] !== undefined, isSrc = wst301Key(k.h) === wst301Key(src);
    return '<div class="wb-rmr"><label class="wb-lb"' + (isSrc ? ' title="Đang là src của lệnh này — chọn src khác trước nếu muốn gỡ web này"' : '') + '><input type="checkbox" data-rm="' + id + '" data-h="' + wst301Esc(k.h) + '" data-wid="' + k.id + '"' + (on ? ' checked' : '') + (isSrc ? ' disabled' : '') + '> <span>' + wst301Esc(k.h) + '</span>' + (k.root ? '<span class="wb-sub">(web gốc)</span>' : '') + (window.BUD ? BUD.icon(k.id) : '') + wstIdxIc(k.h) + '</label><input type="text" class="wb-in" data-why="' + id + '" data-h="' + wst301Esc(k.h) + '" value="' + wst301Esc(on ? R[k.h] : WST_301_RM) + '"' + (on ? '' : ' disabled') + ' placeholder="Lý do ngắt trỏ"></div>';
  }).join('') : '<div class="wb-sub">Chuỗi chưa có web 301 nào — chưa thể tắt trỏ &amp; xóa src (kể cả web gốc).</div>';
  return '<div class="wb-optg"><div><h4>⚙ Tuỳ chọn src</h4>' + srcs + '</div><div><h4>Tắt trỏ &amp; xóa src</h4>' + rms + '<div class="wb-sub" style="margin-top:4px">Gỡ web gốc: khi Hoàn thành, web 301 đầu tiên còn lại trong chuỗi thành web gốc mới.</div></div></div>';
}

function wstB301Hk(v) {
  return wst301Host(v || '').toLowerCase().replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/^www\./, '');
}

function wstB301Quick() {
  if (typeof dhPick !== 'function') return;
  const live = WB.ids.filter(id => !wstB301Block(id));
  if (!live.length) { toast('⚠️ Không có web nào lên lệnh được', '#f2a154'); return; }
  const empty = live.filter(id => !String(WB.dest[id] || '').trim());
  const tg = empty.length ? empty : live;
  if (!empty.length && !confirm('Tất cả ' + live.length + ' dòng đã có đích. Chọn nhanh sẽ GHI ĐÈ đích của cả ' + live.length + ' dòng?')) return;
  const taken = new Map();
  WB.ids.forEach((x, i) => {
    if (tg.includes(x) || wstB301Block(x)) return;
    const h = wstB301Hk(WB.dest[x]);
    if (h) taken.set(h, '#' + (i + 1) + ' ' + ((wstB301W(x) || {}).brand || ''));
  });
  const labels = tg.map(id => '#' + (WB.ids.indexOf(id) + 1) + ' ' + ((wstB301W(id) || {}).brand || ''));
  dhPick(list => {
    if (!Array.isArray(list) || list.length !== tg.length) return;
    tg.forEach((id, i) => { WB.dest[id] = list[i]; });
    wstB301Draw();
    toast('✓ Đã điền ' + list.length + ' đích từ kho', '#27ae60');
  }, { taken, multi: tg.length, labels });
}

function wstB301Pick(id) {
  if (typeof dhPickTo !== 'function') return;
  const taken = new Map();
  WB.ids.forEach((x, i) => {
    if (String(x) === String(id) || wstB301Block(x)) return;
    const h = wstB301Hk(WB.dest[x]);
    if (h) taken.set(h, '#' + (i + 1) + ' ' + ((wstB301W(x) || {}).brand || ''));
  });
  dhPickTo('wstB301D_' + id, { taken });
}

function wstB301Draw() {
  const bd = document.getElementById('wstB301Bd');
  if (!bd) return;
  const keep = bd.scrollTop;
  const pTa = document.getElementById('wstB301PasteTa'), pMsg = document.getElementById('wstB301PasteMsg');
  const pasteVal = pTa ? pTa.value : '', pasteMsg = pMsg ? pMsg.innerHTML : '';
  document.getElementById('wstB301Step').textContent = '· Bước 1/2: nhập website đích';
  const rows = WB.ids.map((id, i) => {
    const w = wstB301W(id), cur = wstCurrent301Site(w) || w, b = wstB301Block(id);
    const d = b ? null : wstB301D(id);
    const src = d ? wstB301Src(id, d) : '';
    const n = d ? Object.keys(WB.rm[id] || {}).length : 0;
    const open = !!(d && WB.open[id]);
    const team = typeof getTeamLabel === 'function' ? getTeamLabel(w.team || '') : (w.team || '');
    return '<tr class="' + (b ? 'off' : '') + (open ? ' has' : '') + '">'
      + '<td class="wb-sub">' + (i + 1) + '</td>'
      + '<td><b>' + wst301Esc(w.brand || '') + '</b><div class="wb-sub">' + wst301Esc(team) + '</div></td>'
      + '<td><div class="wb-h">' + wst301Esc(wst301Host(cur.url)) + '</div><div class="wb-sub">gốc: ' + wst301Esc(wst301Host(w.url)) + (d ? ' · chuỗi ' + d.kids.length : '') + '</div></td>'
      + '<td>' + (d ? '<div class="wb-srcc"><span style="color:var(--t-fg2)">' + wst301Esc(src) + '</span><span class="wb-sub">' + (wst301Key(src) === wst301Key(d.defSrc) ? 'mặc định' : 'đã đổi') + '</span>' + (n ? '<span class="wb-badge">gỡ ' + n + ' web</span>' : '') + '<button type="button" class="btn btn-outline btn-sm" data-open="' + id + '" style="font-size:11px;padding:2px 8px">⚙ Src / ngắt trỏ ' + (open ? '▾' : '▸') + '</button></div>' : '<span class="wb-sub">—</span>') + '</td>'
      + '<td>' + (d ? '<div class="wb-dest"><input class="wb-in" id="wstB301D_' + id + '" data-d="' + id + '" value="' + wst301Esc(WB.dest[id] || '') + '" placeholder="vd: m.site-moi.com"><button type="button" class="btn btn-sm" title="Chọn URL đích từ Săn domain → Kho của tôi" onclick="wstB301Pick(\'' + id + '\')" style="background:var(--t-muted) !important;color:var(--t-fg) !important;border:1px solid var(--t-border) !important;padding:2px 8px">📦</button></div>' : '<span class="wb-sub">—</span>') + '</td>'
      + '<td data-c="' + id + '" style="font-size:12px"></td></tr>'
      + (open ? '<tr class="opt"><td colspan="6">' + wstB301Opt(id, d, src) + '</td></tr>' : '');
  }).join('');
  bd.innerHTML = '<div class="wb-info">Đang chọn <b style="color:#10b981">' + WB.ids.length + '</b> website, xếp <b>theo thứ tự trên bảng</b>. Nhập đích từng dòng, bấm 📦 để chọn từ Kho của tôi, hoặc dán nhanh cả danh sách. Bấm <b>⚙ Src / ngắt trỏ</b> để đổi src hoặc tắt trỏ &amp; xóa src cho riêng lệnh đó.</div>'
    + '<div class="wb-opts"><select id="wstB301Bot" class="wb-sel"><option value="">— Bot —</option><option>Đóng bot</option><option>Mở bot</option></select><select id="wstB301Vi" class="wb-sel"><option value="">— vi-vn —</option><option>Set vi-vn</option><option>Gỡ vi-vn</option><option>Không set vi-vn</option></select><span class="wb-note">áp cho cả lô</span><button type="button" id="wstB301QuickBtn" class="btn btn-outline btn-sm" style="margin-left:auto" title="Tick nhiều URL trong Kho của tôi, đủ số lệnh thì Áp dụng — điền lần lượt vào các dòng">📦 Chọn nhanh từ kho</button><button type="button" id="wstB301PasteBtn" class="btn btn-outline btn-sm">📋 Dán nhanh danh sách đích</button></div>'
    + '<div id="wstB301Paste" class="wb-paste" style="display:' + (WB.paste ? 'block' : 'none') + '"><textarea id="wstB301PasteTa" placeholder="Mỗi dòng 1 domain đích, theo thứ tự các dòng lên lệnh được bên dưới (bỏ qua dòng mờ)">' + wst301Esc(pasteVal) + '</textarea><div style="display:flex;gap:8px;align-items:center;margin-top:6px"><span id="wstB301PasteMsg" class="wb-note">' + pasteMsg + '</span><button type="button" id="wstB301PasteGo" class="btn btn-sm" style="margin-left:auto;background:#1f6feb !important;color:#fff !important;border:none !important">Điền vào bảng</button></div></div>'
    + '<table class="wb-t"><thead><tr><th style="width:28px">#</th><th style="width:130px">Brand</th><th>URL hiện tại (301) / gốc</th><th style="width:190px">Src</th><th style="width:260px">Website đích</th><th style="width:250px">Kiểm tra</th></tr></thead><tbody>' + rows + '</tbody></table>';
  const q = s => bd.querySelectorAll(s);
  const bot = document.getElementById('wstB301Bot'), vi = document.getElementById('wstB301Vi');
  bot.value = WB.bot; vi.value = WB.vi;
  bot.onchange = () => { WB.bot = bot.value; };
  vi.onchange = () => { WB.vi = vi.value; };
  document.getElementById('wstB301PasteBtn').onclick = () => { WB.paste = !WB.paste; document.getElementById('wstB301Paste').style.display = WB.paste ? 'block' : 'none'; if (WB.paste) document.getElementById('wstB301PasteTa').focus(); };
  document.getElementById('wstB301PasteGo').onclick = wstB301FillPaste;
  document.getElementById('wstB301QuickBtn').onclick = wstB301Quick;
  q('[data-open]').forEach(b => { b.onclick = () => { const id = Number(b.dataset.open); WB.open[id] = !WB.open[id]; wstB301Draw(); }; });
  q('input[data-d]').forEach(i => { i.oninput = () => { WB.dest[Number(i.dataset.d)] = i.value; wstB301Paint(); }; });
  q('input[data-src]').forEach(r => { r.onchange = () => { WB.src[Number(r.dataset.src)] = r.value; wstB301Draw(); }; });
  q('input[data-rm]').forEach(c => {
    c.onchange = () => {
      const id = Number(c.dataset.rm), h = c.dataset.h;
      const R = WB.rm[id] || (WB.rm[id] = {});
      const apply = ok => { if (ok) R[h] = WST_301_RM; else delete R[h]; wstB301Draw(); };
      if (!c.checked) return apply(false);
      if (window.BUD && BUD.warnCut) { c.disabled = true; BUD.warnCut(Number(c.dataset.wid), h).then(ok => apply(!!ok)); return; }
      apply(true);
    };
  });
  q('input[data-why]').forEach(i => { i.oninput = () => { const R = WB.rm[Number(i.dataset.why)] || {}; if (R[i.dataset.h] !== undefined) R[i.dataset.h] = i.value; }; });
  wstB301Paint();
  bd.scrollTop = keep;
}

function wstB301FillPaste() {
  const L = document.getElementById('wstB301PasteTa').value.split('\n').map(x => x.trim()).filter(Boolean);
  const live = WB.ids.filter(id => !wstB301Block(id));
  live.forEach((id, i) => { if (L[i]) WB.dest[id] = L[i]; });
  const msg = L.length === live.length ? '<span style="color:#3fb950">✓ Đã điền ' + L.length + ' dòng</span>' : '<span style="color:#f2a154">⚠ Dán ' + L.length + ' dòng, có ' + live.length + ' web lên lệnh được — đã điền ' + Math.min(L.length, live.length) + ' dòng đầu, kiểm lại bảng</span>';
  wstB301Draw();
  document.getElementById('wstB301PasteMsg').innerHTML = msg;
}

function wstB301Paint() {
  const ft = document.getElementById('wstB301Ft');
  if (!ft) return;
  let ok = 0, warn = 0, err = 0, skip = 0, empty = 0;
  WB.ids.forEach(id => {
    const r = wstB301Check(id), cell = document.querySelector('#wstB301Ov [data-c="' + id + '"]');
    if (cell) cell.innerHTML = '<span style="color:' + WB_COL[r.c] + '">' + wst301Esc(r.t) + '</span>';
    if (r.skip) skip++; else if (r.empty) empty++; else if (r.err) err++; else { ok++; if (r.warn) warn++; }
  });
  const can = ok && !err;
  ft.innerHTML = '<span style="margin-right:auto;font-size:12px;color:var(--t-fg2)">Sẽ tạo <b style="color:#3fb950">' + ok + '</b> lệnh' + (warn ? ' · <b style="color:#f2a154">' + warn + '</b> cần xác nhận' : '') + (err ? ' · <b style="color:var(--t-danger)">' + err + '</b> lỗi (sửa hoặc xoá đích dòng lỗi)' : '') + (empty ? ' · ' + empty + ' chưa nhập' : '') + (skip ? ' · ' + skip + ' bỏ qua' : '') + '</span>'
    + '<button type="button" class="btn btn-outline btn-sm" onclick="wstCloseBulk301Modal()">Hủy bỏ</button>'
    + '<button type="button" class="btn btn-sm" id="wstB301Go"' + (can ? '' : ' disabled') + ' style="background:#238636 !important;color:#fff !important;border:none !important;' + (can ? '' : 'opacity:.5;cursor:not-allowed') + '">Tạo ' + ok + ' lệnh</button>';
  if (can) document.getElementById('wstB301Go').onclick = wstSubmitBulk301;
}

function wstB301Confirm(title, html, okLabel, okBg, onOk) {
  const old = document.getElementById('wstB301Cf');
  if (old) old.remove();
  const o = document.createElement('div');
  o.id = 'wstB301Cf';
  o.style.cssText = 'position:fixed;inset:0;z-index:100020;background:rgba(1,4,9,.6);display:flex;align-items:center;justify-content:center;padding:16px';
  o.innerHTML = '<div style="width:100%;max-width:600px;max-height:88vh;display:flex;flex-direction:column;background:var(--t-subtle);border:1px solid var(--t-border);border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,.7)"><div style="padding:12px 16px;border-bottom:1px solid var(--t-muted);font-weight:700;color:var(--t-fg3)">' + title + '</div><div style="padding:12px 16px;overflow:auto;font-size:13px;color:var(--t-fg2)">' + html + '</div><div style="padding:10px 16px;border-top:1px solid var(--t-muted);display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn btn-outline btn-sm" data-x="no">Quay lại</button><button type="button" class="btn btn-sm" data-x="ok" style="background:' + okBg + ' !important;color:#fff !important;border:none !important">' + okLabel + '</button></div></div>';
  document.body.appendChild(o);
  o.querySelector('[data-x="no"]').onclick = () => o.remove();
  o.querySelector('[data-x="ok"]').onclick = () => { const keep = onOk(o); if (keep !== true) o.remove(); };
  return o;
}

function wstSubmitBulk301() {
  const go = [], warns = [];
  for (const id of WB.ids) {
    const r = wstB301Check(id);
    if (r.skip || r.empty) continue;
    if (r.err) { toast('⚠️ Còn dòng lỗi — sửa trước khi tạo', '#f2a154'); return; }
    go.push(id);
    if (r.warn) warns.push({ id, t: r.t });
  }
  if (!go.length) return;
  if (!warns.length) return wstB301Make(go);
  wstB301Confirm('⚠️ Xác nhận ' + warns.length + ' đích đã / đang được dùng',
    '<div class="wb-note" style="font-size:12px;color:var(--t-fg-muted)">Đồng ý thì vẫn lên lệnh và gắn ⚠️ vào lệnh (giống lệnh lẻ). Bỏ tick dòng nào thì dòng đó không tạo.</div><ul style="list-style:none;padding:0">'
    + warns.map(x => '<li><label style="cursor:pointer"><input type="checkbox" checked data-w="' + x.id + '"> <b>#' + (WB.ids.indexOf(x.id) + 1) + ' ' + wst301Esc(wstB301W(x.id).brand || '') + '</b> → ' + wst301Esc(normalizeUrl(WB.dest[x.id])) + '<div style="margin-left:22px;color:#f2a154;font-size:12px">' + wst301Esc(x.t.replace(/^⚠\s*/, '')) + '</div></label></li>').join('') + '</ul>',
    'Đồng ý, tạo lệnh', '#238636',
    o => {
      const no = [...o.querySelectorAll('input[data-w]')].filter(c => !c.checked).map(c => Number(c.dataset.w));
      const list = go.filter(id => !no.includes(id));
      if (list.length) wstB301Make(list);
    });
}

function wstB301Make(ids) {
  const made = [], fail = [];
  ids.forEach(id => {
    const d = wstB301D(id), dest = normalizeUrl(WB.dest[id]), ex = wstB301Extra(id, d);
    const p = wst301Prep(id, dest, ex);
    if (p.err) { fail.push((wstB301W(id).brand || '') + ': ' + p.err.replace(/^⚠️\s*/, '')); return; }
    const cmd = wst301Push(dest, ex, p);
    p.site.lastUpdatedAt = new Date().toISOString().split('T')[0];
    const sn = (p.site.cmdHistory || []).slice(-1)[0];
    made.push({ id, cmd: cmd.id, snap: sn ? sn.id : '' });
  });
  if (made.length) saveWsTrack(made[0].id);
  WB.made = made;
  WB.skipped = WB.ids.filter(id => !made.some(m => m.id === id));
  WB.copied = {};
  renderWsTrack();
  if (fail.length) alert('Không tạo được:\n' + fail.join('\n'));
  if (made.length) toast('✓ Đã lên ' + made.length + ' lệnh 301 (Đang 301)', '#27ae60');
  wstB301Result();
}

function wstB301Tpl(m) {
  const site = getWstSite(m.id);
  const c = site && (site.redirectCommands || []).find(x => x.id === m.cmd);
  if (!c) return '';
  const d = wst301TemplateData(m.id, c.destUrl, c.id);
  return d && !d.needC ? WST_301_TPL(d, c.bot || '', c.vi || '', d.rm) : '';
}
function wstB301All() { return WB.made.map(m => '"' + wstB301Tpl(m).replace(/"/g, '""') + '"').join('\n'); }

function wstB301Clip(t, then) {
  const done = () => { if (then) then(); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, () => { copyText(t, null); done(); });
  else { copyText(t, null); done(); }
}
function wstB301CopyOne(i) {
  const m = WB.made[i];
  if (!m) return;
  const name = '#' + (i + 1) + ' ' + (wstB301W(m.id) || {}).brand;
  if (WB.copied[m.cmd] && !confirm('Mẫu ' + name + ' đã copy rồi. Copy lại?')) return;
  wstB301Clip(wstB301Tpl(m), () => { WB.copied[m.cmd] = Date.now(); toast('✓ Đã copy mẫu ' + name, '#27ae60'); wstB301Result(); });
}
function wstB301CopyAll() {
  const old = WB.made.map((m, i) => WB.copied[m.cmd] ? '#' + (i + 1) : '').filter(Boolean);
  if (old.length && !confirm('Đã copy trước đó: ' + old.join(', ') + '. Vẫn copy cả lô?')) return;
  wstB301Clip(wstB301All(), () => { const t = Date.now(); WB.made.forEach(m => { WB.copied[m.cmd] = t; }); toast('✓ Đã copy mẫu gộp ' + WB.made.length + ' lệnh', '#27ae60'); wstB301Result(); });
}

function wstB301Result() {
  const bd = document.getElementById('wstB301Bd'), ft = document.getElementById('wstB301Ft');
  if (!bd || !ft) return;
  const keep = bd.scrollTop;
  const n = WB.made.length, nc = WB.made.filter(m => WB.copied[m.cmd]).length;
  document.getElementById('wstB301Step').textContent = '· Bước 2/2: mẫu 301 của cả lô';
  const brand = id => wst301Esc((wstB301W(id) || {}).brand || '');
  const head = '<div class="wb-info">' + (n ? '✓ Đã lên <b>' + n + '</b> lệnh (Đang 301), mỗi web có 1 bản Lịch sử (khôi phục được).' : 'Chưa lên lệnh nào.') + (WB.skipped.length ? ' Không tạo: ' + WB.skipped.map(brand).join(', ') + '.' : '') + '</div>'
    + (n ? '<div class="wb-opts"><span class="wb-note">Chế độ xem:</span><span class="wb-seg"><button type="button" data-v="le" class="' + (WB.view === 'le' ? 'on' : '') + '">Xem lẻ (mỗi lệnh 1 mẫu)</button><button type="button" data-v="gop" class="' + (WB.view === 'gop' ? 'on' : '') + '">Gộp 1 mẫu (mỗi lệnh trong "…")</button></span><span class="wb-note" style="margin-left:auto">Đã copy <b style="color:' + (nc === n ? '#3fb950' : 'var(--t-fg2)') + '">' + nc + '/' + n + '</b></span></div>' : '');
  let body = '';
  if (n && WB.view === 'le') {
    body = '<div class="wb-tpls">' + WB.made.map((m, i) => {
      const site = getWstSite(m.id), c = site && (site.redirectCommands || []).find(x => x.id === m.cmd), dn = !!WB.copied[m.cmd];
      return '<div class="wb-tp' + (dn ? ' done' : '') + '"><div class="wb-tt"><span class="wb-stt">' + (i + 1) + '</span>' + brand(m.id) + (dn ? '<span class="wb-okc">✓ Đã copy</span>' : '') + '<button type="button" class="btn btn-sm" data-cp="' + i + '" style="background:' + (dn ? 'var(--t-muted)' : '#1f6feb') + ' !important;color:' + (dn ? 'var(--t-fg2)' : '#fff') + ' !important;border:none !important;font-size:11px;padding:2px 10px">' + (dn ? '📋 Copy lại' : '📋 Copy') + '</button></div><pre class="wb-pre">' + wst301Esc(wstB301Tpl(m)) + '</pre>' + (c && c.warn && c.warn.length ? '<div class="wb-w">⚠️ ' + wst301Esc(c.warn.join(' · ')) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  } else if (n) {
    body = '<div class="wb-all' + (nc === n ? ' done' : '') + '"><pre class="wb-pre">' + wst301Esc(wstB301All()) + '</pre></div><div class="wb-note" style="margin-top:6px">Thứ tự: ' + WB.made.map((m, i) => '#' + (i + 1) + ' ' + brand(m.id) + (WB.copied[m.cmd] ? ' ✓' : '')).join(' · ') + '. Mỗi lệnh bọc trong một cặp ngoặc kép, nối nhau theo thứ tự bảng.</div>';
  }
  bd.innerHTML = head + body;
  bd.querySelectorAll('[data-v]').forEach(b => { b.onclick = () => { WB.view = b.dataset.v; wstB301Result(); }; });
  bd.querySelectorAll('[data-cp]').forEach(b => { b.onclick = () => wstB301CopyOne(Number(b.dataset.cp)); });
  ft.innerHTML = (n ? '<button type="button" class="btn btn-outline btn-sm" id="wstB301Back" style="margin-right:auto" title="Gỡ các lệnh vừa tạo (chưa ai xử lý) rồi quay lại bước 1, giữ nguyên đích / src / ngắt trỏ đã nhập">← Quay lại sửa lệnh</button>' : '')
    + '<button type="button" class="btn btn-outline btn-sm" onclick="wstCloseBulk301Modal()">Đóng</button>'
    + (n && WB.view === 'gop' ? '<button type="button" class="btn btn-sm" id="wstB301CpAll" style="background:' + (nc === n ? 'var(--t-muted)' : '#1f6feb') + ' !important;color:' + (nc === n ? 'var(--t-fg2)' : '#fff') + ' !important;border:none !important">' + (nc === n ? '📋 Copy lại mẫu gộp' : '📋 Copy mẫu gộp (' + n + ' lệnh)') + '</button>' : '');
  const ca = document.getElementById('wstB301CpAll');
  if (ca) ca.onclick = wstB301CopyAll;
  const bk = document.getElementById('wstB301Back');
  if (bk) bk.onclick = wstB301Back;
  bd.scrollTop = keep;
}

function wstB301Back() {
  const n = WB.made.length, nc = WB.made.filter(m => WB.copied[m.cmd]).length;
  if (!n) return wstB301Draw();
  const can = WB.made.filter(m => { const s = getWstSite(m.id); return s && (s.redirectCommands || []).some(c => c.id === m.cmd && c.status === 'Đang 301'); }).length;
  if (!confirm('Gỡ ' + can + ' lệnh 301 vừa tạo' + (can < n ? ' (' + (n - can) + ' lệnh đã hoàn thành / hủy, giữ nguyên)' : '') + ' và quay lại bước 1 để sửa?\n\nĐích / src / ngắt trỏ đã nhập được giữ nguyên, sửa xong bấm Tạo lệnh lại.' + (nc ? '\n\n⚠️ Đã copy ' + nc + ' mẫu — mẫu đã copy sẽ không còn đúng, đừng gửi nữa.' : ''))) return;
  const keep = [], ids = [];
  WB.made.forEach(m => {
    const site = getWstSite(m.id);
    const i = site ? (site.redirectCommands || []).findIndex(c => c.id === m.cmd) : -1;
    if (i < 0 || site.redirectCommands[i].status !== 'Đang 301') { keep.push(m); return; }
    site.redirectCommands.splice(i, 1);
    if (m.snap) site.cmdHistory = (site.cmdHistory || []).filter(h => h.id !== m.snap);
    ids.push(m.id);
  });
  if (ids.length) saveWsTrack(ids[0]);
  renderWsTrack();
  WB.copied = {};
  WB.made = [];
  if (keep.length) toast('↩ Đã gỡ ' + ids.length + ' lệnh. ⚠️ ' + keep.length + ' lệnh đã được hoàn thành / hủy nên không gỡ: ' + keep.map(m => (wstB301W(m.id) || {}).brand || '').join(', '), '#f2a154', 6000);
  else toast('↩ Đã gỡ ' + ids.length + ' lệnh — sửa rồi bấm Tạo lệnh lại', '#1f6feb', 3500);
  wstB301Draw();
}

function wstExecuteBulk301() {
  const mode = document.getElementById('wstBulk301Select')?.value || 'create';
  if (mode === 'create') wstOpenBulk301Modal();
  else if (mode === 'complete') wstB301Act('complete');
  else if (mode === 'cancel') wstB301Act('cancel');
  else if (mode === 'check') wst301BulkOpen();
}

function wstB301Act(kind) {
  wstB301Css();
  const isDone = kind === 'complete';
  const L = [], none = [], mg = [];
  wstB301Ids().forEach(id => {
    const w = wstB301W(id), site = getWstSite(id);
    const c = site && (site.redirectCommands || []).find(x => x.status === 'Đang 301');
    if (!c) { none.push(w.brand || ''); return; }
    if (isDone && c.type === 'merge') { mg.push(w.brand || ''); return; }
    L.push({ id, c, w });
  });
  if (!L.length) { toast('⚠️ Không có lệnh 301 nào đang chạy ở các web đã chọn' + (mg.length ? ' (lệnh gộp site phải hoàn thành ở từng web)' : ''), '#e74c3c', 3500); return; }
  const esc = wst301Esc;
  wstB301Confirm(isDone ? '✔ Hoàn thành ' + L.length + ' lệnh 301' : '🗑 Hủy ' + L.length + ' lệnh 301 đang chạy',
    '<div style="font-size:12px;color:var(--t-fg-muted)">' + (isDone ? 'Chạy đúng như bấm ✔ ở từng web: ghi đích vào chuỗi 301 (brand giữ nguyên), áp dụng tắt trỏ &amp; xóa src / lấy domain nếu lệnh có, lưu Lịch sử để khôi phục.' : 'Chạy đúng như bấm 🗑 ở từng web: rút lệnh khỏi chuỗi 301, có ghi Lịch sử (khôi phục được).') + '</div>'
    + '<ul>' + L.map((x, i) => '<li>#' + (i + 1) + ' <b>' + esc(x.w.brand || '') + '</b>: ' + esc(wst301Host((wstCurrent301Site(x.w) || x.w).url)) + ' → <span style="color:var(--t-accent)">' + esc(normalizeUrl(x.c.destUrl)) + '</span>' + (x.c.type === 'merge' ? ' <span style="color:#a371f7">(gộp site)</span>' : '') + (x.c.rm && x.c.rm.length ? ' <span style="color:#f2a154">+ gỡ ' + x.c.rm.map(r => esc(r.h)).join(', ') + '</span>' : '') + '</li>').join('') + '</ul>'
    + (none.length ? '<div style="font-size:12px;color:var(--t-fg-muted);margin-top:8px">Không có lệnh Đang 301 (bỏ qua): ' + none.map(esc).join(', ') + '</div>' : '')
    + (mg.length ? '<div style="font-size:12px;color:#a371f7;margin-top:4px">Lệnh gộp site 🔀 bỏ qua — hoàn thành ở từng web: ' + mg.map(esc).join(', ') + '</div>' : ''),
    isDone ? 'Hoàn thành ' + L.length + ' lệnh' : 'Hủy ' + L.length + ' lệnh', isDone ? '#238636' : '#da3633',
    () => {
      const T = toast, prev = _wst301ActiveSiteId;
      let n = 0;
      toast = function () {};
      try {
        L.forEach(x => {
          _wst301ActiveSiteId = x.id;
          if (isDone) { wstCompleteRedirect301(x.c.id); if (x.c.status === 'Hoàn thành') n++; }
          else { wstCancelRedirect301(x.c.id); const s = getWstSite(x.id); if (!s || !(s.redirectCommands || []).some(c => c.id === x.c.id)) n++; }
        });
      } finally { toast = T; _wst301ActiveSiteId = prev; }
      renderWsTrack();
      if (typeof renderWebsites === 'function') renderWebsites();
      toast((isDone ? '✓ Đã hoàn thành ' : '✓ Đã hủy ') + n + '/' + L.length + ' lệnh 301', isDone ? '#27ae60' : '#e74c3c', 3500);
    });
}

// =====================================================================
// STAFF MANAGEMENT (Quản lý Nhân viên & Phân quyền)
// =====================================================================
function renderStaffList() {
  const tbody = document.getElementById('staffTbody');
  if (!tbody) return;
  tbody.innerHTML = staffProfiles.map((s, idx) => {
    const perms = [];
    if(s.permissions.viewWebsites) perms.push('Truy cập web');
    if(s.permissions.editWebsites) perms.push('Sửa web');
    if(s.permissions.finance) perms.push('Tài chính');
    if(s.permissions.tools) perms.push('Tools');
    if(s.permissions.seowriter) perms.push('SEO');
    
    const permColors = {
      'Truy cập web': {bg: '#1f6feb20', color: 'var(--t-accent)', border: '#1f6feb40'},
      'Sửa web': {bg: '#d2992220', color: '#e3b341', border: '#d2992240'},
      'Tài chính': {bg: '#8957e520', color: 'var(--t-done2)', border: '#8957e540'},
      'Tools': {bg: '#23863620', color: 'var(--t-success)', border: '#2ea04340'},
      'SEO': {bg: '#bf398920', color: '#f778ba', border: '#bf398940'},
    };
    const permHtml = perms.length > 0 
      ? perms.map(p => {
          const c = permColors[p] || {bg: 'var(--t-border)', color: 'var(--t-fg)', border: 'var(--t-border)'};
          return `<span style="display:inline-block;padding:2px 8px;border-radius:10px;background:${c.bg};color:${c.color};border:1px solid ${c.border};font-size:11px;margin:2px 2px;white-space:nowrap">${p}</span>`;
        }).join('')
      : `<span style="font-size:12px;color:var(--text-muted);font-style:italic">Không có quyền</span>`;

    const statusHtml = s.status === 'Hoạt động' 
      ? `<span style="display:inline-block;padding:4px 10px;border-radius:12px;background:#23863620;color:var(--t-success);border:1px solid #2ea04340;font-size:11px;font-weight:600">Hoạt động</span>` 
      : `<span style="display:inline-block;padding:4px 10px;border-radius:12px;background:#da363320;color:#ff7b72;border:1px solid #da363340;font-size:11px;font-weight:600">Khóa</span>`;

    const avatarLetter = (s.fullName || s.username || '?').charAt(0).toUpperCase();

    return `
      <tr style="border-bottom:1px solid var(--t-border); transition:background 0.2s" onmouseover="this.style.background='var(--t-subtle3)'" onmouseout="this.style.background=''">
        <td style="padding:12px 10px;">
          <div style="display:flex;align-items:center;gap:12px">
            <div style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg, #7c5cff, #4a34b2);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:bold;font-size:16px;flex-shrink:0">
              ${avatarLetter}
            </div>
            <div style="font-weight:600;color:var(--t-fg);font-size:14px">${s.username}</div>
          </div>
        </td>
        <td style="padding:12px 10px;color:var(--t-fg-muted);font-size:13px">${s.fullName || '-'}</td>
        <td style="padding:12px 10px;text-align:center">${statusHtml}</td>
        <td style="padding:12px 10px;">
          <div style="display:flex;flex-wrap:wrap;gap:4px">
            ${permHtml}
          </div>
        </td>
        <td style="padding:12px 10px;text-align:right">
          <button class="btn btn-sm" onclick="editStaff(${idx})" style="background:var(--t-muted);color:var(--t-fg);border:1px solid var(--t-border);border-radius:6px;transition:0.2s;padding:6px 12px" onmouseover="this.style.background='var(--t-border)';this.style.color='#fff'" onmouseout="this.style.background='var(--t-muted)';this.style.color='#c9d1d9'" title="Chỉnh sửa">
            ✏️ Sửa
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function openStaffModal(idx = -1) {
  const modal = document.getElementById('staffModal');
  if (!modal) return;
  modal.style.display = 'flex';
  const idxInput = document.getElementById('staff_edit_idx');
  const userInp = document.getElementById('staff_username');
  const passInp = document.getElementById('staff_password');
  const nameInp = document.getElementById('staff_fullname');
  const statusInp = document.getElementById('staff_status');
  
  const p_view = document.getElementById('perm_view_websites');
  const p_edit = document.getElementById('perm_edit_websites');
  const p_fin = document.getElementById('perm_finance');
  const p_tools = document.getElementById('perm_tools');
  const p_seo = document.getElementById('perm_seowriter');
  
  idxInput.value = idx;
  if (idx >= 0 && staffProfiles[idx]) {
    const s = staffProfiles[idx];
    document.getElementById('staffModalTitle').innerHTML = '✎ Sửa nhân viên';
    userInp.value = s.username;
    userInp.disabled = true; // Không cho đổi username
    passInp.value = '';
    passInp.placeholder = 'Để trống = giữ mật khẩu cũ';
    nameInp.value = s.fullName || '';
    statusInp.value = s.status || 'Hoạt động';
    p_view.checked = !!s.permissions.viewWebsites;
    p_edit.checked = !!s.permissions.editWebsites;
    p_fin.checked = !!s.permissions.finance;
    p_tools.checked = !!s.permissions.tools;
    p_seo.checked = !!s.permissions.seowriter;
  } else {
    document.getElementById('staffModalTitle').innerHTML = '➕ Thêm nhân viên';
    userInp.value = '';
    userInp.disabled = false;
    passInp.value = '';
    passInp.placeholder = 'Mật khẩu đăng nhập';
    nameInp.value = '';
    statusInp.value = 'Hoạt động';
    p_view.checked = false;
    p_edit.checked = false;
    p_fin.checked = false;
    p_tools.checked = false;
    p_seo.checked = false;
  }
  modal.style.display = 'flex';
}

function closeStaffModal() {
  document.getElementById('staffModal').style.display = 'none';
}

function editStaff(idx) {
  openStaffModal(idx);
}

function saveStaffProfile(pwDone) {
  const idx = parseInt(document.getElementById('staff_edit_idx').value);
  const username = document.getElementById('staff_username').value.trim();
  const password = document.getElementById('staff_password').value.trim();
  const fullName = document.getElementById('staff_fullname').value.trim();
  const status = document.getElementById('staff_status').value;
  
  const isNew = !(idx >= 0 && staffProfiles[idx]);
  if (!username || (isNew && !password && !pwDone)) {
    alert(isNew ? 'Vui lòng nhập Tên đăng nhập và Mật khẩu' : 'Vui lòng nhập Tên đăng nhập');
    return;
  }
  if (isNew && staffProfiles.some(s => s.username === username)) { alert('Tên đăng nhập đã tồn tại!'); return; }
  if (isNew && username.toLowerCase() === 'admin') { alert('Tên đăng nhập không hợp lệ'); return; }
  if (password) {
    fetch('/api/auth/staff-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: username, pass: password }) })
      .then(r => r.json().catch(() => ({})).then(d => {
        if (!r.ok) { alert('Không lưu được mật khẩu nhân viên: ' + ((d && d.error) || r.status)); return; }
        document.getElementById('staff_password').value = '';
        saveStaffProfile(true);
      }))
      .catch(e => alert('Lỗi mạng: ' + e.message));
    return;
  }
  
  const perms = {
    viewWebsites: document.getElementById('perm_view_websites').checked,
    editWebsites: document.getElementById('perm_edit_websites').checked,
    finance: document.getElementById('perm_finance').checked,
    tools: document.getElementById('perm_tools').checked,
    seowriter: document.getElementById('perm_seowriter').checked
  };
  
  if (idx >= 0 && staffProfiles[idx]) {
    delete staffProfiles[idx].password;
    staffProfiles[idx].fullName = fullName;
    staffProfiles[idx].status = status;
    staffProfiles[idx].permissions = perms;
  } else {
    if (staffProfiles.some(s => s.username === username)) {
      alert('Tên đăng nhập đã tồn tại!');
      return;
    }
    if (username.toLowerCase() === 'admin') {
      alert('Tên đăng nhập không hợp lệ');
      return;
    }
    staffProfiles.push({
      id: 'staff_' + Date.now(),
      username,
      fullName,
      status,
      permissions: perms
    });
  }
  
  saveAppData();
  renderStaffList();
  closeStaffModal();
  if(typeof toast==='function') toast('Đã lưu thông tin nhân viên', '#27ae60');
}

// --- TAGS LOGIC ---
function initTagsUI() {
  const input = document.getElementById('wf_tag_input');
  if(!input) return;
  input.addEventListener('input', handleTagInput);
  input.addEventListener('focus', handleTagInput);
  input.addEventListener('keydown', (e) => {
    if(e.key === 'Enter') {
      e.preventDefault();
      const val = input.value.trim();
      if(val) {
        addTag(val);
      }
    }
  });
  
  document.addEventListener('click', (e) => {
    const sugg = document.getElementById('wf_tag_suggestions');
    const container = document.getElementById('wf_tags_container');
    if(sugg && container && !container.contains(e.target) && !sugg.contains(e.target)) {
      sugg.style.display = 'none';
    }
  });
}

function getAllAvailableTags() {
  const tags = new Set();
  websites.forEach(w => {
    if(w.tags && Array.isArray(w.tags)) {
      w.tags.forEach(t => tags.add(t));
    }
  });
  return Array.from(tags);
}

function handleTagInput() {
  const val = document.getElementById('wf_tag_input').value.trim().toLowerCase();
  const sugg = document.getElementById('wf_tag_suggestions');
  const available = getAllAvailableTags();
  
  let matches = available.filter(t => t.toLowerCase().includes(val) && !_currentFormTags.includes(t));
  
  let html = '';
  matches.forEach(t => {
    html += `<div class="tag-sugg-item" onclick="addTag('${t.replace(/'/g, "\\'")}')" onmouseover="this.style.background='var(--t-border)'" onmouseout="this.style.background='transparent'" style="padding:6px 10px;cursor:pointer;color:var(--t-fg);border-bottom:1px solid var(--t-border);transition:background 0.2s;">${t}</div>`;
  });
  
  const rawVal = document.getElementById('wf_tag_input').value.trim();
  if(rawVal && !available.find(t => t.toLowerCase() === rawVal.toLowerCase()) && !_currentFormTags.find(t => t.toLowerCase() === rawVal.toLowerCase())) {
    html += `<div class="tag-sugg-item" onclick="addTag('${rawVal.replace(/'/g, "\\'")}')" onmouseover="this.style.background='var(--t-border)'" onmouseout="this.style.background='transparent'" style="padding:6px 10px;cursor:pointer;color:var(--t-accent);transition:background 0.2s;">+ Tạo tag: <b>${rawVal}</b></div>`;
  }
  
  if(html) {
    sugg.innerHTML = html;
    sugg.style.display = 'block';
  } else {
    sugg.style.display = 'none';
  }
}

function addTag(tag) {
  if(!_currentFormTags.includes(tag)) {
    _currentFormTags.push(tag);
    if (typeof renderCurrentTags === 'function') renderCurrentTags();
  }
  document.getElementById('wf_tag_input').value = '';
  document.getElementById('wf_tag_input').focus();
  document.getElementById('wf_tag_suggestions').style.display = 'none';
}

function removeTag(tag) {
  _currentFormTags = _currentFormTags.filter(t => t !== tag);
  if (typeof renderCurrentTags === 'function') renderCurrentTags();
}

function renderCurrentTags() {
  const container = document.getElementById('wf_tags_container');
  if(!container) return;
  const inputEl = document.getElementById('wf_tag_input');
  
  // Xóa các tag cũ (chỉ giữ lại input)
  Array.from(container.children).forEach(child => {
    if(child.id !== 'wf_tag_input') container.removeChild(child);
  });
  
  _currentFormTags.forEach(t => {
    const pill = document.createElement('div');
    pill.style.cssText = 'background:#1f6feb;color:#ffffff;padding:2px 8px;border-radius:12px;font-size:11px;display:flex;align-items:center;gap:6px;font-weight:500;';
    pill.innerHTML = `<span>${t}</span><span style="cursor:pointer;font-weight:bold;font-size:14px;line-height:1;opacity:0.8;" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.8'" onclick="removeTag('${t.replace(/'/g, "\\'")}')">&times;</span>`;
    container.insertBefore(pill, inputEl);
  });
}

document.addEventListener('DOMContentLoaded', initTagsUI);

// --- TAGS LOGIC FOR EDIT MODAL ---
let _weFormTags = [];

function initWeTagsUI() {
  const input = document.getElementById('we_tag_input');
  if(!input) return;
  input.addEventListener('input', handleWeTagInput);
  input.addEventListener('focus', handleWeTagInput);
  input.addEventListener('keydown', (e) => {
    if(e.key === 'Enter') {
      e.preventDefault();
      const val = input.value.trim();
      if(val) {
        addWeTag(val);
      }
    }
  });
  
  document.addEventListener('click', (e) => {
    const sugg = document.getElementById('we_tag_suggestions');
    const container = document.getElementById('we_tags_container');
    if(sugg && container && !container.contains(e.target) && !sugg.contains(e.target)) {
      sugg.style.display = 'none';
    }
  });
}

function handleWeTagInput() {
  const val = document.getElementById('we_tag_input').value.trim().toLowerCase();
  const sugg = document.getElementById('we_tag_suggestions');
  const available = getAllAvailableTags();
  
  let matches = available.filter(t => t.toLowerCase().includes(val) && !_weFormTags.includes(t));
  
  let html = '';
  matches.forEach(t => {
    html += `<div class="tag-sugg-item" onclick="addWeTag('${t.replace(/'/g, "\\'")}')" onmouseover="this.style.background='var(--t-border)'" onmouseout="this.style.background='transparent'" style="padding:6px 10px;cursor:pointer;color:var(--t-fg);border-bottom:1px solid var(--t-border);transition:background 0.2s;">${t}</div>`;
  });
  
  const rawVal = document.getElementById('we_tag_input').value.trim();
  if(rawVal && !available.find(t => t.toLowerCase() === rawVal.toLowerCase()) && !_weFormTags.find(t => t.toLowerCase() === rawVal.toLowerCase())) {
    html += `<div class="tag-sugg-item" onclick="addWeTag('${rawVal.replace(/'/g, "\\'")}')" onmouseover="this.style.background='var(--t-border)'" onmouseout="this.style.background='transparent'" style="padding:6px 10px;cursor:pointer;color:var(--t-accent);transition:background 0.2s;">+ Tạo tag: <b>${rawVal}</b></div>`;
  }
  
  if(html) {
    sugg.innerHTML = html;
    sugg.style.display = 'block';
  } else {
    sugg.style.display = 'none';
  }
}

function addWeTag(tag) {
  if(!_weFormTags.includes(tag)) {
    _weFormTags.push(tag);
    if (typeof renderWeTags === 'function') renderWeTags();
  }
  document.getElementById('we_tag_input').value = '';
  document.getElementById('we_tag_input').focus();
  document.getElementById('we_tag_suggestions').style.display = 'none';
}

function removeWeTag(tag) {
  _weFormTags = _weFormTags.filter(t => t !== tag);
  if (typeof renderWeTags === 'function') renderWeTags();
}

function renderWeTags() {
  const container = document.getElementById('we_tags_container');
  if(!container) return;
  const inputEl = document.getElementById('we_tag_input');
  
  Array.from(container.children).forEach(child => {
    if(child.id !== 'we_tag_input') container.removeChild(child);
  });
  
  _weFormTags.forEach(t => {
    const pill = document.createElement('div');
    pill.style.cssText = 'background:#1f6feb;color:#ffffff;padding:2px 8px;border-radius:12px;font-size:11px;display:flex;align-items:center;gap:6px;font-weight:500;';
    pill.innerHTML = `<span>${t}</span><span style="cursor:pointer;font-weight:bold;font-size:14px;line-height:1;opacity:0.8;" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.8'" onclick="removeWeTag('${t.replace(/'/g, "\\'")}')">&times;</span>`;
    container.insertBefore(pill, inputEl);
  });
}
// --- END TAGS LOGIC FOR EDIT MODAL ---
