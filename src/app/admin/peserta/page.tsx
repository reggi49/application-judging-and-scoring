import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/dal";
import { formatEventMeta, resolveAdminEvent } from "@/lib/event";
import { PageTitle } from "@/components/Shell";
import { AdminPesertaTable, type AdminPesertaItem } from "./AdminPesertaTable";
import { PesertaSlotControl } from "./PesertaSlotControl";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kelola Peserta" };

export default async function PesertaIndexPage() {
  await requireAdmin();
  const ev = await resolveAdminEvent();
  if (!ev) redirect("/admin/events");

  const peserta = await db.peserta.findMany({
    where: { eventId: ev.id, deletedAt: null },
    include: { _count: { select: { karya: { where: { deletedAt: null } } } } },
    orderBy: { kodePeserta: "asc" },
  });

  const items: AdminPesertaItem[] = peserta.map((p) => ({
    id: p.id,
    kodePeserta: p.kodePeserta,
    nama: p.nama,
    deskripsi: p.deskripsi,
    karyaCount: p._count.karya,
    canDelete: !ev.isSelesai && p.karyaCounter === 0 && p._count.karya === 0,
  }));

  const meta = formatEventMeta(ev);

  return (
    <main className="mx-auto max-w-7xl px-4 py-5">
      <PageTitle
        title="Daftar Peserta"
        subtitle={`Kelola ${items.length} peserta pada event ${ev.nama}${meta ? ` (${meta})` : ""}.`}
        actions={
          !ev.isSelesai ? (
            <Link href="/admin/peserta/baru" className="btn btn-gold btn-sm font-bold">
              + Tambah Peserta
            </Link>
          ) : undefined
        }
      />

      <PesertaSlotControl eventId={ev.id} currentTotal={items.length} isSelesai={ev.isSelesai} />

      <AdminPesertaTable items={items} />
    </main>
  );
}
