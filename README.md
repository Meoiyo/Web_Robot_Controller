<h1 align="center">
  <img src="assets/judul.png" alt="Controller Mobile Robot" width="100%">
</h1>

Web controller bergaya liquid glass untuk Mobile Robot ESP32 lewat MQTT.

**Coba langsung:** https://webrobotcontroller.vercel.app/ (bisa tanpa robot lewat mode demo)

![Preview](assets/preview.png)

## Dashboard

![Dashboard](assets/dashboard.png)

## Tema dan log

![Tema dan log](assets/fitur.png)

## Fitur

- Mode kendali D-pad, Analog, dan Balap.
- HUD landscape: PWM, arah, gigi, status koneksi, dan log terakhir.
- Tema Dark AMOLED dan Light Glass, dengan efek Soft, Liquid, atau Water drop.
- Animasi boot, suara mesin, getaran (Android), dan opsi kidal.
- Akselerasi halus, mode tenang, dan mode demo tanpa broker.

## Tentang proyek

Bahan praktikum mata kuliah Pengantar Robotika.

Halaman web statis (HTML + CSS + JS polos, **tanpa framework/build step**) untuk
mengendalikan Mobile Robot ESP32 lewat broker MQTT, lewat internet. Dipakai pada
praktikum mata kuliah Pengantar Robotika, modul *"Deploy Halaman Web Controller
ke Server & Menghubungkan MQTT Broker ke IoT Device"*.

Halaman ini **tidak menghubungi server mana pun** selain broker MQTT yang kamu
isi sendiri di form koneksi — tidak ada backend, tidak ada API key yang
di-hardcode. Library client MQTT (`mqtt.js`) dimuat langsung dari CDN
(`unpkg.com`, versi dikunci di 5.16.1) lewat tag `<script>` di `index.html`.

## Struktur file

```
Web_Robot_Controller/
├── index.html         # struktur halaman
├── style.css          # tampilan dan tema
├── assets/            # gambar untuk README
├── js/
│   └── app.js         # seluruh logika: koneksi, kendali, pengaturan, UI
└── README.md
```

Urutan tag `<script>` di `index.html` penting, jangan diubah.

## Protokol yang dipakai (harus sama persis dengan firmware ESP32)

| Hal | Nilai |
| --- | --- |
| Topic perintah | `mf/<deviceId>/cmd` |
| Topic status | `mf/<deviceId>/status` |
| Payload perintah | `{"cmd":"move","dir":"F\|B\|L\|R\|S","speed":0-255}` |
| Port broker dari browser | WebSocket + TLS, contoh `8084` |

`<deviceId>` diisi sendiri di form — harus **sama persis** dengan `DEVICE_ID`
yang diisi di firmware ESP32 (lihat `esp32-firmware/mobile_robot_controller/`).

## Langkah menjalankan praktikum (ringkasan)

Langkah detail ada di modul "Deploy Halaman Web Controller ke Server &
Menghubungkan MQTT Broker ke IoT Device" pada menu Materi Pembelajaran. Secara
ringkas:

1. **Buat akun & repository GitHub**, lalu push folder ini (`index.html`,
   `style.css`, folder `js/`) ke repository tersebut.
2. **Buat akun Vercel**, hubungkan ke repository GitHub itu lewat
   "Continue with GitHub", lalu `Add New... -> Project` dan pilih repository-nya.
   Vercel akan otomatis mendeteksi ini sebagai situs statis — tidak perlu
   pengaturan build apa pun. Klik **Deploy**.
3. **Buat akun & deployment broker di EMQX Cloud** (`cloud-intl.emqx.com`),
   catat host, lalu buat kredensial (username/password) di
   **Access Control → Authentication**.
4. Buka URL produksi Vercel kamu (`https://<nama-project>.vercel.app`), isi
   form koneksi dengan host/port/username/password dari EMQX Cloud dan Device
   ID yang sama dengan firmware, lalu klik **Hubungkan**.
5. Pastikan firmware ESP32 sudah diisi host, port TLS native (`8883`), dan
   kredensial yang **sama persis**, lalu upload dan nyalakan robotnya.
6. Tekan & tahan tombol arah di halaman web untuk menggerakkan robot.

## Menguji di komputer sendiri sebelum deploy

Tidak perlu server apa pun — cukup buka `index.html` langsung di browser
(klik dua kali, atau lewat ekstensi "Live Server" di editor). Karena broker
diakses lewat `wss://` (WebSocket + TLS) dari domain broker itu sendiri, tidak
ada masalah CORS atau mixed-content, baik dibuka dari `file://` lokal maupun
dari domain Vercel.

## Keamanan

- Kredensial broker diketik **langsung di form oleh pengguna**, tidak pernah
  ditulis di kode yang di-commit.
- Password tidak disimpan kecuali **Simpan password juga** dicentang (tersimpan
  sebagai teks biasa, hanya untuk perangkat pribadi).
- Tombol **Hapus konfigurasi** membersihkan data koneksi yang tersimpan.
- Tetap gunakan port TLS (`wss://`), bukan koneksi polos — broker MQTT cloud
  modern (termasuk EMQX Cloud) umumnya tidak mengizinkan koneksi tanpa
  enkripsi maupun tanpa kredensial.
