# Rencana Remake SheetVision — Living Document

> **Status:** Discovery **lengkap** → siap spesifikasi teknis & implementasi Fase 0  
> **Terakhir diperbarui:** 9 Juli 2026  
> **Pendekatan:** Remake bertahap — **konsep dasar dulu**, Master Data sebagai fondasi, general-purpose (semua use case)

---

## Ringkasan Visi Baru

| Aspek | Saat Ini | Target Remake |
|-------|----------|---------------|
| Alur kerja | Project → langsung ke Overview (1 dashboard) | Project → **Master Data** (1 tabel, editable) → **Dashboard** (banyak overview) |
| Master data | Terbatas (derived fields, join via settings) | **1 tabel master** per project; join >1 sheet; edit; combine (append row); re-sync |
| Overview | 1 `layoutJson` per project | **Banyak overview** per project, nama custom, filter sendiri, **kosong saat baru** |
| Navigasi | Analyze + Settings | **Dashboard \| Master Data \| Example Chart \| Settings** |
| Sidebar | Selalu terlihat | Hide/show + auto full view di Dashboard + preferensi user |
| Widget | Chart, stat, table | + **Gauge** (banyak mode), **Threshold** (powerful), **Chart komparasi** (sangat dinamis) |
| RBAC | Role global viewer/analyst/admin | Per-project: **Owner** (+ co-owner), view/edit; viewer boleh lihat master data read-only |
| Join | Ada di kode, UX terbatas | Sheet↔Sheet MVP; semua tipe join; pilih kolom eksplisit |

---

## Model Konsep Data

```mermaid
flowchart TB
  subgraph sources [Sumber Read-only]
    S1[Google Sheet 1]
    S2[Google Sheet 2]
    SN[Sheet N...]
  end

  subgraph project [Project]
    MT[(Master Table\n1 tabel di App DB)]
    DF[Derived / Formula columns]
    OV1[Overview A - kosong awal]
    OV2[Overview B - custom name]
  end

  S1 & S2 & SN -->|import / join / combine| MT
  MT --> DF
  DF --> MT
  MT -->|re-sync adaptif| MT
  MT --> OV1 & OV2
  OV1 --> F1[Filter dari kolom master]
  OV2 --> F2[Filter dari kolom master]
```

### Master Data — aturan inti

| Aturan | Detail |
|--------|--------|
| **Satu tabel** | Per project hanya **1 master table**; bisa dibentuk dari join >1 sheet |
| **Editable** | Edit sel, tambah/hapus baris & kolom, derived/formula |
| **Combine** | **Append baris** saja (stack vertikal, kolom selaras) |
| **Join** | Sheet↔Sheet MVP; inner / left / right / full outer; pilih kolom kunci |
| **Penyimpanan** | Snapshot di **DB aplikasi**; sumber asli **read-only** |
| **Re-sync** | Wajib ada; kolom baru dari sumber **otomatis menyesuaikan**; kolom rumus/formula **otomatis recalculate** |
| **Konflik re-sync** | Sel yang bentrok **ditandai**; user **segera perbaiki** via UI resolusi konflik |

### Re-sync — perilaku target

| Skenario | Perilaku |
|----------|----------|
| Sheet sumber di-update (nilai berubah) | Re-sync memperbarui baris dari sumber; formula derived ikut hitung ulang |
| Sheet sumber tambah kolom baru | Kolom baru muncul di master table |
| User edit manual sel + sumber berubah | **Tandai konflik** — tidak auto-timpa; user pilih nilai (sumber / manual / custom) via **fitur perbaikan konflik** |
| User tambah kolom manual / formula | Kolom tetap ada setelah re-sync kecuali bentrok dengan rename sumber |

### Resolusi konflik (fitur T1)

| Fitur | Detail |
|-------|--------|
| **Deteksi** | Setelah re-sync, sel/baris dengan nilai manual ≠ nilai sumber ditandai visual (badge/warna) |
| **Daftar konflik** | Panel/sidebar: semua konflik terkumpul, bisa filter & sort |
| **Aksi per konflik** | Pilih: pakai nilai **sumber**, pertahankan **manual**, atau **edit custom** |
| **Aksi bulk** | "Pakai semua dari sumber" / "Pertahankan semua manual" untuk konflik terpilih |
| **Setelah perbaikan** | Tandai konflik selesai; derived columns recalculate |

---

## Navigasi & Menu

| Menu | Fungsi |
|------|--------|
| **Dashboard** | Multi-overview, widget, filter per overview, sidebar hide |
| **Master Data** | Editor tabel master (spreadsheet-like), join, combine, re-sync |
| **Example Chart** | Galeri **sebanyak mungkin** preset/referensi chart (bar, line, gauge, komparasi, dll.) |
| **Settings** | Sumber data, koneksi, sharing, audit |

Tab Analyze lama (Charts, Data, Explore terpisah) **dihapus** — kapabilitasnya masuk Dashboard, Master Data, atau Example Chart.

---

## Dashboard & Overview

| Keputusan | Detail |
|-----------|--------|
| Overview baru | **Kosong** — tidak auto-generate widget |
| Banyak overview | Ya, nama **custom** per overview |
| Filter | Hanya dari **kolom master data**; scope **per overview** |
| Layout grid | Ukuran **cell** bisa diperbesar/diperkecil (rapat ↔ longgar) |

---

## Widget

| Widget | Spesifikasi |
|--------|-------------|
| **Gauge** | Konsep gauge; **banyak pilihan mode** (min/max, target %, range, dll.) |
| **Chart komparasi** | **Sangat dinamis** — user pilih kolom; dukung bar side-by-side, multi-series line, tabel perbandingan, dll. |
| **Threshold** | **Semua operator** (`>`, `<`, `>=`, `<=`, `=`, `!=`, `between`, % perubahan, dll.); konfigurasi saat buat widget; opsional on/off per widget |
| **Notifikasi** | WhatsApp via Simple WhatsApp API; nomor per widget threshold |


---

## RBAC per Project

| Aspek | Keputusan |
|-------|-----------|
| **Invite** | By **username** — user harus sudah terdaftar |
| **Owner** | **Satu owner utama** per project; **tidak bisa transfer** ownership |
| **Co-owner** | Owner bisa **menambah co-owner**; hak **sama dengan owner** kecuali **tidak bisa hapus owner lain** |
| **View-only** | Boleh **lihat Master Data** (read-only) + Dashboard (view) |
| **Edit** | Permission edit per area: **Dashboard** (widget/layout); Master Data edit untuk role yang berwenang |
| **Sharing UI** | Mirip Google Docs — checklist view / edit per user |

---

## Fase Implementasi (Diurutkan: Konsep Dasar Dulu)

> Prioritas E.13: **perubahan konsep paling dasar** terlebih dahulu, baru fitur advanced.

### Fase 0 — Fondasi & Konsep Dasar
- [ ] Schema DB baru: `MasterTable`, `Overview`, `ProjectMember`, dll.
- [ ] Navigasi baru: Dashboard \| Master Data \| Example Chart \| Settings
- [ ] Alur project: buka project → Master Data / Dashboard (bukan langsung overview lama)
- [ ] Migrasi otomatis: project lama → 1 overview default + master data dari sumber

### Fase 1 — Master Data Core
- [ ] 1 master table per project (import dari sheet)
- [ ] Editor spreadsheet: edit sel, add/del row & col
- [ ] **Combine** (append baris)
- [ ] **Join** sheet↔sheet — pilih kolom, semua tipe join
- [ ] Derived / formula columns
- [ ] Filter & sort di master data

### Fase 1b — Re-sync Engine & Conflict Resolution
- [ ] Tombol re-sync dari sumber sheet
- [ ] Kolom baru dari sumber → otomatis di master
- [ ] Formula derived → recalculate otomatis setelah re-sync
- [ ] **Deteksi & tandai konflik** (manual vs sumber)
- [ ] **UI perbaikan konflik**: daftar konflik, aksi per sel & bulk, selesaikan → recalculate

### Fase 2 — Dashboard & Multi-Overview
- [ ] CRUD overview (nama custom, kosong saat baru)
- [ ] Filter per overview (kolom master data)
- [ ] Sidebar hide: toggle + auto full view + preferensi user
- [ ] Grid cell sizing

### Fase 3 — Widget Lanjutan
- [ ] Gauge (multi-mode)
- [ ] Chart komparasi dinamis
- [ ] Threshold widget (semua operator, opsional per widget)

### Fase 4 — Example Chart Gallery
- [ ] Galeri preset chart selengkap mungkin
- [ ] **Copy konfigurasi** ke clipboard / draft widget (bukan auto-buat widget)

### Fase 5 — RBAC
- [ ] Owner + co-owner + invite by username
- [ ] View / edit per user; viewer read-only master data

### Fase 6 — Notifikasi
- [x] Integrasi API WhatsApp (gateway `WHATSAPP_API_BASE_URL` → `POST /whatsapp/send-message`)
- [x] Toggle + nomor di widget Threshold
- [x] Worker interval server-side (default 5 menit via `instrumentation.ts` + `POST /api/cron/threshold-alerts`)
- [x] Dedupe rising-edge (`alert_fingerprints`, default 24 jam)

---

## Keputusan Lengkap (Semua Sesi)

| # | Topik | Keputusan |
|---|-------|-----------|
| 1 | Master data storage | Snapshot di app DB; sumber read-only |
| 2 | Struktur master | **1 tabel** per project; join >1 sheet; editable |
| 3 | Re-sync | Wajib; formula & kolom baru **otomatis menyesuaikan** |
| 4 | Combine | **Append baris** saja |
| 5 | Menu | Dashboard \| Master Data \| Example Chart \| Settings |
| 6 | Filter overview | Per overview; kolom dari **master data** |
| 7 | Overview baru | **Kosong** |
| 8 | Join MVP | Sheet↔Sheet; semua tipe join |
| 9 | Master data ops Fase 1 | Semua operasi (edit, row/col, combine, join, derived, filter/sort) |
| 10 | Example Chart | Galeri **sebanyak mungkin** |
| 11 | Gauge | Banyak pilihan mode; konsep gauge |
| 12 | Chart komparasi | Sedinamis mungkin; semua tipe visual |
| 13 | Threshold | Semua operator; sangat powerful |
| 14 | RBAC view-only | Boleh lihat master data read-only |
| 15 | Ownership | 1 owner utama; no transfer; bisa tambah co-owner |
| 16 | Invite | Username terdaftar |
| 17 | Sidebar hide | Toggle + auto full view + preferensi user |
| 18 | Migrasi | Otomatis |
| 19 | Prioritas | **Konsep dasar dulu**, general-purpose semua use case |
| 20 | WhatsApp | Gateway Simple WhatsApp API (`WHATSAPP_API_BASE_URL`, default `http://103.127.96.127:3001`) — `POST /whatsapp/send-message` |
| 21 | Re-sync konflik (T1) | **Tandai konflik** + **fitur perbaikan** (sumber / manual / custom; bulk actions) |
| 22 | Co-owner (T2) | Hak **sama owner**, kecuali **tidak bisa hapus owner lain** |
| 23 | Example Chart apply (T3) | **Copy konfigurasi** saja — user yang paste/buat widget sendiri |

---

## Implikasi Schema DB (Draft)

```
Project
  ├── masterTable: MasterTable (1:1)
  │     ├── columns: ColumnDef[]
  │     ├── rows: RowData (JSONB atau tabel terpisah)
  │     ├── sourceBindings: SheetSourceRef[]  // untuk re-sync
  │     └── joinRecipe / combineRecipe
  ├── overviews: Overview[] (1:N)
  │     ├── name, layoutJson, filters
  │     └── widgets[]
  └── members: ProjectMember[] (1:N)
        ├── userId, role: owner | co_owner | editor | viewer
        └── permissions flags
```

---

## Log Perubahan Rencana

| Tanggal | Perubahan |
|---------|-----------|
| 2026-07-09 | Dokumen awal + Batch 1–4 discovery |
| 2026-07-09 | Sesi 2: jawaban A–E; 1 master table; re-sync adaptif; RBAC co-owner; fase diurutkan konsep dasar dulu |
| 2026-07-09 | Sesi 3: T1 konflik+perbaikan; T2 co-owner=sama owner kecuali hapus owner; T3 Example Chart=copy config |
| 2026-07-09 | **Fase 0 selesai** — schema, migrasi, nav baru, placeholder UI (lihat `docs/PHASE_0_SPEC.md`) |
| 2026-07-09 | **Fase 1.1** — import sheet→master table, editor dasar (edit sel, add/del row & kolom manual), API `/master-table` |
| 2026-07-09 | **Fase 1.2** — Join (inner/left/right/full) + Combine UI & API `/master-table/compose` |
| 2026-07-09 | **Fase 1b** — Re-sync, deteksi konflik, UI perbaikan (sumber/manual/custom/bulk) |
