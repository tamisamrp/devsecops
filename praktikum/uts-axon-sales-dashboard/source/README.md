# UTS DevOps & DevSecOps Kelompok 4 - Axon Sales Dashboard

Aplikasi Dashboard Analisis Penjualan Real-time berbasis **Multi-Container Docker** yang menerapkan praktik terbaik **DevSecOps (Shift-Left Security)** dan **Automated Continuous Deployment (CI/CD)** ke cloud **Microsoft Azure**.

---

## 👥 Anggota Tim & Pembagian Peran

| Nama | Peran (Role) | Tanggung Jawab Utama |
| :--- | :--- | :--- |
| **Tamisa** | **Product Manager (PM)** | Penyusunan *Product Requirement Document (PRD)*, pengelolaan *Product Backlog*, penentuan *Acceptance Criteria*, dan *User Acceptance Testing (UAT)*. |
| **Danang** | **SecOps / DevSecOps** | Manajemen kontainerisasi (`compose.yml`), implementasi security pipeline (SAST, SCA, Secret Scanning, Container Audit), dan deployment cloud ke Microsoft Azure. |
| **Dafa** | **Developer (Fullstack)** | Pengembangan antarmuka pengguna (React/Vite), arsitektur REST API server (Node.js/Express), integrasi database MySQL, dan penulisan Dockerfile. |

📄 *Dokumentasi lengkap kebutuhan produk dapat dilihat pada [docs/PRD.md](docs/PRD.md).*

---

## 🚀 Live Production Deployment (Microsoft Azure)

Aplikasi telah berhasil di-deploy ke cloud **Microsoft Azure (Region Indonesia Central - Jakarta)**:

* 🌐 **Frontend Dashboard:** `http://<AZURE_VM_PUBLIC_IP>:5173` *(production build, served by Nginx)*
* ⚙️ **Backend REST API:** diakses melalui frontend pada `/api`; port backend hanya tersedia di jaringan Docker
* 🗄️ **Database Manager (phpMyAdmin):** tersedia di localhost VM pada `http://127.0.0.1:8080` *(gunakan SSH tunnel untuk akses jarak jauh)*
* 🖥️ **Spesifikasi VM:** `Standard_B2als_v2` (2 vCPUs, 4 GiB RAM, Ubuntu 24.04 LTS)

> 🔒 *Catatan Keamanan (SecOps): Alamat IP Publik aktual disimpan secara aman pada repositori rahasia tim dan laporan pengujian untuk mencegah scanning publik yang tidak sah.*

---

## 🛡️ Arsitektur Pipeline DevSecOps (CI/CD Automation)

Pipeline pengujian otomatis berjalan di **GitHub Actions** setiap kali ada `push` atau `pull request` ke branch `main`:

```
[ Git Push / Commit ]
         │
         ▼
 ┌─────────────────────────────────────────────────────────────┐
 │                 DEVSECOPS SECURITY GATES                    │
 ├──────────────────────────────┬──────────────────────────────┤
 │ 🔑 Secret Scanning           │ 📦 Dependency Audit (SCA)    │
 │    (Gitleaks)                │    (npm audit high level)    │
 ├──────────────────────────────┼──────────────────────────────┤
 │ 🔍 Static Code Analysis SAST │ 🐳 Container Security Scan   │
 │    (Semgrep Security Audit)  │    (Aqua Security Trivy)     │
 └──────────────────────────────┴──────────────────────────────┘
         │ (Semua Lolos / Centang Hijau ✅)
         ▼
 🚀 Automated Continuous Deployment (CD via SSH ke Azure VM)
    └─ git pull origin main
    └─ docker compose up --build -d
```

---

## 🎯 Fitur Dashboard & Acceptance Criteria (Validasi PM)

Halaman dashboard menampilkan data penjualan dari MySQL dengan filter tanggal yang diterapkan ke seluruh KPI dan visualisasi:

1. **Filter Periode:** Rentang tanggal awal dan akhir untuk membatasi data di seluruh dashboard.
2. **KPI Penjualan:** Revenue, jumlah pesanan, pelanggan yang bertransaksi, rata-rata nilai pesanan, dan jumlah pengiriman terlambat.
3. **Tren Penjualan Bulanan:** Area chart revenue dan garis jumlah pesanan dengan perbandingan revenue bulan terakhir terhadap bulan sebelumnya.
4. **Top 5 Produk Terlaris:** Peringkat produk berdasarkan kuantitas dan revenue.
5. **Pelanggan dengan Kontribusi Terbesar:** Peringkat pelanggan berdasarkan revenue dan jumlah pesanan.
6. **Distribusi Revenue per Kategori:** Donut chart pangsa lini produk.
7. **Status Pemenuhan Pesanan:** Jumlah dan persentase pesanan per status.
8. **Pasar Global:** Horizontal bar chart negara dengan revenue tertinggi.
9. **Performa Sales Representative:** Peringkat staf penjualan berdasarkan revenue.
10. **Status API:** Indikator koneksi backend dan database yang diperbarui bersama data dashboard.
11. **Login Karyawan:** Akses dashboard diwajibkan melalui Employee Number dan password hash; akun demo dikonfigurasi lewat environment, tanpa halaman daftar akun.

---

## 📐 Arsitektur Tata Letak Antarmuka (UI Hierarchy)

```
+-----------------------------------------------------------------------+
| [Header] Dashboard [Akun] [Status API] [Refresh] [Keluar]            |
+-----------------------------------------------------------------------+
| [Filter] Dari tanggal: ____ Sampai tanggal: ____ [Terapkan] [Reset]   |
+-----------------------------------+-----------------------------------+
| [KPI] Revenue | Orders | Customers | Avg Order | Late Shipments       |
+-----------------------------------+-----------------------------------+
| [Tren Bulanan: Revenue + Orders]  | [Top 5 Produk Terlaris]           |
+-----------------------------------+-----------------------------------+
| [Baris 3] Donut Kategori Produk   | Status Pemenuhan (Progress Bar)   |
+-----------------------------------+-----------------------------------+
| [Baris 4] Top 8 Negara (Horiz Bar)| Leaderboard Sales Rep (Badge)     |
+-----------------------------------+-----------------------------------+
| [Pelanggan dengan Kontribusi Terbesar]                                |
+-----------------------------------------------------------------------+
```

---

## 💻 Panduan Menjalankan di Lingkungan Lokal (Local Setup)

### Prasyarat:
* Git
* Docker & Docker Compose

### Langkah Instalasi:
1. Clone repositori ini:
   ```bash
   git clone https://github.com/DAFAAHMADFAHRISI/UTSDEVOPSKEL4.git
   cd UTSDEVOPSKEL4
   ```

2. Buat file `.env` di root direktori proyek:
   ```env
   DB_HOST=db
   DB_PORT=3306
   DB_NAME=axon_sales
   DB_USER=axon_user
   DB_PASSWORD=axon_password_123
   MYSQL_ROOT_PASSWORD=root_password_123
   PORT=5000
   FRONTEND_ORIGIN=http://localhost:5173
   AUTH_TOKEN_SECRET=
   AUTH_COOKIE_SECURE=false
   DEMO_EMPLOYEE_NUMBER=
   DEMO_EMPLOYEE_PASSWORD=
   ```
   Image frontend production menggunakan `/api` sebagai base URL API; Nginx frontend meneruskan path tersebut ke backend. Atur `FRONTEND_ORIGIN` sesuai origin browser, misalnya `http://<AZURE_VM_PUBLIC_IP>:5173` pada VM.
   Isi `AUTH_TOKEN_SECRET` dengan nilai acak minimal 32 byte, `DEMO_EMPLOYEE_NUMBER` dengan nomor karyawan yang ada (misalnya `1002`), dan `DEMO_EMPLOYEE_PASSWORD` dengan password unik sepanjang 12–72 byte. Jangan commit `.env`. Password demo disimpan dalam bentuk hash. Login menggunakan **Employee Number**. Untuk deployment publik, aktifkan HTTPS dan ubah `AUTH_COOKIE_SECURE=true` serta `FRONTEND_ORIGIN` ke origin frontend HTTPS.
   
   Backend menambahkan kolom `passwordHash` jika belum ada, sehingga volume MySQL lama tidak perlu dihapus. Saat backend mulai, password untuk Employee Number demo yang dikonfigurasi akan di-hash ulang dari environment.

3. Jalankan aplikasi via Docker Compose:
   ```bash
   docker compose up --build -d
   ```

4. Akses melalui browser:
   * Frontend dan API: `http://localhost:5173` (`/api` diproxy secara internal ke backend)
   * phpMyAdmin: `http://localhost:8080`

---

## 📋 Matriks Tugas & Status Pelaksanaan

- [x] **Penyusunan Requirement, Product Backlog & PRD** — *Tamisa (PM)*
- [x] **Pengembangan Frontend React & Backend Express.js** — *Dafa (Developer)*
- [x] **Integrasi REST API dan Visualisasi Data** — *Dafa (Developer)*
- [x] **Docker Multi-Container Orchestration (`compose.yml`)** — *Danang (SecOps)*
- [x] **Automated DevSecOps Pipeline (Gitleaks, Semgrep, Trivy, SCA)** — *Danang (SecOps)*
- [x] **Automated Continuous Deployment (CD) ke Microsoft Azure** — *Danang (SecOps)*
- [x] **Security Review, Cloud Deployment Audit & Validasi UAT** — *Tim (Tamisa, Danang, Dafa)*
