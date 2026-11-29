# ⚡ QuestUjian — Web Latihan Ujian Harian Rasa Game RPG

Aplikasi web untuk siswa sekolah yang menggabungkan latihan ujian multi-mapel dengan sistem game (XP, Level RPG, Coin, Toko Power-Up, Daily Streak, dan Misi Harian). Berjalan 100% di browser menggunakan `localStorage` tanpa perlu database atau backend.

## Cara Menjalankan
1. Buka file `index.html` langsung di browser (Chrome / Edge / Firefox), **atau**
2. Jalankan local server ringan (misal `npx serve .` atau ekstensi *Live Server* di VS Code).

## Fitur Utama
- **Pilihan Jenjang Awal & Naik Jenjang (`SD → SMP → SMA → Umum`)**:
  - Saat membuat profil, siswa memilih jenjang awal (`SD`, `SMP`, atau `SMA`).
  - Setiap jenjang memiliki target **Level 1–5** dengan tingkat kesulitan yang meningkat.
  - Setelah lulus target level jenjang, siswa dapat memilih **Tetap di jenjang saat ini** atau **Naik ke jenjang berikutnya** (level diulang ke Level 1 dengan soal baru, sedangkan Coin, Power-Up, Player Level RPG, dan Badge Alumni tetap terbawa).
  - Saat mencapai **Mode Umum**, level bersifat **abadi / tak terbatas** (dapat dimainkan hingga Level 100, 1000+, dan seterusnya).
- **30 Soal per Level Lintas 6 Mapel Umum**:
  - Setiap level berisi 30 soal yang terbagi rata: Matematika (5), IPA (5), IPS (5), Bahasa Indonesia (5), Bahasa Inggris (5), dan PPKn/Pengetahuan Umum (5).
  - Dilengkapi fitur **Simpan & Keluar** agar siswa bisa mencicil soal setiap hari tanpa kehilangan progres.
- **Toko & Bank Soal Salah**:
  - Beli *Power-Up* (`50:50`, `Bekukan Waktu`, `Skip Aman`, `2x XP`, `Perisai Streak`), Avatar, dan Tema UI.
  - Soal yang dijawab salah otomatis tersimpan di tab **Soal Salah** untuk dipelajari dan dikerjakan ulang.
- **Opsional Gemini API Key (BYOK)**:
  - Masukkan API Key Google Gemini di menu **Pengaturan & AI** untuk men-generate variasi 30 soal baru secara otomatis sesuai jenjang & level.
  - Jika API Key kosong atau offline, aplikasi otomatis memakai bank soal lokal dan generator soal matematika prosedural.

- **Multi-Akun & Panel Admin (`🛡️ Admin`)**:
  - Mendukung banyak akun siswa di satu browser (tombol `🔄` di atas atau menu Pengaturan).
  - Panel Admin dilindungi PIN (PIN bawaan: `1234`, bisa diganti di dalam panel) untuk melihat daftar akun, mencari/filter per jenjang, mengedit jenjang/level/XP/koin/streak/power-up akun mana saja, reset progres, hapus akun, dan backup/restore seluruh data akun dalam format JSON.
  - *Catatan:* Data akun tersimpan di `localStorage` browser perangkat saat ini; untuk mengelola akun lintas HP/perangkat berbeda secara online, diperlukan backend/database seperti Supabase atau Firebase.

- **🏆 Leaderboard (4 Kategori)**:
  - **🔥 Streak Terbanyak** — streak harian aktif (streak yang sudah putus tidak dihitung, kecuali masih punya Perisai Streak).
  - **📝 Soal Terbanyak** — total soal yang dijawab sejak akun dibuat, lengkap dengan persentase benar.
  - **⚡ Tercepat** — rekor waktu tercepat menyelesaikan 1 level sampai lulus dengan semua 30 soal terjawab.
  - **👑 Level Tertinggi** — Player Level RPG tertinggi (tie-break: total XP).
  - Mode lokal menampilkan akun di browser itu saja; mode MySQL menampilkan seluruh siswa (aksi `leaderboard` di `api.php`).
  - Akun lama otomatis mendapat data statistik baru dimulai dari 0 (soal yang dikerjakan sebelum update tidak ikut terhitung).

- **🚫 Ban Akun (Panel Admin)**:
  - Tombol **🚫 Ban** (dengan alasan) / **✅ Buka Ban** di setiap akun. Akun diban otomatis hilang dari Leaderboard dan tidak bisa memulai/melanjutkan ujian (muncul layar "Akun Diblokir").
  - Filter **🚫 Akun Diban** dan penghitung akun diban di Panel Admin. Akun diban harus dibuka dulu sebelum diedit/direset.
  - Form **Edit** punya opsi **Reset statistik leaderboard** untuk membersihkan rekor yang mencurigakan.
  - Mode MySQL: status ban disimpan di server (kolom `is_banned`, `ban_reason`, `banned_at`) dan **tidak bisa diubah dari browser siswa**; `set_ban`, `import_all`, dan `change_admin_pin` mewajibkan PIN admin. `api.php` juga menolak simpan data akun yang diban serta statistik yang tidak masuk akal (mis. rekor level < 60 detik).
  - Mode lokal: status ban hanya flag di `localStorage` sehingga tidak aman dari siswa yang paham DevTools.

## Menghubungkan ke Database MySQL (Laragon)
1. Salin atau pindahkan seluruh folder `quest-ujian` ke `C:\laragon\www\quest-ujian`.
2. Pastikan di **Laragon**, tombol **Start All** aktif (Apache & MySQL menyala) dan database `quest_ujian` sudah dibuat di phpMyAdmin/HeidiSQL (atau jalankan `database.sql`).
3. Buka di browser melalui alamat:
   - `http://localhost/quest-ujian` (atau `http://quest-ujian.test`)
   > Update leaderboard menambah kolom `stats_json` pada tabel `accounts`; `api.php` menambahkannya otomatis (atau jalankan `ALTER TABLE` di `database.sql`).
4. Jika koneksi berhasil, badge di pojok kiri atas akan berubah menjadi **`🗄️ MySQL Aktif`**, dan `api.php` otomatis melengkapi kolom yang diperlukan pada tabel `accounts` serta `app_settings`.
