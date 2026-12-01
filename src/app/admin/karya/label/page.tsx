import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/dal";
import { resolveAdminEvent } from "@/lib/event";
import { LabelPrintClient } from "./LabelPrintClient";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Cetak Label Motor Peserta (Niimbot B1)",
  description: "Cetak stiker label motor peserta menggunakan printer thermal Niimbot B1.",
};

export default async function CetakLabelKaryaPage() {
  await requireAdmin();
  const ev = await resolveAdminEvent();
  if (!ev) redirect("/admin/events");

  const karya = await db.karya.findMany({
    where: { eventId: ev.id, deletedAt: null, peserta: { deletedAt: null } },
    select: { id: true, kodeKarya: true },
    orderBy: { kodeKarya: "asc" },
  });

  return (
    <main className="mx-auto max-w-7xl px-3 py-4 sm:px-4 sm:py-6">
      <LabelPrintClient items={karya} eventId={ev.id} eventNama={ev.nama} />
    </main>
  );
}
