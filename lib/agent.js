const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

let DIR = process.env.AGENT_DIR || path.join(__dirname, "..", "data", "agent");
const ONLINE = 45000;
const Q_TTL = 15 * 60000;
const RUN_TTL = 15 * 60000;
const NC_TTL = 35 * 60000;
const NC_URL = /^https:\/\/(www\.)?namecheap\.com\/domains\/registration\/results(\.aspx|\/)?\?/i;
const KEEP = 10 * 60000;
const MAX_JOBS = 500;
const DEF = { dmin: 6, dmax: 12 };
const spaces = new Map();

const sha = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
const str = (v, n) => String(v == null ? "" : v).slice(0, n);
const int = (v, d, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const skey = (space) => space || "main";
const SKEY = /^[a-z0-9_-]{1,40}$/i;

function sp(space) {
  const k = skey(space);
  if (spaces.has(k)) return spaces.get(k);
  let workers = {};
  try { workers = JSON.parse(fs.readFileSync(path.join(DIR, k + ".json"), "utf8")).workers || {}; } catch (e) {}
  const s = { k, workers, jobs: new Map(), live: {}, wait: {} };
  spaces.set(k, s);
  return s;
}

function save(s) {
  fs.mkdirSync(DIR, { recursive: true });
  const f = path.join(DIR, s.k + ".json");
  fs.writeFileSync(f + ".tmp", JSON.stringify({ workers: s.workers }));
  fs.renameSync(f + ".tmp", f);
}

const cfgOf = (w) => Object.assign({}, DEF, w.cfg || {});

function view(s, w) {
  const l = s.live[w.wid] || {};
  const busy = [...s.jobs.values()].find((j) => j.wid === w.wid && j.st === "run");
  const q = [...s.jobs.values()].filter((j) => j.wid === w.wid && j.st === "q").length;
  return {
    wid: w.wid, label: w.label, at: w.at, by: w.by || "", paused: !!w.paused, cfg: cfgOf(w),
    online: !!(l.last && Date.now() - l.last < ONLINE), last: l.last || w.seen || 0, ver: l.ver || w.ver || "",
    captcha: !!l.captcha, msg: l.msg || "", busy: busy ? { id: busy.id, q: busy.q, prog: busy.prog || "" } : null, queue: q,
  };
}

function sweep(s) {
  const now = Date.now();
  for (const j of s.jobs.values()) {
    if (j.st === "q" && now - j.at > Q_TTL) { j.st = "err"; j.err = "Hết hạn: máy không nhận việc"; j.end = now; }
    else if (j.st === "run" && now - j.t0 > (j.kind === "ncsv" ? NC_TTL : RUN_TTL)) { j.st = "err"; j.err = "Quá thời gian chạy"; j.end = now; }
    if ((j.st === "done" || j.st === "err" || j.st === "cancel") && now - (j.end || j.at) > KEEP) s.jobs.delete(j.id);
  }
}

function wake(s, wid) {
  const f = s.wait[wid];
  if (f) { delete s.wait[wid]; f(); }
}

function pair(s, auth, body) {
  const old = body && body.wid && s.workers[body.wid];
  const wid = old ? old.wid : "w" + crypto.randomBytes(5).toString("hex");
  const tok = s.k + "." + crypto.randomBytes(24).toString("hex");
  const n = Object.keys(s.workers).length + 1;
  const w = old || { wid, label: str(body && body.label, 60).trim() || "Trình duyệt " + n, at: Date.now(), by: (auth && auth.member) || "", cfg: Object.assign({}, DEF) };
  w.tok = sha(tok);
  s.workers[wid] = w;
  save(s);
  return { wid, token: tok, label: w.label, space: s.k };
}

function byTok(tok) {
  const t = String(tok || "");
  const i = t.indexOf(".");
  if (i < 1) return null;
  const k = t.slice(0, i);
  if (!SKEY.test(k)) return null;
  if (k !== "main") { try { if (!require("./ntauth").SPACES[k]) return null; } catch (e) { return null; } }
  const s = sp(k === "main" ? "" : k);
  const h = sha(t);
  const w = Object.values(s.workers).find((x) => x.tok && x.tok.length === h.length && crypto.timingSafeEqual(Buffer.from(x.tok), Buffer.from(h)));
  return w ? { s, w } : null;
}

function cleanJob(b) {
  const q = str(b && b.q, 300).trim();
  if (!q) throw new Error("Thiếu từ khóa");
  const stop = (Array.isArray(b.stop) ? b.stop : []).map((x) => str(x, 253).toLowerCase().trim()).filter(Boolean).slice(0, 50);
  return { kind: "serp", q, pages: int(b.pages, 1, 1, 3), hl: str(b.hl || "vi", 8), gl: str(b.gl || "vn", 8), stop };
}

function cleanNc(b) {
  const raw = str(b && b.url, 2000).trim();
  let share = "";
  if (/^[a-f0-9]{16,64}$/i.test(raw)) share = raw;
  else if (NC_URL.test(raw)) { try { const u = new URL(raw); if (u.searchParams.get("type") === "beast") share = u.searchParams.get("share") || ""; } catch (e) {} }
  if (!/^[a-f0-9]{16,64}$/i.test(share)) throw new Error("Link share Beast Mode không đúng (cần dạng namecheap.com/domains/registration/results/?domain=beast&type=beast&share=…)");
  share = share.toLowerCase();
  return { kind: "ncsv", q: "Namecheap share " + share.slice(0, 8), share, url: "https://www.namecheap.com/domains/registration/results/?domain=beast&type=beast&share=" + share };
}

function enqueue(s, auth, b, kind) {
  sweep(s);
  const w = s.workers[b && b.wid];
  if (!w) throw new Error("Không tìm thấy máy");
  if (s.jobs.size >= MAX_JOBS) throw new Error("Hàng việc đầy, thử lại sau");
  const j = Object.assign(kind === "ncsv" ? cleanNc(b) : cleanJob(b), { id: "j" + Date.now().toString(36) + crypto.randomBytes(3).toString("hex"), wid: w.wid, st: "q", at: Date.now(), by: (auth && auth.member) || "", tries: 0 });
  s.jobs.set(j.id, j);
  wake(s, w.wid);
  return { id: j.id };
}

function pub(j) {
  return { id: j.id, kind: j.kind, q: j.q, st: j.st, at: j.at, t0: j.t0 || 0, end: j.end || 0, prog: j.prog || "", err: j.err || "", res: j.st === "done" ? j.res : null };
}

function jobView(s, id) {
  sweep(s);
  const j = s.jobs.get(id);
  if (!j) return null;
  const l = s.live[j.wid] || {};
  return Object.assign(pub(j), { captcha: j.st === "run" && !!l.captcha, online: !!(l.last && Date.now() - l.last < ONLINE), paused: !!(s.workers[j.wid] || {}).paused });
}

function take(s, w) {
  for (const j of s.jobs.values()) {
    if (j.wid !== w.wid || j.st !== "run") continue;
    if (j.tries >= 2) { j.st = "err"; j.err = "Tiện ích khởi động lại giữa chừng 2 lần"; j.end = Date.now(); }
    else j.st = "q";
  }
  for (const j of s.jobs.values()) {
    if (j.wid === w.wid && j.st === "q") { j.st = "run"; j.t0 = Date.now(); j.tries++; j.prog = ""; return j; }
  }
  return null;
}

async function next(s, w, wait, ver) {
  const touch = () => { const l = s.live[w.wid] = s.live[w.wid] || {}; l.last = Date.now(); if (ver) l.ver = ver; };
  touch();
  if (ver && w.ver !== ver) { w.ver = ver; w.seen = Date.now(); save(s); }
  const until = Date.now() + Math.min(25, Math.max(0, wait)) * 1000;
  for (;;) {
    sweep(s);
    if (!s.workers[w.wid]) return { gone: true };
    const cur = s.workers[w.wid];
    if (!cur.paused) {
      const j = take(s, cur);
      if (j) { touch(); s.live[w.wid].captcha = false; s.live[w.wid].msg = ""; const job = j.kind === "ncsv" ? { id: j.id, kind: j.kind, q: j.q, share: j.share, url: j.url } : { id: j.id, kind: j.kind, q: j.q, pages: j.pages, hl: j.hl, gl: j.gl, stop: j.stop }; return { job, cfg: cfgOf(cur), label: cur.label }; }
    }
    const left = until - Date.now();
    if (left <= 0) { touch(); return { job: null, paused: !!cur.paused, cfg: cfgOf(cur), label: cur.label }; }
    await new Promise((r) => { const t = setTimeout(r, Math.min(left, 5000)); s.wait[w.wid] = () => { clearTimeout(t); r(); }; });
  }
}

const NC_KEYS = ["added", "dup", "bad", "failed", "deleted", "used", "taken", "rows"];
const cleanNcRes = (r) => NC_KEYS.reduce((o, k) => { o[k] = int(r && r[k], 0, 0, 1e6); return o; }, {});

function cleanRes(r) {
  const items = (Array.isArray(r && r.items) ? r.items : []).slice(0, 60).map((x, i) => ({ pos: int(x && x.pos, i + 1, 1, 1000), url: str(x && x.url, 1000), title: str(x && x.title, 200) })).filter((x) => /^https?:\/\//i.test(x.url));
  return { items, pages: int(r && r.pages, 0, 0, 10), none: !!(r && r.none), url: str(r && r.url, 500) };
}

function result(s, w, b) {
  const j = s.jobs.get(b && b.id);
  const l = s.live[w.wid] = s.live[w.wid] || {};
  l.last = Date.now(); l.captcha = false; l.msg = "";
  if (!j || j.wid !== w.wid || j.st !== "run") return { ok: false };
  j.end = Date.now();
  if (b.ok) { j.st = "done"; j.res = j.kind === "ncsv" ? cleanNcRes(b.res) : cleanRes(b.res); }
  else { j.st = "err"; j.err = str(b.error || "Lỗi tiện ích", 200); }
  return { ok: true };
}

function state(s, w, b) {
  const l = s.live[w.wid] = s.live[w.wid] || {};
  l.last = Date.now();
  l.captcha = !!(b && b.captcha);
  l.msg = str(b && b.msg, 200);
  const j = b && b.id && s.jobs.get(b.id);
  if (j && j.wid === w.wid && j.st === "run") { j.prog = str(b.prog, 80); j.t0 = l.captcha ? Date.now() : j.t0; }
  const cur = s.workers[w.wid];
  return { ok: true, cancel: !!(j && j.st === "cancel"), paused: !!(cur && cur.paused) };
}

function update(s, b) {
  const w = s.workers[b && b.wid];
  if (!w) throw new Error("Không tìm thấy máy");
  if (b.label !== undefined) { const l = str(b.label, 60).trim(); if (l) w.label = l; }
  if (b.paused !== undefined) { w.paused = !!b.paused; if (!w.paused) wake(s, w.wid); }
  if (b.cfg) {
    const c = cfgOf(w);
    const dmin = int(b.cfg.dmin, c.dmin, 2, 300), dmax = int(b.cfg.dmax, c.dmax, 2, 600);
    w.cfg = { dmin: Math.min(dmin, dmax), dmax: Math.max(dmin, dmax) };
  }
  save(s);
  return view(s, w);
}

function revoke(s, wid) {
  if (!s.workers[wid]) return { ok: false };
  delete s.workers[wid];
  delete s.live[wid];
  for (const j of s.jobs.values()) if (j.wid === wid && (j.st === "q" || j.st === "run")) { j.st = "cancel"; j.end = Date.now(); }
  wake(s, wid);
  save(s);
  return { ok: true };
}

function cancel(s, ids) {
  let n = 0;
  (Array.isArray(ids) ? ids : []).forEach((id) => { const j = s.jobs.get(id); if (j && (j.st === "q" || j.st === "run")) { j.st = "cancel"; j.end = Date.now(); n++; } });
  return { n };
}

function workers(s) {
  sweep(s);
  return { workers: Object.values(s.workers).map((w) => view(s, w)).sort((a, b) => (b.online - a.online) || (a.at - b.at)) };
}

const s_live = (me) => (me.s.live[me.w.wid] = me.s.live[me.w.wid] || {});
const send = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };
const body = async (req, readBody) => { try { return JSON.parse((await readBody(req)) || "{}"); } catch (e) { return {}; } };

async function handleWorker(req, res, url, readBody) {
  const q = new URL(req.url, "http://x").searchParams;
  const me = byTok(req.headers["x-nt-agent"] || "");
  if (!me) return send(res, 401, { error: "Máy chưa kết nối hoặc đã bị gỡ — mở Dashboard để kết nối lại", unpaired: true });
  try {
    if (req.method === "GET" && url === "/api/agent/w/next") return send(res, 200, await next(me.s, me.w, Number(q.get("wait")) || 0, str(q.get("v"), 20)));
    if (req.method === "POST" && url === "/api/agent/w/result") return send(res, 200, result(me.s, me.w, await body(req, readBody)));
    if (req.method === "POST" && url === "/api/agent/w/state") return send(res, 200, state(me.s, me.w, await body(req, readBody)));
    if (req.method === "POST" && url === "/api/agent/w/dhimport") {
      const b = await body(req, readBody);
      const csv = String((b && b.csv) || "");
      if (!csv.trim()) throw new Error("CSV trống");
      if (csv.length > 5e6) throw new Error("CSV quá lớn");
      const src = str(b.src, 100).trim() || "Namecheap Beast Mode";
      const out = require("./domain_hunt").importCsv(me.s.k === "main" ? "" : me.s.k, csv, src + " · máy " + me.w.label);
      const l = s_live(me);
      l.last = Date.now();
      return send(res, 200, { ok: true, res: out });
    }
    if (req.method === "GET" && url === "/api/agent/w/me") return send(res, 200, { wid: me.w.wid, label: me.w.label, space: me.s.k, paused: !!me.w.paused, cfg: cfgOf(me.w) });
    return send(res, 404, { error: "Không có" });
  } catch (e) { return send(res, 400, { error: e.message }); }
}

async function handle(req, res, url, auth, readBody) {
  const s = sp(auth && auth.space);
  const q = new URL(req.url, "http://x").searchParams;
  try {
    if (req.method === "GET" && url === "/api/agent/workers") return send(res, 200, workers(s));
    if (req.method === "GET" && url === "/api/agent/job") { const v = jobView(s, q.get("id")); return v ? send(res, 200, v) : send(res, 404, { error: "Không còn việc này" }); }
    if (req.method !== "POST") return send(res, 404, { error: "Không có" });
    const b = await body(req, readBody);
    if (url === "/api/agent/pair") return send(res, 200, pair(s, auth, b));
    if (url === "/api/agent/serp") return send(res, 200, enqueue(s, auth, b));
    if (url === "/api/agent/ncsv") return send(res, 200, enqueue(s, auth, b, "ncsv"));
    if (url === "/api/agent/cancel") return send(res, 200, cancel(s, b.ids));
    if (url === "/api/agent/worker") return send(res, 200, update(s, b));
    if (url === "/api/agent/revoke") return send(res, 200, revoke(s, b.wid));
    return send(res, 404, { error: "Không có" });
  } catch (e) { return send(res, 400, { error: e.message }); }
}

module.exports = { handle, handleWorker, _sp: sp, _reset: (d) => { spaces.clear(); if (d) DIR = d; } };
