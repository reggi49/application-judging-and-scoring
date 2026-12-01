import { requireAdmin } from "@/lib/dal";
import { formatTanggalEvent, listEvents, resolveAdminEvent } from "@/lib/event";
import { AppHeader } from "@/components/Shell";
import { AdminEventSwitcher } from "@/components/AdminEventSwitcher";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [u, events, selected] = await Promise.all([
    requireAdmin(),
    listEvents(),
    resolveAdminEvent(),
  ]);

  const switcherEvents = events.map((e) => ({
    id: e.id,
    nama: e.nama,
    tanggalLabel: formatTanggalEvent(e.tanggal),
    lokasi: e.lokasi,
    isSelesai: e.isSelesai,
  }));

  return (
    <div className="min-h-dvh">
      <AppHeader
        home="/admin"
        userLabel={u.username}
        roleLabel="Administrator"
        enableSecretReset
        nav={[
          { href: "/admin/events", label: "Event" },
          { href: "/admin", label: "Ranking Live" },
          { href: "/admin/karya", label: "Karya" },
          { href: "/admin/peserta", label: "Peserta" },
          { href: "/admin/juri", label: "Juri" },
          { href: "/admin/kriteria", label: "Kriteria" },
          { href: "/admin/nilai", label: "Rekap Nilai" },
          { href: "/admin/berita-acara", label: "Berita Acara" },
          { href: "/admin/backup", label: "Backup & Audit" },
        ]}
      />
      <AdminEventSwitcher events={switcherEvents} selectedId={selected?.id ?? null} />
      {children}
    </div>
  );
}
