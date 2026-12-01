# Laporan Praktikum Workshop DevOps

## Studi Kasus Bab 6 — Skenario Centralized Logging pada Aplikasi Portal PMB

| | |
|---|---|
| **Nama** | Tamisa Ulinda Marpaung |
| **NRP** | 3126640048 |
| **Mata Kuliah** | Workshop DevOps |
| **Program Studi** | D4 Lanjut Jenjang Teknik Informatika |
| **Institusi** | Politeknik Elektronika Negeri Surabaya |
| **Tahun** | 2026 |

📄 Versi PDF: [laporan.pdf](laporan.pdf)

---

## Daftar Isi

- [1. Tujuan Praktikum](#1-tujuan-praktikum)
- [2. Dasar Teori](#2-dasar-teori)
- [3. Alat dan Lingkungan](#3-alat-dan-lingkungan)
- [4. Langkah Praktikum](#4-langkah-praktikum)
- [5. Hasil Pengujian dan Analisis](#5-hasil-pengujian-dan-analisis)
- [6. Evaluasi dan Latihan Mandiri](#6-evaluasi-dan-latihan-mandiri)
- [7. Kesimpulan](#7-kesimpulan)
- [AI Usage Statement](#ai-usage-statement)

---

## 1. Tujuan Praktikum

Praktikum ini bertujuan untuk menerapkan *centralized logging* pada aplikasi laboratorium Penerimaan Mahasiswa Baru (Portal PMB) dan menggunakannya untuk menginvestigasi masalah. Studi kasus yang diangkat adalah keluhan bahwa beberapa pendaftaran berhenti pada status `PROCESSING`, padahal semua container masih hidup. Mahasiswa berperan sebagai tim operasi dan keamanan yang harus membuktikan sumber gangguan menggunakan event di centralized logging dan data di database transaksi, bukan berdasarkan status container.

Kompetensi yang diharapkan dari praktikum ini adalah sebagai berikut :
- a. Membedakan database transaksi (`app-db`) dan database log (`log-db`).
- b. Menghasilkan structured log tanpa membocorkan data pribadi atau credential.
- c. Mengorelasikan event lintas service menggunakan `request_id`.
- d. Merekonstruksi kronologi transaksi normal dan insiden menggunakan query SQL.
- e. Menguji retry, timeout, recovery, buffering, dan kemungkinan kehilangan log.
- f. Mengumpulkan evidence yang dapat diverifikasi tanpa menyertakan secret.

## 2. Dasar Teori

### 2.1 Centralized Logging dan Structured Logging

Pada aplikasi berbasis container, satu transaksi sering melewati beberapa service. Jika log hanya tersimpan di masing-masing container, proses penelusuran menjadi sulit, terutama ketika container dibuat ulang. *Centralized logging* menyelesaikan masalah ini dengan mengumpulkan log dari semua service ke satu tempat penyimpanan. Pada Portal PMB, aplikasi cukup menulis log ke `stdout`, lalu Docker *fluentd logging driver* meneruskannya ke Fluent Bit, dan Fluent Bit menyimpannya ke tabel `logs.fluentbit` di PostgreSQL.

Log yang dihasilkan aplikasi berbentuk *structured log*, yaitu JSON satu baris dengan field tetap seperti `timestamp`, `service`, `severity`, `event`, dan `request_id`. Dengan format ini, log dapat dikueri per field tanpa harus mem-parsing teks bebas.

### 2.2 Korelasi dengan request_id

`request_id` adalah pengenal unik yang dibawa oleh setiap request. Pada Portal PMB, nilai ini dikirim melalui header `X-Request-ID`, disimpan di tabel `registrations`, dan ikut dicatat pada event `registration-api` serta `verification-worker`. Dengan satu `request_id`, event dari beberapa service dapat disusun menjadi satu kronologi transaksi.

### 2.3 Buffer dan Retry pada Fluent Bit

Fluent Bit mengelompokkan log ke dalam *chunk*. Dengan pengaturan `storage.type filesystem`, chunk disimpan di disk sehingga tetap tertahan ketika database log tidak tersedia. Ketika pengiriman gagal, Fluent Bit menjadwalkan ulang chunk tersebut (*retry*) sesuai nilai `Retry_Limit`. Ukuran buffer dibatasi oleh `storage.total_limit_size`; jika batas ini tercapai, chunk paling lama akan dibuang. Karena adanya retry, pengiriman log bersifat *at-least-once*, artinya data dapat terkirim lebih dari satu kali.

### 2.4 Data Minimization dan Redaction

*Data minimization* berarti tidak memasukkan data yang tidak diperlukan, seperti nama dan email, ke dalam log sejak awal. Sementara itu, *redaction* berarti menyamarkan nilai sensitif seperti password atau token yang terlanjur akan dicatat. Kedua prinsip ini penting karena log biasanya diakses oleh lebih banyak pihak dibandingkan database transaksi.

## 3. Alat dan Lingkungan

| Komponen | Hasil Identifikasi |
|---|---|
| Operating system | Ubuntu 24.04.1 LTS (via WSL2) |
| Pengguna eksekusi | tamisa |
| Direktori kerja | ~/pmb-devsecops-lab |
| Docker / Docker compose | Docker 29.7.2, Docker Compose v5.5.0 |
| Nama project Compose | pmb-lab |
| Base Images | postgres:16-alpine (2 instance), fluent/fluent-bit:4.2.8, aplikasi berbasis python:3.12-slim |

Aplikasi Portal PMB terdiri dari enam service berikut:

| Service | Fungsi | Akses host |
|---|---|---|
| registration-api | UI, login, sesi, dan pendaftaran | 127.0.0.1:8080 |
| auth-service | Autentikasi internal akun lab | Tidak dipublikasikan |
| verification-worker | Verifikasi pendaftaran secara asinkron | Tidak dipublikasikan |
| app-db | Database transaksi pendaftaran | Tidak dipublikasikan |
| fluent-bit | Collector, buffer, dan routing log | 127.0.0.1:24224, 127.0.0.1:2020 |
| log-db | Penyimpanan log (tag, time, data JSONB) | Tidak dipublikasikan |

Hanya tiga service aplikasi (`registration-api`, `auth-service`, dan `verification-worker`) yang mengirim log melalui driver fluentd dengan tag `pmb.<nama-container>`. Database transaksi dan database log dipisahkan, sehingga aplikasi tidak pernah menulis langsung ke `log-db`.

## 4. Langkah Praktikum

### 4.1 Persiapan dan Reset Lingkungan

Tahap awal praktikum dimulai dengan menyimpan evidence dari pengujian sebelumnya menggunakan `./scripts/collect-evidence.sh` ke folder `reports-17nov`. Setelah itu, lingkungan direset menggunakan `docker compose down --volumes --remove-orphans`, file `.env` lama dihapus, lalu `./scripts/setup.sh` dijalankan untuk membuat file `.env` baru dengan credential database acak. Dengan cara ini, seluruh pengujian dimulai dari database yang kosong.

### 4.2 Validasi Konfigurasi

Selanjutnya, dilakukan validasi statis menggunakan `./scripts/validate.sh`. Script ini memeriksa sintaks seluruh script, memastikan file Compose memiliki enam service, menjalankan unit test, dan menjalankan `docker compose config`.

![Screenshot 1](images/01.png)

Seluruh validasi berhasil. Tiga unit test lulus, yaitu pengujian bahwa `request_id` yang tidak valid akan diganti, field sensitif akan di-redact, dan `request_id` yang valid tetap dipertahankan.

### 4.3 Menjalankan Stack

Stack dijalankan menggunakan `docker compose up -d --build`. Setelah menunggu sekitar 30 detik, status container dan endpoint health diperiksa.

![Screenshot 2](images/02.png)

![Screenshot 3](images/03.png)

![Screenshot 4](images/04.png)

Keenam container berstatus `Up`, dengan `app-db`, `log-db`, `auth-service`, dan `registration-api` berstatus `healthy`. Portal PMB merespons `{"service":"registration-api","status":"ok"}`, dan endpoint Fluent Bit merespons dengan informasi versi 4.2.8.

### 4.4 Skenario A – Baseline Transaksi Normal

Skenario ini bertujuan untuk mendapatkan gambaran alur transaksi yang normal sebagai pembanding. Mode insiden diatur ke `none`, lalu satu pendaftaran dikirim menggunakan `./scripts/demo-normal.sh`.

![Screenshot 5](images/05.png)

Pendaftaran dengan request ID `REQ-0733c4673b7f411890eb5377d1366b29` berhasil mencapai status `VERIFIED` dengan attempt 1. Selanjutnya, kronologi event untuk request ID tersebut ditampilkan dari centralized log.

![Screenshot 6](images/06.png)

Kronologi menunjukkan empat event: `registration_submitted` dan `http_request` dari `registration-api` pada 10:42:19.280, lalu `verification_started` pada 10:42:19.603 dan `verification_completed` pada 10:42:20.642 dari `verification-worker`. Seluruh event berseverity INFO, dan waktu dari pendaftaran hingga verifikasi selesai sekitar 1,36 detik. Urutan inilah yang menjadi baseline transaksi normal.

### 4.5 Skenario B – Failure Injection Mode Timeout

Pada skenario ini, mode insiden diubah menjadi `timeout` menggunakan `./scripts/set-incident.sh timeout`, lalu satu pendaftaran baru dikirim. Untuk melihat perubahan status secara langsung, status transaksi diperiksa setiap detik selama 8 detik.

![Screenshot 7](images/07.png)

Hasilnya, transaksi `REQ-9037c38411a44d7381e592c4f924d518` awalnya berstatus `SUBMITTED`, kemudian berubah menjadi `PROCESSING` dengan attempt 2 pada 10:43:09 dan attempt 3 pada 10:43:10, lalu berakhir `FAILED` dengan kode `VERIFY-TIMEOUT` pada 10:43:11. Hal ini menunjukkan bahwa selama proses retry berlangsung, pengguna akan melihat status `PROCESSING`, sesuai dengan keluhan pada studi kasus.

Tanpa membuka kode aplikasi, service pertama yang menghasilkan WARN atau ERROR dicari melalui query pada centralized log.

![Screenshot 8](images/08.png)

Event WARN pertama berasal dari `verification-worker` (`verification_retry`) pada 10:43:07.353. Tidak ada event WARN atau ERROR dari `registration-api` maupun `auth-service`, sehingga sumber gangguan dapat dipersempit ke tahap verifikasi oleh worker. Selanjutnya, kronologi lengkap transaksi ini direkonstruksi.

![Screenshot 9](images/09.png)

Urutan event yang terekam adalah `registration_submitted` (10:43:05.362), `verification_started` (10:43:07.312), tiga kali `verification_retry` dengan attempt 1, 2, dan 3 (10:43:07.353, 10:43:08.393, 10:43:09.425), lalu `dependency_timeout` berseverity ERROR dengan kode `VERIFY-TIMEOUT` (10:43:10.457). Jarak antar retry sekitar 1 detik. Terakhir, status container worker dan status transaksi diperiksa.

![Screenshot 10](images/10.png)

Container `verification-worker` tetap berstatus `Up`, padahal transaksi B berstatus `FAILED` dengan attempt 3 dan kode `VERIFY-TIMEOUT`. Hal ini membuktikan bahwa status container tidak dapat dijadikan ukuran sehatnya fungsi bisnis.

### 4.6 Skenario C – Recovery

Setelah insiden, mode dikembalikan ke `none`, lalu pendaftaran baru dikirim menggunakan `./scripts/demo-normal.sh`.

![Screenshot 11](images/11.png)

Transaksi baru `REQ-17e171486b9f425993d414c20038cb7e` berhasil mencapai status `VERIFIED` dengan attempt 1. Kronologi event dan seluruh transaksi kemudian diperiksa.

![Screenshot 12](images/12.png)

Kronologi transaksi C kembali sama dengan baseline, yaitu `registration_submitted`, `verification_started`, dan `verification_completed`. Namun, transaksi B tetap berstatus `FAILED / VERIFY-TIMEOUT`. Hal ini terjadi karena worker hanya mengambil transaksi berstatus `SUBMITTED`, sehingga transaksi yang sudah `FAILED` tidak diproses ulang secara otomatis.

### 4.7 Skenario D – Resilience Logging saat log-db Mati

Skenario ini menguji apa yang terjadi pada log ketika database log tidak tersedia. Jumlah record dicatat terlebih dahulu (150 record), lalu `log-db` dihentikan menggunakan `docker compose stop log-db` dan pendaftaran baru dikirim.

![Screenshot 13](images/13.png)

Selama `log-db` mati, aplikasi tetap melayani pendaftaran, dan transaksi `REQ-ff592f3ee19744e79200cd3962d4c738` tetap mencapai status `VERIFIED`. Log Fluent Bit menampilkan error `could not translate host name "log-db"` dan peringatan `failed to flush chunk ... retry in N seconds`. Endpoint `/api/v1/storage` menunjukkan 9 chunk tertahan di buffer filesystem (`fs_chunks: 9`). Setelah itu, `log-db` dinyalakan kembali.

![Screenshot 14](images/14.png)

Jumlah record naik dari 150 menjadi 203. Log Fluent Bit menampilkan pesan `flush chunk ... succeeded at retry 1` dan `succeeded at retry 2`. Metrics output `pgsql.0` mencatat `proc_records: 203` (sama dengan jumlah record yang diterima input), `retries: 10`, `retries_failed: 0`, `retried_records: 28`, dan `dropped_records: 0`. Artinya, seluruh chunk yang tertahan berhasil dikirim setelah database pulih.

![Screenshot 15](images/15.png)

Event transaksi D tersimpan lengkap dengan event time 10:44:15 hingga 10:44:17, walaupun baru tertulis ke database setelah `log-db` kembali aktif. Query pemeriksaan duplikasi berdasarkan `request_id`, `event`, dan `timestamp` menghasilkan 0 baris, sehingga tidak ditemukan record ganda pada pengujian ini.

### 4.8 Skenario E – Pemeriksaan Privasi dan Secret

Tahap ini bertujuan untuk memastikan bahwa data pribadi dan credential tidak tersimpan di log. Pemeriksaan dilakukan menggunakan `./scripts/verify.sh`, query pencarian nama dan email sintetis pada `log-db`, serta pencarian yang sama pada output stdout Fluent Bit.

![Screenshot 16](images/16.png)

Script `verify.sh` menghasilkan status PASS dengan 4 pendaftaran dan 224 record log, serta pemeriksaan kata kunci secret yang bersih. Query pencarian domain email `example.test` dan nama sintetis menghasilkan 0 temuan di `log-db`, dan pencarian pada log Fluent Bit juga menghasilkan 0.

### 4.9 Ringkasan Log dan Pengumpulan Evidence

Untuk memastikan ketiga service aplikasi mengirim log, jumlah record dihitung per tag.

![Screenshot 17](images/17.png)

Ketiga service tercatat di centralized log, yaitu `auth-service` (65 record), `registration-api` (152 record), dan `verification-worker` (12 record). Terakhir, evidence dikumpulkan menggunakan `./scripts/collect-evidence.sh`, termasuk checksum file konfigurasi.

![Screenshot 18](images/18.png)

Checksum seluruh file konfigurasi dan kode aplikasi sama dengan checksum pada pengujian sebelumnya (17 November 2026), sehingga konfigurasi yang diuji dapat ditelusuri kembali.

## 5. Hasil Pengujian dan Analisis

### 5.1 Hasil Pengujian

| Parameter Checklist (PASS) | Hasil Aktual | Status |
|---|---|---|
| Autentikasi | Login sintetis berhasil pada setiap skenario, dan pemeriksaan secret tidak menemukan password di log. | Terpenuhi |
| Pendaftaran | Setiap pendaftaran tersimpan di app-db dengan request_id yang dapat dikorelasikan dengan log. | Terpenuhi |
| Worker normal | Transaksi A, C, dan D berstatus VERIFIED dengan attempt 1. | Terpenuhi |
| Mode timeout | Transaksi B menghasilkan tiga verification_retry, satu dependency_timeout, dan status FAILED / VERIFY-TIMEOUT. | Terpenuhi |
| Centralized log | Ketiga service aplikasi tercatat di logs.fluentbit (3 tag). | Terpenuhi |
| Recovery | Transaksi baru VERIFIED setelah mode kembali none, transaksi B tetap FAILED. | Terpenuhi |
| Resilience logging | 9 chunk tertahan saat log-db mati, lalu terkirim dengan dropped_records 0. | Terpenuhi |
| Confidentiality | Temuan nama, email, dan kata kunci secret bernilai 0. | Terpenuhi |

Ringkasan transaksi yang dihasilkan selama pengujian:

| Skenario | request_id | Status akhir | Attempt | Failure code |
|---|---|---|---|---|
| A. Normal | REQ-0733c4673b7f411890eb5377d1366b29 | VERIFIED | 1 | - |
| B. Timeout | REQ-9037c38411a44d7381e592c4f924d518 | FAILED | 3 | VERIFY-TIMEOUT |
| C. Recovery | REQ-17e171486b9f425993d414c20038cb7e | VERIFIED | 1 | - |
| D. log-db mati | REQ-ff592f3ee19744e79200cd3962d4c738 | VERIFIED | 1 | - |

### 5.2 Analisis Masalah & Troubleshooting

**a. Port collector dan portal tidak dapat dijangkau dari host**

Pada paket lab asli, service `fluent-bit` dan `registration-api` hanya terhubung ke network yang bersifat `internal: true`. Akibatnya, port yang dipublikasikan tidak dapat dijangkau dari host, sehingga Docker tidak dapat mengirim log ke `127.0.0.1:24224` dan portal tidak dapat dibuka di `127.0.0.1:8080`.

**Diagnosis dan solusi:**

Pemeriksaan konfigurasi network menunjukkan bahwa kedua service hanya berada di network internal. Solusinya adalah menambahkan network `edge-net` dengan driver `bridge` pada `fluent-bit` dan `registration-api`, sementara database tetap berada di network internal.

**b. Chunk log dapat dibuang ketika log-db mati terlalu lama**

Pada konfigurasi asli, output `pgsql` tidak mengatur `Retry_Limit`, sehingga Fluent Bit hanya melakukan 1 kali retry. Pada pengujian Bab 6 sebelumnya, pengaturan bawaan ini menyebabkan 12 log dibuang ketika database mati selama 25 detik.

**Diagnosis dan solusi:**

Konfigurasi Fluent Bit diubah dengan menambahkan `Retry_Limit False` agar retry dilakukan tanpa batas. Hasilnya terlihat pada Skenario D, di mana beberapa chunk baru berhasil dikirim pada retry ke-2. Dengan pengaturan bawaan, chunk tersebut kemungkinan sudah dibuang.

**c. Error cast JSON pada query kronologi**

Saat membuat query kronologi, perintah `(data->>'log')::jsonb` menghasilkan error karena kolom `log` tidak hanya berisi event JSON dari aplikasi, tetapi juga access log gunicorn yang berupa teks biasa.

**Diagnosis dan solusi:**

Query diperbaiki dengan menyaring baris yang diawali karakter `{` menggunakan `left(ltrim(data->>'log'),1) = '{'` sebelum dilakukan cast ke JSONB.

### 5.3 Analisis Risiko Keamanan & Operasional (Threat Modeling)

**a. Risiko Status Container yang Menyesatkan:**

Pada Skenario B, worker tetap berstatus `Up` walaupun transaksi gagal. Jika tim hanya memantau status container, insiden ini tidak akan terdeteksi. Selain itu, jika worker berhenti di tengah proses, transaksi dapat tertahan selamanya di status `PROCESSING` karena worker hanya mengambil transaksi `SUBMITTED`.

**b. Risiko Kehilangan dan Duplikasi Log:**

Walaupun Skenario D tidak menunjukkan log yang hilang, log masih dapat hilang jika buffer Docker penuh, batas buffer 256 MB tercapai, atau volume buffer dihapus. Di sisi lain, retry bersifat *at-least-once*, sementara tabel log tidak memiliki *unique key*, sehingga record ganda tetap mungkin terjadi.

**c. Risiko Data Pribadi dan request_id dari Client:**

Jika nama atau email dimasukkan ke log, data pribadi akan tersebar ke lebih banyak sistem. Selain itu, `request_id` yang dikirim client tanpa validasi dapat digunakan untuk *log injection* atau mengacaukan korelasi.

**d. Risiko Input Forward Tanpa Autentikasi:**

Port 24224 menerima log dari proses mana pun di host. Hal ini sempat terlihat ketika log dari lab PMB ikut masuk ke tabel log praktikum Bab 6 karena kedua lab memakai port yang sama.

**Rekomendasi:**

Jika arsitektur ini akan diterapkan pada lingkungan production, sangat direkomendasikan untuk menambahkan *dead-letter queue* dan retry terkontrol dengan idempotensi berdasarkan `public_id`, serta job untuk mendeteksi transaksi `PROCESSING` yang macet. Monitoring sebaiknya berbasis metric bisnis, seperti jumlah transaksi `FAILED` dan event `dependency_timeout`, bukan hanya status container. Di sisi logging, perlu ditambahkan TLS dan *shared key* pada input Forward, kolom waktu insert dan kunci deduplikasi pada tabel log, alert ketika `dropped_records` lebih dari 0, kebijakan retensi terjadwal, serta pengelolaan secret menggunakan secret manager.

## 6. Evaluasi dan Latihan Mandiri

**1.) Mengapa status container Up tidak membuktikan fungsi bisnis sehat?**

Status `Up` hanya menunjukkan bahwa proses utama container masih berjalan, bukan bahwa proses bisnisnya berhasil. Pada Skenario B, `verification-worker` tetap berstatus `Up`, tetapi transaksi berakhir `FAILED / VERIFY-TIMEOUT`. Kegagalan ini hanya terlihat melalui event `verification_retry` dan `dependency_timeout` di centralized log serta status transaksi di `app-db`.

**2.) Apa perbedaan event time, waktu penerimaan collector, dan waktu penyimpanan database?**

Event time adalah waktu saat event terjadi di aplikasi, tersimpan di field `timestamp` di dalam `data.log` dengan presisi milidetik. Waktu penerimaan tercatat di kolom `time` dan field `data.date` dengan presisi detik. Sementara itu, waktu penyimpanan ke database tidak dicatat oleh skema tabel. Pada Skenario D, event transaksi D terjadi pada 10:44:15–10:44:17, tetapi baru berhasil ditulis ke database antara 10:44:45 dan 10:45:03 setelah `log-db` pulih. Oleh karena itu, kronologi sebaiknya disusun berdasarkan event time.

**3.) Mengapa nama dan email tidak dimasukkan ke structured log?**

Log diakses oleh lebih banyak pihak dan sering disalin ke sistem lain, sehingga memasukkan data pribadi ke log akan memperluas risiko kebocoran. Untuk korelasi, cukup digunakan pengenal non-identitas seperti `user_ref`, `registration_id`, dan `request_id`. Hal ini terbukti pada Skenario E, di mana pencarian nama dan email sintetis menghasilkan 0 temuan.

**4.) Apa risiko penggunaan request_id dari client tanpa validasi?**

Tanpa validasi, client dapat menyisipkan karakter baris baru atau JSON palsu (*log injection*), mengirim nilai yang sangat panjang, atau memakai ID milik transaksi lain sehingga korelasi menjadi kacau. Pada lab ini, `request_id` divalidasi dengan regex dan diganti dengan ID baru jika tidak valid, yang dibuktikan oleh unit test `test_invalid_request_id_is_replaced`.

**5.) Apa yang terjadi bila buffer Fluent Bit mencapai batas 256 MB?**

Ketika `storage.total_limit_size` sebesar 256 MB tercapai, Fluent Bit akan membuang chunk paling lama milik output tersebut agar chunk baru dapat ditampung. Akibatnya, log lama akan hilang secara permanen.

**6.) Bagaimana mendeteksi duplikasi record setelah retry?**

Duplikasi dapat dideteksi dengan mengelompokkan event berdasarkan atribut yang seharusnya unik, yaitu `request_id`, `event`, dan `timestamp`, lalu mencari kelompok yang jumlahnya lebih dari satu. Pada Skenario D, query tersebut menghasilkan 0 baris. Untuk mencegahnya secara permanen, tabel log perlu memiliki *event ID* atau *unique key*.

**7.) Kapan PostgreSQL tidak lagi sesuai sebagai backend log utama?**

PostgreSQL tidak lagi sesuai ketika volume log sangat besar dan masuk terus-menerus, dibutuhkan pencarian teks penuh dalam skala besar, atau log harus disimpan dalam jangka panjang. Pada kondisi tersebut, beban indeks dan penghapusan data menjadi berat, sehingga backend khusus seperti Loki, OpenSearch, atau ClickHouse lebih sesuai.

**8.) Kontrol apa yang harus ditambahkan sebelum arsitektur serupa dipakai pada produksi?**

Kontrol yang perlu ditambahkan antara lain TLS dan autentikasi pada jalur Forward, secret manager untuk credential database, kolom waktu insert dan kunci deduplikasi pada tabel log, partisi dan retensi otomatis, alert berbasis metric Fluent Bit dan metric bisnis, pemisahan akun baca dan tulis log, serta penyimpanan log yang tahan terhadap modifikasi.

## 7. Kesimpulan

Praktikum ini berhasil menerapkan centralized logging pada aplikasi Portal PMB dan menggunakannya untuk menginvestigasi insiden. Melalui `request_id`, event dari `registration-api` dan `verification-worker` dapat disusun menjadi kronologi transaksi yang utuh.

Pada skenario timeout, sumber gangguan berhasil ditemukan tanpa membuka kode aplikasi, yaitu pada `verification-worker`, yang ditunjukkan oleh tiga event `verification_retry` dan satu `dependency_timeout`. Selama proses ini, transaksi sempat berstatus `PROCESSING` sebelum berakhir `FAILED`, sementara container worker tetap berstatus `Up`. Setelah mode dikembalikan, transaksi baru kembali `VERIFIED`, tetapi transaksi yang gagal tidak diproses ulang secara otomatis.

Pengujian ketahanan menunjukkan bahwa aplikasi tetap berjalan ketika `log-db` mati, dan Fluent Bit berhasil menahan 9 chunk di buffer lalu mengirimkannya setelah database pulih tanpa ada record yang dibuang. Pemeriksaan privasi juga tidak menemukan nama, email, maupun kata kunci secret di log. Dari aspek DevSecOps, hal ini menunjukkan bahwa kesehatan sistem harus dinilai dari bukti transaksi dan log, bukan hanya dari status container.

## AI Usage Statement

Dalam penyusunan laporan ini, AI digunakan sebagai asisten diskusi untuk membantu memahami konsep, serta membantu memperbaiki tata bahasa laporan. Adapun keseluruhan eksekusi teknis, mulai dari reset lingkungan, eksekusi script dan perintah Docker, pengujian kelima skenario, hingga pengambilan screenshot, sepenuhnya dilakukan secara mandiri di dalam environment WSL lokal, dan seluruh angka dalam laporan berasal dari output tersebut.