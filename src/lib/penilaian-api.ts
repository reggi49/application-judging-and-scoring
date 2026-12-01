import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { reopenPenilaian, savePenilaian, type SaveResult, type ReopenResult } from "./penilaian";
import { audit } from "./audit";

export const penilaianBody = z.object({
  eventId: z.coerce.number().int().positive("Event tidak valid."),
  kodeKarya: z.string().regex(/^[A-Za-z0-9_-]{1,20}$/, "Kode karya / nomor peserta tidak valid."),
  clientUuid: z.string().trim().min(1).max(64).default(() => randomUUID()),
  nilai: z.record(z.string().max(30), z.number().int().min(0).max(100).nullable()),
  catatan: z.string().max(2000).nullable().optional(),
  clientUpdatedAt: z.number().int().positive(),
  final: z.boolean(),
});

const STATUS: Record<string, number> = {
  FASE: 409,
  LOCKED: 409,
  VALIDASI: 422,
  INCOMPLETE: 422,
  BOBOT: 422,
  KARYA: 404,
  JURI: 403,
  NOT_FOUND: 404,
};

export function resultToResponse(r: SaveResult | ReopenResult) {
  if (r.ok) return NextResponse.json(r);
  return NextResponse.json(r, { status: STATUS[r.code] ?? 400 });
}

/** Proses body JSON penilaian untuk juri tertentu. juriId SELALU ditentukan server, bukan klien. */
export async function processPenilaianRequest(
  req: Request,
  ctx: { juriId: number; actorUserId: number; oleh: "JURI" | "ADMIN" },
) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, code: "VALIDASI", message: "Body bukan JSON." }, { status: 400 });
  }
  const parsed = penilaianBody.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, code: "VALIDASI", message: parsed.error.issues[0]?.message ?? "Input tidak valid." },
      { status: 422 },
    );
  }
  const b = parsed.data;
  const clientUpdatedAt = Math.min(b.clientUpdatedAt, Date.now() + 60_000);

  const result = await savePenilaian({
    eventId: b.eventId,
    juriId: ctx.juriId,
    kodeKarya: b.kodeKarya,
    clientUuid: b.clientUuid,
    nilai: b.nilai,
    catatan: b.catatan,
    clientUpdatedAt,
    final: b.final,
    actorUserId: ctx.actorUserId,
    oleh: ctx.oleh,
  });

  if (result.ok && result.applied && (b.final || ctx.oleh === "ADMIN")) {
    await audit({
      userId: ctx.actorUserId,
      aksi: ctx.oleh === "ADMIN" ? (b.final ? "ADMIN_FINAL_NILAI" : "ADMIN_DRAFT_NILAI") : "FINAL_NILAI",
      entitas: "penilaian",
      entitasId: result.state.id,
      dataBaru: {
        eventId: b.eventId,
        juriId: ctx.juriId,
        kodeKarya: b.kodeKarya,
        nilai: result.state.nilai,
        skorJuri: result.state.skorJuri,
      },
    });
  }
  return resultToResponse(result);
}

const reopenBody = z.object({
  eventId: z.coerce.number().int().positive("Event tidak valid."),
  kodeKarya: z.string().regex(/^[A-Za-z0-9_-]{1,20}$/, "Kode karya / nomor peserta tidak valid."),
});

/** Membuka kembali nilai FINAL menjadi DRAFT agar juri/admin dapat mengoreksi nilai. */
export async function processReopenRequest(
  req: Request,
  ctx: { juriId: number; actorUserId: number; oleh: "JURI" | "ADMIN" },
) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, code: "VALIDASI", message: "Body bukan JSON." }, { status: 400 });
  }
  const parsed = reopenBody.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, code: "VALIDASI", message: parsed.error.issues[0]?.message ?? "Input tidak valid." },
      { status: 422 },
    );
  }

  const result = await reopenPenilaian({
    eventId: parsed.data.eventId,
    juriId: ctx.juriId,
    kodeKarya: parsed.data.kodeKarya,
    actorUserId: ctx.actorUserId,
  });

  if (result.ok) {
    await audit({
      userId: ctx.actorUserId,
      aksi: ctx.oleh === "ADMIN" ? "ADMIN_KOREKSI_NILAI" : "KOREKSI_NILAI",
      entitas: "penilaian",
      entitasId: result.state.id,
      dataBaru: { eventId: parsed.data.eventId, juriId: ctx.juriId, kodeKarya: parsed.data.kodeKarya },
    });
  }

  return resultToResponse(result);
}
