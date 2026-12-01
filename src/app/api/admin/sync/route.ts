import { timingSafeEqual } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { apiUser } from "@/lib/dal";
import { archiveUploads, dumpDatabase } from "@/lib/backup";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function hasValidSyncToken(req: Request): boolean {
  const secret = (process.env.SYNC_SECRET ?? "").trim();
  if (secret.length < 16) return false;

  const auth = req.headers.get("authorization") ?? "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;

  const provided = match[1].trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function authorizeSync(req: Request): Promise<boolean> {
  if (hasValidSyncToken(req)) return true;
  const admin = await apiUser("ADMIN");
  return Boolean(admin);
}

/**
 * Endpoint Pull/Sync satu arah (Server -> Lokal) tanpa SSH.
 * - GET /api/admin/sync            -> metadata jumlah data & waktu server
 * - GET /api/admin/sync?what=db    -> snapshot SQLite aman (`VACUUM INTO`) terkompresi `.db.gz`
 * - GET /api/admin/sync?what=uploads -> arsip folder `storage/uploads` (`.tar.gz`, atau 204 bila kosong)
 */
export async function GET(req: Request) {
  if (!(await authorizeSync(req))) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const what = (searchParams.get("what") ?? "status").toLowerCase();

  if (what === "db") {
    const tmpFile = path.join(os.tmpdir(), `rwsa-sync-${Date.now()}-${Math.random().toString(36).slice(2)}.db.gz`);
    try {
      await dumpDatabase(tmpFile);
      const buf = await readFile(tmpFile);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/gzip",
          "Content-Disposition": 'attachment; filename="judging.db.gz"',
          "Cache-Control": "no-store",
        },
      });
    } finally {
      await rm(tmpFile, { force: true }).catch(() => {});
    }
  }

  if (what === "uploads") {
    const tmpFile = path.join(os.tmpdir(), `rwsa-uploads-${Date.now()}-${Math.random().toString(36).slice(2)}.tar.gz`);
    try {
      const hasUploads = await archiveUploads(tmpFile);
      if (!hasUploads) {
        return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
      }
      const buf = await readFile(tmpFile);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/gzip",
          "Content-Disposition": 'attachment; filename="uploads.tar.gz"',
          "Cache-Control": "no-store",
        },
      });
    } finally {
      await rm(tmpFile, { force: true }).catch(() => {});
    }
  }

  if (what === "status") {
    const [events, peserta, karya, penilaian, gambar] = await Promise.all([
      db.event.count(),
      db.peserta.count({ where: { deletedAt: null } }),
      db.karya.count({ where: { deletedAt: null } }),
      db.penilaian.count(),
      db.karyaGambar.count(),
    ]);
    return NextResponse.json(
      {
        ok: true,
        serverTime: new Date().toISOString(),
        counts: { events, peserta, karya, penilaian, gambar },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json({ ok: false, error: "Parameter ?what harus status|db|uploads" }, { status: 400 });
}
