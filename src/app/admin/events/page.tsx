import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/dal";
import { formatTanggalEvent, listEvents, resolveAdminEvent } from "@/lib/event";
import { PageTitle } from "@/components/Shell";
import { EventManager, type EventListItem, type JuriMasterOption } from "./EventManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kelola Event" };

export default async function AdminEventsPage() {
  await requireAdmin();

  const [events, activeEv, juriRows] = await Promise.all([
    listEvents(),
    resolveAdminEvent(),
    db.juri.findMany({
      where: { deletedAt: null },
      orderBy: { kodeJuri: "asc" },
      select: { id: true, kodeJuri: true, nama: true, isActive: true },
    }),
  ]);

  const [pesertaCounts, karyaCounts, kriteriaCounts, nilaiCounts, juriLinks] = await Promise.all([
    db.peserta.groupBy({ by: ["eventId"], where: { deletedAt: null }, _count: { _all: true } }),
    db.karya.groupBy({ by: ["eventId"], where: { deletedAt: null }, _count: { _all: true } }),
    db.kriteria.groupBy({ by: ["eventId"], _count: { _all: true } }),
    db.penilaian.findMany({ select: { karya: { select: { eventId: true } } } }),
    db.eventJuri.findMany({ select: { eventId: true, juriId: true } }),
  ]);

  const pMap = new Map(pesertaCounts.map((r) => [r.eventId, r._count._all]));
  const kMap = new Map(karyaCounts.map((r) => [r.eventId, r._count._all]));
  const krMap = new Map(kriteriaCounts.map((r) => [r.eventId, r._count._all]));
  const nMap = new Map<number, number>();
  for (const row of nilaiCounts) {
    nMap.set(row.karya.eventId, (nMap.get(row.karya.eventId) ?? 0) + 1);
  }
  const ejMap = new Map<number, number[]>();
  for (const link of juriLinks) {
    const arr = ejMap.get(link.eventId) ?? [];
    arr.push(link.juriId);
    ejMap.set(link.eventId, arr);
  }

  const eventList: EventListItem[] = events.map((ev) => ({
    id: ev.id,
    nama: ev.nama,
    tanggal: ev.tanggal,
    tanggalLabel: formatTanggalEvent(ev.tanggal),
    lokasi: ev.lokasi,
    isSelesai: ev.isSelesai,
    pesertaCount: pMap.get(ev.id) ?? 0,
    karyaCount: kMap.get(ev.id) ?? 0,
    kriteriaCount: krMap.get(ev.id) ?? 0,
    nilaiCount: nMap.get(ev.id) ?? 0,
    juriIds: ejMap.get(ev.id) ?? [],
  }));

  const juriOptions: JuriMasterOption[] = juriRows.map((j) => ({
    id: j.id,
    kodeJuri: j.kodeJuri,
    nama: j.nama,
    isActive: j.isActive,
  }));

  return (
    <main className="mx-auto max-w-7xl px-4 py-5">
      <PageTitle
        title="Kelola Multi-Event"
        subtitle="Buat event baru, atur nama, tanggal, lokasi, penugasan juri, serta arsip/kunci event yang telah selesai tanpa menghapus riwayat penjurian sebelumnya."
      />
      <EventManager
        events={eventList}
        selectedEventId={activeEv?.id ?? null}
        juriOptions={juriOptions}
      />
    </main>
  );
}
