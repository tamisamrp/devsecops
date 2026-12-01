# Laporan Praktikum Workshop DevOps

## Pertemuan 8 — Docker Security: Hardening Container, Secrets, Trivy, dan Private Registry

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

Praktikum Bab 8 bertujuan untuk memahami dan menerapkan pengamanan container Docker secara berlapis (*defense in depth*). Jika Bab 7 berfokus pada pengamatan kondisi sistem, Bab 8 berfokus pada pengurangan dampak ketika sebuah container disusupi, pencegahan kebocoran secret, pemeriksaan kerentanan image sebelum didistribusikan, serta penyimpanan image pada private registry yang terautentikasi. Setiap kontrol tidak hanya dipasang, tetapi juga dibuktikan melalui *negative test*, yaitu dengan sengaja mencoba melanggar kontrol tersebut.

Kompetensi yang diharapkan dari praktikum ini adalah sebagai berikut :
- a. Mengidentifikasi attack surface umum Docker: root container, Docker socket yang terekspos, secret yang tertanam, image rentan, dan penyalahgunaan resource.
- b. Menerapkan user non-root, filesystem read-only, penghapusan capabilities, dan batas resource.
- c. Memindai image dengan Trivy untuk menemukan CVE, misconfiguration, dan secret, lalu menjadikannya security gate.
- d. Membangun private registry dengan TLS dan autentikasi untuk push dan pull image.
- e. Membuktikan bahwa secret tidak tertanam di dalam image.

## 2. Dasar Teori

### 2.1 Model Ancaman Container

Container berbagi kernel dengan host. Namespace memisahkan pandangan proses terhadap resource, dan cgroup membatasi konsumsi resource, tetapi konfigurasi seperti `--privileged`, host network, bind mount yang luas, atau pemasangan Docker socket akan melemahkan batas tersebut. NIST SP 800-190 membagi risiko container ke dalam lima area, yaitu image, registry, orchestrator, container, dan host. Artinya, memindai image saja hanya menutup sebagian kecil attack surface.

### 2.2 Least Privilege dan Hardening Runtime

Menjalankan proses sebagai user non-root mengurangi dampak eksploitasi, tetapi UID non-zero saja belum cukup. Linux capabilities perlu dihapus (`cap_drop: ALL`), `no-new-privileges` mencegah proses mendapatkan hak baru melalui program setuid, dan seccomp membatasi system call yang boleh dipanggil. Root filesystem yang read-only mencegah penyerang menyimpan file berbahaya secara permanen, sedangkan tmpfs menyediakan lokasi tulis sementara yang memang dibutuhkan aplikasi. Batas CPU, memori, swap, dan jumlah proses (PID) membatasi risiko *denial-of-service* dan *fork bomb*.

### 2.3 Secret Management

Secret seperti password, token, dan private key tidak boleh disimpan di Dockerfile, layer image, repository, maupun log. Environment variable memang mudah digunakan, tetapi nilainya dapat terlihat melalui `docker inspect`, `/proc/<pid>/environ`, atau diturunkan ke proses anak. Pada lab ini secret dipasang sebagai file di `/run/secrets` menggunakan fitur *secrets* Docker Compose. Untuk production, mekanisme ini perlu diganti dengan secret manager yang mendukung kontrol akses, audit, dan rotasi.

### 2.4 Image Scanning, SBOM, dan Security Gate

Trivy mencocokkan paket OS dan dependency bahasa di dalam image dengan database advisori kerentanan, serta dapat mendeteksi misconfiguration dan secret. SBOM (*Software Bill of Materials*) dalam format CycloneDX mencatat seluruh komponen di dalam image. *Security gate* adalah aturan yang menolak image untuk didistribusikan bila ditemukan kerentanan tertentu. Pada lab ini, gate memblokir image bila ada temuan HIGH atau CRITICAL yang sudah memiliki perbaikan. Hasil scan yang bersih bukan bukti tidak ada kelemahan, dan severity dari scanner tidak otomatis sama dengan risiko aktual aplikasi.

### 2.5 Private Registry dan Identitas Artefak

Registry menyimpan dan mendistribusikan image. Registry privat tidak otomatis aman, sehingga tetap membutuhkan TLS, autentikasi, dan kontrol akses. Tag seperti `1.0` dapat dipindahkan ke image lain, sedangkan digest `sha256` mengidentifikasi isi image secara pasti. Karena itu, image yang di-push perlu dipastikan identik dengan image yang telah dipindai.

## 3. Alat dan Lingkungan

| Komponen | Hasil Identifikasi |
|---|---|
| Operating system | Ubuntu 24.04.1 LTS (via WSL2) |
| Pengguna eksekusi | tamisa |
| Direktori kerja | ~/docker-lab/bab-8 |
| Docker / Docker compose | Docker 29.7.2, Docker Compose v5.5.0 (Docker Desktop) |
| Base image aplikasi | python:3.11.18-slim (Debian 13.8), Flask 3.1.3, gunicorn 26.2.0 |
| Image pendukung | registry:3.1.1, aquasec/trivy:0.74.0, httpd:2.4-alpine (pembuat hash bcrypt) |

Komponen yang dijalankan pada praktikum ini adalah sebagai berikut:

| Service | Fungsi | Akses host |
|---|---|---|
| app | Aplikasi Flask `pens-web:1.0` dengan runtime yang diperkeras, network `app-net` | 127.0.0.1:8088 |
| registry | Private registry dengan TLS dan autentikasi htpasswd bcrypt, network `registry-net` | 127.0.0.1:5000 |
| trivy | Scanner image, konfigurasi, dan secret (profile `tools`, dijalankan sesuai kebutuhan) | Tidak dipublikasikan |

Aplikasi dan registry ditempatkan pada network yang terpisah sehingga keduanya tidak dapat saling menjangkau. Kedua port hanya terikat ke `127.0.0.1`. Trivy memindai arsip image berbentuk file `.tar`, sehingga container scanner tidak memerlukan akses ke Docker socket.

## 4. Langkah Praktikum

Praktikum dikerjakan mengikuti alur praktikum Bab 8, yaitu Langkah A (persiapan direktori), S (penulisan 12 berkas), B (validasi statis), C (secret dan sertifikat), D (validasi TLS Docker Engine), E (build dan runtime), F (negative test), G (scan dan security gate), H (registry dan distribusi), I (pembuktian secret), dan J (cleanup).

### 4.1 Persiapan Direktori dan Penulisan Berkas (Langkah A dan S)

Tahap awal dimulai dengan membuat direktori `~/docker-lab/bab-8` beserta sub-direktori `app`, `secrets`, `registry/certs`, `registry/auth`, `scripts`, dan `reports`. Direktori `secrets` dan `registry` langsung diberi mode `0700` sebelum ada secret apa pun, agar akun lain di host tidak dapat melihat isinya. Selanjutnya, dua belas berkas disusun sesuai cheatsheet menggunakan editor `nano`, meliputi:
- a. File `.env.example` sebagai template nama image dan credential registry, lalu disalin menjadi `.env` dan dibatasi hak aksesnya dengan `chmod 600`.
- b. File `.gitignore` agar `.env`, secret aktif, private key, hash password, arsip image, dan laporan scanner tidak masuk ke repositori Git.
- c. File `.dockerignore` agar secret, aset registry, dan laporan tidak ikut terkirim ke build context.
- d. File `app/requirements.txt` yang mem-pin versi Flask dan gunicorn.
- e. File `app/app.py`, aplikasi Flask yang membaca secret untuk memastikan secret tersedia tanpa pernah menampilkan nilainya.
- f. File `app/Dockerfile` dengan multi-stage build dan user non-root UID 10001.
- g. File `secrets/app_secret.txt.example` sebagai contoh format secret tanpa nilai aktif.
- h. File `compose.yaml` yang berisi hardening runtime aplikasi, registry TLS, dan service Trivy.
- i. Skrip `scripts/generate-registry-assets.sh` untuk membuat sertifikat self-signed dan akun registry bcrypt.
- j. Skrip `scripts/scan-image.sh` untuk scan image, konfigurasi, secret, SBOM, dan security gate.
- k. Skrip `scripts/push-registry.sh` yang hanya melakukan push bila gate lulus dan image belum berubah.
- l. Skrip `scripts/verify-hardening.sh` yang berisi negative test terhadap seluruh kontrol runtime dan registry.

![Screenshot 1](images/01.png)

### 4.2 Validasi Statis (Langkah B)

Sebelum ada container yang dijalankan, keempat skrip diberi izin eksekusi lalu diperiksa sintaksnya menggunakan `bash -n`. File `app.py` diperiksa dengan `python3 -m py_compile`, dan file Compose divalidasi dengan `docker compose config --quiet`.

![Screenshot 2](images/02.png)

Seluruh validasi berhasil tanpa pesan galat, sehingga kesalahan ketik pada berkas dapat dipastikan tidak ada sebelum tahap berikutnya.

### 4.3 Membuat Secret, Sertifikat TLS, dan Akun Registry (Langkah C)

Secret aplikasi dibuat dari nilai acak 32 byte menggunakan `openssl rand -hex 32`, lalu diberi mode `0444`. Setelah itu, skrip `generate-registry-assets.sh` dijalankan untuk membuat sertifikat self-signed dengan SAN `localhost` dan `127.0.0.1`, serta file `htpasswd` berisi hash bcrypt untuk akun `labpublisher`. Mode file dan isi sertifikat kemudian diperiksa menggunakan `stat` dan `openssl x509`.

![Screenshot 3](images/03.png)

Seluruh direktori bermode `700`, `domain.crt` bermode `644`, sedangkan `app_secret.txt`, `domain.key`, dan `htpasswd` bermode `444`. Mode `0444` sengaja dipakai karena Compose tanpa Swarm memasang secret berbasis file sebagai bind mount, sehingga mode file di host terbawa apa adanya ke dalam container. Jika file bermode `0600` milik akun host, UID 10001 di dalam container tidak akan bisa membacanya. Perlindungan terhadap akun lain di host diberikan oleh direktori induk yang bermode `0700`.

### 4.4 Memahami Validasi TLS pada Docker Engine (Langkah D)

Konfigurasi insecure registry pada Docker Engine diperiksa menggunakan `docker info`.

![Screenshot 4](images/04.png)

Hasilnya adalah `["::1/128","127.0.0.0/8"]`. Artinya, Docker Engine menganggap registry di localhost sebagai insecure registry dan mengabaikan kesalahan sertifikat. Dengan kata lain, keberhasilan `docker push` ke `localhost:5000` tidak membuktikan bahwa sertifikat TLS divalidasi. Karena itu, bukti TLS pada praktikum ini diambil dari uji `curl` dengan dan tanpa CA lab, yang dijalankan pada Langkah F dan H.

### 4.5 Build Image dan Menjalankan Runtime yang Diperkeras (Langkah E)

Image `pens-web:1.0` dibangun menggunakan `docker compose build --pull app`, lalu aplikasi dan registry dijalankan dengan `docker compose up -d app registry`. Status container dan respons aplikasi kemudian diperiksa.

![Screenshot 5](images/05.png)

![Screenshot 6](images/06.png)

Container `app` berstatus `Up (healthy)` dengan port `127.0.0.1:8088->8080/tcp`, dan container `registry` berstatus `Up` dengan port `127.0.0.1:5000->5000/tcp`. Respons aplikasi menunjukkan `uid` dan `gid` bernilai `10001` serta `secret_ready` bernilai `true`, yang berarti aplikasi berjalan sebagai user non-root dan secret dapat dibaca tanpa nilainya ditampilkan.

### 4.6 Negative Test Hardening (Langkah F)

Skrip `verify-hardening.sh` dijalankan untuk mencoba melanggar setiap kontrol, antara lain menulis ke `/app/app.py` di root filesystem, membaca capability, NoNewPrivs, dan seccomp dari `/proc/1/status`, memeriksa keberadaan secret dan Docker socket, membaca batas resource dari `docker inspect`, serta mengakses registry tanpa login dan tanpa CA lab.

![Screenshot 7](images/07.png)

![Screenshot 8](images/08.png)

Seluruh 13 pemeriksaan berstatus PASS. Penulisan ke `/app/app.py` ditolak dengan pesan `Read-only file system`, nilai `CapEff` adalah `0000000000000000`, NoNewPrivs bernilai 1, dan seccomp aktif dalam mode filter. Registry menolak akses anonim dengan HTTP 401, dan `curl` tanpa CA lab berhenti dengan exit code 60. Ringkasan `docker inspect` juga mengonfirmasi `User=10001:10001`, `ReadonlyRootfs=true`, `CapDrop=[ALL]`, `SecurityOpt=[no-new-privileges:true]`, `Memory` dan `MemorySwap` sama-sama 268.435.456 byte (256 MB), `NanoCpus` 500.000.000 (0,5 core), dan `PidsLimit` 100. Konfigurasi runtime efektif disimpan ke `reports/app-hostconfig.json` dan `reports/app-image-config.json`.

### 4.7 Scan Image dan Security Gate (Langkah G)

Skrip `scan-image.sh` dijalankan untuk mencatat image ID, menyimpan image sebagai arsip `.tar`, lalu menjalankan Trivy untuk vulnerability, misconfiguration, secret, dan SBOM CycloneDX. Pada percobaan pertama, unduhan database Trivy gagal dengan pesan `no space left on device` (dibahas pada bagian 5.2). Setelah ukuran tmpfs scanner diperbesar, scan berhasil berjalan, tetapi security gate menghasilkan status **BLOCKED**.

![Screenshot 9](images/09.png)

![Screenshot 10](images/10.png)

![Screenshot 11](images/11.png)

![Screenshot 12](images/12.png)

Ringkasan dari `trivy-image.json` menunjukkan total 58 temuan HIGH, 92 MEDIUM, 88 LOW, dan 11 UNKNOWN. Dari jumlah tersebut, hanya tiga paket HIGH yang sudah memiliki perbaikan, dan ketiganya menjadi penyebab gate BLOCKED:

| Paket | Jenis | Versi terpasang → perbaikan | Sumber di image |
|---|---|---|---|
| libzstd1 | debian | 1.5.7+dfsg-1 → 1.5.7+dfsg-1+deb13u1 | Base image belum memuat update keamanan Debian terbaru |
| jaraco.context | python-pkg | 5.3.0 → 6.1.0 | Disertakan (vendored) di dalam setuptools pada /opt/venv |
| wheel | python-pkg | 0.45.1 → 0.46.2 | Disertakan (vendored) di dalam setuptools pada /opt/venv |

Dependency aplikasi seperti Flask, gunicorn, dan Jinja2 tidak memiliki temuan. Sesuai aturan cheatsheet, status gate tidak diubah secara manual. Perbaikan dilakukan pada Dockerfile, yaitu menghapus setuptools dan wheel dari venv di tahap builder karena tidak dibutuhkan saat runtime, serta menambahkan `apt-get upgrade` di tahap runtime sebelum instruksi `USER 10001:10001`.

![Screenshot 13](images/13.png)

Image kemudian dibangun ulang, aplikasi dijalankan ulang, dan `verify-hardening.sh` dijalankan kembali karena image telah berubah. Hasilnya tetap 13 PASS dan aplikasi tetap healthy, sehingga penghapusan setuptools tidak merusak fungsi aplikasi. Setelah itu, scan diulang.

![Screenshot 14](images/14.png)

Security gate berstatus **PASS**, dan ketujuh berkas laporan pada `SHA256SUMS` dinyatakan `OK`. Perbandingan hasil scan sebelum dan sesudah perbaikan adalah sebagai berikut:

| Kategori | Sebelum perbaikan | Sesudah perbaikan |
|---|---|---|
| HIGH | 58 | 53 |
| MEDIUM | 92 | 90 |
| LOW | 88 | 86 |
| UNKNOWN | 11 | 9 |
| HIGH/CRITICAL yang punya perbaikan | 3 paket | 0 |
| Status gate | BLOCKED | PASS |
| Image ID | sha256:0c01bfcb… | sha256:3da0519f… |

Sisa 53 temuan HIGH belum memiliki perbaikan dari vendor sehingga tidak memblokir gate karena opsi `--ignore-unfixed`. Temuan tersebut tetap tercatat di `trivy-image.json` dan diperlakukan sebagai *residual risk*.

### 4.8 Uji Registry dan Distribusi Image (Langkah H)

Sebelum login, endpoint registry diakses tanpa credential menggunakan CA lab, lalu diakses tanpa CA lab untuk membuktikan validasi sertifikat.

![Screenshot 15](images/15.png)

Registry menjawab `HTTP 401`, artinya akses anonim ditolak. `curl` tanpa CA lab berhenti dengan `exit code: 60`, artinya klien yang tidak memercayai CA lab menolak sertifikat registry. Selanjutnya, `push-registry.sh` dijalankan.

![Screenshot 16](images/16.png)

Skrip memeriksa bahwa gate berstatus PASS dan image ID masih sama dengan yang dipindai, lalu login dengan password melalui stdin, melakukan tag dan push, menghapus tag lokal, dan melakukan pull ulang dari registry. Hasil katalog menunjukkan `{"repositories":["pens-web"]}`, daftar tag menunjukkan `{"name":"pens-web","tags":["1.0"]}`, dan digest di registry adalah `sha256:3da0519fd61ba5bd6d2f4221a1e78d60b7f4203ba153bbfe5426705bcc89207c`. Nilai ini sama persis dengan isi `scanned-image-id.txt`, sehingga image yang didistribusikan terbukti identik dengan image yang telah lolos scan.

### 4.9 Membuktikan Secret Tidak Masuk Image (Langkah I)

Nilai secret aktif dicari pada history image menggunakan `docker history --no-trunc`, lalu pada filesystem image melalui container sementara yang dijalankan tanpa jaringan (`--network none`). Nilai secret dikirim melalui stdin sehingga tidak muncul pada argumen perintah.

![Screenshot 17](images/17.png)

Kedua pemeriksaan berstatus PASS. Nilai secret tidak ditemukan pada history image maupun pada direktori `/app`, `/opt`, `/etc`, dan `/usr/local`. Hal ini menunjukkan bahwa `.dockerignore` dan mekanisme secret runtime bekerja sesuai rancangan.

### 4.10 Pemeriksaan Port dan Cleanup (Langkah J)

![Screenshot 18](images/18.png)

Port 8088 dan 5000 hanya terikat ke `127.0.0.1`, sehingga aplikasi dan registry tidak dapat diakses dari jaringan lain. Setelah seluruh bukti diambil, stack dihentikan menggunakan `docker compose --profile tools down --remove-orphans`. Direktori `reports/` tetap disimpan di host dan tidak dimasukkan ke repositori karena berisi informasi keamanan.

## 5. Hasil Pengujian dan Analisis

### 5.1 Hasil Pengujian

| No. | Kontrol | Hasil Aktual | Status |
|---|---|---|---|
| 1 | User non-root | id -u = 10001; respons uid/gid 10001 | PASS |
| 2 | Read-only rootfs | touch /app/app.py ditolak: Read-only file system | PASS |
| 3 | Writable path terkontrol | File sementara di /tmp dapat dibuat dan dihapus | PASS |
| 4 | Capability | CapEff = 0000000000000000 | PASS |
| 5 | Privilege escalation | NoNewPrivs = 1 | PASS |
| 6 | Seccomp | Seccomp = 2 (mode filter) | PASS |
| 7 | Secret injection | Secret terbaca UID 10001; tidak ada APP_SECRET di env | PASS |
| 8 | Docker socket | Socket tidak tersedia di container aplikasi | PASS |
| 9 | Resource limit | Memory = swap = 256 MB, CPU 0,5, PID 100 | PASS |
| 10 | Healthcheck | Status healthy; /health HTTP 200 | PASS |
| 11 | Scan lengkap | JSON, config, secret, SBOM, versi Trivy; checksum 7/7 OK | PASS |
| 12 | Security gate | BLOCKED → diperbaiki → PASS; image ID sama saat push | PASS |
| 13 | TLS registry | Dengan CA berhasil; tanpa CA exit 60 | PASS |
| 14 | Authentication | Request /v2/ anonim HTTP 401 | PASS |
| 15 | Distribusi | Push/pull berhasil; digest registry = image ID hasil scan | PASS |
| 16 | Secret tidak tertanam | Tidak ditemukan di history dan filesystem image | PASS |

### 5.2 Analisis Masalah & Troubleshooting

**a. Unduhan database Trivy gagal karena tmpfs penuh**

Saat `scan-image.sh` dijalankan pertama kali, unduhan database vulnerability Trivy berhenti di sekitar 45,8% (64 MiB dari 139,81 MiB) dengan pesan `write /tmp/.../db.tar.gz: no space left on device`.

**Diagnosis dan solusi:**

Pesan galat menunjukkan bahwa yang penuh adalah `/tmp` di dalam container Trivy, bukan disk laptop. Pada `compose.yaml`, service Trivy memakai root filesystem read-only dengan tmpfs `/tmp` berukuran 64 MB, sedangkan database yang diunduh berukuran sekitar 140 MB. Ukuran tmpfs khusus untuk service Trivy kemudian dinaikkan menjadi 512 MB menggunakan `sed`, tanpa mengubah tmpfs aplikasi (64 MB) dan registry (32 MB). Opsi `noexec` dan `nosuid` tetap dipertahankan, sehingga perubahan ini tidak melonggarkan hardening. Setelah perubahan, database berhasil diunduh hingga 100% dan disimpan di volume `trivy-cache`, sehingga scan berikutnya tidak perlu mengunduh ulang.

**b. Security gate BLOCKED karena paket rentan yang sudah memiliki perbaikan**

Setelah scan berhasil berjalan, skrip berhenti dengan pesan `[BLOCKED] Temuan HIGH/CRITICAL yang dapat diperbaiki terdeteksi`, dan berkas `SHA256SUMS` tidak terbentuk.

**Diagnosis dan solusi:**

`SHA256SUMS` tidak terbentuk karena skrip memang berhenti (`exit 1`) sebelum membuat checksum bila gate BLOCKED. Karena `trivy-gate.txt` berukuran 35 KB, temuan diringkas dari `trivy-image.json` dengan menyaring temuan HIGH/CRITICAL yang memiliki `FixedVersion`. Hasilnya hanya tiga paket, yaitu `libzstd1` dari base image Debian, serta `jaraco.context` dan `wheel` yang disertakan di dalam setuptools. Setuptools ikut terpasang otomatis saat `python -m venv` membuat venv, padahal tidak dibutuhkan saat aplikasi berjalan. Oleh karena itu, solusi yang dipilih adalah menghapus setuptools dan wheel dari image, bukan meng-upgrade-nya, sehingga attack surface juga berkurang. Paket `libzstd1` diperbarui melalui `apt-get upgrade` di tahap runtime. Setelah build ulang, aplikasi tetap healthy, negative test tetap 13 PASS, dan gate berstatus PASS.

### 5.3 Analisis Risiko Keamanan & Operasional (Threat Modeling)

**a. Residual Risk dari Kerentanan Tanpa Perbaikan:**

Masih terdapat 53 temuan HIGH yang belum memiliki perbaikan dari vendor. Gate tidak memblokirnya karena opsi `--ignore-unfixed`, tetapi temuan tersebut tetap berpotensi dieksploitasi. Selain itu, database kerentanan terus diperbarui, sehingga image yang hari ini PASS dapat menjadi BLOCKED pada scan berikutnya walaupun isinya tidak berubah.

**b. Risiko Secret dan Credential di Laptop Lab:**

File secret bermode `0444` dan hanya dilindungi oleh direktori `0700`, sehingga akun root host dan proses lain milik akun yang sama tetap dapat membacanya. Password registry juga disimpan sebagai teks biasa di `.env`, dan `docker login` sempat menyimpan credential di `~/.docker/config.json` sebelum dihapus oleh `trap` pada akhir skrip.

**c. Risiko Validasi TLS pada Docker Engine:**

Docker Engine mengabaikan kesalahan sertifikat untuk registry di `127.0.0.0/8` dan `::1/128`. Jika seseorang hanya melihat keberhasilan `docker push`, ia dapat salah menyimpulkan bahwa TLS sudah divalidasi. Sertifikat yang digunakan juga self-signed dengan masa berlaku 365 hari, sehingga memerlukan prosedur rotasi.

**d. Risiko Akses Jaringan Keluar dan Otorisasi Registry:**

Network `app-net` dan `registry-net` tidak bersifat internal agar port dapat dipublikasikan, sehingga container tetap dapat membuka koneksi keluar. Autentikasi htpasswd bawaan registry juga belum menyediakan otorisasi per repository, sehingga setiap akun yang valid memiliki hak yang sama.

**e. Risiko Rantai Pasok pada Scanner:**

Trivy sendiri merupakan dependency rantai pasok. Cheatsheet mencatat bahwa beberapa versi image Trivy pernah disusupi malware pada Maret 2026. Pada lab ini versi dipin ke `0.74.0`, padahal versi terbaru yang tersedia adalah `0.76.2`, sehingga pembaruan scanner juga perlu dikelola secara berkala dan terverifikasi.

**Rekomendasi:**

Jika lab ini dibawa ke lingkungan production-like, sangat direkomendasikan untuk menjalankan scan ulang dan rebuild image secara terjadwal, mencatat exception untuk setiap CVE tanpa perbaikan beserta owner dan masa berlakunya, serta memakai base image yang selalu diperbarui dan dikunci menggunakan digest. Secret dan credential registry perlu dikelola melalui secret manager dengan rotasi berkala, Docker login perlu memakai credential helper, dan registry perlu menggunakan nama DNS nyata dengan sertifikat dari CA tepercaya agar Docker Engine benar-benar memvalidasinya. Selain itu, egress container perlu dibatasi melalui kontrol host atau platform, registry perlu dilengkapi otorisasi per repository, dan image perlu ditandatangani (*image signing*) agar hanya artefak yang terverifikasi yang dapat di-deploy.

## 6. Evaluasi dan Latihan Mandiri

**1.) Mengapa root di container tetap berbahaya meskipun bukan selalu root host?**

Tanpa user namespace, UID 0 di dalam container adalah UID 0 yang sama dengan root di host, hanya dibatasi oleh namespace, capability, dan seccomp. Jika ada celah kernel, bind mount yang luas, mode privileged, atau Docker socket yang terpasang, root di container dapat berubah menjadi root di host. Root juga dapat menulis ke volume yang di-mount dan memasang tool tambahan di dalam container. Pada praktikum ini risiko tersebut dikurangi dengan UID 10001, `cap_drop: ALL` yang membuat `CapEff` bernilai nol, `no-new-privileges`, dan root filesystem read-only.

**2.) Apa kelemahan menyimpan secret pada environment variable?**

Nilai environment variable dapat terlihat melalui `docker inspect`, `/proc/<pid>/environ`, hasil `docker compose config`, dan diturunkan ke seluruh proses anak. Nilai tersebut juga mudah ikut tercetak pada log, pesan galat, atau crash dump. Pada praktikum ini secret dipasang sebagai file di `/run/secrets/app_secret`, dan `verify-hardening.sh` membuktikan bahwa tidak ada variabel `APP_SECRET` di environment container.

**3.) Bagaimana menentukan apakah CVE harus segera diperbaiki atau dapat ditoleransi sementara?**

Keputusan tidak cukup didasarkan pada severity saja. Hal yang perlu dipertimbangkan adalah ketersediaan perbaikan, apakah komponen rentan benar-benar dipakai dan jalurnya dapat dijangkau, apakah exploit sudah tersedia, seberapa terekspos layanannya, serta apakah ada compensating control. Pada praktikum ini, tiga paket HIGH yang sudah memiliki perbaikan langsung diperbaiki, termasuk setuptools yang dihapus karena tidak dipakai saat runtime. Sisa 53 temuan HIGH tanpa perbaikan dapat ditoleransi sementara, dengan syarat dicatat sebagai exception yang memiliki owner, alasan, mitigasi, dan batas waktu.

**4.) Apa perbedaan registry private biasa dan registry dengan policy scanning gate?**

Registry private biasa hanya membatasi siapa yang boleh push dan pull, tetapi tetap menerima image apa pun dari pengguna yang berhak. Registry dengan scanning gate hanya menerima image yang lolos kebijakan keamanan. Pada praktikum ini, `push-registry.sh` menolak push bila `gate-status.txt` bukan PASS atau bila image ID berbeda dengan yang dipindai. Gate sempat menahan image pertama yang mengandung tiga paket rentan, dan push baru dilakukan setelah image diperbaiki dan dipindai ulang.

**5.) Mengapa Docker socket setara dengan akses administratif ke Docker host?**

Docker socket adalah pintu masuk ke API Docker daemon yang berjalan sebagai root. Siapa pun yang dapat mengakses socket dapat membuat container baru dengan mode privileged dan me-mount root filesystem host, sehingga pada praktiknya sama dengan memiliki akses root ke host. Karena itu, pada praktikum ini Docker socket tidak dipasang ke container aplikasi, dan Trivy memindai arsip image berbentuk `.tar` sehingga tidak memerlukan akses ke socket.

## 7. Kesimpulan

Praktikum Bab 8 ini berhasil menerapkan dan membuktikan 16 kontrol keamanan container sesuai Tabel Verifikasi. Aplikasi berjalan sebagai user non-root dengan root filesystem read-only, tanpa capability, dengan NoNewPrivs dan seccomp aktif, serta dibatasi memori, swap, CPU, dan jumlah proses. Secret dipasang sebagai file runtime dan terbukti tidak tertanam di image, sedangkan private registry menolak akses anonim dan memakai TLS yang tervalidasi oleh klien.

Praktikum ini juga menunjukkan bahwa security gate bekerja sesuai tujuannya. Image pertama ditahan karena mengandung tiga paket rentan yang sudah memiliki perbaikan, dan push baru dilakukan setelah image diperbaiki, diuji ulang, dan dipindai ulang hingga PASS. Digest image di registry terbukti sama dengan image ID yang dipindai. Dari aspek DevSecOps, hasil ini menunjukkan bahwa keamanan container bukan sekadar kumpulan opsi konfigurasi, tetapi proses yang harus diuji, dibuktikan dengan evidence, dan dipelihara karena kerentanan baru terus muncul.

## AI Usage Statement

Dalam penyusunan laporan ini, AI digunakan sebagai asisten diskusi untuk menyusun urutan langkah praktikum sesuai panduan, alur praktikum, dan cheatsheet, membantu menafsirkan output terminal termasuk saat terjadi galat Trivy dan security gate BLOCKED, serta menyusun draf laporan yang kemudian saya periksa dan sesuaikan. Adapun keseluruhan eksekusi teknis, mulai dari penyusunan berkas konfigurasi, eksekusi perintah Docker, perbaikan Dockerfile, pemindaian image, hingga pengambilan screenshot, sepenuhnya dilakukan secara mandiri di dalam environment WSL lokal, dan seluruh angka dalam laporan berasal dari output tersebut.
