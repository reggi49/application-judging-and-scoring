import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/dal";
import { resolveAdminEvent } from "@/lib/event";
import { PageTitle } from "@/components/Shell";
import { KaryaForm } from "./KaryaForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Form Submit Karya" };

export default async function BaruKaryaPage() {
  await requireAdmin();
  const ev = await resolveAdminEvent();
  if (!ev) redirect("/admin/events");

  const peserta = await db.peserta.findMany({
    where: { eventId: ev.id, deletedAt: null },
    orderBy: { kodePeserta: "asc" },
    select: { id: true, kodePeserta: true, nama: true, karyaCounter: true },
  });

  const pesertaList = peserta.map((p) => ({
    id: p.id,
    kodePeserta: p.kodePeserta,
    nama: p.nama,
    nextUrut: p.karyaCounter + 1,
  }));

  return (
    <main className="mx-auto max-w-7xl px-4 py-5">
      <PageTitle
        title="Form Submit Karya"
        subtitle={`Daftarkan karya modifikasi jok motor untuk event ${ev.nama}.`}
      />
      {ev.isSelesai ? (
        <div className="card p-6 text-warn">
          Event <strong>{ev.nama}</strong> sudah ditandai Selesai (read-only). Pilih event lain atau buka kembali event untuk menambah karya.
        </div>
      ) : (
        <KaryaForm pesertaList={pesertaList} />
      )}
    </main>
  );
}
