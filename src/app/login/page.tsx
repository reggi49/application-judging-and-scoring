import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import {
  formatTanggalEvent,
  getCookieJuriEventId,
  isJuriAssignedToEvent,
  pickDefaultUpcomingEventId,
  todayJakartaYmd,
} from "@/lib/event";
import { LoginExperience } from "./LoginExperience";
import type { LoginEventSummary } from "./LoginForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Masuk Penjurian" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string }>;
}) {
  const u = await getSessionUser();
  if (u) {
    if (u.role === "ADMIN") {
      if (u.mustChangePassword) redirect("/ganti-password");
      redirect("/admin");
    }
    if (u.juri) {
      const cookieEv = await getCookieJuriEventId();
      if (cookieEv && (await isJuriAssignedToEvent(cookieEv, u.juri.id))) {
        redirect(`/juri?eventId=${cookieEv}`);
      }
    }
    redirect("/juri");
  }

  const sp = await searchParams;
  const rawEvents = await db.event.findMany({
    include: {
      juriLinks: {
        where: {
          juri: {
            isActive: true,
            deletedAt: null,
            user: { isActive: true },
          },
        },
        include: {
          juri: { select: { id: true, kodeJuri: true, nama: true } },
        },
        orderBy: { juri: { kodeJuri: "asc" } },
      },
    },
    orderBy: [{ isSelesai: "asc" }, { tanggal: "desc" }, { id: "desc" }],
  });

  const today = todayJakartaYmd();
  const autoEventId = pickDefaultUpcomingEventId(rawEvents, today);
  const explicit = sp.eventId ? Number(sp.eventId) : NaN;
  const defaultEventId =
    Number.isInteger(explicit) && rawEvents.some((e) => e.id === explicit)
      ? explicit
      : autoEventId;

  const events: LoginEventSummary[] = rawEvents.map((ev) => ({
    id: ev.id,
    nama: ev.nama,
    tanggalLabel: formatTanggalEvent(ev.tanggal),
    lokasi: ev.lokasi,
    isSelesai: ev.isSelesai,
    juriList: ev.juriLinks.map((l) => l.juri),
  }));

  return <LoginExperience events={events} defaultEventId={defaultEventId} />;
}
