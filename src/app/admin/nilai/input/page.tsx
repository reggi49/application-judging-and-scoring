import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/dal";
import { formatEventMeta, loadKriteria, resolveAdminEvent } from "@/lib/event";
import { getPenilaianState } from "@/lib/penilaian";
import { PageTitle } from "@/components/Shell";
import { PenilaianPanel } from "@/components/PenilaianPanel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Input Nilai Fallback (Admin)" };

export default async function AdminInputNilaiPage({
  searchParams,
}: {
  searchParams: Promise<{ juriId?: string; kode?: string; eventId?: string }>;
}) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const explicitEventId = sp.eventId ? Number(sp.eventId) : null;
  const ev = await resolveAdminEvent(Number.isInteger(explicitEventId) ? explicitEventId : null);
  if (!ev) redirect("/admin/events");

  const juriId = Number(sp.juriId);
  const kode = sp.kode?.trim().toUpperCase();

  const [kriteria, allJuri, allKarya] = await Promise.all([
    loadKriteria(ev.id),
    db.juri.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        eventLinks: { some: { eventId: ev.id } },
      },
      orderBy: { kodeJuri: "asc" },
    }),
    db.karya.findMany({
      where: { eventId: ev.id, deletedAt: null, peserta: { deletedAt: null } },
      include: { peserta: true },
      orderBy: { kodeKarya: "asc" },
    }),
  ]);

  const selectedJuri = allJuri.find((j) => j.id === juriId);
  const selectedKarya = allKarya.find((k) => k.kodeKarya === kode);

  if (selectedJuri && selectedKarya) {
    const [karyaDetail, initial] = await Promise.all([
      db.karya.findUniqueOrThrow({
        where: { id: selectedKarya.id },
        include: {
          peserta: true,
          gambar: { orderBy: [{ urutan: "asc" }, { id: "asc" }], select: { id: true } },
        },
      }),
      getPenilaianState(selectedJuri.id, ev.id, selectedKarya.kodeKarya),
    ]);

    return (
      <main>
        <PenilaianPanel
          key={`${ev.id}-${selectedJuri.id}-${karyaDetail.kodeKarya}`}
          mode="admin"
          onBehalfOf={`${selectedJuri.nama} (${selectedJuri.kodeJuri})`}
          scope={`admin-${admin.id}-for-${selectedJuri.id}`}
          endpoint={`/api/admin/penilaian?juriId=${selectedJuri.id}`}
          event={{
            id: ev.id,
            nama: ev.nama,
            tanggal: ev.tanggal,
            lokasi: ev.lokasi,
            isSelesai: ev.isSelesai,
          }}
          karya={{
            id: karyaDetail.id,
            kode: karyaDetail.kodeKarya,
            nama: karyaDetail.namaKarya,
            peserta: karyaDetail.peserta.nama,
            kodePeserta: karyaDetail.peserta.kodePeserta,
            whatsapp: karyaDetail.whatsapp,
            deskripsi: karyaDetail.deskripsi,
            fotos: karyaDetail.gambar,
          }}
          kriteria={kriteria}
          initial={initial}
          backHref={`/admin/nilai/input?eventId=${ev.id}`}
        />
      </main>
    );
  }

  const meta = formatEventMeta(ev);

  return (
    <main className="mx-auto max-w-4xl px-4 py-5">
      <PageTitle
        title="Input Nilai Pengganti (Fallback)"
        subtitle={`Event: ${ev.nama}${meta ? ` (${meta})` : ""}. Digunakan apabila smartphone juri mengalami kendala di lokasi acara.`}
        actions={
          <Link href="/admin/nilai" className="btn btn-ghost btn-sm">
            ‹ Kembali ke Rekap
          </Link>
        }
      />

      <div className="card max-w-xl p-5 sm:p-6">
        <h2 className="font-title text-lg font-bold text-gold-light">Pilih Juri &amp; Karya</h2>
        {allJuri.length === 0 ? (
          <p className="mt-3 text-sm text-warn">
            Belum ada juri aktif yang ditugaskan di event <strong>{ev.nama}</strong>. Atur checklist di menu <strong>Event</strong> atau <strong>Juri</strong> terlebih dahulu.
          </p>
        ) : (
          <form method="GET" action="/admin/nilai/input" className="mt-4 space-y-4">
            <input type="hidden" name="eventId" value={ev.id} />
            <div>
              <label htmlFor="juriId" className="label">
                Juri yang Diwakilkan *
              </label>
              <select id="juriId" name="juriId" defaultValue={juriId || ""} className="input" required>
                <option value="" disabled>
                  -- Pilih Dewan Juri --
                </option>
                {allJuri.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.kodeJuri} — {j.nama}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="kode" className="label">
                Karya yang Dinilai *
              </label>
              <select id="kode" name="kode" defaultValue={kode || ""} className="input" required>
                <option value="" disabled>
                  -- Pilih Karya Peserta --
                </option>
                {allKarya.map((k) => (
                  <option key={k.kodeKarya} value={k.kodeKarya}>
                    {k.kodeKarya} — {k.namaKarya} ({k.peserta.nama})
                  </option>
                ))}
              </select>
            </div>

            <button type="submit" className="btn btn-gold w-full">
              Buka Panel Penilaian ➔
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
