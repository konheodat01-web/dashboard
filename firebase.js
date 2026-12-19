(function () {
  const SPACES = {
    main: {
      label: '',
      config: {
        apiKey: "AIzaSyCmSa2SCBqEZ2-1itjClGzr3dyMalKDdg0",
        authDomain: "haihieu-tracker.firebaseapp.com",
        databaseURL: "https://haihieu-tracker-default-rtdb.asia-southeast1.firebasedatabase.app",
        projectId: "haihieu-tracker",
        storageBucket: "haihieu-tracker.firebasestorage.app",
        messagingSenderId: "369472069929",
        appId: "1:369472069929:web:4fff450161c9ef018b5738"
      }
    },
    s01: {
      label: 'konheodat2001@gmail.com',
      emails: ['konheodat2001@gmail.com'],
      config: {
        apiKey: "AIzaSyBE6IQl3ORuKNxsGW-WC6dRXwfNGfqV2GY",
        authDomain: "nthieucloud-dashboard.firebaseapp.com",
        databaseURL: "https://nthieucloud-dashboard-default-rtdb.asia-southeast1.firebasedatabase.app",
        projectId: "nthieucloud-dashboard",
        storageBucket: "nthieucloud-dashboard.firebasestorage.app",
        messagingSenderId: "743636961461",
        appId: "1:743636961461:web:a8c1bd43e9199a33b8d6fc"
      }
    },
    s02: {
      label: 'nguyenhieu7406@gmail.com',
      emails: ['nguyenhieu7406@gmail.com'],
      config: {
        apiKey: "AIzaSyBjPmAvPy3pXRqONzMpDQFeyAKCZb5TZ8c",
        authDomain: "nthieucloud-s02.firebaseapp.com",
        databaseURL: "https://nthieucloud-s02-default-rtdb.asia-southeast1.firebasedatabase.app",
        projectId: "nthieucloud-s02",
        storageBucket: "nthieucloud-s02.firebasestorage.app",
        messagingSenderId: "280070531691",
        appId: "1:280070531691:web:e14ba94a34103a46e29f2e"
      }
    },
    s03: {
      label: 'vuhao110699@gmail.com',
      emails: ['vuhao110699@gmail.com'],
      config: {
        apiKey: "AIzaSyDxdc7n-qzrc7CopO9kVergHtmQ04rIVgw",
        authDomain: "nthieucloud-s03.firebaseapp.com",
        databaseURL: "https://nthieucloud-s03-default-rtdb.asia-southeast1.firebasedatabase.app",
        projectId: "nthieucloud-s03",
        storageBucket: "nthieucloud-s03.firebasestorage.app",
        messagingSenderId: "234668082596",
        appId: "1:234668082596:web:75ebf60d340cedafd02d31"
      }
    }
  };
  const KEEP = ['dash-theme', 'nt_space', 'nt_space_data', 'sx_collapsed', 'tk_done_open', 'recur_done_open', 'it_done_open', 'wst_mode'];
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };

  function wipeLocal(note, space) {
    try { Object.keys(localStorage).forEach((k) => { if (!KEEP.includes(k)) localStorage.removeItem(k); }); } catch (e) {}
    if (space !== 'main') ['wt_websites', 'wt_tasks', 'wt_links'].forEach((k) => lsSet(k, '[]'));
    try { sessionStorage.clear(); if (note) sessionStorage.setItem('nt_switch_email', note); } catch (e) {}
    try { indexedDB.deleteDatabase('WTBackupDB'); indexedDB.deleteDatabase('DashboardBackupDB'); } catch (e) {}
  }

  let sp = lsGet('nt_space') || 'main';
  if (!SPACES[sp] || !SPACES[sp].config) sp = 'main';
  if ((lsGet('nt_space_data') || 'main') !== sp) {
    wipeLocal('', sp);
    lsSet('nt_space_data', sp);
  }

  window.NT_SPACE = sp;
  window.NT_SPACE_LABEL = SPACES[sp].label || '';
  window.NT_CID = sp === 'main' ? '' : '000' + sp.slice(1);
  window.ntSpaceOfEmail = function (email) {
    const e = String(email || '').trim().toLowerCase();
    for (const k of Object.keys(SPACES)) {
      if (k !== 'main' && (SPACES[k].emails || []).some((x) => x.toLowerCase() === e)) return k;
    }
    return 'main';
  };
  window.ntSpaceReady = (k) => !!(SPACES[k] && SPACES[k].config);
  window.NT_ADMIN_FB = 'admin@nthieucloud.shop';
  window.ntSpaceList = () => Object.keys(SPACES).filter((k) => SPACES[k].config).map((k) => ({ k, label: k === 'main' ? 'konheodat01@gmail.com' : SPACES[k].label }));
  window.ntSwitchSpace = function (k, email) {
    wipeLocal(email || '-', k);
    lsSet('nt_space', k === 'main' ? null : k);
    lsSet('nt_space_data', k);
    window.location.reload();
  };

  const SESS = 'nt_sess';
  const of = window.fetch.bind(window);
  let renewing = null, warned = false;
  window.ntToken = () => lsGet(SESS) || '';
  window.ntLogin = function (payload) {
    return of('/api/auth/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload || {}) })
      .then((r) => r.json().catch(() => ({})).then((d) => {
        if (r.ok && d.token) { lsSet(SESS, d.token); window._ntFbToken = d.fbToken || ''; return true; }
        console.warn('Xác minh phiên máy chủ thất bại:', d.error || r.status);
        return false;
      }))
      .catch((e) => { console.warn('Xác minh phiên máy chủ thất bại:', e); return false; });
  };
  window.ntFbSignIn = () => (window._ntFbToken ? firebase.auth().signInWithCustomToken(window._ntFbToken) : Promise.reject(new Error('máy chủ chưa cấp vé Firebase')));
  window.ntLoginGoogle = (u) => Promise.resolve(u && u.getIdToken ? u.getIdToken() : '')
    .then((t) => (t ? window.ntLogin({ idToken: t }) : false)).catch(() => false);
  function renew() {
    if (!renewing) {
      renewing = Promise.resolve().then(() => {
        const u = window.firebase && firebase.auth && firebase.auth().currentUser;
        return u ? window.ntLoginGoogle(u) : false;
      }).catch(() => false);
    }
    return renewing;
  }
  function withAuth(input, init) {
    init = Object.assign({}, init);
    const h = new Headers(init.headers || (typeof input !== 'string' && input && input.headers) || {});
    if (sp !== 'main') h.set('X-NT-Space', sp);
    const t = window.ntToken();
    if (t) h.set('X-NT-Token', t);
    init.headers = h;
    return init;
  }
  function warn() {
    if (warned) return;
    warned = true;
    const msg = '🔒 Phiên bảo mật máy chủ đã hết hạn — đăng xuất rồi đăng nhập lại để dùng các tính năng gọi máy chủ.';
    if (typeof window.toast === 'function') window.toast(msg, '#e74c3c'); else console.warn(msg);
  }
  window.fetch = async function (input, init) {
    let api = false;
    try {
      const u = new URL(typeof input === 'string' ? input : (input && input.url) || '', location.href);
      api = u.origin === location.origin && u.pathname.startsWith('/api/') && u.pathname !== '/api/auth/session';
    } catch (e) {}
    if (!api) return of(input, init);
    if (!window.ntToken()) await renew();
    let r = await of(input, withAuth(input, init));
    if (r.status === 401 && r.headers.get('X-NT-Auth') === '1') {
      lsSet(SESS, null);
      if (typeof input === 'string' && await renew() && window.ntToken()) r = await of(input, withAuth(input, init));
      if (r.status === 401 && r.headers.get('X-NT-Auth') === '1') warn();
    }
    return r;
  };

  document.addEventListener('DOMContentLoaded', () => {
    const anchor = document.getElementById('loginStatusText');
    if (!anchor) return;
    let sw = '';
    try { sw = sessionStorage.getItem('nt_switch_email') || ''; } catch (e) {}
    if (sp === 'main' && !sw) return;
    const el = document.createElement('div');
    el.id = 'ntSpaceNote';
    el.style.cssText = 'font-size:12px;line-height:1.5;margin-top:10px;padding:8px 10px;border-radius:10px;background:rgba(88,166,255,.12);border:1px solid rgba(88,166,255,.35);color:#cfe3ff;text-align:center';
    el.textContent = sw === '-'
      ? 'Dữ liệu của ' + (sp === 'main' ? 'konheodat01@gmail.com' : SPACES[sp].label) + ' — đăng nhập bằng nick admin (mật khẩu) hoặc Google của tài khoản này.'
      : sp === 'main'
      ? 'Đã chuyển về không gian chính — bấm "Đăng nhập bằng Google" một lần nữa để vào.'
      : (sw ? 'Đã chuyển sang không gian riêng của ' + SPACES[sp].label + ' — bấm "Đăng nhập bằng Google" một lần nữa để vào.'
            : 'Không gian riêng: ' + SPACES[sp].label);
    anchor.parentNode.insertBefore(el, anchor);
  });

  try {
    firebase.initializeApp(SPACES[sp].config);
    window._fbDb = firebase.database();
    window._fbReady = false;
    const off = firebase.auth().onAuthStateChanged(() => { window._fbReady = true; off(); });
    console.log('Firebase v8 ready', sp);
  } catch (e) {
    console.warn('Firebase init failed:', e);
    window._fbReady = false;
  }
})();
