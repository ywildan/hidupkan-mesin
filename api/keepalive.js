const { config, missingConfig, isAuthed, sendJson, getMachine, instabox } = require("./_lib");

// Menjalankan skrip keepalive di dalam mesin lewat Instabox exec.
// Skrip berjalan di latar (nohup) selama KEEPALIVE_MINUTES (default 30),
// tiap 30 detik menyentuh DSH lokal dan URL publiknya supaya mesin
// terdeteksi aktif dan tidak auto-suspend karena idle.
function keepaliveCmd(minutes, dshUrl) {
  return [
    "cat > /tmp/hm-keepalive.sh <<'EOS'",
    "#!/usr/bin/env bash",
    `MINUTES="\${1:-30}"`,
    `DSH_URL="\${2:-https://neuraly.web.id}"`,
    "END=$(( $(date +%s) + MINUTES * 60 ))",
    "echo \"keepalive mulai $(date -Is) selama ${MINUTES} menit\"",
    "while [ \"$(date +%s)\" -lt \"$END\" ]; do",
    "  curl -s -o /dev/null --max-time 10 http://127.0.0.1:3080/ || true",
    "  curl -s -o /dev/null --max-time 10 \"$DSH_URL\" || true",
    "  date -Is > /tmp/hm-keepalive.heartbeat",
    "  sleep 30",
    "done",
    "echo \"keepalive selesai $(date -Is)\"",
    "rm -f /tmp/hm-keepalive.pid",
    "EOS",
    "chmod +x /tmp/hm-keepalive.sh",
    "if [ -f /tmp/hm-keepalive.pid ] && kill -0 \"$(cat /tmp/hm-keepalive.pid)\" 2>/dev/null; then",
    "  echo already-running",
    "else",
    `  nohup bash /tmp/hm-keepalive.sh ${minutes} ${JSON.stringify(dshUrl)} > /tmp/hm-keepalive.log 2>&1 &`,
    "  echo $! > /tmp/hm-keepalive.pid",
    "  echo started",
    "fi",
  ].join("\n");
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "Method tidak didukung." });
  const cfg = config();
  const missing = missingConfig(cfg);
  if (missing.length) return sendJson(res, 500, { ok: false, error: `Env belum lengkap: ${missing.join(", ")}` });
  if (!isAuthed(req, cfg)) return sendJson(res, 401, { ok: false, error: "Belum login." });

  const minutes = Math.min(240, Math.max(1, parseInt(process.env.KEEPALIVE_MINUTES || "30", 10) || 30));

  const { status, machine } = await getMachine(cfg);
  if (!machine) {
    return sendJson(res, 502, {
      ok: false,
      error: status === 404
        ? "Instabox HTTP 404: mesin tidak ditemukan untuk API key ini. Cek INSTABOX_MACHINE_ID dan workspace API key, lalu redeploy."
        : `Instabox membalas HTTP ${status} tanpa data mesin.`,
    });
  }

  // Mesin tidur: bangunkan dulu, frontend memolling status lalu
  // memanggil endpoint ini lagi begitu mesin running + runtime ready.
  if (machine.state !== "running") {
    const resume = await instabox(
      cfg,
      "POST",
      `/v1/machines/${encodeURIComponent(cfg.machineId)}/resume`,
      {}
    );
    if (resume.status < 200 || resume.status >= 300) {
      return sendJson(res, 502, { ok: false, error: `Resume ditolak Instabox (HTTP ${resume.status}).` });
    }
    return sendJson(res, 202, { ok: true, waking: true, minutes });
  }

  const exec = await instabox(
    cfg,
    "POST",
    `/v1/machines/${encodeURIComponent(cfg.machineId)}/exec`,
    { cmd: keepaliveCmd(minutes, cfg.dshUrl), timeoutSeconds: 30 }
  );
  if (exec.status < 200 || exec.status >= 300) {
    return sendJson(res, 502, { ok: false, error: `Exec keepalive ditolak Instabox (HTTP ${exec.status}).` });
  }

  const out = JSON.stringify(exec.data || {});
  return sendJson(res, 200, {
    ok: true,
    keepalive: true,
    alreadyRunning: out.includes("already-running"),
    minutes,
    until: Date.now() + minutes * 60 * 1000,
  });
};
