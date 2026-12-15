const { sessionCookie, sendJson } = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "Method tidak didukung." });
  res.setHeader("Set-Cookie", sessionCookie("", 0));
  return sendJson(res, 200, { ok: true });
};
