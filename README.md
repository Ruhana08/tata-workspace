# Collaborative Data Workspace — Full-Stack Web App

Aplikasi web kolaboratif untuk reseller dan tim mengelola Open PO dengan hierarki penuh:

**`Project → Subproject → Produk/Varian/Bundle → Custom Table → Data Pesanan`**

## Teknologi
- **Next.js 15 (App Router) + React 19 + TypeScript**
- **Tailwind CSS v4** — Identitas visual **60-30-10** (Mint `#E8F8EE` / Purple `#4C2A89` / Mango `#FFA62B`) & Tipografi **Inter**
- **SQLite persisten (`node:sqlite` bawaan Node.js 24)** — dilengkapi `PRAGMA foreign_keys = ON`, WAL mode, **migrasi bernomor (`schema_migrations`)**, dan transaksi (`BEGIN IMMEDIATE / COMMIT / ROLLBACK`)
- **SheetJS (`xlsx`)** — Import & Export `.xlsx` / `.csv` nyata (formula spreadsheet dinonaktifkan demi keamanan)
- **Zod** — Validasi input backend & frontend

> **Catatan Arsitektur:** Stack Next.js yang sudah ada di repository ini dipertahankan (tidak membuat project terpisah / mengganti framework secara sepihak). File database lokal disimpan di `./data/cdw.sqlite` (bukan `localStorage`), dan file `.env.example` menyediakan variabel referensi apabila suatu saat bermigrasi ke MySQL/XAMPP (`php 8.2`, `composer`, `pdo_mysql` sudah terdeteksi di mesin lokal).

## Cara Menjalankan Secara Lokal

```bash
cd C:\Users\user\.gemini\antigravity\scratch\cdw-web
npm install
npm run dev
```

Buka `http://localhost:3000`. Database SQLite (`data/cdw.sqlite`) otomatis dibuat, dimigrasi, dan diisi seed data pada request pertama.

### Akun Uji Lokal (Seed Database — password di-hash `scrypt`)
| Peran | Email | Kata Sandi | Keterangan |
| :--- | :--- | :--- | :--- |
| **Owner** | `rina.po@gmail.com` | `Rina1234!` | Pemilik `Fundraising ROTG Donuts` (2 subproject) |
| **Editor** | `sari.tim@gmail.com` | `Sari1234!` | Editor di `Fundraising ROTG Donuts`, Owner di `Inventaris Komunitas 2026` |
| **Viewer** | `dimas.bendahara@gmail.com` | `Dimas1234!` | Viewer di `Fundraising ROTG Donuts`, Owner di `Donasi Pentas Seni 2026` |
| **Platform Owner** | `owner@cdw.local` | `Admin1234!` | Tab login terpisah — **tidak** dapat membaca isi project Private pengguna |

*(Akun pengguna biasa juga dapat masuk dengan email baru untuk otomatis membuat akun pada login pertama tanpa formulir pendaftaran terpisah.)*

## Environment Variables (`.env.local`)
Salin `.env.example` ke `.env.local`:
- `DATABASE_PATH` — Lokasi file database SQLite (default: `./data/cdw.sqlite`).
- `SESSION_SECRET` — Secret untuk HMAC hashing token sesi (wajib diganti string acak panjang di produksi).
- `FORCE_SECURE_COOKIES` — Set `true` saat deploy di HTTPS produksi.
- `GOOGLE_SHEETS_API_KEY` — *(Opsional)* API Key Google Sheets v4 dari Google Cloud Console untuk membaca Google Sheets privat. Tanpa key ini, spreadsheet yang disetel *Anyone with the link can view* tetap dapat dibaca melalui endpoint ekspor CSV resmi Google.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` — *(Opsional)* Kredensial OAuth jika ingin menambah login/akses Google Sheets milik masing-masing pengguna.

## Perintah Pengujian & Build
```bash
npm run typecheck
npm run build
npm run start
```
