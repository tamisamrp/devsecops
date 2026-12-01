# Laporan Praktikum Workshop DevOps

## Pertemuan 7 — Monitoring Resource dengan Prometheus, cAdvisor, Node Exporter, dan Grafana

| | |
|---|---|
| **Nama** | Tamisa Ulinda Marpaung |
| **NRP** | 3126640048 |
| **Mata Kuliah** | Workshop DevOps |
| **Program Studi** | D4 Lanjut Jenjang Teknik Informatika |
| **Institusi** | Politeknik Elektronika Negeri Surabaya |
| **Tahun** | 2026 |

📄 Versi PDF: [laporan.pdf](laporan.pdf)

> **Catatan:** sebagian screenshot laporan ini masih menyusul dan akan ditambahkan kemudian.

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

Praktikum Bab 7 bertujuan untuk memahami dan mengimplementasikan monitoring resource pada lingkungan container menggunakan Prometheus, Node Exporter, cAdvisor, dan Grafana. Jika logging pada Bab 6 menjawab pertanyaan "mengapa sesuatu terjadi", monitoring menjawab pertanyaan "apa yang sedang terjadi pada sistem" melalui data angka yang dicatat secara berkala (*time-series*). Praktikum ini mencakup pengumpulan metrik host dan container, pembuatan recording rule dan alert rule, penyajian dashboard Grafana, pengujian beban dan kegagalan target, serta integrasi log PostgreSQL dari Bab 6 ke Grafana.

Kompetensi yang diharapkan dari praktikum ini adalah sebagai berikut :
- a. Membedakan monitoring metrics dan logging events.
- b. Menjalankan Prometheus sebagai scraper dan *time-series database*.
- c. Mengumpulkan metrik host dengan Node Exporter dan metrik container dengan cAdvisor.
- d. Membuat dashboard Grafana untuk CPU, memory, dan container usage.
- e. Mengintegrasikan data log PostgreSQL dari Bab 6 ke Grafana.

## 2. Dasar Teori

### 2.1 Monitoring dan Logging

Monitoring menyediakan pengukuran berkala mengenai keadaan sistem dalam bentuk angka, sedangkan logging menyimpan detail kejadian dalam bentuk event dan pesan. Metric efisien untuk melihat tren dan memicu alert, sementara log dibutuhkan untuk menelusuri penyebab. Keduanya perlu digunakan bersama agar penanganan insiden tidak berhenti pada gejala.

### 2.2 Prometheus dan PromQL

Prometheus menggunakan model *pull*, yaitu server Prometheus secara berkala mengambil (*scrape*) data dari endpoint `/metrics` milik setiap target. Setiap data disimpan sebagai *time series* yang dibentuk oleh nama metric dan kombinasi label. Data tersebut dapat diolah menggunakan bahasa query PromQL.

Jenis metric yang penting dipahami adalah *counter* dan *gauge*. Counter hanya bisa bertambah, misalnya total detik CPU (`node_cpu_seconds_total`), sehingga nilai mentahnya akan terus naik. Karena itu, counter harus dianalisis menggunakan fungsi `rate()` untuk mendapatkan laju perubahan per detik. Sebaliknya, gauge dapat naik dan turun, misalnya pemakaian memori.

### 2.3 Node Exporter dan cAdvisor

Node Exporter mengekspos metrik level host, seperti CPU, memori, disk, dan jaringan, melalui port 9100. cAdvisor mengekspos metrik level container Docker, seperti pemakaian CPU dan memori per container, melalui port 8080. Pada Docker Desktop dengan WSL 2, keduanya terutama mengamati mesin virtual Linux tempat Docker Engine berjalan, bukan seluruh resource Windows.

### 2.4 Grafana, Recording Rule, dan Alert

Grafana tidak menyimpan metrik utama, tetapi melakukan query ke data source seperti Prometheus atau PostgreSQL untuk ditampilkan dalam dashboard. *Recording rule* digunakan untuk menyimpan hasil query yang sering dipakai sebagai time series baru, sehingga dashboard lebih ringan. *Alert rule* digunakan untuk memberi peringatan ketika suatu kondisi terpenuhi selama durasi tertentu (`for`). Perlu dicatat bahwa nilai `up = 1` hanya membuktikan target berhasil di-scrape, bukan membuktikan fungsi bisnis aplikasi berjalan sehat.

## 3. Alat dan Lingkungan

| Komponen | Hasil Identifikasi |
|---|---|
| Operating system | Ubuntu 24.04.1 LTS (via WSL2) |
| Pengguna eksekusi | tamisa |
| Direktori kerja | ~/docker-lab/bab-7 |
| Docker / Docker compose | Docker 29.7.2, Docker Compose v5.5.0 |
| Host yang diamati | VM Linux Docker Desktop: kernel 5.15.167.4-microsoft-standard-WSL2, x86_64, 12 vCPU, RAM ±8 GB |
| Base Images | prom/prometheus:v3.14.0, grafana/grafana:13.1.4, prom/node-exporter:v1.12.1, ghcr.io/google/cadvisor:v0.60.5, alpine:3.20 |

Komponen stack monitoring yang dijalankan adalah sebagai berikut:

| Service | Fungsi | Akses host |
|---|---|---|
| prometheus | Scrape metrik dan menyimpan time series | 127.0.0.1:9090 |
| grafana | Dashboard dan visualisasi data source | 127.0.0.1:3000 |
| node-exporter | Metrik host (CPU, memori, disk, jaringan) | Tidak dipublikasikan (9100 internal) |
| cadvisor | Metrik container Docker | Tidak dipublikasikan (8080 internal) |
| load-generator | Beban CPU terkontrol (profile load) | Tidak dipublikasikan |

Exporter tidak dipublikasikan ke host. Prometheus menjangkau `node-exporter:9100` dan `cadvisor:8080` melalui network internal `bab7-monitoring-net` menggunakan nama service sebagai DNS. Hanya Prometheus dan Grafana yang dapat diakses dari laptop, dan keduanya hanya terikat ke `127.0.0.1`.

## 4. Langkah Praktikum

### 4.1 Persiapan Direktori dan File Konfigurasi

Tahap awal praktikum dimulai dengan membuat direktori kerja `~/docker-lab/bab-7` beserta sub-direktorinya, lalu menyusun file konfigurasi sesuai cheatsheet menggunakan editor `nano`, meliputi:
- a. File `.env.example` sebagai template akun Grafana dan integrasi Bab 6, lalu disalin menjadi `.env` dan dibatasi hak aksesnya dengan `chmod 600`.
- b. File `.gitignore` agar file `.env` dan evidence lokal tidak masuk ke repositori Git.
- c. File `compose.yaml` yang menjalankan Prometheus, Grafana, Node Exporter, cAdvisor, dan generator beban.
- d. File `prometheus/prometheus.yml` yang mendefinisikan interval scrape 15 detik, tiga target, dan file rule.
- e. File `prometheus/rules/recording-rules.yml` yang membuat time series turunan untuk CPU, memori, filesystem, dan container.
- f. File `prometheus/rules/alert-rules.yml` yang berisi alert TargetDown, HostHighCPU, HostLowAvailableMemory, ContainerHighCPU, dan PrometheusRuleEvaluationFailure.
- g. File `prometheus/tests/rules.test.yml` sebagai unit test untuk alert TargetDown.
- h. File `grafana/provisioning/datasources/datasources.yml` untuk provisioning data source Prometheus dan PostgreSQL Bab 6.
- i. File `grafana/provisioning/dashboards/provider.yml` untuk provisioning direktori dashboard.
- j. File `grafana/dashboards/bab-7-overview.json` yang berisi dashboard lima panel.
- k. Skrip `scripts/verify-stack.sh` untuk memverifikasi endpoint, target, rule, dan query PromQL.
- l. Skrip `scripts/connect-bab6.sh` untuk menghubungkan Grafana ke PostgreSQL Bab 6 menggunakan role read-only.

*[Screenshot P01: struktur file bab-7 (find) — menyusul]*

### 4.2 Validasi Konfigurasi

Sebelum stack dijalankan, dilakukan validasi sintaks pada kedua skrip menggunakan `bash -n`, validasi Compose menggunakan `docker compose config --quiet`, validasi JSON dashboard menggunakan `python3 -m json.tool`, serta validasi konfigurasi dan unit test rule Prometheus menggunakan `promtool`.

*[Screenshot P02: validasi bash, compose, JSON, dan promtool — menyusul]*

Seluruh validasi berhasil. Sintaks kedua skrip valid, file Compose dan JSON dashboard valid, `promtool check config` menemukan 2 file rule dengan masing-masing 5 rule, dan unit test alert TargetDown menghasilkan status `SUCCESS`.

### 4.3 Menjalankan Stack Monitoring

Stack dijalankan menggunakan `docker compose pull` dan `docker compose up -d`. Pada percobaan pertama, perintah `up` gagal dengan pesan `path / is mounted on / but it is not a shared mount` karena mount `/:/host:ro,rslave` pada node-exporter tidak didukung Docker Desktop di WSL (dibahas pada bagian 5.2). Setelah mount diubah menjadi `/:/host:ro`, stack berhasil dijalankan dan status container diperiksa menggunakan `docker compose ps`.

*[Screenshot P03: docker compose ps — menyusul]*

Keempat container berstatus `Up`, dengan cAdvisor berstatus `healthy`. Kolom PORTS menunjukkan bahwa hanya Prometheus (`127.0.0.1:9090`) dan Grafana (`127.0.0.1:3000`) yang dipublikasikan ke host, sedangkan node-exporter (`9100/tcp`) dan cAdvisor (`8080/tcp`) hanya dapat diakses dari network internal.

Selanjutnya, dijalankan skrip `./scripts/verify-stack.sh` untuk memeriksa kesiapan Prometheus dan Grafana, jumlah target yang berstatus up, validitas query PromQL, serta validitas konfigurasi dan rule.

*[Screenshot P04: output ./scripts/verify-stack.sh — menyusul]*

Seluruh pemeriksaan berstatus PASS: Prometheus dan Grafana siap, sedikitnya tiga target berstatus up, keempat query PromQL valid, serta konfigurasi dan rule lolos `promtool`. Script ini hanya memeriksa status query, sehingga isi hasil query tetap diperiksa pada langkah berikutnya.

### 4.4 Query PromQL Dasar

Query PromQL dasar dijalankan untuk memastikan seluruh target terbaca dan metrik host serta container tersedia.

*[Screenshot P05: query up, CPU, memori, dan top 5 container — menyusul]*

Ketiga target (`prometheus`, `node-exporter`, dan `cadvisor`) bernilai `up = 1`, dan utilisasi memori host sebesar 28,84%. Namun, ada dua hasil yang tidak normal. Pertama, utilisasi CPU host bernilai negatif, yaitu −7,79%. Kedua, query `topk(5, container:cpu_usage_cores:rate1m)` dan `topk(5, container:memory_working_set_bytes:sum)` menghasilkan 0 data. Keduanya dianalisis pada bagian 5.2.

Sebagai pembanding, metrik container mentah tetap tersedia jika difilter berdasarkan label `id`. Setelah dicocokkan dengan `docker ps`, pemakaian memori terbesar adalah Grafana (474,8 MB), Prometheus (73,9 MB), cAdvisor (39,2 MB), dan node-exporter (18,1 MB).

*[Screenshot P05b: metrik memori container via label id dan docker ps — menyusul]*

Untuk memahami perbedaan counter mentah dan `rate()`, metrik `node_cpu_seconds_total` dibandingkan dengan hasil `rate(node_cpu_seconds_total[5m])`.

*[Screenshot P06: counter mentah vs rate() di terminal — menyusul]*

*[Screenshot P08: grafik counter mentah vs rate() di Prometheus — menyusul]*

Nilai counter mentah `node_cpu_seconds_total` berupa total detik CPU sejak host menyala, sehingga grafiknya terus naik dan tidak menggambarkan beban saat ini. Setelah dihitung menggunakan `rate()`, nilainya menjadi laju per detik antara 0 dan 1, sehingga dapat dibaca sebagai proporsi waktu CPU pada mode tertentu.

Pada praktikum ini, nilai counter mentah `node_cpu_seconds_total{cpu="0",mode="idle"}` adalah 22.406,09 detik, sedangkan hasil `rate()` selama 5 menit adalah 1,07. Secara teori, nilai rate idle per core tidak mungkin melebihi 1, sehingga angka ini menjadi bukti adanya anomali penghitungan waktu CPU di WSL2 (lihat bagian 5.2).

### 4.5 Target Prometheus dan Dashboard Grafana

Halaman Targets Prometheus dibuka untuk melihat status ketiga target scrape.

*[Screenshot P07: halaman Targets Prometheus — menyusul]*

Selanjutnya, login ke Grafana dan pengujian koneksi data source Prometheus dilakukan.

*[Screenshot P09: test datasource Prometheus Bab 7 — menyusul]*

Dashboard "Bab 7 — Resource Monitoring" yang sudah diprovisioning kemudian dibuka.

![Screenshot 1](images/01.png)

Panel "Jumlah Target Up" menampilkan angka 3, dan panel "Utilisasi Memori Host" menampilkan nilai sekitar 25–30%. Panel "Utilisasi CPU Host" menampilkan garis yang turun dari sekitar 88% saat stack baru menyala hingga mendekati 0%, lalu menjadi negatif. Sementara itu, panel "Top 5 CPU Container" dan "Top 5 Memori Container" menampilkan "No data" karena recording rule container bergantung pada label `name` yang kosong di platform ini.

### 4.6 Pengujian Beban Container

Untuk menguji pembacaan metrik saat ada beban, dijalankan container `load-generator` dengan batas setengah core CPU (`cpus: 0.50`) selama dua menit. Karena label `name` tidak tersedia, pemakaian CPU container diukur menggunakan label `id` yang dicocokkan dengan ID container dari `docker inspect`. Hasilnya juga dibandingkan dengan `docker stats` sebagai sumber independen.

*[Screenshot P11: query load test dan ALERTS ContainerHighCPU — menyusul]*

*[Screenshot P12: grafik CPU load-generator via label id di Prometheus — menyusul]*

`docker stats` menunjukkan pemakaian CPU load-generator sebesar 49,84%, sesuai dengan batas 0,5 core. Query `rate(container_cpu_usage_seconds_total{id="/docker/<id>"}[1m])` menunjukkan beban tersebar ke beberapa core, dengan tiga core pertama berjumlah sekitar 0,50 core. Jika dibandingkan dengan host yang memiliki 12 core, beban ini hanya sekitar 4% dari total kapasitas CPU, sehingga kenaikannya tidak akan terlihat signifikan pada persentase CPU host.

Namun, recording rule `container:cpu_usage_cores:rate1m` dan alert `ContainerHighCPU` menghasilkan 0 data selama pengujian. Artinya, walaupun container benar-benar memakai CPU melewati threshold 0,30 core, alert tersebut tidak pernah menyala karena tidak ada series yang dievaluasi.

### 4.7 Negative Test TargetDown

Untuk menguji alert, container `node-exporter` dihentikan, lalu nilai `up` dan status alert `TargetDown` diperiksa sebelum dan sesudah melewati durasi `for: 1m`.

*[Screenshot P13: up node-exporter = 0 dan TargetDown pending lalu firing — menyusul]*

Sekitar 30 detik setelah node-exporter dihentikan, nilai `up{job="node-exporter"}` menjadi 0 dan alert TargetDown berstatus `pending`. Sekitar 90 detik setelah dihentikan, yaitu setelah melewati durasi `for: 1m`, status alert berubah menjadi `firing`.

Setelah itu, `node-exporter` dinyalakan kembali dan pemulihannya diperiksa.

*[Screenshot P14: up node-exporter kembali 1 dan alert hilang — menyusul]*

Sekitar 30 detik setelah node-exporter dinyalakan kembali, nilai `up` kembali menjadi 1 dan alert TargetDown tidak lagi muncul. Berbeda dengan ContainerHighCPU, alert ini berfungsi normal karena memakai label `job` dan `instance` yang selalu tersedia.

### 4.8 Integrasi Log Bab 6 ke Grafana

Stack Bab 6 dijalankan kembali, lalu dihubungkan ke Grafana menggunakan skrip `./scripts/connect-bab6.sh`. Skrip ini menyambungkan container PostgreSQL Bab 6 ke network Bab 7 dan membuat role `grafana_reader` yang hanya memiliki hak SELECT pada schema `logs`.

*[Screenshot P15: output ./scripts/connect-bab6.sh — menyusul]*

Di Grafana Explore, data source "PostgreSQL Logs Bab 6" digunakan untuk menjalankan query log dengan macro `$__timeFilter(time)`, sehingga hasil query mengikuti rentang waktu yang dipilih di Grafana.

![Screenshot 2](images/02.png)

![Screenshot 3](images/03.png)

Skrip `connect-bab6.sh` berhasil membuat role `grafana_reader`, memberikan hak `CONNECT`, `USAGE` pada schema `logs`, dan `SELECT` pada tabel log, lalu me-restart Grafana dengan status PASS.

Hasil query di Grafana Explore menampilkan log dari ketiga container generator Bab 6, yaitu `generator-api`, `generator-auth`, dan `generator-worker`, sesuai batas `LIMIT 20`. Kolom `tag` dan `container` terbaca sebagai metadata Docker, sedangkan kolom `log` berisi isi log aplikasi dalam format JSON dengan severity INFO, WARN, dan ERROR. Hal ini membuktikan bahwa Grafana dapat membaca log PostgreSQL Bab 6 melalui role read-only `grafana_reader`, sehingga metrik dan log dapat dianalisis dari satu antarmuka.

## 5. Hasil Pengujian dan Analisis

### 5.1 Hasil Pengujian

| No. | Skenario | Hasil Aktual | Status |
|---|---|---|---|
| 1 | Validasi Compose | docker compose config --quiet tanpa error. | PASS |
| 2 | Unit test rule | promtool test rules menghasilkan SUCCESS. | PASS |
| 3 | Kesiapan Prometheus | /-/ready merespons sukses. | PASS |
| 4 | Kesiapan Grafana | /api/health merespons sukses. | PASS |
| 5 | Target scrape | Tiga target bernilai up = 1. | PASS |
| 6 | Host metrics | Memori 28,84% berisi nilai; CPU bernilai −7,79% karena anomali WSL2. | PASS dengan catatan |
| 7 | Container metrics | 36 series tersedia, tetapi tidak satu pun memiliki label name. | FAIL (keterbatasan platform) |
| 8 | Dashboard | 3 panel berisi data, 2 panel container No data. | Sebagian |
| 9 | Load test | docker stats 49,84%; terukur via label id; recording rule kosong. | Sebagian |
| 10 | Negative test | TargetDown berubah dari pending menjadi firing. | PASS |
| 11 | Recovery | up kembali 1 dan alert hilang. | PASS |
| 12 | Integrasi Bab 6 | Role read-only dibuat; log 3 generator Bab 6 tampil di Grafana Explore. | PASS |

### 5.2 Analisis Masalah & Troubleshooting

**a. Stack gagal dijalankan karena mount propagation node-exporter**

Saat `docker compose up -d` dijalankan pertama kali, Docker menampilkan error `path / is mounted on / but it is not a shared mount`, sehingga tidak ada satu pun container yang berjalan.

**Diagnosis dan solusi:**

Error ini berasal dari service node-exporter yang memakai mount `/:/host:ro,rslave`. Opsi `rslave` membutuhkan root filesystem host berupa *shared mount*, sedangkan VM Docker Desktop di WSL tidak memenuhi syarat tersebut. Sesuai saran cheatsheet, mount diubah menjadi `/:/host:ro` menggunakan `sed`, lalu stack dijalankan ulang dan berhasil. Dampaknya, mount baru yang muncul di host setelah node-exporter berjalan tidak akan terlihat di dalam container, tetapi hal ini tidak memengaruhi pengamatan CPU, memori, dan filesystem pada lab ini.

**b. Panel container "No data" karena cAdvisor tidak mengenali container Docker**

Panel "Top 5 CPU Container" dan "Top 5 Memori Container" menampilkan "No data", padahal target cAdvisor berstatus up.

**Diagnosis dan solusi:**

Query `count(container_memory_working_set_bytes)` menghasilkan 36 series, tetapi `count(container_memory_working_set_bytes{name!=""})` menghasilkan 0. Log cAdvisor menunjukkan `Registration of the docker container factory failed` karena socket `/run/containerd/containerd.sock` tidak ditemukan, sehingga cAdvisor beralih ke *Raw factory* yang hanya membaca cgroup tanpa nama container. Pemeriksaan di dalam container cAdvisor membuktikan bahwa `/var/run/docker.sock` tersedia, tetapi socket containerd tidak ada di lokasi mana pun karena dikelola Docker Desktop di luar VM. Masalah ini tidak dapat diperbaiki melalui konfigurasi lab, sehingga dicatat sebagai keterbatasan platform sesuai cheatsheet. Sebagai solusi sementara, container dikenali secara manual dengan mencocokkan label `id` dengan hasil `docker ps` dan `docker inspect`.

**c. Utilisasi CPU host bernilai negatif**

Recording rule `instance:node_cpu_utilisation:ratio_rate5m` menghasilkan nilai −7,79%, sesuatu yang secara fisik tidak mungkin terjadi.

**Diagnosis dan solusi:**

Query `max(rate(node_cpu_seconds_total{mode="idle"}[5m]))` menghasilkan 1,08 dan total seluruh mode per core `avg(sum by (cpu) (rate(node_cpu_seconds_total[5m])))` juga 1,08. Normalnya, setiap core hanya dapat mencatat 1 detik waktu CPU per detik. Artinya, penghitungan waktu CPU pada kernel WSL2 berjalan sekitar 8% lebih cepat dibandingkan jam Prometheus, sehingga rumus `1 − idle` menghasilkan nilai negatif. Persentase CPU host pada platform ini tidak dapat dijadikan dasar keputusan, dan pengamatan CPU yang akurat perlu dilakukan pada host Linux native.

### 5.3 Analisis Risiko Keamanan & Operasional (Threat Modeling)

**a. Risiko Endpoint Metric Terbuka:**

Endpoint metric dapat mengungkap nama host, mount point, versi software, nama service, dan pola beban. Jika exporter dipublikasikan ke jaringan publik, informasi ini dapat digunakan penyerang untuk memetakan sistem. Pada lab ini risiko dikurangi dengan tidak mempublikasikan exporter dan mengikat Prometheus serta Grafana hanya ke `127.0.0.1`.

**b. Risiko cAdvisor dengan privileged: true:**

cAdvisor dijalankan dengan `privileged: true` karena harus membaca metadata host dan runtime container. Container privileged memiliki akses yang sangat luas ke host, sehingga jika container ini disusupi, penyerang berpotensi mengambil alih host.

**c. Risiko Credential dan Koneksi Data Source:**

Password admin Grafana dan password role pembaca disimpan di file `.env` dengan nilai yang mudah ditebak. Selain itu, koneksi Grafana ke PostgreSQL Bab 6 menggunakan `sslmode: disable`, sehingga trafik database tidak terenkripsi.

**d. Risiko Cardinality dan Pertumbuhan Storage:**

Label container dari cAdvisor dapat berubah setiap kali container dibuat ulang, sehingga jumlah time series bertambah. Cardinality yang tinggi meningkatkan pemakaian memori dan storage Prometheus serta memperlambat query.

**e. Risiko Alert yang Tidak Pernah Menyala:**

Pada pengujian beban, alert ContainerHighCPU tidak menyala walaupun container memakai sekitar 0,5 core, karena series yang dievaluasi tidak ada. Kondisi "tidak ada data" berbeda dengan "nilai nol", dan tanpa alert khusus untuk data yang hilang, tim operasi dapat merasa sistem aman padahal monitoring sebenarnya buta.

**Rekomendasi:**

Jika arsitektur ini akan diterapkan pada lingkungan production, sangat direkomendasikan untuk membatasi akses endpoint metric melalui network, autentikasi, atau TLS, mengurangi privilege cAdvisor sesuai kebutuhan nyata, serta mengelola credential Grafana dan data source menggunakan secret manager dengan rotasi berkala. Koneksi ke database harus menggunakan TLS, label metric perlu dibatasi agar cardinality terkendali, dan threshold alert perlu ditentukan berdasarkan baseline serta SLO, bukan angka contoh dari lab.

## 6. Evaluasi dan Latihan Mandiri

**1.) Mengapa Prometheus menggunakan scrape model dan bukan hanya push model?**

Dengan model scrape, Prometheus yang menentukan target dan jadwal pengambilan data, sehingga daftar target terkontrol dari satu konfigurasi. Kegagalan scrape juga langsung terlihat melalui metrik `up`, sehingga target yang mati dapat dideteksi. Selain itu, aplikasi tidak perlu mengetahui alamat server monitoring. Model push tetap berguna untuk job berumur pendek yang selesai sebelum sempat di-scrape.

**2.) Apa dampak scrape_interval terlalu kecil terhadap storage dan network?**

Semakin kecil `scrape_interval`, semakin banyak sampel yang diambil dan disimpan. Akibatnya, kebutuhan storage Prometheus bertambah, trafik jaringan meningkat, dan beban CPU pada target maupun Prometheus ikut naik. Interval yang terlalu kecil juga harus tetap lebih besar dari `scrape_timeout`. Pada lab ini digunakan interval 15 detik dengan timeout 10 detik.

**3.) Mengapa rate diperlukan untuk counter seperti node_cpu_seconds_total?**

`node_cpu_seconds_total` adalah counter yang menyimpan total detik CPU sejak host menyala, sehingga nilainya terus bertambah dan tidak menunjukkan beban saat ini. Fungsi `rate()` menghitung laju perubahan per detik dalam jendela waktu tertentu dan juga menangani reset counter ketika proses restart. Pada praktikum ini, counter idle core 0 bernilai 22.406,09 detik, sedangkan hasil `rate()`-nya sekitar 1,07 per detik, sehingga perbedaan keduanya terlihat jelas pada grafik di bagian 4.4.

**4.) Apa indikator awal container mengalami memory pressure?**

Indikator awalnya antara lain `container_memory_working_set_bytes` yang terus mendekati batas memori container, berkurangnya memori cache karena terus direklaim, serta meningkatnya penggunaan swap jika tersedia. Bukti yang lebih kuat adalah munculnya event OOM (*out of memory*) dan container yang restart.

**5.) Bagaimana menghubungkan alert metrics dengan pencarian log?**

Alert dari metrik menunjukkan kapan dan di mana gejala terjadi, misalnya waktu mulai alert dan label container. Informasi tersebut kemudian digunakan untuk mencari log pada rentang waktu dan service yang sama. Pada praktikum ini, Grafana dapat membaca log Bab 6 dari PostgreSQL menggunakan macro `$__timeFilter(time)`, sehingga grafik metrik dan log dapat dilihat pada rentang waktu yang sama. Namun, kesamaan waktu saja belum cukup untuk menyimpulkan sebab-akibat.

## 7. Kesimpulan

Praktikum Bab 7 ini berhasil menjalankan stack monitoring yang terdiri dari Prometheus, Node Exporter, cAdvisor, dan Grafana. Ketiga target berhasil di-scrape, recording rule dan alert rule lolos validasi `promtool`, dan dashboard Grafana berhasil diprovisioning. Negative test membuktikan alert TargetDown berubah dari pending menjadi firing dan pulih kembali setelah target dinyalakan, serta Grafana berhasil dihubungkan ke log PostgreSQL Bab 6 menggunakan role read-only.

Praktikum ini juga menunjukkan keterbatasan monitoring pada Docker Desktop dengan WSL 2. cAdvisor tidak dapat membaca nama container sehingga panel container dan alert ContainerHighCPU tidak berfungsi, sedangkan persentase CPU host bernilai negatif akibat anomali penghitungan waktu CPU di kernel WSL2. Dari aspek DevSecOps, hasil ini menunjukkan bahwa monitoring harus diuji secara aktif, karena status `up = 1` dan dashboard yang tampil belum tentu berarti data yang dihasilkan benar dan lengkap.

## AI Usage Statement

Dalam penyusunan laporan ini, AI digunakan sebagai asisten diskusi untuk menyusun urutan langkah praktikum sesuai panduan dan cheatsheet, membantu menafsirkan output terminal, serta menyusun draf laporan yang kemudian saya periksa dan sesuaikan. Adapun keseluruhan eksekusi teknis, mulai dari penyusunan berkas konfigurasi, eksekusi perintah Docker, pengujian beban dan kegagalan target, hingga pengambilan screenshot, sepenuhnya dilakukan secara mandiri di dalam environment WSL lokal, dan seluruh angka dalam laporan berasal dari output tersebut.
