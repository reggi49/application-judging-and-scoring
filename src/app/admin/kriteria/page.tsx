import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/dal";
import { formatEventMeta, resolveAdminEvent } from "@/lib/event";
import { PageTitle } from "@/components/Shell";
import { KriteriaForm } from "./KriteriaForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kriteria & Bobot Penilaian" };

export default async function AdminKriteriaPage() {
  await requireAdmin();
  const ev = await resolveAdminEvent();
  if (!ev) redirect("/admin/events");

  const [kriteria, totalNilai] = await Promise.all([
    db.kriteria.findMany({
      where: { eventId: ev.id },
      orderBy: [{ urutan: "asc" }, { id: "asc" }],
    }),
    db.penilaian.count({ where: { karya: { eventId: ev.id } } }),
  ]);

  const canEdit = !ev.isSelesai && totalNilai === 0;
  let lockReason: string | undefined;
  if (ev.isSelesai) {
    lockReason = `Event "${ev.nama}" sudah ditandai Selesai (terkunci read-only).`;
  } else if (totalNilai > 0) {
    lockReason = `Sudah ada ${totalNilai} data penilaian pada event "${ev.nama}". Kriteria terkunci demi integritas nilai.`;
  }

  const kriteriaList = kriteria.map((k) => ({
    id: k.id,
    kode: k.kode,
    nama: k.nama,
    deskripsi: k.deskripsi ?? "",
    bobot: k.bobot.toString(),
  }));

  const meta = formatEventMeta(ev);

  return (
    <main className="mx-auto max-w-7xl px-4 py-5">
      <PageTitle
        title="Kriteria & Bobot Penilaian"
        subtitle={`Konfigurasi kriteria khusus untuk event ${ev.nama}${meta ? ` (${meta})` : ""}. Dapat disesuaikan selama belum ada nilai masuk.`}
      />
      <KriteriaForm
        key={ev.id}
        eventId={ev.id}
        kriteriaList={kriteriaList}
        canEdit={canEdit}
        lockReason={lockReason}
      />
    </main>
  );
}
