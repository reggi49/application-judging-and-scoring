import { NextResponse } from "next/server";
import { apiUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { buildRanking } from "@/lib/ranking";
import { formatTanggalEvent, resolveAdminEvent } from "@/lib/event";

export const runtime = "nodejs";

function slugifyFilename(s: string): string {
  return (
    s
      .trim()
      .replace(/[^A-Za-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "Event"
  );
}

export async function GET(req: Request) {
  const admin = await apiUser("ADMIN");
  if (!admin) return new NextResponse("Unauthorized", { status: 401 });

  const eventIdParam = new URL(req.url).searchParams.get("eventId");
  const explicitId = eventIdParam ? Number(eventIdParam) : null;
  const ev = await resolveAdminEvent(Number.isInteger(explicitId) ? explicitId : null);
  if (!ev) return new NextResponse("Event tidak ditemukan", { status: 404 });

  const [data, waRows] = await Promise.all([
    buildRanking(ev.id),
    db.karya.findMany({ where: { eventId: ev.id, deletedAt: null }, select: { id: true, whatsapp: true } }),
  ]);
  const waByKaryaId = new Map(waRows.map((w) => [w.id, w.whatsapp ?? ""]));
  const tanggalLabel = formatTanggalEvent(ev.tanggal) || "-";
  const lokasiLabel = ev.lokasi?.trim() || "-";

  // Susun baris CSV
  const headers = [
    "Event",
    "Tanggal Event",
    "Lokasi Event",
    "Peringkat",
    "Status Resmi",
    "ID Karya",
    "Nama Karya",
    "ID Peserta",
    "Nama Peserta",
    "No. WhatsApp",
    "Juri Final",
    "Juri Total",
    ...data.juri.map((j) => `Skor ${j.kodeJuri} (${j.nama})`),
    ...data.kriteria.map((k) => `Rata-rata ${k.nama} (${k.bobotBp / 100}%)`),
    "Total Skor",
    "Rata-rata Akhir",
    "Catatan Seri",
  ];

  const escapeCsv = (str: string | number | null | undefined) => {
    if (str === null || str === undefined) return '""';
    const s = String(str).replace(/"/g, '""');
    return `"${s}"`;
  };

  const rows: string[] = [];
  rows.push(headers.map(escapeCsv).join(","));

  const allRows = [
    ...data.resmi.map((r) => ({ ...r, statusResmi: "Resmi" })),
    ...data.belumLengkap.map((r) => ({ ...r, statusResmi: "Belum Lengkap" })),
    ...data.belumDinilai.map((r) => ({ ...r, statusResmi: "Belum Dinilai" })),
  ];

  for (const r of allRows) {
    const perJuriMap = new Map(r.perJuri.map((p) => [p.juriId, p.skorText]));
    const row = [
      ev.nama,
      tanggalLabel,
      lokasiLabel,
      r.peringkat ? String(r.peringkat) : "-",
      r.statusResmi,
      r.kodeKarya,
      r.namaKarya,
      r.kodePeserta,
      r.namaPeserta,
      waByKaryaId.get(r.karyaId) ?? "",
      r.juriFinal,
      r.juriTotal,
      ...data.juri.map((j) => perJuriMap.get(j.id) ?? "-"),
      ...data.kriteria.map((k) => r.perKriteriaRata[k.id] ?? "-"),
      r.totalText,
      r.rataText,
      r.seri ? "SERI" : "-",
    ];
    rows.push(row.map(escapeCsv).join(","));
  }

  // Tambahkan UTF-8 BOM (\uFEFF) agar Microsoft Excel langsung membaca aksen/format dengan benar
  const csvContent = "\uFEFF" + rows.join("\r\n");
  const datePart = ev.tanggal || new Date().toISOString().slice(0, 10);
  const filename = `${slugifyFilename(ev.nama)}-Rekap-Nilai-${datePart}.csv`;

  return new NextResponse(csvContent, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
