const { config, missingConfig, passwordMatches, signSession, sessionCookie, sendJson, readJsonBody, SESSION_DAYS } = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "Method tidak didukung." });
  const cfg = config();
  const missing = missingConfig(cfg);
  if (missing.length) return sendJson(res, 500, { ok: false, error: `Env belum lengkap: ${missing.join(", ")}` });
  const body = await readJsonBody(req);
  if (!passwordMatches(body.password, cfg.appPassword)) {
    return sendJson(res, 401, { ok: false, error: "Password salah." });
  }
  res.setHeader("Set-Cookie", sessionCookie(signSession(cfg), SESSION_DAYS * 24 * 60 * 60));
  return sendJson(res, 200, { ok: true });
};
