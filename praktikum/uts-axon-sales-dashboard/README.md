# Laporan Proyek UTS Workshop DevOps

## Axon Sales Dashboard — Kelompok 4

| | |
|---|---|
| **Nama** | Tamisa Ulinda Marpaung |
| **NRP** | 3126640048 |
| **Peran di Kelompok** | Product Manager |
| **Mata Kuliah** | Workshop DevOps |
| **Program Studi** | D4 Lanjut Jenjang Teknik Informatika |
| **Institusi** | Politeknik Elektronika Negeri Surabaya |
| **Tahun** | 2026 |

📦 Repository kelompok: [DAFAAHMADFAHRISI/UTSDEVOPSKEL4](https://github.com/DAFAAHMADFAHRISI/UTSDEVOPSKEL4)
📄 Dokumen saya: [PRD.md](source/docs/PRD.md) · [UAT.md](source/docs/UAT.md)
📁 Salinan lengkap kode proyek (snapshot 14 Desember 2026, commit `3b90689`): folder [`source/`](source/)

---

## 1. Ringkasan Proyek

Axon, peritel mobil klasik, belum memiliki sistem terpusat untuk menganalisis data penjualannya. Kelompok 4 membangun **Axon Sales Dashboard**, yaitu dashboard analitik penjualan berbasis web yang:

- berjalan sebagai aplikasi multi-container dengan Docker Compose,
- hanya dapat diakses karyawan yang login,
- diperiksa keamanannya secara otomatis di GitHub Actions, dan
- di-deploy otomatis ke Microsoft Azure VM.

Data berasal dari dataset `classicmodels` (MySQL) yang berisi pelanggan, pesanan, produk, pembayaran, dan karyawan.

## 2. Anggota dan Peran

| Anggota | Peran | Tanggung Jawab Utama |
| --- | --- | --- |
| Tamisa Ulinda Marpaung | Product Manager | PRD, backlog dan sprint di Jira, acceptance criteria, User Acceptance Testing (UAT) |
| Rahadyan Danang Susetyo Pranawa | SecOps / DevSecOps | Docker Compose, Nginx reverse proxy, autentikasi, pipeline keamanan, deployment ke Azure |
| Dafa Ahmad Fahrisi | Developer (Fullstack) | Frontend React/Vite, REST API Express, integrasi MySQL, Dockerfile |

## 3. Arsitektur Singkat

```
Browser ──► Nginx + React (port 5173, satu-satunya port publik)
                │  /api/ diteruskan secara internal
                ▼
           Backend Express (port 5000, tidak dibuka ke publik)
                │
                ▼
           MySQL 8.0 (volume db_data)   ◄── phpMyAdmin (hanya 127.0.0.1:8080)
```

- Network dipisah menjadi `frontend` dan `backend`.
- Login memakai Employee Number + password ter-hash (bcrypt), sesi JWT di cookie `HttpOnly`, dan pembatasan 10 percobaan login per 15 menit.
- Pipeline GitHub Actions menjalankan Gitleaks, npm audit, Semgrep, dan Trivy, lalu deploy ke Azure VM melalui SSH.

## 4. Kontribusi Saya sebagai Product Manager

### 4.1 Product Requirement Document

Saya menyusun dan memelihara [PRD.md](source/docs/PRD.md). Versi 1.0.0 (2 Oktober 2026) berisi 7 fitur. Versi 1.1.0 dan 1.1.1 (14 Desember 2026) menambahkan login, filter periode, KPI baru, pelanggan teratas, dan status API, sehingga totalnya menjadi 11 fitur, serta menyesuaikan kriteria berdasarkan hasil UAT. Setiap perubahan tercatat di tabel Riwayat Perubahan.

### 4.2 Backlog dan Sprint (Jira, board AXON4)

| Sprint | Periode | Isi |
| --- | --- | --- |
| 1 | 9 – 22 Sep 2026 | PRD, backlog & acceptance criteria, repository Git, database, koneksi REST API, kontainerisasi |
| 2 | 23 Sep – 6 Okt 2026 | Fitur dashboard 1–7 |
| 3 | 7 – 25 Okt 2026 | Secret scanning, SAST & SCA, scan image Docker |
| 4 | 26 Okt – 7 Nov 2026 | CI/CD GitHub Actions, deployment ke Azure VM, code review & security audit |
| 5 | 7 – 14 Des 2026 | Nginx & penutupan port, login karyawan, redesign dashboard & filter periode, UAT |

Setiap issue memiliki assignee, epic, sprint, dan due date. Tanggal penyelesaian dicocokkan dengan riwayat commit di repository kelompok.

### 4.3 Acceptance Criteria

Setiap fitur di PRD memiliki acceptance criteria yang dapat diuji. Contohnya untuk Login Karyawan: tanpa login semua endpoint `/api` menolak dengan status 401, password disimpan dalam bentuk hash, dan percobaan login berlebih ditolak sementara.

### 4.4 User Acceptance Testing

Saya menjalankan UAT secara manual (black-box) pada 14 Desember 2026 langsung di aplikasi production di Azure, mengacu ke acceptance criteria di PRD. Hasil lengkap ada di [UAT.md](source/docs/UAT.md).

| Bagian | Skenario | Hasil |
| --- | --- | --- |
| A. Login | 6 | Lulus |
| B. Filter Periode | 3 | Lulus |
| C. KPI & Visualisasi | 13 | Lulus |
| D. Keamanan & Infrastruktur | 4 | Lulus |
| **Total** | **26** | **26 Lulus** |

Contoh hasil: tanpa filter, dashboard menampilkan Total Revenue $9,604,191, 326 pesanan, dan 98 pelanggan, sesuai dengan hasil query SQL. Akses langsung ke port 5000 (backend) dan 8080 (phpMyAdmin) dari luar ditolak (`ERR_CONNECTION_REFUSED`).

## 5. Keterkaitan dengan Materi Praktikum

| Bab | Topik | Penerapan di Proyek |
| --- | --- | --- |
| 1 | Fondasi DevSecOps | Pembagian peran, shift-left security di pipeline, dokumentasi sebagai evidence (PRD, UAT) |
| 2 | Container & Docker | Dockerfile backend dan frontend (multi-stage), `.dockerignore` |
| 3 | Network, Volume, Compose | Network `frontend`/`backend` terpisah, volume `db_data`, healthcheck database |
| 4 | Web Service & Reverse Proxy | Nginx menyajikan frontend dan meneruskan `/api/` ke backend |
| 5 | Database Service | MySQL 8.0 dengan init script dan user aplikasi terpisah |
| 8 | Docker Security | Scan image dengan Trivy |
| 9 | Identity & Access Management | Login karyawan dengan bcrypt, JWT, dan rate limit (tanpa Keycloak) |
| 10, 12, 13 | CI/CD, SAST, SCA | GitHub Actions dengan Gitleaks, Semgrep, npm audit, dan deploy otomatis ke Azure |

## 6. Keterbatasan dan Rencana Pengembangan

Hal berikut belum diterapkan dan tercatat di PRD bagian 4:

- Logging terpusat (Bab 6) dan monitoring Prometheus/Grafana (Bab 7).
- HTTPS / TLS.
- Container berjalan sebagai user non-root.
- Security scan yang menghentikan pipeline jika ada temuan HIGH/CRITICAL (saat ini masih soft gate).
- Identity provider terpusat (Keycloak) dan pembagian role.

## 7. Kesimpulan

Kelompok 4 berhasil membangun dashboard penjualan multi-container yang aman diakses, ter-deploy otomatis ke Azure, dan tervalidasi melalui 26 skenario UAT. Sebagai Product Manager, saya memastikan kebutuhan produk terdokumentasi di PRD, pekerjaan tim terlacak di 5 sprint Jira, dan produk akhir sesuai acceptance criteria. Pengembangan berikutnya difokuskan pada observability, HTTPS, dan hardening container.
