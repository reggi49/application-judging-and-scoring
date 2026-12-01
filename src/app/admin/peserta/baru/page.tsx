import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/dal";
import { resolveAdminEvent } from "@/lib/event";
import { PageTitle } from "@/components/Shell";
import { createPesertaAction } from "../../actions";
import { PesertaForm } from "../PesertaForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tambah Peserta Baru" };

export default async function TambahPesertaPage() {
  await requireAdmin();
  const ev = await resolveAdminEvent();
  if (!ev) redirect("/admin/events");

  return (
    <main className="mx-auto max-w-7xl px-4 py-5">
      <PageTitle
        title="Tambah Peserta"
        subtitle={`Daftarkan peserta atau workshop baru ke event ${ev.nama}.`}
      />
      <PesertaForm action={createPesertaAction} eventId={ev.id} />
    </main>
  );
}
