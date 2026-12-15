const { config, missingConfig, isAuthed, sendJson, getMachine, checkDsh, publicStatus } = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "GET") return sendJson(res, 405, { ok: false, error: "Method tidak didukung." });
  const cfg = config();
  const missing = missingConfig(cfg);
  if (missing.length) return sendJson(res, 500, { ok: false, error: `Env belum lengkap: ${missing.join(", ")}` });
  if (!isAuthed(req, cfg)) return sendJson(res, 401, { ok: false, error: "Belum login." });

  const { status, machine } = await getMachine(cfg);
  if (!machine) return sendJson(res, 502, { ok: false, error: status === 404 ? "Instabox HTTP 404: mesin tidak ditemukan untuk API key ini. Cek INSTABOX_MACHINE_ID persis m_agrgme5izyurkkq4csjvxb3sye dan pastikan API key dari workspace yang sama, lalu redeploy." : `Instabox membalas HTTP ${status} tanpa data mesin.` });
  const dsh = machine.state === "running" ? await checkDsh(cfg) : { reachable: false, httpStatus: null };
  const body = publicStatus(machine, dsh);
  body.dshUrl = cfg.dshUrl;
  return sendJson(res, 200, body);
};
