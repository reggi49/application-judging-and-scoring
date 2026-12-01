import { NextResponse } from "next/server";
import { apiUser, sameOrigin } from "@/lib/dal";
import { getPenilaianState } from "@/lib/penilaian";
import { processPenilaianRequest, processReopenRequest } from "@/lib/penilaian-api";
import { getEventById, isJuriAssignedToEvent } from "@/lib/event";

export const runtime = "nodejs";

/** Simpan draft / final nilai oleh juri yang sedang login (juriId dari sesi). */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false, code: "VALIDASI", message: "Origin tidak diizinkan." }, { status: 403 });
  const u = await apiUser("JURI");
  if (!u?.juri) return NextResponse.json({ ok: false, code: "JURI", message: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  return processPenilaianRequest(req, { juriId: u.juri.id, actorUserId: u.id, oleh: "JURI" });
}

/** Membuka kembali nilai FINAL menjadi DRAFT agar juri dapat mengoreksi nilai selama event belum Selesai. */
export async function PATCH(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false, code: "VALIDASI", message: "Origin tidak diizinkan." }, { status: 403 });
  const u = await apiUser("JURI");
  if (!u?.juri) return NextResponse.json({ ok: false, code: "JURI", message: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  return processReopenRequest(req, { juriId: u.juri.id, actorUserId: u.id, oleh: "JURI" });
}

/** Ambil state terbaru dari server (untuk sinkronisasi ulang). */
export async function GET(req: Request) {
  const u = await apiUser("JURI");
  if (!u?.juri) return NextResponse.json({ error: "Sesi berakhir." }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const kode = sp.get("kode") ?? "";
  const eventId = Number(sp.get("eventId"));
  if (!Number.isInteger(eventId) || eventId <= 0) {
    return NextResponse.json({ error: "eventId tidak valid." }, { status: 400 });
  }
  const [ev, assigned] = await Promise.all([
    getEventById(eventId),
    isJuriAssignedToEvent(eventId, u.juri.id),
  ]);
  if (!ev) return NextResponse.json({ error: "Event tidak ditemukan." }, { status: 404 });
  if (!assigned) return NextResponse.json({ error: "Anda tidak ditugaskan di event ini." }, { status: 403 });

  const state = await getPenilaianState(u.juri.id, eventId, kode);
  return NextResponse.json({ state, isSelesai: ev.isSelesai });
}
