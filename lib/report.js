const fs = require("fs");
const path = require("path");

const DIR = process.env.RPT_DIR || path.join(__dirname, "..", "data", "report");
const DAY = /^\d{4}-\d{2}-\d{2}$/, MON = /^\d{4}-\d{2}$/;
const DEF_PLAN = "- Nghiên cứu đối thủ\n- Hoàn thiện web mới + content\n- Audit lại các site mới nhận\n- Săn thêm domain để trỏ các site đã mở bot\n- Đi thêm các dịch vụ\n- Theo dõi tín hiệu để điều chỉnh kịp thời";

const stores = new Map();
const acctOf = (auth) => require("./domain_hunt").acctOf(auth);
const fileOf = (a) => path.join(DIR, a.replace(/[^a-z0-9_-]/gi, "_") + ".json");
const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

function store(auth) {
  const { a, l } = acctOf(auth);
  if (stores.has(a)) return Object.assign(stores.get(a), { l });
  let s = {};
  try { s = JSON.parse(fs.readFileSync(fileOf(a), "utf8")); } catch (e) {}
  s.cfg = obj(s.cfg);
  s.sites = obj(s.sites);
  s.plans = obj(s.plans);
  if (!Array.isArray(s.hist)) s.hist = [];
  const st = { a, l, s };
  stores.set(a, st);
  return st;
}

function save(st) {
  fs.mkdirSync(DIR, { recursive: true });
  const f = fileOf(st.a), tmp = f + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(st.s));
  fs.renameSync(tmp, f);
}

function state(auth) {
  const st = store(auth);
  return { me: st.a, label: st.l, cfg: st.s.cfg, sites: st.s.sites, plans: st.s.plans, defPlan: DEF_PLAN, hist: st.s.hist.map((h) => ({ d: h.d, at: h.at, n: h.text.length })) };
}

function setCfg(auth, body) {
  const st = store(auth);
  const c = obj(body && body.cfg);
  const out = Object.assign({}, st.s.cfg);
  if ("name" in c) out.name = str(c.name, 120);
  if ("link" in c) out.link = str(c.link, 600);
  if ("prog" in c) out.prog = str(c.prog, 300);
  st.s.cfg = out;
  save(st);
  return { cfg: out };
}

function setSite(auth, body) {
  const st = store(auth);
  const k = str(body && body.k, 40);
  if (!/^[\w-]+$/.test(k)) throw new Error("Thiếu mã web gốc");
  const v = obj(body && body.v);
  const cur = Object.assign({}, obj(st.s.sites[k]));
  if ("note" in v) { cur.note = str(v.note, 400); cur.h = str(v.h, 253).toLowerCase(); cur.at = Date.now(); }
  if ("recv" in v) {
    if (v.recv) { cur.recv = true; cur.recvAt = DAY.test(str(v.recvAt, 10)) ? str(v.recvAt, 10) : cur.recvAt || new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); }
    else { delete cur.recv; delete cur.recvAt; }
  }
  if ("from" in v) cur.from = str(v.from, 80);
  if ("root" in v) cur.root = str(v.root, 253).toLowerCase();
  if ("brand" in v) cur.brand = str(v.brand, 120);
  if (!cur.note && !cur.recv && !cur.from) delete st.s.sites[k];
  else st.s.sites[k] = cur;
  save(st);
  return { k, v: st.s.sites[k] || null };
}

function setPlan(auth, body) {
  const st = store(auth);
  const m = str(body && body.m, 7);
  if (!MON.test(m)) throw new Error("Tháng không hợp lệ");
  const t = String((body && body.text) == null ? "" : body.text).replace(/\r/g, "").slice(0, 3000);
  if (t.trim()) st.s.plans[m] = t; else delete st.s.plans[m];
  save(st);
  return { m, text: st.s.plans[m] || "" };
}

function addHist(auth, body) {
  const st = store(auth);
  const d = str(body && body.d, 10);
  if (!DAY.test(d)) throw new Error("Ngày báo cáo không hợp lệ");
  const text = String((body && body.text) || "").replace(/\r/g, "").slice(0, 20000);
  if (!text.trim()) throw new Error("Báo cáo trống");
  st.s.hist = st.s.hist.filter((h) => h.d !== d);
  st.s.hist.push({ d, at: Date.now(), text });
  st.s.hist.sort((x, y) => (x.d < y.d ? 1 : -1));
  st.s.hist = st.s.hist.slice(0, 120);
  save(st);
  return state(auth);
}

function setWebs(auth, body) {
  const st = store(auth);
  const list = (Array.isArray(body && body.webs) ? body.webs : []).slice(0, 500).map((w) => ({ k: str(w && w.k, 40), root: str(w && w.root, 253).toLowerCase(), host: str(w && w.host, 253).toLowerCase(), brand: str(w && w.brand, 120), status: str(w && w.status, 60) })).filter((w) => /^[\w-]+$/.test(w.k) && w.host);
  st.s.webs = { at: Date.now(), list };
  save(st);
  return { n: list.length, at: st.s.webs.at };
}

function kho(auth) {
  const b = require("./domain_hunt").buys((auth && auth.space) || "", auth);
  const ds = new Map();
  (b.batches || []).filter((x) => !b.grp || x.grp === b.grp).forEach((x) => (x.ds || []).forEach((d) => { if (!ds.has(d.d)) ds.set(d.d, d); }));
  const all = [...ds.values()];
  return { grp: b.grp || "", buy: all.length, used: all.filter((d) => d.u).length };
}

function data(auth) {
  const st = store(auth);
  const w = st.s.webs || { at: 0, list: [] };
  return Object.assign(state(auth), { webs: w.list, websAt: w.at, kho: kho(auth) });
}

function getHist(auth, d) {
  const h = store(auth).s.hist.find((x) => x.d === d);
  if (!h) throw new Error("Không có báo cáo ngày này");
  return h;
}

async function handle(req, res, url, readBody) {
  const json = (code, o) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(o)); };
  try {
    const auth = req.ntAuth;
    const u = new URL(req.url, "http://x");
    if (req.method === "GET" && url === "/api/report/state") return json(200, state(auth));
    if (req.method === "GET" && url === "/api/report/data") return json(200, data(auth));
    if (req.method === "GET" && url === "/api/report/hist") return json(200, getHist(auth, u.searchParams.get("d") || ""));
    if (req.method !== "POST") return json(405, { error: "Method Not Allowed" });
    const body = JSON.parse((await readBody(req)) || "{}");
    if (url === "/api/report/cfg") return json(200, setCfg(auth, body));
    if (url === "/api/report/site") return json(200, setSite(auth, body));
    if (url === "/api/report/plan") return json(200, setPlan(auth, body));
    if (url === "/api/report/hist") return json(200, addHist(auth, body));
    if (url === "/api/report/webs") return json(200, setWebs(auth, body));
    return json(404, { error: "Không có API này" });
  } catch (e) {
    return json(500, { error: e.message });
  }
}

module.exports = { handle, state, data, setWebs, kho, setCfg, setSite, setPlan, addHist, getHist, store, DEF_PLAN };
