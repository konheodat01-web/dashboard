const fs = require("fs");
const path = require("path");
const https = require("https");

const CFG_FILE = path.join(__dirname, "..", "data", "fin_tg.json");
const ORIGINS = new Set(["https://finance-tracker.nthieucloud.shop"]);
const WIN_MS = 10 * 60 * 1000;
const MAX_HITS = 40;
const MAX_LEN = 1500;
const hits = new Map();

function cfg() {
  try {
    const c = JSON.parse(fs.readFileSync(CFG_FILE, "utf8"));
    return c && c.token && c.chat ? c : null;
  } catch (e) {
    return null;
  }
}

function allow(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < WIN_MS);
  if (arr.length >= MAX_HITS) {
    hits.set(ip, arr);
    return false;
  }
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 2000) for (const k of hits.keys()) { hits.delete(k); if (hits.size <= 1000) break; }
  return true;
}

function plain(s) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}

function valid(text) {
  if (!text || text.length > MAX_LEN) return false;
  const first = plain(text.split("\n")[0]);
  if (!/^(\u{1F7E2}|\u{1F534}) BIEN DONG SO DU \((THU|CHI)\)$/u.test(first)) return false;
  if (/https?:|www\.|t\.me|telegram\.(me|dog)|@[a-z0-9_]{4,}/i.test(text)) return false;
  return true;
}

function send(c, text) {
  return new Promise(resolve => {
    const payload = JSON.stringify({ chat_id: c.chat, text });
    const r = https.request({
      hostname: "api.telegram.org",
      path: "/bot" + c.token + "/sendMessage",
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) },
      timeout: 15000,
    }, x => {
      let body = "";
      x.setEncoding("utf8");
      x.on("data", d => (body += d));
      x.on("end", () => {
        let j = {};
        try { j = JSON.parse(body); } catch (e) {}
        resolve({ ok: !!j.ok, code: x.statusCode, desc: j.description || "" });
      });
    });
    r.on("timeout", () => r.destroy(new Error("timeout")));
    r.on("error", e => resolve({ ok: false, code: 502, desc: e.message }));
    r.end(payload);
  });
}

async function handle(req, res, readBody) {
  const json = (code, obj) => {
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(obj));
  };
  if (req.method !== "POST") return json(405, { error: "method" });
  if (!ORIGINS.has(req.headers.origin || "")) return json(403, { error: "origin" });
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  if (!allow(ip)) return json(429, { error: "rate" });
  let body = {};
  try { body = JSON.parse((await readBody(req)) || "{}"); } catch (e) {}
  const text = typeof body.text === "string" ? body.text : "";
  if (!valid(text)) return json(400, { error: "text" });
  const c = cfg();
  if (!c) return json(503, { error: "config" });
  const r = await send(c, text);
  if (!r.ok) return json(502, { error: "telegram", code: r.code, desc: r.desc });
  return json(200, { ok: true });
}

module.exports = { handle, valid };
