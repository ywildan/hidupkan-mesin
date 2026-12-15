const crypto = require("crypto");

const COOKIE_NAME = "hm_session";
const SESSION_DAYS = 30;

function config() {
  return {
    apiKey: (process.env.INSTABOX_API_KEY || "").trim(),
    machineId: (process.env.INSTABOX_MACHINE_ID || "").trim(),
    appPassword: (process.env.APP_PASSWORD || "").trim(),
    sessionSecret: process.env.SESSION_SECRET || process.env.APP_PASSWORD || "",
    dshUrl: process.env.DSH_URL || "https://neuraly.web.id",
  };
}

function missingConfig(cfg) {
  const missing = [];
  if (!cfg.apiKey) missing.push("INSTABOX_API_KEY");
  if (!cfg.machineId) missing.push("INSTABOX_MACHINE_ID");
  if (!cfg.appPassword) missing.push("APP_PASSWORD");
  return missing;
}

function sha256(text) {
  return crypto.createHash("sha256").update(String(text)).digest();
}

function passwordMatches(input, expected) {
  if (!expected) return false;
  return crypto.timingSafeEqual(sha256(input || ""), sha256(expected));
}

function signSession(cfg) {
  const expiry = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const payload = String(expiry);
  const sig = crypto
    .createHmac("sha256", cfg.sessionSecret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function isAuthed(req, cfg) {
  if (!cfg.appPassword || !cfg.sessionSecret) return false;
  const raw = parseCookies(req)[COOKIE_NAME];
  if (!raw) return false;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return false;
  if (Number(payload) < Date.now()) return false;
  const expected = crypto
    .createHmac("sha256", cfg.sessionSecret)
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sessionCookie(value, maxAgeSeconds) {
  return `${COOKIE_NAME}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function instabox(cfg, method, path, body) {
  const res = await fetch(`https://api.instabox.sh${path}`, {
    method,
    redirect: "manual",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-API-Key": cfg.apiKey,
      ...(method === "POST" ? { "Idempotency-Key": crypto.randomUUID() } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text.slice(0, 500) };
  }
  return { status: res.status, data };
}

function machineFromPayload(data) {
  if (!data || typeof data !== "object") return null;
  if (data.machine) return data.machine;
  if (data.data && data.data.machine) return data.data.machine;
  if (data.id && (data.state || data.name)) return data;
  return null;
}

async function getMachine(cfg) {
  const { status, data } = await instabox(
    cfg,
    "GET",
    `/v1/machines/${encodeURIComponent(cfg.machineId)}`
  );
  return { status, data, machine: machineFromPayload(data) };
}

async function checkDsh(cfg) {
  try {
    const res = await fetch(cfg.dshUrl, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(6000),
    });
    // 401 = DSH hidup dan meminta launch token/cookie sesi. 200 juga hidup.
    return { reachable: res.status === 401 || res.status === 200, httpStatus: res.status };
  } catch {
    return { reachable: false, httpStatus: null };
  }
}

function publicStatus(machine, dsh) {
  return {
    ok: true,
    name: machine?.name || "fresh",
    state: machine?.state || "unknown",
    desiredState: machine?.desiredState || null,
    runtimeReady: Boolean(machine?.runtime?.ready),
    autoSuspendAfterSeconds: machine?.autoSuspendAfterSeconds || null,
    dshReachable: dsh.reachable,
    dshHttpStatus: dsh.httpStatus,
    dshUrl: undefined,
  };
}

module.exports = {
  config,
  missingConfig,
  passwordMatches,
  signSession,
  isAuthed,
  sessionCookie,
  sendJson,
  readJsonBody,
  instabox,
  getMachine,
  checkDsh,
  publicStatus,
  SESSION_DAYS,
};
