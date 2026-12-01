import "server-only";
import { cookies } from "next/headers";
import { db } from "./db";
import { pickDefaultUpcomingEventId, todayJakartaYmd } from "./event-picker";
import { persenToBp, type KriteriaInput } from "./scoring";

export { pickDefaultUpcomingEventId, todayJakartaYmd };

export const ADMIN_EVENT_COOKIE = "rwsa_admin_event";
export const JURI_EVENT_COOKIE = "rwsa_juri_event";

export type EventSummary = {
  id: number;
  nama: string;
  tanggal: string | null;
  lokasi: string | null;
  isSelesai: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export const DEFAULT_KRITERIA_TEMPLATES = [
  {
    kode: "DESIGN",
    nama: "Kreativitas Design",
    deskripsi: "Design jok yang eksklusif, unik dan menarik",
    bobot: "30.00",
    urutan: 1,
  },
  {
    kode: "POLA",
    nama: "Kreativitas Pola & Grafis",
    deskripsi: "Keserasian antara pola, paduan warna dan detail grafis pada design jok",
    bobot: "30.00",
    urutan: 2,
  },
  {
    kode: "KERJA",
    nama: "Kualitas Pengerjaan",
    deskripsi: "Kerapihan dalam aspek jahitan dan pemasangan",
    bobot: "20.00",
    urutan: 3,
  },
  {
    kode: "NYAMAN",
    nama: "Kenyamanan & Penampilan",
    deskripsi: "Aspek kenyamanan jok saat diduduki serta penampilannya",
    bobot: "20.00",
    urutan: 4,
  },
] as const;

export function formatTanggalEvent(tanggal: string | null | undefined): string {
  if (!tanggal) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tanggal.trim());
  if (!m) return tanggal;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

export function formatEventMeta(ev: Pick<EventSummary, "tanggal" | "lokasi">): string {
  const parts: string[] = [];
  const tgl = formatTanggalEvent(ev.tanggal);
  if (tgl) parts.push(tgl);
  if (ev.lokasi?.trim()) parts.push(ev.lokasi.trim());
  return parts.join(" · ");
}

export async function listEvents(): Promise<EventSummary[]> {
  return db.event.findMany({
    orderBy: [{ isSelesai: "asc" }, { tanggal: "desc" }, { id: "desc" }],
  });
}

export async function getEventById(id: number): Promise<EventSummary | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  return db.event.findUnique({ where: { id } });
}

export async function resolveAdminEvent(explicitEventId?: number | null): Promise<EventSummary | null> {
  if (explicitEventId && Number.isInteger(explicitEventId) && explicitEventId > 0) {
    const found = await db.event.findUnique({ where: { id: explicitEventId } });
    if (found) return found;
  }

  try {
    const cookieVal = (await cookies()).get(ADMIN_EVENT_COOKIE)?.value;
    const cookieId = cookieVal ? Number(cookieVal) : NaN;
    if (Number.isInteger(cookieId) && cookieId > 0) {
      const found = await db.event.findUnique({ where: { id: cookieId } });
      if (found) return found;
    }
  } catch {
    // Abaikan bila dipanggil di luar konteks request HTTP
  }

  const all = await db.event.findMany();
  const bestId = pickDefaultUpcomingEventId(all, todayJakartaYmd());
  return all.find((e) => e.id === bestId) ?? null;
}

export async function listJuriEvents(juriId: number): Promise<EventSummary[]> {
  return db.event.findMany({
    where: { juriLinks: { some: { juriId } } },
    orderBy: [{ isSelesai: "asc" }, { tanggal: "desc" }, { id: "desc" }],
  });
}

export async function getCookieJuriEventId(): Promise<number | null> {
  try {
    const v = (await cookies()).get(JURI_EVENT_COOKIE)?.value;
    const n = v ? Number(v) : NaN;
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export async function isJuriAssignedToEvent(eventId: number, juriId: number): Promise<boolean> {
  const link = await db.eventJuri.findUnique({
    where: { eventId_juriId: { eventId, juriId } },
    select: { id: true },
  });
  return Boolean(link);
}

export async function loadKriteria(
  eventId: number,
): Promise<(KriteriaInput & { deskripsi: string | null })[]> {
  const rows = await db.kriteria.findMany({
    where: { eventId },
    orderBy: [{ urutan: "asc" }, { id: "asc" }],
  });
  return rows.map((k) => ({
    id: k.id,
    kode: k.kode,
    nama: k.nama,
    deskripsi: k.deskripsi,
    bobotBp: persenToBp(k.bobot.toString()),
    urutan: k.urutan,
  }));
}
