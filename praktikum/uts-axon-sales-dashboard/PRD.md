# Product Requirement Document (PRD)
## Project: Axon Sales Dashboard (DevSecOps Implementation)

---

## 📋 Informasi Dokumen

| Parameter | Detail |
| :--- | :--- |
| **Nama Proyek** | Axon Sales Dashboard |
| **Versi Dokumen** | 1.1.1 |
| **Tanggal** | 14 Desember 2026 |
| **Status** | Approved, seluruh fitur lulus UAT 14 Desember 2026 (lihat [docs/UAT.md](UAT.md)) |
| **Studi Kasus** | Penerapan Best Practices DevSecOps pada Axon-Sales |
| **Product Manager** | Tamisa |

### Riwayat Perubahan

| Versi | Tanggal | Perubahan |
| :--- | :--- | :--- |
| 1.0.0 | 2 Oktober 2026 | Versi awal: 7 fitur metrik dashboard, kebutuhan non-fungsional, dan pembagian peran. |
| 1.1.0 | 14 Desember 2026 | Menambah fitur Login Karyawan, Filter Periode, KPI Rata-rata Nilai Pesanan & Pengiriman Terlambat, Pelanggan dengan Kontribusi Terbesar, dan Status API. Memperbarui kebutuhan keamanan (Nginx reverse proxy, penutupan port, rate limit login) dan menambah pemetaan sprint Jira. |
| 1.1.1 | 14 Desember 2026 | Penyesuaian kriteria 2.4 Tren Penjualan Bulanan dan 2.9 Top 8 Negara agar sesuai tampilan yang disepakati, berdasarkan hasil UAT dan keputusan PM. |

---

## 👥 Tim & Pembagian Peran

| Nama | Peran (Role) | Tanggung Jawab Utama |
| :--- | :--- | :--- |
| **Tamisa** | **Product Manager (PM)** | Penyusunan *Requirement* dan PRD, pengelolaan *Product Backlog* dan sprint di Jira (board AXON4), penentuan *Acceptance Criteria*, serta *User Acceptance Testing (UAT)*. |
| **Danang** | **SecOps / DevSecOps** | Pembuatan *Docker Compose*, Nginx reverse proxy, autentikasi, security pipeline (Gitleaks, Semgrep, npm audit, Trivy), dan deployment ke Microsoft Azure. |
| **Dafa** | **Developer (Fullstack)** | Pengembangan antarmuka pengguna (React/Vite), REST API (Node.js/Express), integrasi database MySQL, dan penulisan Dockerfile aplikasi. |

---

## 🎯 1. Latar Belakang & Tujuan Proyek

### 1.1 Latar Belakang
Axon, peritel mobil klasik, belum memiliki sistem terpusat untuk mengelola dan menganalisis data penjualannya, sehingga pengambilan keputusan menjadi lambat dan rawan salah. Tim membangun dashboard terpusat untuk memantau performa penjualan, operasional pesanan, dan kinerja tim sales. Proses pengembangannya menerapkan prinsip **DevSecOps** sehingga aplikasi fungsional, aman, dan dapat di-deploy secara otomatis.

### 1.2 Tujuan
1. Menyediakan **1 halaman dashboard** yang hanya dapat diakses karyawan yang login, dengan 11 fitur analitik penjualan.
2. Mengintegrasikan Frontend (React/Vite) dan Backend (Node.js/Express) melalui REST API dengan data dari database MySQL.
3. Menjalankan aplikasi dalam arsitektur multi-container (Docker Compose) di Microsoft Azure dengan kontrol keamanan SecOps.

---

## 🧩 2. Ruang Lingkup Produk & Fitur Utama (Product Backlog)

Seluruh fitur berada di halaman dashboard utama. Kolom **Status** mengacu pada hasil UAT di [docs/UAT.md](UAT.md).

| No | Fitur | Jenis | Sprint Jira | Status |
| :--- | :--- | :--- | :--- | :--- |
| 2.1 | Login Karyawan | Baru (v1.1) | Sprint 5 | Lulus |
| 2.2 | Filter Periode | Baru (v1.1) | Sprint 5 | Lulus |
| 2.3 | KPI Ringkasan Penjualan | Diperbarui (v1.1) | Sprint 2 & 5 | Lulus |
| 2.4 | Tren Penjualan Bulanan | Tetap | Sprint 2 | Lulus |
| 2.5 | Top 5 Produk Terlaris | Tetap | Sprint 2 | Lulus |
| 2.6 | Pelanggan dengan Kontribusi Terbesar | Baru (v1.1) | Sprint 5 | Lulus |
| 2.7 | Distribusi Revenue per Kategori | Tetap | Sprint 2 | Lulus |
| 2.8 | Status Pemenuhan Pesanan | Tetap | Sprint 2 | Lulus |
| 2.9 | Top 8 Negara Pasar Terbesar | Tetap | Sprint 2 | Lulus |
| 2.10 | Leaderboard Sales Representative | Tetap | Sprint 2 | Lulus |
| 2.11 | Status API | Baru (v1.1) | Sprint 5 | Lulus |

### 2.1 Login Karyawan
- **Deskripsi:** Dashboard hanya dapat dibuka oleh karyawan Axon yang login menggunakan *Employee Number* dan password.
- **Kriteria Penerimaan:**
  - Tanpa login, pengguna hanya melihat halaman login, dan semua endpoint data `/api` menolak request dengan status 401.
  - Login dengan Employee Number dan password yang benar membuka dashboard.
  - Login dengan password salah menampilkan pesan error tanpa menyebutkan bagian mana yang salah.
  - Password disimpan dalam bentuk hash (bcrypt), tidak pernah dalam teks biasa.
  - Lebih dari 10 percobaan login dalam 15 menit dari sumber yang sama ditolak sementara.
  - Sesi berlaku maksimal 8 jam, dan tombol **Keluar** mengakhiri sesi.

### 2.2 Filter Periode
- **Deskripsi:** Pengguna memilih rentang tanggal pesanan untuk membatasi data di seluruh dashboard.
- **Kriteria Penerimaan:**
  - Tersedia isian *Dari tanggal* dan *Sampai tanggal*, serta tombol **Terapkan** dan **Reset**.
  - Setelah **Terapkan**, seluruh KPI dan visualisasi hanya menghitung pesanan dalam rentang tersebut.
  - Jika tanggal mulai setelah tanggal akhir, muncul pesan error dan data tidak dimuat ulang.
  - **Reset** mengembalikan dashboard ke seluruh periode data.

### 2.3 KPI Ringkasan Penjualan
- **Deskripsi:** 5 *Metric Card* di bagian atas dashboard.
- **Komponen Metric:** Total Revenue, Total Orders, Total Customers (pelanggan yang bertransaksi), Rata-rata Nilai Pesanan, dan Pengiriman Terlambat (pesanan yang dikirim setelah tanggal yang diminta).
- **Kriteria Penerimaan:**
  - Data diambil dari endpoint `/api/sales-summary` dan mengikuti Filter Periode.
  - Format mata uang USD dengan pemisah ribuan.
  - Tanpa filter, angka sama dengan hasil query SQL di `database/Axon SQL.sql`.

### 2.4 Tren Penjualan Bulanan
- **Deskripsi:** Grafik tren untuk memantau fluktuasi penjualan per bulan.
- **Komponen:** *Area Chart* revenue per bulan.
- **Kriteria Penerimaan:**
  - Mengagregasikan revenue per bulan untuk seluruh periode data (atau periode filter).
  - Menampilkan *tooltip* berisi bulan dan revenue saat kursor diarahkan ke titik grafik.

### 2.5 Top 5 Produk Terlaris
- **Deskripsi:** Peringkat produk terbaik berdasarkan kuantitas dan revenue.
- **Kriteria Penerimaan:**
  - Menampilkan 5 produk dengan unit terjual terbanyak.
  - Menampilkan total revenue setiap produk.

### 2.6 Pelanggan dengan Kontribusi Terbesar
- **Deskripsi:** Peringkat pelanggan berdasarkan kontribusi revenue.
- **Kriteria Penerimaan:**
  - Menampilkan 5 pelanggan dengan revenue terbesar, beserta negara dan jumlah pesanannya.
  - Mengikuti Filter Periode.

### 2.7 Distribusi Revenue per Kategori Produk
- **Deskripsi:** Kontribusi revenue per lini produk.
- **Komponen:** *Donut Chart*.
- **Kriteria Penerimaan:**
  - Menampilkan persentase revenue tiap kategori (Classic Cars, Vintage Cars, Motorcycles, dll.).
  - Setiap potongan memiliki warna berbeda dan legenda.

### 2.8 Status Pemenuhan Pesanan
- **Deskripsi:** Ringkasan status pemrosesan pesanan.
- **Kriteria Penerimaan:**
  - Menampilkan jumlah dan persentase pesanan untuk status *Shipped*, *In Process*, *On Hold*, *Resolved*, *Disputed*, dan *Cancelled*.

### 2.9 Top 8 Negara Pasar Terbesar
- **Deskripsi:** 8 negara penyumbang revenue terbesar.
- **Komponen:** *Horizontal Bar Chart*.
- **Kriteria Penerimaan:**
  - Menampilkan 8 negara dengan revenue tertinggi, berurutan dari yang terbesar.
  - Menampilkan revenue negara saat kursor diarahkan ke batang grafik.

### 2.10 Leaderboard Sales Representative
- **Deskripsi:** Peringkat kinerja staf penjualan.
- **Kriteria Penerimaan:**
  - Peringkat berdasarkan total revenue dan jumlah klien yang dikelola.
  - Lencana 🥇, 🥈, 🥉 untuk 3 posisi teratas.

### 2.11 Status API
- **Deskripsi:** Indikator koneksi backend dan database di header dashboard.
- **Kriteria Penerimaan:**
  - Menampilkan status terhubung saat backend dan database aktif.
  - Menampilkan pesan error yang jelas saat backend tidak dapat dihubungi.
  - Tombol **Refresh** memuat ulang seluruh data.

---

## 📐 3. Arsitektur Antarmuka (UI Layout)

```
+-----------------------------------------------------------------------+
| [Header] Dashboard   [Akun]  [Status API]  [Refresh]  [Keluar]        |
+-----------------------------------------------------------------------+
| [Filter] Dari tanggal ____  Sampai tanggal ____  [Terapkan] [Reset]   |
+-----------------------------------------------------------------------+
| [KPI] Revenue | Orders | Customers | Rata-rata Pesanan | Terlambat    |
+-----------------------------------+-----------------------------------+
| Tren Penjualan Bulanan            | Top 5 Produk Terlaris             |
+-----------------------------------+-----------------------------------+
| Distribusi Revenue per Kategori   | Status Pemenuhan Pesanan          |
+-----------------------------------+-----------------------------------+
| Top 8 Negara                      | Leaderboard Sales Rep             |
+-----------------------------------+-----------------------------------+
| Pelanggan dengan Kontribusi Terbesar                                  |
+-----------------------------------------------------------------------+
```

---

## 🛡️ 4. Kebutuhan Non-Fungsional & DevSecOps

| Kebutuhan | Kriteria | Status (14 Des 2026) |
| :--- | :--- | :--- |
| Container image scanning | Image backend & frontend dipindai Trivy di pipeline | Terpenuhi |
| Secret scanning, SAST, SCA | Gitleaks, Semgrep, dan npm audit berjalan otomatis di GitHub Actions | Terpenuhi (hasil scan belum menghentikan pipeline) |
| Manajemen rahasia | Kredensial di `.env`, tidak di-commit ke repository | Terpenuhi |
| Autentikasi | Login wajib, password ter-hash, rate limit login | Terpenuhi |
| Eksposur jaringan | Hanya frontend (Nginx) yang dibuka. Backend dan MySQL tidak dapat diakses dari luar. phpMyAdmin hanya dari localhost VM | Terpenuhi |
| Non-root user | Container berjalan bukan sebagai root | Belum terpenuhi |
| HTTPS | Akses publik melalui HTTPS | Belum terpenuhi |
| Performa | Waktu muat awal dashboard < 2 detik | Terpenuhi |
| Responsivitas | Tampilan rapi di layar desktop dan tablet | Terpenuhi |
| Kontainerisasi | Frontend, backend, MySQL, dan phpMyAdmin diorkestrasi via `compose.yml` | Terpenuhi |

---

## 📋 5. Pemetaan Sprint (Jira, Board AXON4)

| Sprint | Periode | Isi | Status |
| :--- | :--- | :--- | :--- |
| Sprint 1 | 9 – 22 Sep 2026 | PRD, backlog & acceptance criteria, repository Git, database, koneksi REST API, kontainerisasi | Done |
| Sprint 2 | 23 Sep – 6 Okt 2026 | Fitur dashboard 1–7 | Done |
| Sprint 3 | 7 – 25 Okt 2026 | Secret scanning, SAST & SCA, scan image Docker | Done |
| Sprint 4 | 26 Okt – 7 Nov 2026 | CI/CD GitHub Actions, deployment ke Azure VM, code review & security audit | Done |
| Sprint 5 | 7 – 14 Des 2026 | Nginx & penutupan port, login karyawan, redesign dashboard & filter periode, UAT | Done |

---

## 📈 6. Kriteria Keberhasilan (Definition of Done)

1. Seluruh 11 fitur pada bagian 2 berstatus **Lulus** di [docs/UAT.md](UAT.md).
2. Stack berjalan tanpa error melalui `docker compose up --build -d`.
3. Aplikasi berjalan di Microsoft Azure dan hanya dapat diakses setelah login.
4. Pipeline GitHub Actions berjalan tanpa job yang gagal.
