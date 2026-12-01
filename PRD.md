# PRD — Aplikasi Penjurian Multi-Event "MBtech Riding With Style Awards"

| | |
|---|---|
| **Versi** | 2.0 (Arsitektur Multi-Event + Penyesuaian Lapangan Terkonfirmasi) |
| **Tanggal** | 1 Des 2026 |
| **Platform** | Web App + PWA (target utama: smartphone juri & tablet/desktop admin) |
| **Database** | SQLite (via Prisma ORM) + Auto-Migration aman untuk data produksi |
| **Prinsip** | Akurat (aritmetika integer eksak), presisi, valid, tanpa gimmick, tanpa bias, tanpa hardcode data event. |

---

## 1. Ringkasan

Aplikasi penjurian kompetisi modifikasi jok motor **multi-event** (seri kota / acara berkala). Admin dapat membuat dan mengelola banyak **Event** (lengkap dengan **Nama Event**, **Tanggal**, dan **Lokasi**). Setiap event menyimpan daftar **Peserta**, **Karya + Foto**, **Kriteria & Bobot Penilaian**, **Penugasan Dewan Juri**, serta **Ranking Live, Rekap Nilai, CSV/Excel, dan Berita Acara** secara terpisah dan melekat pada masing-masing event agar data event sebelumnya tidak hilang dan tetap dapat diaudit kapan saja.

---

## 2. Tujuan & Prinsip Desain

**Tujuan**
1. **Multi-Event Tanpa Menghapus Sejarah:** Event lama tetap tersimpan utuh beserta peserta, karya, foto, nomor WhatsApp, deskripsi, nilai juri, dan berita acaranya. Event baru dapat dimulai dari nomor slot `001` lagi tanpa bentrok.
2. **Data Asli Server Aman Saat Upgrade:** Migrasi otomatis (via Prisma migration + startup `ensureSqliteSchema()` dengan auto-backup terlebih dahulu) memetakan 100% data historis ke **Event #1** tanpa mengubah ID, nilai, maupun file foto.
3. **Tanpa Fase Kaku (Fleksibel di Venue):** Menghilangkan fase `PERSIAPAN / PENJURIAN` yang memblokir input; cukup status **Event Berlangsung** vs **Event Selesai (`is_selesai`, Read-Only)**.
4. **Master Juri Terpusat dengan Penugasan per Event (`EventJuri`):** Satu master akun juri dapat ditugaskan ke satu atau beberapa event lewat checklist, sehingga juri hanya melihat event yang menjadi tugasnya dan peringkat resmi per event dihitung adil berdasarkan juri yang bertugas di event tersebut.
5. **Kriteria Penilaian Custom per Event:** Event baru otomatis mewarisi 4 kriteria default, namun admin bebas menyesuaikan nama, deskripsi, bobot (total tepat 100%), serta menambah/menghapus kriteria pada event yang belum memiliki nilai masuk.
6. **Perhitungan 100% Akurat & Terisolasi:** Menggunakan basis point integer (`SCALE = 10.000`, tanpa floating-point error), validasi ketat di client, API, dan DB, serta kunci draft offline terpisah per event (`scope:ev-{eventId}:kodeKarya`).

**Non-Tujuan**
- Login/portal peserta, voting publik, pembayaran, notifikasi WA/email otomatis.
- Penilaian offline penuh untuk Submit Final (koneksi internet wajib untuk konfirmasi Submit Final ke server).

---

## 3. Peran Pengguna

| Role | Hak |
|---|---|
| **Admin** | Kelola multi-event (tambah/edit nama, tanggal, lokasi, kunci Selesai); atur Master Juri & checklist penugasan event; custom kriteria per event; kelola peserta, karya, foto, cetak label QR Niimbot; lihat ranking live & rekap per event; unlock nilai; input nilai pengganti (fallback); export CSV & cetak Berita Acara; backup/restore & audit log |
| **Juri** | Login profil juri (tanpa password) → memilih **Event** yang ditugaskan kepadanya → melihat daftar karya & scan QR pada event tersebut → mengisi nilai privat (autosave draft offline+server, Submit Final, koreksi nilai selama event belum Selesai) |

---

## 4. Kriteria & Perhitungan Penilaian

### 4.1 Kriteria Default (Otomatis Disalin Saat Buat Event Baru)
| # | Kode | Kriteria | Bobot Default | Deskripsi |
|---|---|---|---|---|
| 1 | `DESIGN` | Kreativitas Design | 30% | Design jok yang eksklusif, unik dan menarik |
| 2 | `POLA` | Kreativitas Pola & Grafis | 30% | Keserasian pola, paduan warna & detail grafis pada design jok |
| 3 | `PENGERJAAN` | Kualitas Pengerjaan | 20% | Kerapihan aspek jahitan dan pemasangan |
| 4 | `KENYAMANAN` | Kenyamanan & Penampilan | 20% | Aspek kenyamanan jok saat diduduki serta penampilannya |

### 4.2 Aturan Kustomisasi & Penguncian Kriteria per Event
- Selama sebuah event **belum memiliki data penilaian sama sekali (`penilaian === 0` untuk event tersebut)** dan berstatus belum Selesai, Admin dapat mengubah nama, deskripsi, bobot, serta menambah atau menghapus kriteria event tersebut.
- Total bobot seluruh kriteria pada satu event **wajib tepat 100,00%** (10.000 basis point).
- **Begitu ada minimal 1 data penilaian masuk di event tersebut**, daftar kriteria dan bobot event tersebut **otomatis terkunci** demi integritas skor (tanpa mengunci event lainnya).

### 4.3 Aturan Perhitungan Eksak (Per Event)
```
Langkah 1 (per juri)  : Skor Juri_j  = Σ (Nilai_k × Bobot_k)
Langkah 2 (semua juri): TOTAL        = Σ Skor Juri_j            (jumlah nilai semua juri final)
                        RATA-RATA    = TOTAL ÷ J                J = jumlah juri yang Submit Final
```
- Semua perhitungan memakai bilangan bulat terskala (`bobotBp = persen × 100`, `SCALE = 10.000`). Pembulatan half-up 2 desimal hanya diterapkan saat tampilan/cetak.
- **Peringkat Resmi** di suatu event hanya memuat karya yang telah **Submit Final** oleh **seluruh juri aktif yang ditugaskan (`EventJuri`) di event tersebut**. Karya yang belum dinilai lengkap dipisah ke kelompok *Belum Lengkap* / *Belum Dinilai* agar tidak bias.
- **Tie-breaker:** Rata-rata skor akhir (perbandingan pecahan eksak tanpa float) → rata-rata kriteria dengan bobot terbesar berurutan hingga terkecil → jika tetap sama persis, peringkat sama dan ditandai **`SERI`**.
- Nilai per kriteria: bilangan bulat `0–100`.

---

## 5. Fitur Utama

### 5.1 Manajemen Event (`/admin/events`) & Event Switcher
- **Field Event:** `nama` (wajib), `tanggal` (opsional/tanggal acara `YYYY-MM-DD`), `lokasi` (opsional, mis. nama kota/venue), `isSelesai` (boolean, default `false`).
- **Tanpa `fase` (`PERSIAPAN/PENJURIAN`) & tanpa `isActive` tunggal:** Semua event yang belum ditandai `Selesai` dapat langsung dikelola admin dan dinilai juri kapan saja.
- **Tandai Selesai / Buka Kembali:** Admin dapat menandai event yang sudah rampung sebagai **Selesai (Read-Only)** agar nilai, kriteria, dan data karya event lama terlindungi dari perubahan tidak sengaja.
- **Event Switcher di Admin:** Admin memilih event yang sedang aktif dikelola/dilihat melalui switcher di header admin (disimpan di cookie sesi admin `rwsa_admin_event` dan didukung query `?eventId=`). Seluruh menu admin (*Ranking Live, Karya, Peserta, Kriteria, Cetak Label, Rekap Nilai, Berita Acara, Export CSV*) bekerja terisolasi pada event terpilih dan menampilkan metadata Event (`nama`, `tanggal`, `lokasi`) secara dinamis tanpa hardcode.

### 5.2 Master Juri & Checklist Penugasan Event (`/admin/juri`)
- Master Juri bersifat lintas event (`kodeJuri`, `nama`, `username`, `isActive`).
- Tiap juri memiliki **checklist penugasan event** (`EventJuri`), yang dapat diatur baik dari halaman **Master Juri** maupun halaman **Kelola Event**.
- Pengaman integritas: Juri yang sudah memiliki data nilai pada suatu event tidak boleh di-uncheck dari event tersebut (gunakan toggle Nonaktif jika berhalangan) agar histori dan peringkat tetap konsisten.

### 5.3 Peserta & Karya per Event (`/admin/peserta`, `/admin/karya`)
- Setiap `Peserta` dan `Karya` terikat ke `eventId`.
- Keunikan `kodePeserta` dan `kodeKarya` berlaku **per event** (`UNIQUE(event_id, kode_peserta)` & `UNIQUE(event_id, kode_karya)`), sehingga setiap event baru dapat menggunakan slot/nomor `001..N` yang bersih.
- Kontrol slot cepat (`25, 50, 70, 75, 100` atau custom hingga `250`) dan form input manual tetap tersedia per event.
- Karya mendukung field bersama **Nama**, **Nomor WhatsApp (angka saja)**, **Deskripsi (tersembunyi di balik checklist)**, serta hingga **5 foto** yang otomatis tersinkronisasi antar juri dalam event tersebut.
- Cetak Label QR (Niimbot B1 & A4) menyertakan parameter event (`/juri/karya/{kode}?eventId={id}`) sehingga pemindaian QR langsung mengarah ke karya pada event yang tepat.

### 5.4 Alur Login & Portal Penilaian Juri (`/login`, `/juri`)
1. **Layar Masuk (`/login`):**
   - Otomatis memilih dan menampilkan **Event yang akan datang / terdekat** (`isSelesai = false`, tanggal `>=` hari ini WIB terdekat; fallback ke event berlangsung terbaru atau event selesai terbaru) di bagian tengah bawah judul utama.
   - Tersedia **Hamburger Menu (`☰`) di pojok kanan atas** untuk memilih event lain secara manual.
   - Daftar profil **Dewan Juri** otomatis tersaring mengikuti checklist juri yang ditugaskan (`EventJuri`) pada event terpilih.
2. **Masuk Langsung ke Daftar Karya (`/juri?eventId={id}`):**
   - Setelah memilih profil & menekan *Masuk Portal Juri*, sistem memvalidasi penugasan juri pada event terpilih, menyimpan cookie konteks event juri, dan langsung membuka daftar karya event tersebut tanpa layar pilih event tambahan.
   - Bila juri mengakses `/juri` tanpa `eventId` atau menekan tombol **`⇄ Ganti Event`**, ditampilkan halaman pemilihan Event yang ditugaskan kepadanya lengkap dengan progres penilaian.
3. **Daftar Karya & Panel Nilai:**
   - Banner header menampilkan **Nama Event · Tanggal · Lokasi** secara jelas serta tombol **`Ganti Event`**.
   - Fitur penilaian tetap utuh: filter status, scan QR kamera, upload foto kamera/galeri (termasuk tombol kamera langsung di area kosong), autosave draft Nama/WA/Deskripsi & Nilai ke IndexedDB + server secara real-time, Submit Final dengan konfirmasi, serta tombol Koreksi/Edit Nilai selama event belum ditandai Selesai.
   - Kunci draft lokal (`IndexedDB`) wajib menyertakan ID event (`{scope}:ev-{eventId}:{kodeKarya}`) agar draft antar event tidak pernah tertukar.

### 5.5 Laporan, Berita Acara, Backup & Audit
- **Ranking Live (`/admin`):** Polling real-time khusus event terpilih, menampilkan progres tiap juri yang ditugaskan di event tersebut.
- **Rekap Nilai (`/admin/nilai`) & Input Fallback (`/admin/nilai/input`):** Scoped per event, termasuk validasi penugasan juri dan status kunci event Selesai.
- **Berita Acara (`/admin/berita-acara`) & Export CSV (`/api/admin/export/csv`):** Kop surat, teks narasi, daftar kriteria & bobot, daftar tanda tangan dewan juri, tanggal, dan lokasi seluruhnya diambil dinamis dari database event terpilih (nol hardcode).
- **Backup, Restore, Audit Log, & Fitur Lainnya:** Seluruh fitur existing tetap dipertahankan dan bekerja penuh pada skema multi-event.

---

## 6. Model Data (SQLite + Prisma)

```mermaid
erDiagram
    EVENT ||--o{ EVENT_JURI : "menugaskan"
    JURI ||--o{ EVENT_JURI : "bertugas di"
    EVENT ||--o{ PESERTA : "memiliki"
    EVENT ||--o{ KARYA : "memiliki"
    EVENT ||--o{ KRITERIA : "memakai"
    PESERTA ||--o{ KARYA : "memiliki"
    KARYA ||--o{ KARYA_GAMBAR : "maks 5"
    JURI ||--o{ PENILAIAN : "memberi"
    KARYA ||--o{ PENILAIAN : "dinilai"
    PENILAIAN ||--|{ PENILAIAN_DETAIL : "berisi"
    KRITERIA ||--o{ PENILAIAN_DETAIL : "pada"
```

| Tabel | Kolom Utama |
|---|---|
| `events` | `id`, `nama`, `tanggal` (YYYY-MM-DD / null), `lokasi`, `is_selesai` (boolean), `created_at`, `updated_at` |
| `event_juri` | `id`, `event_id`, `juri_id`, `UNIQUE(event_id, juri_id)` |
| `juri` | `id`, `kode_juri (UNIQUE)`, `nama`, `user_id`, `is_active`, `deleted_at` |
| `peserta` | `id`, `event_id`, `kode_peserta`, `nama`, `deskripsi`, `karya_counter`, `UNIQUE(event_id, kode_peserta)` |
| `karya` | `id`, `event_id`, `peserta_id`, `akronim_karya`, `no_urut`, `kode_karya`, `nama_karya`, `whatsapp`, `deskripsi`, `UNIQUE(event_id, kode_karya)` |
| `karya_gambar` | `id`, `karya_id`, `filename`, `thumb_filename`, `urutan`, `is_cover`, `mime`, `size` |
| `kriteria` | `id`, `event_id`, `kode`, `nama`, `deskripsi`, `bobot (Decimal)`, `urutan`, `UNIQUE(event_id, kode)` |
| `penilaian` | `id`, `client_uuid`, `juri_id`, `karya_id`, `status`, `catatan`, `skor_juri`, `version`, `client_updated_at`, `finalized_at`, `input_oleh`, `UNIQUE(juri_id, karya_id)` |
| `penilaian_detail` | `id`, `penilaian_id`, `kriteria_id`, `nilai`, `bobot_snapshot`, `UNIQUE(penilaian_id, kriteria_id)` |
| `penilaian_history` | riwayat append-only setiap perubahan nilai |
| `audit_log` | catatan audit perubahan event, kriteria, peserta, karya, juri, nilai, dan backup |

---

## 7. Strategi Migrasi Data Produksi (Zero Data Loss)

Saat aplikasi versi multi-event dijalankan di server produksi yang sudah berisi data event sebelumnya:
1. **Backup Pengaman Otomatis:** Sebelum perubahan skema dijalankan, `ensureSqliteSchema()` di `src/instrumentation.ts` memanggil `runBackup("pre-multievent")` untuk membuat snapshot SQLite utuh.
2. **Migrasi Skema & Data Otomatis (Idempoten):**
   - Membuat tabel `events` dan `event_juri`.
   - Mengonversi data `event_setting` yang sudah ada menjadi **Event #1** (`id = 1`, `nama` dari `event_setting`, `is_selesai` bernilai `1` jika sebelumnya `SELESAI`).
   - Menambahkan kolom `event_id INTEGER NOT NULL DEFAULT 1` pada `peserta`, `karya`, dan `kriteria` tanpa menghapus/mengubah ID baris maupun file upload yang ada.
   - Mengisi tabel `event_juri` untuk Event #1 dengan seluruh juri aktif/non-deleted dan seluruh juri yang pernah memiliki baris di `penilaian`.
   - Mengganti unique index global lama (`peserta_kode_peserta_key`, `karya_kode_karya_key`, `kriteria_kode_key`) menjadi composite unique index per event (`(event_id, kode_*)`).
3. **Verifikasi:** Ranking dan nilai historis Event #1 tetap identik 100% sebelum dan sesudah migrasi.
