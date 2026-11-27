# SIPD Penganggaran Extension

Chrome Extension (Manifest V3) untuk mengoptimalkan penggunaan aplikasi **SIPD Kemendagri** (`https://sipd.kemendagri.go.id`) serta sinkronisasi dan ekspor data penganggaran ke server lokal (WP-SIPD).

## Fitur Utama

- **Autentikasi & Session**
  - Opsi tampilkan password pada halaman login
  - Keep-alive session otomatis agar sesi login tidak mudah terputus
- **Data Master**
  - Sinkronisasi & ekspor data SKPD, User (SKPD, Kelurahan/Desa, Anggota Dewan, Mitra/Penyelia), Akun Belanja, Sub Kegiatan, Sumber Dana, Label Prioritas, dan SPM
- **Perencanaan (RPJPD, RPJMD, RPD, Renstra)**
  - Dukungan pengelolaan dan sinkronisasi dokumen perencanaan daerah
- **Usulan & Standar Harga**
  - Ekspor data Standar Harga (SSH), Kamus Usulan, serta data usulan ASMAS dan POKIR
- **Penganggaran (Renja & APBD)**
  - Ekspor RKA per perangkat daerah maupun seluruh perangkat daerah
  - Dukungan data Pendapatan, Pembiayaan, dan Monev Sumber Dana

## Instalasi

1. **Clone repository**
   ```bash
   git clone https://github.com/sakaadinugraha-eng/SIPD-Penganggaran-extension.git
   cd SIPD-Penganggaran-extension
   ```

2. **Buat file konfigurasi**
   Salin `config.js.example` menjadi `config.js`, lalu sesuaikan nilainya:
   ```js
   const config = {
     sipd_url: "https://sipd.kemendagri.go.id/penganggaran/",
     url_server_lokal: "https://domain-anda.com/wp-admin/admin-ajax.php",
     api_key: "API_KEY_ANDA",
     id_daerah: 0,
     no_detail_rincian: false
   };
   ```

3. **Muat Extension di Google Chrome**
   - Buka `chrome://extensions/`
   - Aktifkan **Developer mode** (pojok kanan atas)
   - Klik **Load unpacked** dan pilih folder repository ini

## Struktur Konfigurasi (`config.js`)

| Parameter | Keterangan |
| :--- | :--- |
| `sipd_url` | URL dasar aplikasi penganggaran SIPD Kemendagri |
| `url_server_lokal` | Endpoint `admin-ajax.php` pada server lokal WP-SIPD |
| `api_key` | Kunci API / lisensi untuk autentikasi ke server lokal |
| `id_daerah` | ID daerah pada sistem |
| `no_detail_rincian` | Opsi untuk melewati detail rincian saat sinkronisasi (`true` / `false`) |

> **Catatan:** File `config.js` diabaikan oleh Git (`.gitignore`) agar kredensial dan API key Anda tidak ikut terunggah ke repository.
