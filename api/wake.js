const { config, missingConfig, isAuthed, sendJson, getMachine, instabox, checkDsh, publicStatus } = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "Method tidak didukung." });
  const cfg = config();
  const missing = missingConfig(cfg);
  if (missing.length) return sendJson(res, 500, { ok: false, error: `Env belum lengkap: ${missing.join(", ")}` });
  if (!isAuthed(req, cfg)) return sendJson(res, 401, { ok: false, error: "Belum login." });

  const before = await getMachine(cfg);
  if (!before.machine) return sendJson(res, 502, { ok: false, error: `Instabox membalas HTTP ${before.status} tanpa data mesin.` });

  if (before.machine.state === "running") {
    const dsh = await checkDsh(cfg);
    const body = publicStatus(before.machine, dsh);
    body.dshUrl = cfg.dshUrl;
    body.alreadyRunning = true;
    return sendJson(res, 200, body);
  }

  const { status, data } = await instabox(
    cfg,
    "POST",
    `/v1/machines/${encodeURIComponent(cfg.machineId)}/resume`,
    {}
  );
  if (status < 200 || status >= 300) {
    return sendJson(res, 502, { ok: false, error: `Resume ditolak Instabox (HTTP ${status}).` });
  }
  // Frontend memolling /api/status sampai running + DSH terjangkau.
  return sendJson(res, 202, {
    ok: true,
    waking: true,
    operationId: data && data.id ? data.id : null,
    dshUrl: cfg.dshUrl,
  });
};
