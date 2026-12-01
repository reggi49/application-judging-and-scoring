-- CreateTable
CREATE TABLE IF NOT EXISTS "events" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "nama" TEXT NOT NULL,
    "tanggal" TEXT,
    "lokasi" TEXT,
    "is_selesai" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "event_juri" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "event_id" INTEGER NOT NULL,
    "juri_id" INTEGER NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "event_juri_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "event_juri_juri_id_fkey" FOREIGN KEY ("juri_id") REFERENCES "juri" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Preserve existing Event #1 if event_setting or existing records exist
INSERT INTO "events" ("id", "nama", "tanggal", "lokasi", "is_selesai", "created_at", "updated_at")
SELECT
    1,
    COALESCE((SELECT "nama" FROM "event_setting" WHERE "id" = 1), 'MBtech Riding With Style Awards 2026'),
    NULL,
    NULL,
    CASE WHEN (SELECT "fase" FROM "event_setting" WHERE "id" = 1) = 'SELESAI' THEN 1 ELSE 0 END,
    CURRENT_TIMESTAMP,
    COALESCE((SELECT "updated_at" FROM "event_setting" WHERE "id" = 1), CURRENT_TIMESTAMP)
WHERE (
    EXISTS (SELECT 1 FROM "event_setting")
    OR EXISTS (SELECT 1 FROM "peserta")
    OR EXISTS (SELECT 1 FROM "karya")
    OR EXISTS (SELECT 1 FROM "kriteria")
) AND NOT EXISTS (SELECT 1 FROM "events" WHERE "id" = 1);

-- Populate event_juri for Event #1 from existing non-deleted judges & any judge with existing scores
INSERT OR IGNORE INTO "event_juri" ("event_id", "juri_id")
SELECT 1, "id" FROM "juri" WHERE EXISTS (SELECT 1 FROM "events" WHERE "id" = 1) AND ("deleted_at" IS NULL OR "id" IN (SELECT DISTINCT "juri_id" FROM "penilaian"));

-- RedefineTables: attach event_id = 1 to existing peserta, karya, kriteria and switch unique constraints to per-event
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

CREATE TABLE "new_peserta" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "event_id" INTEGER NOT NULL DEFAULT 1,
    "kode_peserta" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "deskripsi" TEXT,
    "karya_counter" INTEGER NOT NULL DEFAULT 0,
    "deleted_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "peserta_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_peserta" ("id", "event_id", "kode_peserta", "nama", "deskripsi", "karya_counter", "deleted_at", "created_at", "updated_at")
SELECT "id", 1, "kode_peserta", "nama", "deskripsi", "karya_counter", "deleted_at", "created_at", "updated_at" FROM "peserta";
DROP TABLE "peserta";
ALTER TABLE "new_peserta" RENAME TO "peserta";
CREATE INDEX "peserta_event_id_idx" ON "peserta"("event_id");
CREATE UNIQUE INDEX "peserta_event_id_kode_peserta_key" ON "peserta"("event_id", "kode_peserta");

CREATE TABLE "new_karya" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "event_id" INTEGER NOT NULL DEFAULT 1,
    "peserta_id" INTEGER NOT NULL,
    "akronim_karya" TEXT NOT NULL,
    "no_urut" INTEGER NOT NULL,
    "kode_karya" TEXT NOT NULL,
    "nama_karya" TEXT NOT NULL,
    "whatsapp" TEXT,
    "deskripsi" TEXT,
    "deleted_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "karya_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "karya_peserta_id_fkey" FOREIGN KEY ("peserta_id") REFERENCES "peserta" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_karya" ("id", "event_id", "peserta_id", "akronim_karya", "no_urut", "kode_karya", "nama_karya", "whatsapp", "deskripsi", "deleted_at", "created_at", "updated_at")
SELECT "id", 1, "peserta_id", "akronim_karya", "no_urut", "kode_karya", "nama_karya", "whatsapp", "deskripsi", "deleted_at", "created_at", "updated_at" FROM "karya";
DROP TABLE "karya";
ALTER TABLE "new_karya" RENAME TO "karya";
CREATE INDEX "karya_event_id_idx" ON "karya"("event_id");
CREATE UNIQUE INDEX "karya_event_id_kode_karya_key" ON "karya"("event_id", "kode_karya");
CREATE UNIQUE INDEX "karya_peserta_id_no_urut_key" ON "karya"("peserta_id", "no_urut");

CREATE TABLE "new_kriteria" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "event_id" INTEGER NOT NULL DEFAULT 1,
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "deskripsi" TEXT,
    "bobot" DECIMAL NOT NULL,
    "urutan" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "kriteria_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_kriteria" ("id", "event_id", "kode", "nama", "deskripsi", "bobot", "urutan")
SELECT "id", 1, "kode", "nama", "deskripsi", "bobot", "urutan" FROM "kriteria";
DROP TABLE "kriteria";
ALTER TABLE "new_kriteria" RENAME TO "kriteria";
CREATE INDEX "kriteria_event_id_idx" ON "kriteria"("event_id");
CREATE UNIQUE INDEX "kriteria_event_id_kode_key" ON "kriteria"("event_id", "kode");

DROP TABLE IF EXISTS "event_setting";

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "event_juri_juri_id_idx" ON "event_juri"("juri_id");
CREATE UNIQUE INDEX IF NOT EXISTS "event_juri_event_id_juri_id_key" ON "event_juri"("event_id", "juri_id");
