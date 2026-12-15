# User Acceptance Testing (UAT) — Axon Sales Dashboard

## Informasi Pengujian

| Parameter | Detail |
| :--- | :--- |
| **Versi aplikasi** | Commit `976c4b0` (13 Desember 2026) |
| **Acuan kebutuhan** | [docs/PRD.md](PRD.md) versi 1.1.1 |
| **Lingkungan** | Azure VM (production), akses lewat browser di port 5173 |
| **Penguji** | Tamisa (Product Manager) |
| **Pendamping** | Dafa (Developer), Danang (SecOps) |
| **Tanggal uji** | 14 Desember 2026 |

**Cara mengisi:** jalankan setiap skenario secara berurutan, tulis hasil yang terlihat di kolom *Hasil Aktual*, lalu isi *Status* dengan **Lulus** atau **Gagal**. Akun demo memakai `DEMO_EMPLOYEE_NUMBER` dan `DEMO_EMPLOYEE_PASSWORD` dari file `.env` di VM. Jangan menulis password di dokumen ini.

---

## A. Login Karyawan (PRD 2.1)

| ID | Skenario | Langkah | Hasil yang Diharapkan | Hasil Aktual | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| UAT-01 | Akses tanpa login | Buka alamat dashboard di jendela browser baru (incognito) | Hanya halaman login yang tampil, data dashboard tidak terlihat | Hanya halaman login yang tampil | Lulus |
| UAT-02 | Login berhasil | Isi Employee Number dan password akun demo, klik **Masuk** | Dashboard terbuka dan nama akun tampil di header | Dashboard terbuka, header menampilkan Diane Murphy #1002 | Lulus |
| UAT-03 | Password salah | Isi Employee Number benar dengan password salah, klik **Masuk** | Muncul pesan "Employee number or password is incorrect.", dashboard tidak terbuka | Muncul pesan "Employee number or password is incorrect." | Lulus |
| UAT-04 | Isian kosong | Klik **Masuk** tanpa mengisi apa pun | Login ditolak dengan pesan error | Browser menolak dengan pesan "Please fill out this field." | Lulus |
| UAT-05 | API tanpa login | Di jendela incognito, buka `/api/sales-summary` | Respons ditolak: "Authentication required." | Respons `{"error":"Authentication required."}` | Lulus |
| UAT-06 | Keluar | Setelah login, klik **Keluar** lalu refresh halaman | Kembali ke halaman login | Kembali ke halaman login setelah Keluar dan refresh | Lulus |

## B. Filter Periode (PRD 2.2)

| ID | Skenario | Langkah | Hasil yang Diharapkan | Hasil Aktual | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| UAT-07 | Filter valid | Isi 01/01/2004 – 31/12/2004, klik **Terapkan** | Semua KPI dan grafik berubah, hanya menghitung pesanan tahun 2004 | Revenue $4,515,906; Orders 151; Customers 89; Avg $29,907; Terlambat 0 | Lulus |
| UAT-08 | Tanggal terbalik | Isi tanggal mulai setelah tanggal akhir, klik **Terapkan** | Rentang tanggal terbalik tidak dapat diterapkan, data tidak berubah | Kalender Sampai tanggal menonaktifkan tanggal sebelum Dari tanggal | Lulus |
| UAT-09 | Reset | Klik **Reset** | Dashboard kembali menampilkan seluruh periode data | Kolom tanggal kosong, angka kembali ke periode penuh | Lulus |

## C. KPI & Visualisasi (PRD 2.3 – 2.11)

Uji dilakukan **tanpa filter** (setelah Reset). Nilai acuan berasal dari dataset classicmodels dan tangkapan layar dashboard 13 Des 2026. Cocokkan juga dengan query di `database/Axon SQL.sql`.

| ID | Fitur | Hasil yang Diharapkan | Hasil Aktual | Status |
| :--- | :--- | :--- | :--- | :--- |
| UAT-10 | Total Revenue | $9,604,191 | $9,604,191 | Lulus |
| UAT-11 | Total Orders | 326 | 326 | Lulus |
| UAT-12 | Total Customers (bertransaksi) | 98 | 98 | Lulus |
| UAT-13 | Rata-rata Nilai Pesanan | $29,461 | $29,461 | Lulus |
| UAT-14 | Pengiriman Terlambat | 1 pesanan | 1 | Lulus |
| UAT-15 | Tren Penjualan Bulanan | Grafik revenue tampil per bulan, tooltip berisi bulan dan revenue muncul saat kursor diarahkan | Grafik Jan 2003 – May 2005, tooltip Aug 2004: $419,327 | Lulus |
| UAT-16 | Top 5 Produk Terlaris | 5 produk tampil dengan jumlah unit dan revenue | #1 1992 Ferrari 360 Spider red, 1,808 unit, $276,840 | Lulus |
| UAT-17 | Pelanggan Kontribusi Terbesar | Peringkat 1 adalah Euro+ Shopping Channel ($820,690) | #1 Euro+ Shopping Channel, $820,690 | Lulus |
| UAT-18 | Distribusi Revenue per Kategori | Donut chart dengan legenda; Classic Cars memiliki porsi terbesar | Classic Cars 40.1% (terbesar), total 7 kategori 100% | Lulus |
| UAT-19 | Status Pemenuhan Pesanan | Semua status tampil dengan jumlah dan persentase; total = 326 | Shipped 303, Cancelled 6, In Process 6, Resolved 4, On Hold 4, Disputed 3 (total 326) | Lulus |
| UAT-20 | Top 8 Negara | 8 negara tampil berurutan berdasarkan revenue; USA di posisi teratas | USA, Spain, France, Australia, New Zealand, UK, Italy, Finland | Lulus |
| UAT-21 | Leaderboard Sales Rep | Staf berurutan berdasarkan revenue, lencana untuk 3 teratas | #1 Gerard Hernandez $1,258,578; lencana emas, perak, perunggu tampil | Lulus |
| UAT-22 | Status API & Refresh | Status API menunjukkan terhubung; tombol **Refresh** memuat ulang data | API: Terhubung; tombol Refresh memuat ulang data | Lulus |

## D. Keamanan & Infrastruktur (PRD bagian 4)

| ID | Skenario | Langkah | Hasil yang Diharapkan | Hasil Aktual | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| UAT-23 | Backend tertutup | Dari laptop, buka `http://<IP-VM>:5000` | Tidak bisa diakses | ERR_CONNECTION_REFUSED (koneksi ditolak) | Lulus |
| UAT-24 | phpMyAdmin tertutup | Dari laptop, buka `http://<IP-VM>:8080` | Tidak bisa diakses | ERR_CONNECTION_REFUSED (koneksi ditolak) | Lulus |
| UAT-25 | Pipeline | Buka tab **Actions** di GitHub, lihat run terakhir | Semua job (Gitleaks, npm audit, Semgrep, Trivy, deploy) selesai | Run #12 (commit f5015b3) sukses dalam 1m 5s; 12 run terakhir semuanya sukses | Lulus |
| UAT-26 | Waktu muat | Refresh dashboard setelah login | Data tampil dalam waktu kurang dari 2 detik | Data KPI tampil kurang dari 2 detik setelah refresh | Lulus |

---

## Ringkasan Hasil

| Total skenario | Lulus | Gagal | Catatan |
| :--- | :--- | :--- | :--- |
| 26 | 26 | 0 | Seluruh skenario lulus |

**Keputusan PM:** ☑ Diterima  ☐ Diterima dengan catatan  ☐ Ditolak

Disetujui oleh: **Tamisa (Product Manager)**, tanggal 14 Desember 2026
