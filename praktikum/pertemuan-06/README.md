# Laporan Praktikum Workshop DevOps

## Pertemuan 6 — Centralized Logging dengan Fluent Bit dan PostgreSQL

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

Praktikum Bab 6 bertujuan untuk memahami dan mengimplementasikan *centralized logging* pada lingkungan container. Karena container bersifat *ephemeral* (sementara), log yang hanya tersimpan di dalam container akan ikut hilang ketika container dihapus. Praktikum ini mencakup pengiriman log container ke Fluent Bit melalui Docker *logging driver*, penyimpanan log ke PostgreSQL dalam format JSONB, analisis log menggunakan query SQL, serta pengujian ketahanan pipeline saat collector atau database mengalami gangguan.

Kompetensi yang diharapkan dari praktikum ini adalah sebagai berikut :
- a. Menjelaskan kebutuhan centralized logging pada lingkungan container yang ephemeral.
- b. Mengirim log stdout/stderr container ke Fluent Bit menggunakan Docker *fluentd logging driver*.
- c. Menyimpan log ke PostgreSQL dalam kolom JSONB dan menampilkannya melalui view analisis.
- d. Menjalankan log generator untuk mensimulasikan log dengan severity INFO, WARN, dan ERROR.
- e. Menerapkan query pencarian dan analisis log.
- f. Menguji perilaku pipeline (*buffering* dan *retry*) ketika collector atau database tidak tersedia.

## 2. Dasar Teori

### 2.1 Centralized Logging pada Lingkungan Container

Secara fundamental, container dapat dibuat dan dihapus dengan sangat cepat. Jika log hanya tersimpan di dalam container, proses debugging dan audit akan menjadi sulit setelah container tersebut dihapus. *Centralized logging* menyelesaikan masalah ini dengan memindahkan log dari berbagai container ke satu tempat penyimpanan, sehingga log dapat dicari, dianalisis, dan diaudit secara lebih konsisten. Pada praktikum ini, Docker Engine menggunakan *fluentd logging driver* untuk meneruskan output stdout/stderr container ke Fluent Bit melalui port 24224. Fluent Bit kemudian bertindak sebagai collector yang menerima, memproses, dan mengirimkan log tersebut ke PostgreSQL.

### 2.2 Penyimpanan JSONB dan Backpressure

Log yang diterima Fluent Bit disimpan ke tabel `logs.fluentbit` yang terdiri dari kolom `tag`, `time`, dan `data`. Kolom `data` menggunakan tipe JSONB, sehingga field seperti nama container dan sumber log dapat dikueri secara langsung. Namun, pipeline logging tidak selalu berjalan normal. Ketika database lambat atau mati, terjadi *backpressure*, yaitu kondisi saat log yang masuk lebih cepat daripada log yang berhasil dikirim. Pada kondisi ini, Fluent Bit menahan log di buffer dan mencoba mengirim ulang (*retry*) sesuai batas yang dikonfigurasi. Oleh karena itu, pipeline logging juga perlu diuji pada kondisi gagal, bukan hanya pada kondisi normal.

## 3. Alat dan Lingkungan

| Komponen | Hasil Identifikasi |
|---|---|
| Operating system | Ubuntu 24.04.1 LTS (via WSL2) |
| Pengguna eksekusi | tamisa |
| Direktori kerja | ~/docker-lab/bab-6 |
| Docker compose | Terpasang (v5.5.0), integrasi V2 aktif |
| Base Images | postgres:16-alpine, fluent/fluent-bit:4.2.8, alpine:3.20 |

## 4. Langkah Praktikum

### 4.1 Persiapan Direktori dan File Konfigurasi

Tahap awal praktikum dimulai dengan menyiapkan direktori kerja `~/docker-lab/bab-6` beserta file konfigurasi sesuai cheatsheet, meliputi:
- a. File `.env` (disalin dari `.env.example`) untuk menyimpan konfigurasi dan kredensial database, kemudian dibatasi hak aksesnya menggunakan perintah `chmod 600`.
- b. File `.gitignore` agar file `.env` dan file log tidak ikut masuk ke repositori Git.
- c. File `compose.yaml` yang berisi service `postgres-db`, `fluent-bit`, serta tiga generator log (`generator-auth`, `generator-api`, dan `generator-worker`) yang menggunakan driver fluentd.
- d. File `init/01-init-logging.sh` untuk membuat role khusus Fluent Bit, schema `logs`, tabel `fluentbit`, indeks, dan view `recent_logs`.
- e. File `fluent-bit/fluent-bit.conf` yang mengatur input forward pada port 24224, buffer filesystem, endpoint monitoring, serta output ke PostgreSQL.
- f. File `queries/analysis.sql` yang berisi query untuk analisis log.
- g. Skrip `scripts/generate-logs.sh` untuk menjalankan generator, dan `scripts/test-buffering.sh` untuk menguji buffering saat PostgreSQL dihentikan.

### 4.2 Validasi Konfigurasi

Sebelum stack dijalankan, lingkungan direset terlebih dahulu menggunakan `docker compose down --volumes --remove-orphans` agar database dimulai dari volume yang kosong. Selanjutnya, dilakukan validasi sintaks pada ketiga skrip menggunakan `bash -n`, validasi file YAML menggunakan `docker compose config --quiet`, serta *dry-run* konfigurasi Fluent Bit.

![Screenshot 1](images/01.png)

Seluruh validasi berhasil dijalankan tanpa error, dan Fluent Bit menampilkan pesan `configuration test is successful`.

### 4.3 Menjalankan Pipeline dan Generator Log

Mengeksekusi skrip `./scripts/generate-logs.sh`. Skrip ini akan menyalakan PostgreSQL dan Fluent Bit, menunggu hingga endpoint health Fluent Bit siap, lalu menjalankan tiga generator. Masing-masing generator menghasilkan 20 log, yaitu auth (INFO), api (WARN), dan worker (ERROR). Setelah menunggu sekitar 25 detik, status container diperiksa menggunakan `docker compose ps --all`.

![Screenshot 2](images/02.png)

Ketiga generator berstatus `Exited (0)` karena prosesnya memang sudah selesai, sedangkan PostgreSQL tetap berstatus `healthy` dan Fluent Bit berstatus `Up`.

### 4.4 Verifikasi Data di PostgreSQL

Tahap ini bertujuan untuk memastikan bahwa log dari ketiga generator berhasil tersimpan di PostgreSQL. Pengecekan dilakukan dengan menjalankan beberapa query melalui `psql` di dalam container `postgres-db`.

![Screenshot 3](images/03.png)

Hasil query menunjukkan total 60 event yang berasal dari tiga tag generator, dengan jumlah masing-masing 20 log. Seluruh kolom `data` juga terbukti bertipe `jsonb`.

![Screenshot 4](images/04.png)

View `recent_logs` berhasil menampilkan nama container, sumber log (`stdout`), dan isi log dalam format JSON. Pencarian log dengan severity ERROR menghasilkan 20 record, sesuai dengan jumlah log dari generator worker.

### 4.5 Monitoring Fluent Bit dan Isolasi Jaringan

Untuk memantau kondisi collector, endpoint health dan metrics Fluent Bit diakses menggunakan `curl`.

![Screenshot 5](images/05.png)

Endpoint health merespons dengan informasi versi Fluent Bit 4.2.8. Pada metrics, output `pgsql.0` tercatat memproses 60 record dengan `errors: 0` dan `dropped_records: 0`, yang berarti seluruh log berhasil dikirim ke PostgreSQL. Selanjutnya, port yang dipublikasikan diperiksa menggunakan `docker compose ps`.

![Screenshot 6](images/06.png)

Kolom PORTS menunjukkan bahwa PostgreSQL hanya memiliki `5432/tcp` tanpa dipublikasikan ke host, sedangkan port Fluent Bit hanya terikat ke `127.0.0.1`. Dengan demikian, database hanya dapat diakses melalui jaringan internal Docker.

### 4.6 Pengujian Collector Mati

Pengujian ini dilakukan untuk mengetahui apa yang terjadi pada log ketika Fluent Bit tidak tersedia. Container Fluent Bit dimatikan terlebih dahulu, lalu ketiga generator dijalankan kembali menggunakan opsi `--no-deps` agar Fluent Bit tidak ikut menyala secara otomatis.

![Screenshot 7](images/07.png)

Setelah generator selesai, Fluent Bit dinyalakan kembali dan jumlah data di tabel diperiksa ulang.

![Screenshot 8](images/08.png)

Hasilnya, jumlah data tetap 60. Hal ini menunjukkan bahwa 60 log yang dihasilkan selama Fluent Bit mati tidak tersimpan sama sekali.

### 4.7 Pengujian Buffering dengan Skrip Cheatsheet

Selanjutnya, skrip `./scripts/test-buffering.sh` dieksekusi. Skrip ini menghentikan PostgreSQL, menjalankan generator, lalu menyalakan PostgreSQL kembali.

![Screenshot 9](images/09.png)

Skrip menghasilkan status `[PASS]` dengan kenaikan record dari 60 menjadi 120. Namun, pada output terlihat bahwa container `postgres-db-1` kembali berstatus `Healthy` saat generator dinyalakan. Hal ini menunjukkan bahwa PostgreSQL ikut dinyalakan ulang oleh Docker Compose, sehingga database sebenarnya hanya mati selama beberapa detik (dibahas pada bagian 5.2).

### 4.8 Pengujian Database Mati selama 25 Detik

Untuk menguji kondisi database yang benar-benar mati, PostgreSQL dihentikan secara manual, lalu generator dijalankan menggunakan opsi `--no-deps` dan ditunggu selama 25 detik.

![Screenshot 10](images/10.png)

![Screenshot 11](images/11.png)

Selama PostgreSQL mati, log Fluent Bit menampilkan error `could not translate host name "postgres-db"`, peringatan `failed to flush chunk ... retry in 11 seconds`, dan error `chunk ... cannot be retried`. Setelah itu, PostgreSQL dinyalakan kembali, lalu jumlah data dan metrics Fluent Bit diperiksa.

![Screenshot 12](images/12.png)

Jumlah data naik dari 120 menjadi 168, atau hanya bertambah 48 dari 60 log yang dihasilkan. Metrics `pgsql.0` mencatat `retries: 12`, `retries_failed: 4`, dan `dropped_records: 12`, sedangkan output `stdout.1` menerima 120 record. Artinya, seluruh log sebenarnya sudah diterima oleh Fluent Bit, tetapi 12 log dibuang karena batas retry sudah habis sebelum PostgreSQL kembali aktif.

### 4.9 Cleanup

Langkah terakhir adalah menghentikan seluruh container menggunakan `docker compose down --remove-orphans`. Parameter `-v` tidak digunakan, sehingga volume yang berisi data log tetap tersimpan di OS host.

![Screenshot 13](images/13.png)

## 5. Hasil Pengujian dan Analisis

### 5.1 Hasil Pengujian

| Parameter Checklist (PASS) | Hasil Aktual | Status |
|---|---|---|
| docker compose config tidak menghasilkan error | Perintah `docker compose config --quiet` berjalan tanpa pesan error. | Terpenuhi |
| PostgreSQL berstatus healthy | Container `postgres-db` lolos healthcheck dan berstatus (healthy). | Terpenuhi |
| Endpoint health Fluent Bit merespons | `/api/v1/health` merespons dengan informasi versi Fluent Bit 4.2.8. | Terpenuhi |
| Log dari tiga generator tersimpan | Query GROUP BY tag menampilkan tiga tag generator, masing-masing 20 log. | Terpenuhi |
| Struktur record terisi | `container_name`, `source`, dan isi log tampil pada view `recent_logs`. | Terpenuhi |
| Data tersimpan dalam JSONB | `pg_typeof(data)` bernilai jsonb untuk seluruh 60 record. | Terpenuhi |
| Record bertambah setelah PostgreSQL pulih | `test-buffering.sh` menghasilkan [PASS] dengan kenaikan 60 record. | Terpenuhi (lihat 5.2) |
| PostgreSQL tidak dipublikasikan ke host | Kolom PORTS hanya menampilkan `5432/tcp` tanpa pemetaan ke host. | Terpenuhi |

Selain checklist di atas, hasil pengujian kegagalan dirangkum pada tabel berikut:

| Skenario Pengujian Kegagalan | Log Dihasilkan | Log Tersimpan | Log Hilang |
|---|---|---|---|
| Fluent Bit mati | 60 | 0 | 60 |
| Skrip test-buffering.sh | 60 | 60 | 0 |
| PostgreSQL mati selama 25 detik | 60 | 48 | 12 |

### 5.2 Analisis Masalah & Troubleshooting

Pada pengujian buffering menggunakan skrip `test-buffering.sh`, hasil yang didapat adalah `[PASS]` tanpa ada log yang hilang. Namun, saat output diperiksa lebih teliti, container `postgres-db-1` ternyata kembali berstatus `Healthy` tepat saat generator dinyalakan, padahal seharusnya PostgreSQL masih dalam kondisi mati selama 25 detik.

**Diagnosis dan solusi:**

Pemeriksaan pada file `compose.yaml` menunjukkan bahwa generator memiliki `depends_on` ke Fluent Bit, sedangkan Fluent Bit memiliki `depends_on` ke PostgreSQL dengan kondisi `service_healthy`. Akibatnya, ketika generator dijalankan, Docker Compose otomatis ikut menyalakan PostgreSQL yang sebelumnya dihentikan, sehingga database hanya mati sekitar 6 detik. Solusinya adalah menjalankan generator menggunakan opsi `--no-deps` agar Docker Compose tidak ikut menyalakan service lain. Setelah pengujian diulang dengan cara ini (bagian 4.8), terlihat bahwa 12 log hilang. Dari log Fluent Bit (`chunk ... cannot be retried`) dan metrics (`dropped_records: 12`), diketahui bahwa output pgsql tidak mengatur `Retry_Limit`, sehingga Fluent Bit menggunakan batas bawaan, yaitu 1 kali retry. Chunk yang masih gagal dikirim setelah batas tersebut akan langsung dibuang.

### 5.3 Analisis Risiko Keamanan & Operasional (Threat Modeling)

**a. Risiko Kehilangan Log:**

Hasil pengujian menunjukkan bahwa seluruh log hilang saat Fluent Bit mati, dan 12 dari 60 log hilang saat PostgreSQL mati selama 25 detik. Jika log digunakan sebagai bukti audit atau investigasi insiden, kehilangan ini sangat berbahaya karena tidak akan terlihat apabila metrics tidak dipantau.

**b. Risiko Input Forward Tanpa Autentikasi:**

Port 24224 menerima log dari proses mana pun yang berjalan di host tanpa autentikasi. Akibatnya, pihak yang memiliki akses ke host dapat mengirim log palsu atau membanjiri collector dengan data yang tidak diperlukan.

**c. Risiko Data Sensitif di Dalam Log:**

Isi stdout container disimpan apa adanya tanpa proses penyaringan (*redaction*). Jika aplikasi tidak sengaja mencetak password atau token, data tersebut akan tersimpan secara permanen di database.

**Rekomendasi:**

Jika arsitektur ini akan diterapkan pada lingkungan production, sangat direkomendasikan untuk mengatur `Retry_Limit` pada output pgsql (misalnya `no_limits`) beserta batas `storage.total_limit_size`, serta membuat alert ketika nilai `dropped_records` lebih dari 0. Input forward juga sebaiknya dilindungi menggunakan TLS dan *shared key*. Selain itu, perlu ditambahkan filter redaction untuk menyaring data sensitif, akun Fluent Bit dibatasi hanya untuk INSERT tanpa hak CREATE, serta diterapkan kebijakan retensi terjadwal, misalnya log hanya disimpan selama 7 hari. Untuk volume log yang sangat besar, backend khusus seperti Loki atau OpenSearch lebih disarankan dibandingkan PostgreSQL.

## 6. Evaluasi dan Latihan Mandiri

**1.) Apa risiko kehilangan log ketika Fluent Bit tidak tersedia?**

Ketika Fluent Bit tidak tersedia, log yang dihasilkan container dapat hilang secara permanen. Dengan pengaturan `fluentd-async`, container tetap dapat berjalan meskipun collector mati, tetapi log hanya ditahan sementara di buffer memori milik Docker. Jika container sudah selesai sebelum Fluent Bit aktif kembali, log tersebut tidak akan pernah terkirim. Hal ini terbukti pada pengujian 4.6, di mana seluruh 60 log hilang. Kehilangan ini juga tidak akan terlihat jika tidak ada monitoring pada pipeline logging.

**2.) Mengapa structured logging lebih mudah dianalisis dibanding plain text logging?**

Structured logging menyimpan log dalam bentuk field yang jelas, sehingga dapat dikueri secara langsung tanpa harus menggunakan regex. Pada praktikum ini, field seperti `tag`, `container_name`, dan `source` dapat langsung difilter menggunakan query SQL dan didukung oleh indeks GIN pada kolom JSONB. Namun, isi pesan aplikasi pada field `log` masih tersimpan sebagai string, sehingga pencarian severity masih menggunakan `ILIKE`. Agar lebih optimal, diperlukan parser untuk mengubah isi log tersebut menjadi field tersendiri.

**3.) Kapan PostgreSQL tidak lagi cocok sebagai log storage utama?**

PostgreSQL tidak lagi cocok ketika volume log sangat besar dan masuk secara terus-menerus, log harus disimpan dalam jangka waktu panjang, atau dibutuhkan pencarian teks penuh pada data yang sangat banyak. Pada kondisi tersebut, proses indexing dan penghapusan data lama menjadi berat. Untuk skala laboratorium seperti praktikum ini, PostgreSQL masih sangat memadai dan memudahkan pembelajaran tentang schema, query, dan hak akses.

**4.) Apa perbedaan log untuk observability dan log untuk forensik?**

Log untuk observability digunakan untuk memantau kesehatan dan performa sistem, sehingga boleh diambil sebagian (*sampling*) dan cukup disimpan dalam waktu singkat. Sebaliknya, log untuk forensik digunakan sebagai bukti saat investigasi insiden, sehingga harus lengkap, tidak boleh diubah, dan mampu menjawab siapa melakukan apa, kapan, serta dengan hasil apa. Oleh karena itu, log forensik memerlukan akses read-only, checksum, dan masa simpan yang lebih panjang.

**5.) Buat query SQL untuk menampilkan jumlah log per menit dalam 10 menit terakhir.**

```bash
SELECT date_trunc('minute', time) AS menit, count(*) AS total
FROM logs.fluentbit
WHERE time >= (now() AT TIME ZONE 'UTC') - INTERVAL '10 minutes'
GROUP BY menit ORDER BY menit;
```

![Screenshot 14](images/14.png)

Query di atas mengelompokkan log berdasarkan menit menggunakan fungsi `date_trunc`. Karena kolom `time` menyimpan waktu dalam UTC tanpa zona waktu, fungsi `now()` perlu dikonversi ke UTC terlebih dahulu. Hasilnya, seluruh 60 log berada pada menit 07:49 karena ketiga generator berjalan bersamaan selama sekitar 20 detik.

## 7. Kesimpulan

Praktikum Bab 6 ini berhasil mengimplementasikan centralized logging menggunakan Docker *fluentd logging driver*, Fluent Bit, dan PostgreSQL. Log dari tiga container generator berhasil dikumpulkan ke dalam satu tabel dengan format JSONB dan dapat dianalisis menggunakan query SQL, serta seluruh skenario verifikasi pada cheatsheet telah terpenuhi.

Pengujian kegagalan menunjukkan bahwa keberadaan buffer tidak menjamin log selalu aman. Seluruh log hilang ketika Fluent Bit mati, dan sebagian log dibuang ketika PostgreSQL mati lebih lama dari batas retry. Dari aspek keamanan DevSecOps, hal ini menunjukkan bahwa pipeline logging perlu dirancang dengan konfigurasi retry yang tepat, monitoring terhadap log yang hilang, autentikasi pada input, penyaringan data sensitif, serta kebijakan retensi yang jelas agar log dapat diandalkan sebagai bukti.

## AI Usage Statement

Dalam penyusunan laporan Bab 6 ini, AI digunakan sebagai asisten diskusi untuk memeriksa kesesuaian pekerjaan dengan panduan dan cheatsheet, menyusun urutan langkah verifikasi ulang, menelusuri akar masalah (troubleshooting) saat pengujian buffering ternyata ikut menyalakan kembali PostgreSQL, membantu menafsirkan output terminal, serta menyusun draf laporan yang kemudian saya periksa dan sesuaikan. Adapun keseluruhan eksekusi teknis, mulai dari penyusunan berkas konfigurasi, eksekusi perintah Docker, pengujian pipeline logging, pengujian kegagalan collector dan database, hingga pengambilan screenshot, sepenuhnya dilakukan secara mandiri di dalam environment WSL lokal, dan seluruh angka dalam laporan berasal dari output tersebut.
