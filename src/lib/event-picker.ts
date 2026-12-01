export type EventPickerCandidate = {
  id: number;
  nama: string;
  tanggal: string | null;
  lokasi: string | null;
  isSelesai: boolean;
};

/** Mengembalikan tanggal hari ini (YYYY-MM-DD) menurut zona waktu WIB (Asia/Jakarta). */
export function todayJakartaYmd(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function isValidYmd(s: string | null | undefined): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.trim());
}

/**
 * Memilih otomatis event yang paling relevan saat login:
 * 1. Event belum selesai dengan tanggal >= hari ini yang paling dekat (asc tanggal, tie-break id asc).
 * 2. Jika belum ada jadwal ke depan: event belum selesai terbaru (berdasarkan tanggal desc / id desc).
 * 3. Jika seluruh event sudah selesai: event terakhir (berdasarkan tanggal desc / id desc).
 */
export function pickDefaultUpcomingEventId(
  events: readonly EventPickerCandidate[],
  todayYmd: string = todayJakartaYmd(),
): number | null {
  if (events.length === 0) return null;

  const ongoing = events.filter((e) => !e.isSelesai);
  const upcoming = ongoing
    .filter((e) => isValidYmd(e.tanggal) && e.tanggal.trim() >= todayYmd)
    .sort((a, b) => a.tanggal!.trim().localeCompare(b.tanggal!.trim()) || a.id - b.id);

  if (upcoming.length > 0) {
    return upcoming[0].id;
  }

  if (ongoing.length > 0) {
    const recentOngoing = [...ongoing].sort((a, b) => {
      const ta = isValidYmd(a.tanggal) ? a.tanggal.trim() : "";
      const tb = isValidYmd(b.tanggal) ? b.tanggal.trim() : "";
      if (ta !== tb) return tb.localeCompare(ta);
      return b.id - a.id;
    });
    return recentOngoing[0].id;
  }

  const recentFinished = [...events].sort((a, b) => {
    const ta = isValidYmd(a.tanggal) ? a.tanggal.trim() : "";
    const tb = isValidYmd(b.tanggal) ? b.tanggal.trim() : "";
    if (ta !== tb) return tb.localeCompare(ta);
    return b.id - a.id;
  });
  return recentFinished[0].id;
}
