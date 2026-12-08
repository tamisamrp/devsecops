# Laporan Praktikum Workshop DevOps

## Pertemuan 9 — Identity and Access Management: Keycloak, OpenID Connect, PKCE, dan RBAC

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

## 1. Tujuan Praktikum

Praktikum Bab 9 bertujuan untuk memahami dan menerapkan *Identity and Access Management* (IAM) menggunakan Keycloak sebagai *identity provider*. Jika Bab 8 berfokus pada pengamanan container dan artefak, Bab 9 berfokus pada siapa yang boleh mengakses aplikasi dan apa yang boleh dilakukannya. Aplikasi Flask tidak lagi mengelola password sendiri, melainkan mendelegasikan login ke Keycloak melalui OpenID Connect *Authorization Code Flow* dengan PKCE, lalu menegakkan otorisasi berbasis peran (RBAC) pada setiap request. Setiap kontrol dibuktikan dengan pengujian positif dan negatif.

Kompetensi yang diharapkan dari praktikum ini adalah sebagai berikut :
- a. Menjelaskan perbedaan autentikasi, otorisasi, OAuth 2.0, dan OpenID Connect.
- b. Menjalankan Keycloak 26.7.2 dengan PostgreSQL 17.11 dalam Docker Compose.
- c. Mengelola realm, confidential client, pengguna, realm role, dan scope mapping sebagai kode.
- d. Menerapkan Authorization Code Flow dengan PKCE S256 pada aplikasi Flask.
- e. Membuktikan penerapan RBAC melalui pengujian positif dan negatif.
- f. Mengumpulkan evidence tanpa membocorkan password, client secret, atau token utuh.

## 2. Dasar Teori

### 2.1 Identity and Access Management

IAM mengatur bagaimana identitas dibuat, dibuktikan, diberi hak, dan dicabut. Autentikasi menjawab pertanyaan "siapa pengguna ini", sedangkan otorisasi menentukan "apa yang boleh dilakukan pengguna tersebut" terhadap resource tertentu. Tanpa IAM terpusat, setiap aplikasi membuat login sendiri sehingga password tersebar, kebijakan berbeda-beda, dan pencabutan akses sulit dilakukan serentak. Keycloak menyediakan *identity provider* terpusat yang mendukung realm, client, user, group, role, sesi SSO, dan audit event.

### 2.2 OAuth 2.0 dan OpenID Connect

OAuth 2.0 adalah kerangka delegasi otorisasi, sedangkan OpenID Connect (OIDC) menambahkan lapisan identitas di atasnya melalui *scope* `openid` dan ID token. ID token ditujukan bagi aplikasi (*relying party*) sebagai bukti autentikasi, access token ditujukan bagi resource server, dan refresh token digunakan untuk memperoleh access token baru. RFC 9700 menganjurkan Authorization Code dengan PKCE untuk aplikasi interaktif, serta melarang *Resource Owner Password Grant* karena aplikasi akan memegang password pengguna.

### 2.3 Authorization Code Flow dan PKCE

Pada Authorization Code Flow, aplikasi mengalihkan browser ke halaman login identity provider. Password hanya dikirim ke Keycloak, lalu Keycloak mengembalikan *authorization code* ke `redirect_uri` yang terdaftar. Aplikasi kemudian menukar code tersebut dengan token di endpoint `/token`. PKCE (RFC 7636) mengikat code pada pembuat permintaan: aplikasi membuat `code_verifier` acak, mengirim hash-nya sebagai `code_challenge` (metode S256), dan baru dapat menukar code jika menyertakan `code_verifier` yang cocok. Parameter `state` mencegah CSRF pada callback, sedangkan `nonce` mencegah ID token disisipkan ulang.

### 2.4 Validasi JWT dan RBAC

Token dalam format JWT dapat didekode siapa saja, tetapi token yang dapat didekode belum tentu valid. Aplikasi harus memverifikasi signature menggunakan kunci publik dari endpoint JWKS, membatasi algoritma, lalu memeriksa `iss`, `aud`, `exp`, dan `nonce` sebelum memakai claim apa pun, termasuk role pada `realm_access.roles`. Setelah itu, resource server menerapkan RBAC dengan prinsip *default deny*: respons 401 atau redirect ke login diberikan bila identitas belum ada, sedangkan 403 diberikan bila identitas dikenali tetapi tidak memiliki role yang diperlukan. Menyembunyikan menu di antarmuka bukan merupakan kontrol otorisasi.

## 3. Alat dan Lingkungan

| Komponen | Hasil Identifikasi |
|---|---|
| Operating system | Ubuntu 24.04.1 LTS (via WSL2) |
| Pengguna eksekusi | tamisa |
| Direktori kerja | ~/docker-lab/bab-09 |
| Docker / Docker compose | Docker 29.7.2, Docker Compose v5.5.0 (Docker Desktop) |
| Identity provider | Keycloak 26.7.2 (mode start-dev), realm devsecops-lab |
| Database | PostgreSQL 17.11-alpine3.24 |
| Aplikasi | Python 3.11.16-slim, Flask 3.1.3, Authlib 1.7.2, gunicorn 26.1.0, requests 2.32.5 |

Komponen yang dijalankan pada praktikum ini adalah sebagai berikut:

| Komponen | Fungsi | Alamat | Network |
|---|---|---|---|
| Flask (app) | OIDC relying party dan enforcement RBAC | 127.0.0.1:5000 | iam-net, edge |
| Keycloak | Autentikasi, sesi SSO, penerbit token, dan role | 127.0.0.1:8080 (keycloak.localhost), 127.0.0.1:9000 | iam-net, edge |
| PostgreSQL (db) | Penyimpanan state Keycloak | db:5432, tanpa port host | iam-net (internal) |

Realm `devsecops-lab` memiliki satu confidential client `flask-app`, dua realm role (`viewer` dan `admin`), serta dua pengguna: `mahasiswa1` dengan role viewer dan `adminlab` dengan role viewer dan admin. Akun `adminlab` hanya admin aplikasi lab dan berbeda dari `kcadmin` yang merupakan administrator server Keycloak. Nama `keycloak.localhost` dipakai sebagai issuer yang sama bagi browser dan container.

## 4. Langkah Praktikum

Praktikum dikerjakan mengikuti Kotak Perintah A sampai I pada cheatsheet Bab 9, yaitu persiapan direktori, pembuatan `.env`, validasi statis, build dan menjalankan lab, uji login dan RBAC, negative test, pemeriksaan hardening dan persistensi, pengumpulan evidence, serta cleanup.

### 4.1 Persiapan Direktori dan Penulisan Berkas

Seluruh stack dari bab sebelumnya dimatikan terlebih dahulu karena registry Bab 8 memakai port 5000 yang sama dengan aplikasi Flask. Selanjutnya dibuat direktori `~/docker-lab/bab-09` beserta sub-direktori `app`, `realm`, `scripts`, dan `reports`, lalu dua belas berkas disusun menggunakan editor `nano`, meliputi:
- a. File `.env.example`, `.gitignore`, dan `.dockerignore` untuk mendokumentasikan variabel serta mencegah `.env`, evidence, dan cache Python masuk ke Git maupun build context.
- b. File `realm/devsecops-lab-realm.json` yang mendefinisikan realm, client, role, scope mapping, dan pengguna sebagai kode, dengan placeholder `${...}` untuk secret.
- c. File `app/requirements.txt`, `app/app.py`, dan `app/Dockerfile` untuk aplikasi Flask yang berperan sebagai relying party dan berjalan sebagai UID 10001.
- d. File `compose.yaml` yang berisi service `db`, `keycloak`, dan `app` beserta kontrol runtime masing-masing.
- e. Skrip `generate-env.sh`, `validate-lab.sh`, `negative-tests.sh`, dan `collect-evidence.sh`.

![Screenshot](images/01.png)

### 4.2 Membuat .env dan Validasi Statis (Kotak B dan C)

Skrip `generate-env.sh` membuat file `.env` berisi nilai acak heksadesimal untuk password database, admin Keycloak, client secret, session secret, serta password kedua pengguna. File dibuat dengan mode `-rw-------`, dan isinya diperiksa hanya dalam bentuk nama variabel dengan nilai `<REDACTED>`.

![Screenshot](images/02.png)

Selanjutnya dijalankan `validate-lab.sh`, `docker compose config --services`, dan `docker compose config --images`.

![Screenshot](images/03.png)

Validasi menghasilkan `PASS: JSON realm dan kebijakan OIDC/RBAC valid` dan `PASS: validasi statis selesai`. Skrip ini memastikan client bersifat confidential, hanya Standard Flow yang aktif, implicit dan Direct Access Grant dimatikan, `fullScopeAllowed` bernilai false, redirect URI eksak tanpa wildcard, dan PKCE S256 diwajibkan. Tiga service (`db`, `keycloak`, `app`) dan tiga image terdeteksi sesuai versi yang dipin.

### 4.3 Build dan Menjalankan Laboratorium (Kotak D)

Perintah `docker compose pull` berhasil mengunduh image PostgreSQL dan Keycloak, tetapi menampilkan `pull access denied` untuk `devsecops-bab09-flask`. Hal ini normal karena image tersebut dibangun secara lokal dan tidak tersedia di registry. Image aplikasi kemudian dibangun dengan `docker compose build --pull app`, lalu seluruh stack dijalankan. Log Keycloak menunjukkan `Realm 'devsecops-lab' imported`, `Import finished successfully`, dan `Keycloak 26.7.2 ... started in 19.270s`.

Namun, pemeriksaan readiness dan `healthz` gagal dengan pesan `Couldn't connect to server`. Kolom PORTS hanya menampilkan `5000/tcp` serta `8080/tcp, 9000/tcp` tanpa pemetaan ke host, `docker port` tidak mengembalikan apa pun, dan network `iam-net` bernilai `internal=true`. Container `app` juga terus berstatus `Restarting`. Kedua masalah ini dianalisis pada bagian 5.2.

![Screenshot](images/04.png)

![Screenshot](images/05.png)

Setelah keycloak dan app ditambahkan ke network `edge` serta `requests` ditambahkan ke `requirements.txt`, ketiga service berjalan normal. App berstatus `Up (healthy)` dengan port `127.0.0.1:5000`, Keycloak dengan port `127.0.0.1:8080` dan `127.0.0.1:9000`, sedangkan PostgreSQL hanya menampilkan `5432/tcp` tanpa pemetaan ke host. Readiness Keycloak bernilai `"status": "UP"` dengan tiga pemeriksaan UP, `healthz` mengembalikan `{"status":"UP"}`, dan discovery menampilkan issuer `http://keycloak.localhost:8080/realms/devsecops-lab`.

![Screenshot](images/06.png)

![Screenshot](images/07.png)

### 4.4 Uji Login dan RBAC (Kotak E)

Pengujian dilakukan melalui browser dalam jendela InPrivate agar tidak tercampur cookie lama. Password pengguna diambil dari `.env` tanpa ditampilkan pada screenshot. Halaman aplikasi menampilkan tautan Login, Viewer, Admin, Logout lokal, dan Logout SSO, lalu tombol Login mengalihkan browser ke halaman login realm "Laboratorium DevSecOps" di Keycloak.

![Screenshot](images/08.png)

![Screenshot](images/09.png)

Pada percobaan pertama, login `mahasiswa1` berhasil tetapi halaman "Identitas tervalidasi" menampilkan `"roles": []`, sehingga akses ke `/viewer` pun ditolak dengan `{"error":"forbidden","required_role":"viewer"}`. Masalah ini dianalisis pada bagian 5.2.

![Screenshot](images/10.png)

![Screenshot](images/11.png)

Setelah realm diperbaiki dan diimpor ulang, halaman identitas `mahasiswa1` menampilkan `"roles": ["viewer"]` beserta claim minimum lain (`email`, `preferred_username`, dan `sub`) tanpa token. Akses ke `/viewer` menghasilkan `"result":"PASS"`, sedangkan `/admin` menghasilkan `{"error":"forbidden","required_role":"admin"}`.

![Screenshot](images/12.png)

![Screenshot](images/13.png)

![Screenshot](images/14.png)

Pengguna `adminlab` menampilkan `"roles": ["admin", "viewer"]`, dan kedua endpoint `/viewer` serta `/admin` menghasilkan `"result":"PASS"` dengan `"user":"adminlab"`.

![Screenshot](images/15.png)

![Screenshot](images/16.png)

![Screenshot](images/17.png)

### 4.5 Perbedaan Logout Lokal dan Logout SSO

Untuk memahami lapisan logout, dilakukan dua pengujian. Setelah **Logout lokal**, sesi Flask terhapus sehingga halaman menampilkan "Belum terdapat sesi lokal". Namun, ketika tombol Login ditekan, pengguna langsung masuk kembali tanpa diminta password karena sesi SSO di Keycloak masih aktif. Sebaliknya, **Logout SSO** menampilkan konfirmasi "Do you want to log out?" dari Keycloak, dan setelah dikonfirmasi, tombol Login kembali menampilkan halaman login yang meminta username dan password.

![Screenshot](images/18.png)

![Screenshot](images/19.png)

![Screenshot](images/20.png)

![Screenshot](images/21.png)

### 4.6 Negative Test Otomatis (Kotak F)

Skrip `negative-tests.sh` dijalankan setelah sesi browser ditutup. Sebagai tambahan untuk IAM-07, callback dengan nilai `state` acak dikirim langsung ke aplikasi.

![Screenshot](images/22.png)

Akses `/viewer` dan `/admin` tanpa sesi menghasilkan HTTP 302 ke login, redirect URI `http://attacker.invalid/callback` ditolak dengan HTTP 400, Direct Access Grant ditolak, dan callback dengan `state` acak ditolak aplikasi dengan HTTP 400. Satu pemeriksaan tercatat FAIL, yaitu permintaan tanpa PKCE yang menghasilkan HTTP 302, bukan 400. Untuk memastikannya, header `Location` dari respons tersebut diperiksa.

![Screenshot](images/23.png)

Keycloak mengalihkan ke `http://localhost:5000/callback?error=invalid_request&error_description=Missing+parameter: code_challenge_method` tanpa parameter `code`. Artinya, permintaan tanpa PKCE tetap ditolak dan tidak ada authorization code yang diterbitkan, sehingga IAM-05 dinyatakan PASS. Perbedaannya hanya pada cara penolakan, yang dibahas pada bagian 5.2.

### 4.7 Hardening dan Persistensi (Kotak G)

![Screenshot](images/24.png)

Container aplikasi berjalan sebagai `uid=10001(appuser) gid=10001(appgroup)`, dengan `ReadOnly=true`, `CapDrop=["ALL"]`, `Pids=100`, dan `Memory=268435456` (256 MB). Penulisan `/should-fail` ditolak dengan pesan `Read-only file system`, sedangkan penulisan ke `/tmp` berhasil karena `/tmp` disediakan sebagai tmpfs.

![Screenshot](images/25.png)

Tabel `realm` pada PostgreSQL berisi `devsecops-lab` dan `master`. Setelah Keycloak di-restart, discovery realm tetap dapat diakses dan menghasilkan `PASS: realm devsecops-lab tetap tersedia setelah restart`, sehingga state identitas terbukti tersimpan di volume database.

### 4.8 Pengumpulan Evidence dan Pemeriksaan Port (Kotak H)

Skrip `collect-evidence.sh` menyimpan status service, daftar image, konfigurasi Compose tanpa interpolasi, log, readiness, discovery, health aplikasi, dan checksum source ke direktori `reports/`, lalu memastikan client secret tidak ikut tersimpan. Total terdapat 15 berkas evidence, termasuk salinan `compose.yaml` dan realm JSON versi cheatsheet sebagai pembanding, dan checksum seluruhnya disimpan pada `reports-manifest-sha256.txt`. Pemeriksaan tambahan memastikan `FLASK_CLIENT_SECRET`, `MAHASISWA_PASSWORD`, `ADMINLAB_PASSWORD`, dan `KC_BOOTSTRAP_ADMIN_PASSWORD` tidak ditemukan di `reports/`, dan tidak ada string berpola JWT di dalamnya.

![Screenshot](images/26.png)

![Screenshot](images/27.png)

Pemeriksaan `ss -lntp` menunjukkan port 5000, 8080, dan 9000 hanya mendengarkan pada `127.0.0.1`, sedangkan port 5432 tidak muncul sama sekali di host.

![Screenshot](images/28.png)

## 5. Hasil Pengujian dan Analisis

### 5.1 Hasil Pengujian

| ID | Kontrol | Hasil Aktual | Status |
|---|---|---|---|
| IAM-01 | PostgreSQL tanpa port host | Hanya 5432/tcp di network internal; tidak muncul di ss | PASS |
| IAM-02 | Keycloak dan app hanya di loopback | 127.0.0.1:5000, 127.0.0.1:8080, 127.0.0.1:9000 | PASS |
| IAM-03 | Realm dapat direproduksi | Realm devsecops-lab diimpor dari JSON, termasuk impor ulang | PASS |
| IAM-04 | Redirect URI eksak | attacker.invalid ditolak HTTP 400 | PASS |
| IAM-05 | PKCE S256 diwajibkan | Tanpa challenge: 302 error=invalid_request, tanpa code | PASS dengan catatan |
| IAM-06 | Direct Access Grant mati | Permintaan password grant ditolak | PASS |
| IAM-07 | State diverifikasi | Callback state acak ditolak HTTP 400 | PASS |
| IAM-08 | Viewer berhak membaca | mahasiswa1 → /viewer PASS | PASS |
| IAM-09 | Viewer tidak menjadi admin | mahasiswa1 → /admin forbidden (403) | PASS |
| IAM-10 | Admin aplikasi memperoleh akses | adminlab → /viewer dan /admin PASS | PASS |
| IAM-11 | Token tidak menjadi evidence | Secret dan JWT tidak ditemukan di reports | PASS |
| IAM-12 | Aplikasi diperkeras | UID 10001, read-only, CapDrop ALL, PID 100, 256 MB | PASS |
| IAM-13 | State persisten | Realm tetap tersedia setelah restart Keycloak | PASS |
| IAM-14 | Logout dipahami dengan tepat | Logout lokal login otomatis; Logout SSO meminta password | PASS |

### 5.2 Analisis Masalah & Troubleshooting

**a. Port tidak terpasang karena network internal**

Setelah `docker compose up -d`, seluruh container berstatus Up, tetapi port 5000, 8080, dan 9000 tidak dapat diakses dari host.

**Diagnosis dan solusi:**

Kolom PORTS tidak menampilkan pemetaan `127.0.0.1:...->...`, `docker port` kosong, dan `docker network inspect` menunjukkan `internal=true`. Docker tidak memasang port publish untuk container yang hanya terhubung ke network internal, masalah yang sama dengan revisi cheatsheet Bab 8. Solusinya, ditambahkan network `edge` (non-internal) khusus untuk service `keycloak` dan `app`, sedangkan `db` tetap hanya berada di `iam-net`. Perubahan dibandingkan dengan `diff` terhadap salinan asli dan hanya berupa tiga baris. Konsekuensinya, Keycloak dan aplikasi memiliki akses jaringan keluar, yang dicatat sebagai residual risk.

**b. Aplikasi crash karena dependensi requests tidak tersedia**

Container `app` terus berstatus `Restarting (1)`, bahkan sebelum masalah network diperbaiki.

**Diagnosis dan solusi:**

Log aplikasi menunjukkan `ModuleNotFoundError: No module named 'requests'` yang berasal dari `authlib/integrations/requests_client`, sehingga gunicorn berhenti dengan `Worker failed to boot`. Integrasi Flask pada Authlib memakai library `requests` untuk berkomunikasi dengan identity provider, tetapi Authlib tidak memasangnya secara otomatis dan `requirements.txt` di cheatsheet tidak mencantumkannya. Setelah `requests==2.32.5` ditambahkan dan image dibangun ulang, aplikasi berstatus healthy.

**c. Role kosong karena tidak termasuk dalam ID token**

Login `mahasiswa1` berhasil, tetapi `"roles": []`, sehingga `/viewer` ditolak dengan 403.

**Diagnosis dan solusi:**

Fungsi `callback` di `app.py` membaca role dari `token["userinfo"]`, yaitu claim hasil validasi ID token. Secara bawaan, mapper realm roles di Keycloak hanya memasukkan `realm_access.roles` ke access token, bukan ke ID token. Solusinya, ditambahkan *protocol mapper* `oidc-usermodel-realm-role-mapper` pada client `flask-app` dengan `id.token.claim` bernilai true. Karena import realm memakai strategi `IGNORE_EXISTING`, perubahan JSON tidak berlaku untuk realm yang sudah ada, sehingga volume database dihapus dan realm diimpor ulang. Setelah itu, role `viewer` dan `admin` terbaca dengan benar. Peristiwa ini juga menunjukkan bahwa kegagalan membaca role menghasilkan penolakan (*default deny*), bukan akses yang terbuka.

**d. Negative test tanpa PKCE menghasilkan 302, bukan 400**

Skrip `negative-tests.sh` mencatat FAIL karena permintaan tanpa PKCE menghasilkan HTTP 302.

**Diagnosis dan solusi:**

Header `Location` menunjukkan Keycloak mengalihkan ke redirect URI yang sah dengan `error=invalid_request` dan `Missing parameter: code_challenge_method`, tanpa authorization code. Perilaku ini sesuai standar OAuth: jika redirect URI valid, error dikembalikan ke client melalui redirect, sedangkan halaman error 400 hanya ditampilkan bila redirect URI tidak valid, seperti pada uji `attacker.invalid`. Dengan demikian kontrol PKCE tetap berfungsi, dan yang tidak sesuai adalah ekspektasi status HTTP pada skrip uji. Untuk pengujian berikutnya, skrip sebaiknya memeriksa parameter `error=invalid_request` pada header `Location`, bukan hanya kode status.

### 5.3 Analisis Risiko Keamanan & Operasional (Threat Modeling)

**a. Mode Development dan Transport Tanpa TLS:**

Keycloak dijalankan dengan `start-dev` dan HTTP, cookie sesi Flask memakai `Secure=False`, dan bootstrap admin `kcadmin` dibuat sebagai akun sementara. Konfigurasi ini hanya aman karena seluruh port terikat ke `127.0.0.1`. Jika dipindahkan langsung ke jaringan lain, password dan token dapat disadap.

**b. Risiko Secret dan Credential:**

Seluruh secret disimpan sebagai teks biasa di `.env` (mode 600) dan dipasang sebagai environment variable container, sehingga dapat terlihat melalui `docker inspect`. Skrip negative test juga memakai `curl --user` yang dapat memperlihatkan client secret sesaat pada daftar proses.

**c. Risiko Konsentrasi Identitas pada SSO:**

Pengujian logout membuktikan bahwa selama sesi SSO aktif, pengguna dapat masuk ulang tanpa password. Jika sesi atau akun di Keycloak disusupi, seluruh aplikasi yang mempercayai realm tersebut ikut terdampak. Keycloak juga menjadi *single point of failure* karena hanya berjalan satu instance.

**d. Risiko Otorisasi yang Kedaluwarsa:**

Aplikasi menyimpan role di cookie sesi Flask selama maksimal 900 detik. Jika role pengguna dicabut di Keycloak, perubahan tersebut baru berlaku setelah pengguna login ulang. Access token yang sudah terbit juga tetap valid sampai kedaluwarsa (300 detik) karena tidak ada introspection atau revocation.

**e. Risiko Akses Jaringan Keluar:**

Penambahan network `edge` membuat Keycloak dan aplikasi memiliki akses jaringan keluar. Jika salah satunya disusupi, penyerang dapat membuka koneksi ke luar. Database tetap terisolasi di network internal.

**Rekomendasi:**

Jika lab ini dibawa ke lingkungan production-like, sangat direkomendasikan untuk menjalankan Keycloak dengan mode `start` di belakang reverse proxy TLS dengan hostname publik yang tervalidasi, mengaktifkan `SESSION_COOKIE_SECURE=True`, serta menghapus bootstrap admin setelah administrator permanen dengan MFA dibuat. Secret sebaiknya dikelola melalui secret manager dengan rotasi berkala, Keycloak dijalankan minimal dua instance dengan backup database terenkripsi dan uji restore, serta egress container dibatasi melalui kontrol host atau firewall. Selain itu, aplikasi perlu mendukung *back-channel logout* atau introspection agar pencabutan akses berlaku lebih cepat, dan skrip negative test perlu diperbarui agar memeriksa parameter error OAuth, bukan hanya kode status HTTP.

## 6. Evaluasi dan Latihan Mandiri

**1.) Apa perbedaan autentikasi dan otorisasi?**

Autentikasi membuktikan identitas pengguna, sedangkan otorisasi menentukan tindakan yang boleh dilakukan identitas tersebut. Pada praktikum ini, `mahasiswa1` berhasil diautentikasi oleh Keycloak dan dikenali aplikasi, tetapi tetap ditolak dengan 403 saat mengakses `/admin` karena tidak memiliki role `admin`. Autentikasi yang berhasil tidak sama dengan otorisasi yang berhasil.

**2.) Mengapa Authorization Code Flow lebih aman daripada meminta password langsung ke aplikasi?**

Pada Authorization Code Flow, password hanya dimasukkan ke halaman login Keycloak, sehingga aplikasi tidak pernah menerima maupun menyimpan password pengguna. Aplikasi hanya menerima authorization code yang berumur pendek, sekali pakai, terikat pada PKCE, dan hanya dapat ditukar menggunakan client secret. Kebijakan seperti brute force protection dan MFA juga cukup diterapkan di satu tempat. Pada praktikum ini, Direct Access Grant (password grant) dimatikan dan terbukti ditolak.

**3.) Apa yang harus dicek ketika memvalidasi JWT?**

Aplikasi harus mengambil kunci publik dari endpoint JWKS sesuai `kid`, membatasi algoritma yang diterima (misalnya RS256) dan menolak `alg: none`, memverifikasi signature, lalu memeriksa `iss` sesuai issuer yang dikonfigurasi, `aud` memuat client ID aplikasi, serta `exp` dan `nbf` dengan toleransi clock skew kecil. Untuk ID token, `nonce` juga harus cocok dengan permintaan login. Role baru boleh dibaca setelah seluruh pemeriksaan lolos. Pada praktikum ini, pemeriksaan tersebut dilakukan oleh Authlib menggunakan metadata discovery, dengan issuer `http://keycloak.localhost:8080/realms/devsecops-lab`.

**4.) Bagaimana SSO mengurangi beban user tetapi juga menambah risiko konsentrasi identitas?**

SSO membuat pengguna cukup login sekali untuk beberapa aplikasi, sehingga jumlah password yang harus diingat berkurang, dan kebijakan seperti MFA serta pencabutan akses dapat dikelola terpusat. Namun, identity provider menjadi titik konsentrasi: jika akun atau sesi SSO disusupi, semua aplikasi yang terhubung ikut terbuka, dan jika Keycloak mati, seluruh login gagal. Pada praktikum ini terlihat bahwa setelah Logout lokal, pengguna dapat masuk kembali tanpa password selama sesi SSO masih aktif. Risiko ini dimitigasi dengan MFA, masa sesi yang pendek, monitoring login, dan high availability.

**5.) Apa strategi logout yang benar pada aplikasi berbasis token?**

Logout yang benar perlu mencakup beberapa lapisan: menghapus sesi lokal aplikasi, mengakhiri sesi SSO di identity provider melalui RP-Initiated Logout (`end_session_endpoint`), mencabut refresh token, dan menjaga masa berlaku access token tetap pendek karena token yang sudah terbit tetap valid sampai kedaluwarsa. Untuk beberapa aplikasi, back-channel logout membantu agar seluruh client ikut keluar. Pada praktikum ini, Logout lokal hanya menghapus cookie Flask, sedangkan Logout SSO meminta konfirmasi Keycloak dan memaksa pengguna memasukkan password lagi pada login berikutnya.

## 7. Kesimpulan

Praktikum Bab 9 ini berhasil membangun layanan IAM menggunakan Keycloak dan PostgreSQL, lalu menghubungkannya dengan aplikasi Flask melalui OpenID Connect Authorization Code Flow dengan PKCE S256. Keempat belas kontrol pada Tabel Verifikasi terpenuhi: pengguna dengan role yang sesuai mendapat akses, sedangkan redirect URI penyerang, permintaan tanpa PKCE, password grant, callback dengan state acak, dan pengguna tanpa role admin ditolak secara konsisten. Aplikasi berjalan non-root dengan filesystem read-only, realm tersimpan persisten, dan evidence terbukti bebas dari password, secret, maupun token.

Praktikum ini juga menunjukkan bahwa konfigurasi dari cheatsheet tetap perlu diuji, karena ditemukan empat masalah: port tidak terpasang akibat network internal, dependensi `requests` yang hilang, role yang tidak masuk ke ID token, serta ekspektasi status HTTP yang tidak sesuai pada uji PKCE. Dari aspek DevSecOps, hasil ini menegaskan bahwa keberhasilan IAM tidak dibuktikan dengan tampilnya halaman login, tetapi dengan penolakan yang konsisten terhadap identitas, alur, dan role yang tidak memenuhi kebijakan.

## AI Usage Statement

Dalam penyusunan laporan ini, AI digunakan sebagai asisten diskusi untuk membantu memahami konsep, serta membantu memperbaiki tata bahasa laporan. Adapun keseluruhan eksekusi teknis, mulai dari penyusunan berkas konfigurasi, eksekusi perintah Docker, perbaikan konfigurasi, pengujian login di browser, hingga pengambilan screenshot, sepenuhnya dilakukan secara mandiri di dalam environment WSL lokal, dan seluruh angka dalam laporan berasal dari output tersebut.
