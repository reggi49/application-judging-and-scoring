import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireJuri } from "@/lib/dal";
import {
  getCookieJuriEventId,
  getEventById,
  isJuriAssignedToEvent,
  listJuriEvents,
  loadKriteria,
} from "@/lib/event";
import { getPenilaianState } from "@/lib/penilaian";
import { PenilaianPanel } from "@/components/PenilaianPanel";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ kode: string }> }) {
  const kode = (await params).kode;
  return { title: `Nilai ${kode}` };
}

export default async function JuriNilaiPage({
  params,
  searchParams,
}: {
  params: Promise<{ kode: string }>;
  searchParams: Promise<{ eventId?: string }>;
}) {
  const u = await requireJuri();
  const juri = u.juri!;
  const kode = (await params).kode;
  const sp = await searchParams;

  let resolvedEventId: number | null = null;
  const explicit = sp.eventId ? Number(sp.eventId) : NaN;
  if (Number.isInteger(explicit) && explicit > 0) {
    resolvedEventId = explicit;
  } else {
    const fromCookie = await getCookieJuriEventId();
    if (fromCookie) {
      resolvedEventId = fromCookie;
    } else {
      const assignedEvents = await listJuriEvents(juri.id);
      if (assignedEvents.length === 1) {
        resolvedEventId = assignedEvents[0].id;
      }
    }
  }

  if (!resolvedEventId) {
    redirect("/juri");
  }

  const assigned = await isJuriAssignedToEvent(resolvedEventId, juri.id);
  if (!assigned) {
    redirect("/juri");
  }

  const [ev, kriteria, karya, initial] = await Promise.all([
    getEventById(resolvedEventId),
    loadKriteria(resolvedEventId),
    db.karya.findFirst({
      where: { eventId: resolvedEventId, kodeKarya: kode, deletedAt: null, peserta: { deletedAt: null } },
      include: {
        peserta: true,
        gambar: { orderBy: [{ urutan: "asc" }, { id: "asc" }], select: { id: true } },
      },
    }),
    getPenilaianState(juri.id, resolvedEventId, kode),
  ]);

  if (!ev || !karya) notFound();

  return (
    <main>
      <PenilaianPanel
        key={`${ev.id}-${karya.kodeKarya}`}
        mode="juri"
        scope={`juri-${juri.id}`}
        endpoint="/api/juri/penilaian"
        event={{
          id: ev.id,
          nama: ev.nama,
          tanggal: ev.tanggal,
          lokasi: ev.lokasi,
          isSelesai: ev.isSelesai,
        }}
        karya={{
          id: karya.id,
          kode: karya.kodeKarya,
          nama: karya.namaKarya,
          peserta: karya.peserta.nama,
          kodePeserta: karya.peserta.kodePeserta,
          whatsapp: karya.whatsapp,
          deskripsi: karya.deskripsi,
          fotos: karya.gambar,
        }}
        kriteria={kriteria}
        initial={initial}
        backHref={`/juri?eventId=${ev.id}`}
      />
    </main>
  );
}
