import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireJuri } from "@/lib/dal";
import { formatTanggalEvent, listJuriEvents } from "@/lib/event";
import { JuriKaryaList } from "./JuriKaryaList";

export const dynamic = "force-dynamic";
export const metadata = { title: "Portal Juri" };

export default async function JuriHomePage({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string }>;
}) {
  const u = await requireJuri();
  const juri = u.juri!;
  const sp = await searchParams;
  const reqEventId = sp.eventId ? Number(sp.eventId) : null;

  const assignedEvents = await listJuriEvents(juri.id);

  // Jika belum ada parameter eventId: tampilkan layar PILIH EVENT terlebih dahulu
  if (!reqEventId || !Number.isInteger(reqEventId)) {
    const eventIds = assignedEvents.map((e) => e.id);
    const [karyaCounts, finalRows] =
      eventIds.length > 0
        ? await Promise.all([
            db.karya.groupBy({
              by: ["eventId"],
              where: { eventId: { in: eventIds }, deletedAt: null, peserta: { deletedAt: null } },
              _count: { _all: true },
            }),
            db.penilaian.findMany({
              where: {
                juriId: juri.id,
                status: "FINAL",
                karya: { eventId: { in: eventIds }, deletedAt: null, peserta: { deletedAt: null } },
              },
              select: { karya: { select: { eventId: true } } },
            }),
          ])
        : [[], []];

    const totalByEvent = new Map(karyaCounts.map((r) => [r.eventId, r._count._all]));
    const finalByEvent = new Map<number, number>();
    for (const row of finalRows) {
      finalByEvent.set(row.karya.eventId, (finalByEvent.get(row.karya.eventId) ?? 0) + 1);
    }

    return (
      <main className="mx-auto max-w-4xl px-4 py-6">
        <div className="mb-6 rounded-2xl border-2 border-gold/40 bg-gradient-to-br from-panel2 via-panel to-panel2 p-5 shadow-xl">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-xl border-2 border-gold bg-gradient-to-br from-[#3b3223] to-[#241f17] font-title text-xl sm:text-2xl font-black text-gold-light shadow-md">
              {juri.kodeJuri}
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-gold-light">
                Dewan Juri
              </p>
              <h1 className="font-title text-xl sm:text-2xl font-black text-white">
                {juri.nama}
              </h1>
            </div>
          </div>
          <p className="mt-3 text-sm text-[#ded7c8]">
            Pilih <strong>Event Penjurian</strong> di bawah ini untuk mulai melihat daftar karya dan melakukan penilaian.
          </p>
        </div>

        {assignedEvents.length === 0 ? (
          <div className="card p-8 text-center">
            <h2 className="font-title text-lg font-bold text-warn">Belum Ada Event Ditugaskan</h2>
            <p className="mt-2 text-sm text-[#ded7c8] max-w-md mx-auto">
              Akun Anda belum dicentang pada event mana pun. Hubungi Administrator untuk menugaskan Anda di menu <strong>Master Juri</strong> atau <strong>Event</strong>.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {assignedEvents.map((ev) => {
              const total = totalByEvent.get(ev.id) ?? 0;
              const fin = finalByEvent.get(ev.id) ?? 0;
              const pct = total > 0 ? Math.round((fin / total) * 100) : 0;
              const tgl = formatTanggalEvent(ev.tanggal);
              return (
                <Link
                  key={ev.id}
                  href={`/juri?eventId=${ev.id}`}
                  className="group card flex flex-col justify-between p-5 border-line hover:border-gold hover:shadow-xl transition-all active:scale-[0.99]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`badge text-xs ${ev.isSelesai ? "badge-gold" : "badge-ok"}`}>
                        {ev.isSelesai ? "Selesai · Read-only" : "Berlangsung"}
                      </span>
                      <span className="num text-xs font-bold text-gold-light">
                        {fin}/{total} Final ({pct}%)
                      </span>
                    </div>

                    <h2 className="font-title gold-text mt-3 text-xl font-black group-hover:brightness-110">
                      {ev.nama}
                    </h2>

                    <div className="mt-2 space-y-1 text-xs text-[#ded7c8]">
                      {tgl && <p>Tanggal: <strong className="text-white">{tgl}</strong></p>}
                      {ev.lokasi && <p>Lokasi: <strong className="text-white">{ev.lokasi}</strong></p>}
                    </div>

                    <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-black/50 border border-gold/25">
                      <div className="h-full bg-gradient-to-r from-gold via-gold-light to-white" style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-line/60 flex items-center justify-between text-xs font-extrabold text-gold-light">
                    <span>{ev.isSelesai ? "Lihat Hasil Penilaian" : "Masuk Penjurian"}</span>
                    <span>➔</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    );
  }

  const selectedEvent = assignedEvents.find((e) => e.id === reqEventId);
  if (!selectedEvent) {
    redirect("/juri");
  }

  const [karya, pen] = await Promise.all([
    db.karya.findMany({
      where: { eventId: selectedEvent.id, deletedAt: null, peserta: { deletedAt: null } },
      include: {
        peserta: true,
        gambar: { where: { isCover: true }, select: { id: true } },
      },
      orderBy: { kodeKarya: "asc" },
    }),
    db.penilaian.findMany({
      where: {
        juriId: juri.id,
        karya: { eventId: selectedEvent.id, deletedAt: null },
      },
      select: { karyaId: true, status: true, skorJuri: true },
    }),
  ]);

  const byKarya = new Map(pen.map((p) => [p.karyaId, p]));
  const items = karya.map((k) => {
    const p = byKarya.get(k.id);
    return {
      id: k.id,
      kode: k.kodeKarya,
      nama: k.namaKarya,
      peserta: k.peserta.nama,
      kodePeserta: k.peserta.kodePeserta,
      whatsapp: k.whatsapp,
      coverId: k.gambar[0]?.id ?? null,
      status: (p?.status ?? "BELUM") as "BELUM" | "DRAFT" | "FINAL",
      skor: p?.skorJuri ? p.skorJuri.toFixed(2).replace(".", ",") : null,
    };
  });

  return (
    <main className="mx-auto max-w-7xl px-3 sm:px-4 py-3 sm:py-5">
      <JuriKaryaList
        key={selectedEvent.id}
        event={{
          id: selectedEvent.id,
          nama: selectedEvent.nama,
          tanggalLabel: formatTanggalEvent(selectedEvent.tanggal),
          lokasi: selectedEvent.lokasi,
          isSelesai: selectedEvent.isSelesai,
        }}
        items={items}
        juriNama={juri.nama}
        juriKode={juri.kodeJuri}
      />
    </main>
  );
}
