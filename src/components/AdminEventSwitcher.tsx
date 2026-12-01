"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { selectAdminEventAction } from "@/app/admin/actions";

export type EventSwitcherItem = {
  id: number;
  nama: string;
  tanggalLabel: string;
  lokasi: string | null;
  isSelesai: boolean;
};

export function AdminEventSwitcher({
  events,
  selectedId,
}: {
  events: EventSwitcherItem[];
  selectedId: number | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const current = events.find((e) => e.id === selectedId) ?? events[0] ?? null;

  return (
    <div className="no-print border-b border-line/80 bg-[#181612]/95 px-4 py-2.5">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="hidden sm:inline-flex shrink-0 items-center rounded-md border border-gold/40 bg-gold/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-gold-light">
            Event Aktif
          </span>
          {current ? (
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <select
                aria-label="Pilih Event yang dikelola"
                value={current.id}
                disabled={isPending}
                onChange={(e) => {
                  const fd = new FormData();
                  fd.set("eventId", e.target.value);
                  startTransition(async () => {
                    await selectAdminEventAction(fd);
                    router.refresh();
                  });
                }}
                className="max-w-xs sm:max-w-md truncate rounded-lg border border-gold/50 bg-[#221f19] px-3 py-1.5 text-sm font-bold text-white focus:border-gold focus:outline-none"
              >
                {events.map((ev) => {
                  const meta = [ev.tanggalLabel, ev.lokasi].filter(Boolean).join(" · ");
                  return (
                    <option key={ev.id} value={ev.id}>
                      {ev.nama}
                      {meta ? ` (${meta})` : ""}
                      {ev.isSelesai ? " [SELESAI]" : ""}
                    </option>
                  );
                })}
              </select>

              <span
                className={`badge text-[11px] ${
                  current.isSelesai ? "badge-gold" : "badge-ok"
                }`}
              >
                {current.isSelesai ? "Selesai · Read-only" : "Berlangsung"}
              </span>

              {(current.tanggalLabel || current.lokasi) && (
                <span className="hidden md:inline text-xs font-medium text-[#ded7c8]">
                  {[current.tanggalLabel, current.lokasi].filter(Boolean).join(" · ")}
                </span>
              )}
            </div>
          ) : (
            <span className="text-xs font-semibold text-warn">
              Belum ada event. Silakan buat event pertama terlebih dahulu.
            </span>
          )}
        </div>

        <Link
          href="/admin/events"
          className="btn btn-ghost btn-sm border border-gold/40 text-xs font-bold text-gold-light hover:bg-gold hover:text-ink"
        >
          Kelola / Buat Event
        </Link>
      </div>
    </div>
  );
}
