import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/dal";
import { formatTanggalEvent, listEvents } from "@/lib/event";
import { PageTitle } from "@/components/Shell";
import { JuriManager, type JuriEventOption, type JuriItem } from "./JuriManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kelola Juri" };

export default async function AdminJuriPage() {
  await requireAdmin();

  const [juri, events] = await Promise.all([
    db.juri.findMany({
      where: { deletedAt: null },
      include: {
        user: { select: { username: true } },
        eventLinks: { select: { eventId: true } },
        _count: { select: { penilaian: { where: { status: "FINAL" } } } },
      },
      orderBy: { kodeJuri: "asc" },
    }),
    listEvents(),
  ]);

  const eventOptions: JuriEventOption[] = events.map((e) => ({
    id: e.id,
    nama: e.nama,
    tanggalLabel: formatTanggalEvent(e.tanggal),
    lokasi: e.lokasi,
    isSelesai: e.isSelesai,
  }));

  const juriList: JuriItem[] = juri.map((j) => ({
    id: j.id,
    kodeJuri: j.kodeJuri,
    nama: j.nama,
    username: j.user.username,
    isActive: j.isActive,
    finalCount: j._count.penilaian,
    eventIds: j.eventLinks.map((l) => l.eventId),
  }));

  return (
    <main className="mx-auto max-w-7xl px-3 sm:px-4 py-3 sm:py-5">
      <PageTitle
        title="Master Dewan Juri"
        subtitle={`Kelola ${juriList.length} akun master dewan juri dan checklist penugasan mereka ke masing-masing event.`}
      />
      <JuriManager juriList={juriList} eventOptions={eventOptions} />
    </main>
  );
}
