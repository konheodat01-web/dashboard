const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DIR = process.env.GA4_DIR || path.join(__dirname, "..", "data", "ga4");
const SA_FILE = process.env.GA4_SA || path.join(__dirname, "..", "fb_sa_main.json");
const TOK_URL = process.env.GA4_TOK || "https://oauth2.googleapis.com/token";
const ADM = process.env.GA4_ADM || "https://analyticsadmin.googleapis.com/v1beta";
const DAT = process.env.GA4_DAT || "https://analyticsdata.googleapis.com/v1beta";
const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const RT_TTL = 120000, CONC = 4, SYNC_HOUR = 7;

const R = [["yesterday", "yesterday"], ["7daysAgo", "yesterday"], ["28daysAgo", "yesterday"], ["90daysAgo", "yesterday"]];
const P = [["2daysAgo", "2daysAgo"], ["14daysAgo", "8daysAgo"], ["56daysAgo", "29daysAgo"], ["180daysAgo", "91daysAgo"]];
const M = ["activeUsers", "sessions", "engagedSessions", "screenPageViews"];
const ORG = { filter: { fieldName: "sessionDefaultChannelGroup", stringFilter: { matchType: "EXACT", value: "Organic Search" } } };

let sa = null, tok = { v: "", until: 0 };
let props = null, links = null;
const rt = new Map();
const S = { syncing: false, done: 0, total: 0, startedAt: 0 };

const hn = (u) => String(u || "").trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0].replace(/:\d+$/, "");
const vnDay = (t) => new Date((t || Date.now()) + 7 * 3600e3).toISOString().slice(0, 10);
const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return d; } };
const writeJ = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + ".tmp"; fs.writeFileSync(t, JSON.stringify(o)); fs.renameSync(t, f); };
const pFile = () => path.join(DIR, "props.json");
const lFile = () => path.join(DIR, "links.json");
const rFile = (id) => path.join(DIR, "rep", String(id).replace(/\D/g, "") + ".json");

function account() {
  if (sa) return sa;
  try { const j = JSON.parse(fs.readFileSync(SA_FILE, "utf8")); if (j.client_email && j.private_key) sa = j; } catch (e) {}
  return sa;
}

function loadProps() {
  if (!props) props = readJ(pFile(), { at: 0, err: "", code: "", props: [] });
  return props;
}

function loadLinks() {
  if (!links) links = readJ(lFile(), {});
  return links;
}

function request(method, url, headers, body, timeout) {
  const mod = url.startsWith("https:") ? require("https") : require("http");
  return new Promise((resolve) => {
    const rq = mod.request(url, { method, headers, timeout: timeout || 30000 }, (res) => {
      let d = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (d += c));
      res.on("end", () => { let j = null; try { j = JSON.parse(d); } catch (e) {} resolve({ code: res.statusCode, j, raw: d }); });
    });
    rq.on("timeout", () => rq.destroy(new Error("timeout")));
    rq.on("error", (e) => resolve({ code: 0, j: null, raw: e.message }));
    if (body) rq.write(body);
    rq.end();
  });
}

async function token() {
  if (tok.v && Date.now() < tok.until) return tok.v;
  const a = account();
  if (!a) throw Object.assign(new Error("Máy chủ chưa có khoá service account"), { code: "NO_SA" });
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const h = b({ alg: "RS256", typ: "JWT" }), p = b({ iss: a.client_email, scope: SCOPE, aud: TOK_URL, iat: now, exp: now + 3600 });
  const sig = crypto.sign("RSA-SHA256", Buffer.from(h + "." + p), a.private_key).toString("base64url");
  const r = await request("POST", TOK_URL, { "Content-Type": "application/x-www-form-urlencoded" }, "grant_type=" + encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer") + "&assertion=" + h + "." + p + "." + sig);
  if (r.code !== 200 || !r.j || !r.j.access_token) throw Object.assign(new Error("Không lấy được token Google (" + r.code + ")"), { code: "TOKEN" });
  tok = { v: r.j.access_token, until: Date.now() + (Number(r.j.expires_in) || 3600) * 1000 - 120000 };
  return tok.v;
}

function gErr(r) {
  const e = (r.j && r.j.error) || {};
  const reasons = (e.details || []).map((x) => x.reason).filter(Boolean);
  const code = reasons.includes("SERVICE_DISABLED") ? "SERVICE_DISABLED" : e.status || "HTTP_" + r.code;
  return Object.assign(new Error(e.message || r.raw.slice(0, 200) || "Lỗi " + r.code), { code });
}

async function gapi(method, url, body) {
  const t = await token();
  const r = await request(method, url, { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body ? JSON.stringify(body) : null, 60000);
  if (r.code === 401) tok = { v: "", until: 0 };
  if (r.code !== 200 || !r.j) throw gErr(r);
  return r.j;
}

async function listProps() {
  const out = [];
  let pt = "";
  do {
    const j = await gapi("GET", ADM + "/accountSummaries?pageSize=200" + (pt ? "&pageToken=" + encodeURIComponent(pt) : ""));
    (j.accountSummaries || []).forEach((a) => (a.propertySummaries || []).forEach((p) => out.push({ id: String(p.property || "").replace(/\D/g, ""), name: p.displayName || "", acct: a.displayName || "", streams: [] })));
    pt = j.nextPageToken || "";
  } while (pt);
  await pool(out, async (p) => {
    try {
      const j = await gapi("GET", ADM + "/properties/" + p.id + "/dataStreams?pageSize=50");
      p.streams = (j.dataStreams || []).filter((s) => s.webStreamData).map((s) => ({ mid: s.webStreamData.measurementId || "", host: hn(s.webStreamData.defaultUri) }));
    } catch (e) { p.err = e.message; }
  });
  return out.filter((p) => p.id);
}

async function pool(list, fn, n) {
  let i = 0;
  const run = async () => { while (i < list.length) { const x = list[i++]; await fn(x); } };
  await Promise.all(Array.from({ length: Math.min(n || CONC, list.length) }, run));
}

const dr = (L) => L.map((x, i) => ({ startDate: x[0], endDate: x[1], name: "r" + i }));
const ri = (row) => { const d = row.dimensionValues || []; for (let k = d.length - 1; k >= 0; k--) { const m = /^r(\d)$/.exec(d[k].value); if (m) return +m[1]; } return 0; };
const mv = (row, k) => Number(((row.metricValues || [])[k] || {}).value) || 0;
const dv = (row, k) => ((row.dimensionValues || [])[k] || {}).value || "";

function shape(b1, b2) {
  const [A, B, C, D, E] = b1.reports || [];
  const [F, G, H, I] = b2.reports || [];
  const r = [0, 1, 2, 3].map(() => ({ u: 0, s: 0, e: 0, v: 0, pu: 0, ps: 0, pe: 0, pv: 0, ou: 0, os: 0, pou: 0, ch: [], dev: [], lp: [], co: [] }));
  ((A && A.rows) || []).forEach((x) => { const o = r[ri(x)]; o.u = mv(x, 0); o.s = mv(x, 1); o.e = mv(x, 2); o.v = mv(x, 3); });
  ((B && B.rows) || []).forEach((x) => { const o = r[ri(x)]; o.pu = mv(x, 0); o.ps = mv(x, 1); o.pe = mv(x, 2); o.pv = mv(x, 3); });
  ((C && C.rows) || []).forEach((x) => { const o = r[ri(x)], n = dv(x, 0); o.ch.push([n, mv(x, 0), mv(x, 1)]); if (n === "Organic Search") { o.ou = mv(x, 0); o.os = mv(x, 1); } });
  ((D && D.rows) || []).forEach((x) => { if (dv(x, 0) === "Organic Search") r[ri(x)].pou = mv(x, 0); });
  ((G && G.rows) || []).forEach((x) => r[ri(x)].dev.push([dv(x, 0), mv(x, 0)]));
  ((H && H.rows) || []).forEach((x) => r[ri(x)].lp.push([dv(x, 0), mv(x, 0), mv(x, 1)]));
  ((I && I.rows) || []).forEach((x) => r[ri(x)].co.push([dv(x, 0), mv(x, 0)]));
  r.forEach((o) => {
    o.ch.sort((a, b) => b[2] - a[2]);
    o.dev.sort((a, b) => b[1] - a[1]);
    o.lp = o.lp.sort((a, b) => b[1] - a[1]).slice(0, 10);
    o.co = o.co.sort((a, b) => b[1] - a[1]).slice(0, 8);
  });
  const dm = new Map();
  ((E && E.rows) || []).forEach((x) => dm.set(dv(x, 0), [mv(x, 0), mv(x, 1), 0]));
  ((F && F.rows) || []).forEach((x) => { const k = dv(x, 0); const o = dm.get(k) || [0, 0, 0]; o[2] = mv(x, 0); dm.set(k, o); });
  const days = [...dm.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => [k, v[0], v[1], v[2]]);
  return { r, days };
}

async function report(id) {
  const u = DAT + "/properties/" + id + ":batchRunReports";
  const met = (L) => L.map((name) => ({ name }));
  const ch = [{ name: "sessionDefaultChannelGroup" }];
  const d180 = [{ startDate: "180daysAgo", endDate: "yesterday" }];
  const b1 = await gapi("POST", u, { requests: [
    { dateRanges: dr(R), metrics: met(M) },
    { dateRanges: dr(P), metrics: met(M) },
    { dateRanges: dr(R), dimensions: ch, metrics: met(["activeUsers", "sessions"]), limit: 200 },
    { dateRanges: dr(P), dimensions: ch, metrics: met(["activeUsers"]), limit: 200 },
    { dateRanges: d180, dimensions: [{ name: "date" }], metrics: met(["activeUsers", "sessions"]), limit: 400 },
  ] });
  const b2 = await gapi("POST", u, { requests: [
    { dateRanges: d180, dimensions: [{ name: "date" }], metrics: met(["activeUsers"]), dimensionFilter: ORG, limit: 400 },
    { dateRanges: dr(R), dimensions: [{ name: "deviceCategory" }], metrics: met(["activeUsers"]), limit: 50 },
    { dateRanges: dr(R), dimensions: [{ name: "landingPage" }], metrics: met(["sessions", "engagedSessions"]), dimensionFilter: ORG, orderBys: [{ metric: { metricName: "sessions" }, desc: true }], limit: 200 },
    { dateRanges: dr(R), dimensions: [{ name: "country" }], metrics: met(["activeUsers"]), orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }], limit: 100 },
  ] });
  return Object.assign({ at: Date.now() }, shape(b1, b2));
}

async function sync() {
  if (S.syncing) return;
  Object.assign(S, { syncing: true, done: 0, total: 0, startedAt: Date.now() });
  const st = loadProps();
  try {
    const list = await listProps();
    Object.assign(st, { props: list, err: "", code: "", listAt: Date.now() });
    writeJ(pFile(), st);
    S.total = list.length;
    await pool(list, async (p) => {
      try { writeJ(rFile(p.id), await report(p.id)); p.rerr = ""; } catch (e) { p.rerr = e.message; p.rcode = e.code; }
      S.done++;
    });
    st.at = Date.now();
    st.day = vnDay();
  } catch (e) {
    Object.assign(st, { err: e.message, code: e.code || "", at: Date.now(), day: vnDay() });
  }
  writeJ(pFile(), st);
  S.syncing = false;
}

function u7(id) {
  const j = readJ(rFile(id), null);
  return j && j.r && j.r[1] ? { u7: j.r[1].u, u28: j.r[2].u, rat: j.at } : { u7: null, u28: null, rat: 0 };
}

function state(auth) {
  const st = loadProps(), a = account();
  const sp = (auth && auth.space) || "main";
  return {
    sa: a ? a.client_email : "", project: a ? a.project_id : "",
    at: st.at || 0, listAt: st.listAt || 0, err: st.err || "", code: st.code || "",
    syncing: S.syncing, done: S.done, total: S.total,
    props: (st.props || []).map((p) => Object.assign({ id: p.id, name: p.name, acct: p.acct, streams: p.streams || [], err: p.err || p.rerr || "" }, u7(p.id))),
    links: loadLinks()[sp] || {},
  };
}

function reps(q) {
  const ids = String(q.get("ids") || "").split(",").map((x) => x.replace(/\D/g, "")).filter(Boolean).slice(0, 600);
  const out = {};
  ids.forEach((id) => { const j = readJ(rFile(id), null); if (j) out[id] = j; });
  return { reps: out };
}

async function realtime(q) {
  const ids = [...new Set(String(q.get("ids") || "").split(",").map((x) => x.replace(/\D/g, "")).filter(Boolean))].slice(0, 600);
  const need = ids.filter((id) => { const c = rt.get(id); return !c || Date.now() - c.at > RT_TTL; });
  await pool(need, async (id) => {
    try {
      const j = await gapi("POST", DAT + "/properties/" + id + ":runRealtimeReport", { dimensions: [{ name: "unifiedScreenName" }], metrics: [{ name: "activeUsers" }], metricAggregations: ["TOTAL"], limit: 3 });
      const tot = j.totals && j.totals[0] ? mv(j.totals[0], 0) : ((j.rows || []).reduce((t, x) => t + mv(x, 0), 0));
      rt.set(id, { at: Date.now(), n: tot, top: (j.rows || []).slice(0, 3).map((x) => [dv(x, 0), mv(x, 0)]) });
    } catch (e) { rt.set(id, { at: Date.now(), n: null, err: e.message, top: [] }); }
  }, 6);
  const out = {};
  ids.forEach((id) => { if (rt.has(id)) out[id] = rt.get(id); });
  return { rt: out };
}

function setLink(auth, b) {
  const sp = (auth && auth.space) || "main";
  const wid = String((b && b.wid) || "").trim();
  if (!wid) return { error: "Thiếu web" };
  const L = loadLinks();
  const m = L[sp] || (L[sp] = {});
  if (!b.pid) { delete m[wid]; writeJ(lFile(), L); return { ok: true, links: m }; }
  let pid = String(b.pid).trim();
  const st = loadProps();
  let p = null;
  if (/^g-/i.test(pid)) { p = (st.props || []).find((x) => (x.streams || []).some((s) => s.mid.toLowerCase() === pid.toLowerCase())); if (!p) return { error: "Không thấy property nào có mã " + pid.toUpperCase() + " — service account chưa được thêm vào GA4 chứa mã này" }; }
  else { pid = pid.replace(/^properties\//, "").replace(/\D/g, ""); p = (st.props || []).find((x) => x.id === pid); if (!p) return { error: "Service account chưa có quyền xem property " + pid }; }
  m[wid] = { pid: p.id, host: hn(b.host) || "", by: b.by === "manual" ? "manual" : "pick", at: Date.now(), who: (auth && (auth.email || auth.member)) || "" };
  writeJ(lFile(), L);
  return { ok: true, links: m };
}

async function handle(req, res, url, readBody) {
  const json = (code, obj) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };
  try {
    const auth = req.ntAuth;
    const q = new URL(req.url, "http://x").searchParams;
    if (req.method === "GET" && url === "/api/ga4/state") return json(200, state(auth));
    if (req.method === "GET" && url === "/api/ga4/rep") return json(200, reps(q));
    if (req.method === "GET" && url === "/api/ga4/rt") return json(200, await realtime(q));
    if (req.method !== "POST") return json(405, { error: "Method Not Allowed" });
    const body = JSON.parse((await readBody(req)) || "{}");
    if (url === "/api/ga4/sync") { sync(); return json(200, state(auth)); }
    if (url === "/api/ga4/link") return json(200, setLink(auth, body));
    return json(404, { error: "Không có API này" });
  } catch (e) {
    return json(500, { error: e.message });
  }
}

function start() {
  const tick = () => {
    const st = loadProps();
    const h = new Date(Date.now() + 7 * 3600e3).getUTCHours();
    if (!S.syncing && account() && h >= SYNC_HOUR && st.day !== vnDay()) sync();
  };
  setTimeout(tick, 60000);
  setInterval(tick, 10 * 60000);
}

module.exports = { handle, start, sync, state, _S: S, _reset: () => { sa = null; tok = { v: "", until: 0 }; props = null; links = null; rt.clear(); } };
