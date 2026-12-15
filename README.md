# Hidupkan Mesin — versi Vercel

Panel satu tombol untuk me-resume mesin Instabox `fresh` dan membuka DSH di
`https://neuraly.web.id`. Ini versi mandiri dari ruang Muse "Hidupkan Mesin":
di sini API route serverless Vercel yang memanggil API Instabox langsung,
tanpa Muse.

## Cara deploy

1. Push folder ini ke repo Git (GitHub/GitLab/Bitbucket), atau deploy dari CLI:
   `npx vercel` lalu `npx vercel --prod`.
2. Di Vercel, buka project → **Settings → Environment Variables**, isi:
   - `INSTABOX_API_KEY` — API key Instabox kamu. Server-side saja.
   - `INSTABOX_MACHINE_ID` — `m_agrgme5izyurkkq4csjvxb3sye` (mesin `fresh`).
   - `APP_PASSWORD` — password untuk membuka panel ini. Buat yang panjang.
   - `SESSION_SECRET` — opsional, string acak panjang untuk cookie sesi.
   - `DSH_URL` — opsional, default `https://neuraly.web.id`.
3. Redeploy setelah env diisi, lalu buka URL-nya dan login dengan `APP_PASSWORD`.

## Keamanan — wajib dibaca

- **Jangan deploy tanpa `APP_PASSWORD`.** Tanpa password, siapa pun yang
  menemukan URL-nya bisa membangunkan mesinmu. API route menolak jalan
  (fail-closed) bila env belum lengkap, tapi password lemah tetap risiko.
- API key Instabox hanya ada di env server Vercel. Jangan pernah menaruhnya
  di `public/`, di frontend, atau dengan awalan `NEXT_PUBLIC_`.
- Pertimbangkan juga mengaktifkan **Vercel Deployment Protection** sebagai
  lapisan kedua.
- Key yang pernah terlanjur tersebar (chat, screenshot, repo publik) anggap
  bocor: buat key baru di Instabox dan ganti env-nya.

## Cara kerja

- `GET /api/status` — cek status mesin ke `api.instabox.sh`, plus cek apakah
  DSH terjangkau (HTTP 401 = hidup, meminta launch token/cookie sesi).
- `POST /api/wake` — bila mesin belum `running`, panggil
  `POST /v1/machines/<id>/resume` dengan `Idempotency-Key`, lalu frontend
  memolling `/api/status` tiap 3 detik sampai running + runtime ready +
  DSH terjangkau, baru tombol **Buka DSH** muncul.
- `POST /api/keepalive` — tombol **Tahan 30 Menit**: menjalankan skrip
  keepalive di dalam mesin lewat Instabox `exec`. Skrip berjalan di latar
  (`nohup`, pidfile `/tmp/hm-keepalive.pid`, log `/tmp/hm-keepalive.log`)
  selama `KEEPALIVE_MINUTES` (default 30), tiap 30 detik menyentuh DSH
  lokal `127.0.0.1:3080` dan `DSH_URL` supaya mesin terdeteksi aktif dan
  tidak auto-suspend karena idle. Bila mesin sedang tidur, endpoint ini
  me-resume-nya dulu dan frontend menjalankan keepalive begitu mesin
  running + runtime ready. Selama hitung mundur berjalan tombol nonaktif;
  setelah 30 menit berlalu tombol bisa diklik lagi. Klik berulang saat
  skrip masih jalan tidak menggandakan proses.
- `POST /api/login` / `POST /api/logout` — sesi cookie HttpOnly 30 hari,
  ditandatangani HMAC.

Mesin auto-suspend setelah 30 menit idle, jadi panel ini memang untuk
membangunkannya lagi kapan pun dibutuhkan.
