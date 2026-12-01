import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/dal";
import { formatEventMeta, resolveAdminEvent } from "@/lib/event";
import { PageTitle } from "@/components/Shell";
import { AdminKaryaTable, type AdminKaryaItem } from "./AdminKaryaTable";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kelola Karya" };

export default async function KaryaIndexPage() {
  await requireAdmin();
  const ev = await resolveAdminEvent();
  if (!ev) redirect("/admin/events");

  const karya = await db.karya.findMany({
    where: { eventId: ev.id, deletedAt: null, peserta: { deletedAt: null } },
    include: {
      peserta: true,
      gambar: { where: { isCover: true }, select: { id: true } },
      _count: { select: { gambar: true, penilaian: { where: { status: "FINAL" } } } },
    },
    orderBy: { kodeKarya: "asc" },
  });

  const items: AdminKaryaItem[] = karya.map((k) => ({
    id: k.id,
    kodeKarya: k.kodeKarya,
    namaKarya: k.namaKarya,
    pesertaNama: k.peserta.nama,
    pesertaKode: k.peserta.kodePeserta,
    whatsapp: k.whatsapp,
    coverFotoId: k.gambar[0]?.id ?? null,
    fotoCount: k._count.gambar,
    penilaianCount: k._count.penilaian,
  }));

  const meta = formatEventMeta(ev);

  return (
    <main className="mx-auto max-w-7xl px-4 py-5">
      <PageTitle
        title="Daftar Karya Motor"
        subtitle={`Kelola ${items.length} karya pada event ${ev.nama}${meta ? ` (${meta})` : ""}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin/karya/label" className="btn btn-ghost btn-sm font-bold">
              Cetak Label Motor
            </Link>
            {!ev.isSelesai && (
              <Link href="/admin/karya/baru" className="btn btn-gold btn-sm font-bold">
                + Form Submit Karya
              </Link>
            )}
          </div>
        }
      />

      <AdminKaryaTable items={items} />
    </main>
  );
}
