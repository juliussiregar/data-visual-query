# Fase 0 — Spesifikasi Teknis & Evaluasi

> **Tujuan:** Fondasi remake tanpa merusak fitur lama. Setiap sub-fase punya kriteria evaluasi sebelum lanjut.

---

## Scope Fase 0

| Deliverable | Deskripsi |
|-------------|-----------|
| Schema DB | `MasterTable`, `Overview`, `ProjectMember`, `SyncConflict`, flag migrasi di `Project` |
| Migrasi otomatis | Project lama → 1 overview + master table kosong + owner member |
| Navigasi baru | Dashboard \| Master Data \| Example Chart \| Settings |
| Placeholder UI | Panel kosong dengan status migrasi & link ke fitur lama sementara |
| API fondasi | GET/PATCH master table, CRUD overview, ensure migrate |
| Evaluasi | Script `verify:remake-phase0` + checklist manual |

**Di luar scope Fase 0:** editor master data, join UI, re-sync, RBAC invite, widget baru.

---

## Schema DB

### `Project` (kolom baru)
- `remakeMigratedAt DateTime?` — null = belum dimigrasi

### `MasterTable` (1:1 dengan Project)
- `columnsJson` — definisi kolom
- `rowsJson` — data baris (JSONB, Fase 1 isi dari sheet)
- `sourceBindingsJson` — referensi sheet untuk re-sync
- `recipeJson` — join/combine recipe (nullable)

### `Overview` (1:N dengan Project)
- `name`, `sortOrder`, `layoutJson`, `filtersJson`

### `ProjectMember` (1:N)
- `role`: owner | co_owner | editor | viewer
- Unique `(projectId, userId)`

### `SyncConflict` (1:N dengan MasterTable)
- Struktur untuk Fase 1b; tabel dibuat sekarang agar tidak migrasi ulang

---

## Alur Migrasi Project Lama

```
Buka project
  → ensureProjectRemake(userId, projectId)
      → jika remakeMigratedAt null:
          1. Buat ProjectMember (owner = project.userId)
          2. Buat Overview default (nama project / "Overview Utama")
             - layoutJson ← project.layoutJson (jika ada)
             - filtersJson ← {}
          3. Buat MasterTable kosong
             - sourceBindingsJson ← sheetUrls dari project
          4. Set remakeMigratedAt = now()
```

---

## Navigasi & Kompatibilitas

| View baru | View lama (redirect) |
|-----------|----------------------|
| `dashboard` | `overview` |
| `master_data` | — |
| `example_charts` | `charts` (opsional) |
| `sources`, `audit` | sama |

URL `?view=overview` tetap berfungsi → diarahkan ke `dashboard`.

---

## Checklist Evaluasi Fase 0

### Otomatis (`npm run verify:remake-eval`)
- [x] Prisma client generate tanpa error
- [x] Migrasi SQL apply tanpa error (9 migration)
- [x] `ensureProjectRemake` idempotent (panggil 2x = 1 hasil)
- [x] Project tanpa migrasi → setelah ensure: punya 1 overview, 1 master table, 1 owner
- [x] Layout lama tersalin ke overview default
- [x] TypeScript compile (`tsc --noEmit`)
- [x] API: login, projects CRUD, `/remake`, `/overviews`, db-connections
- [x] Navigasi: dashboard, master_data, example_charts; legacy overview→dashboard

### Manual (uji di browser sebelum Fase 1)
- [ ] Login `admin` / `admin123` di http://localhost:3000
- [ ] Sidebar menampilkan: Dashboard, Master Data, Example Chart, Settings
- [ ] Buat project baru → buka → migrasi otomatis (Master Data: "Sudah dimigrasi")
- [ ] Tab Dashboard — kosong / bisa tambah widget setelah load sheet
- [ ] Tab Master Data — placeholder status migrasi
- [ ] Tab Example Chart — salin konfigurasi ke clipboard
- [ ] Settings → Sources masih terbuka
- [ ] Load Google Sheet → widget dashboard masih berfungsi

### Regresi
- [ ] Load data sheet/DB masih berfungsi
- [ ] Widget overview lama masih tampil setelah migrasi
- [ ] Tidak ada error di console saat navigasi antar tab

### Catatan evaluasi 9 Jul 2026
- DB lokal: PostgreSQL Homebrew `localhost:5432` (bukan Docker)
- **Penting:** restart `npm run dev` setelah ubah `DB_PORT` di `.env` (Prisma client di-cache)
- Script: `npm run verify:remake-eval` → **23/23 lulus**

---

## Log Implementasi

| Sub-fase | Status | Catatan evaluasi |
|----------|--------|------------------|
| 0.1 Spec | ✅ | Dokumen ini |
| 0.2 Schema | ✅ | Migration `20250709120000_remake_phase0_foundation` applied |
| 0.3 DB layer | ✅ | `project-remake.ts` + `ensureProjectRemake` |
| 0.4 API | ✅ | `/api/user/projects/[id]/remake`, `/overviews` |
| 0.5 Nav + UI | ✅ | Menu baru + placeholder Master Data & Example Chart |
| 0.6 Evaluasi | ✅ | `verify:remake-eval` 23/23 lulus (9 Jul 2026) |
