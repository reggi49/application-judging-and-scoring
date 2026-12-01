"use client";

import { useEffect, useRef, useState } from "react";
import { LoginForm, type LoginEventSummary } from "./LoginForm";
import { PwaInstallPrompt } from "@/components/PwaInstallPrompt";

export function LoginExperience({
  events,
  defaultEventId,
}: {
  events: LoginEventSummary[];
  defaultEventId: number | null;
}) {
  const [selectedEventId, setSelectedEventId] = useState<number | null>(
    () => defaultEventId ?? events[0]?.id ?? null,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const selectedEvent =
    events.find((e) => e.id === selectedEventId) ?? events[0] ?? null;

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [menuOpen]);

  const meta = selectedEvent
    ? [selectedEvent.tanggalLabel, selectedEvent.lokasi].filter(Boolean).join(" · ")
    : "";

  return (
    <main className="relative mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-8 pt-[max(2rem,env(safe-area-inset-top))]">
      {/* Hamburger Menu Pemilihan Event (Pojok Kanan Atas) */}
      <div ref={menuRef} className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-40">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Pilih Event"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-all shadow-md ${
            menuOpen
              ? "border-gold bg-gold text-ink"
              : "border-gold/40 bg-panel2/90 text-gold-light hover:border-gold hover:bg-gold/15"
          }`}
          title="Pilih Event Penjurian"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {menuOpen ? (
              <>
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </>
            ) : (
              <>
                <line x1="4" y1="7" x2="20" y2="7" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17" x2="20" y2="17" />
              </>
            )}
          </svg>
        </button>

        {menuOpen && (
          <div
            role="menu"
            aria-label="Daftar Event Penjurian"
            className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border-2 border-gold/60 bg-panel shadow-2xl"
          >
            <div className="border-b border-line bg-[#191611] px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-widest text-gold-light">
                Pemilihan Event
              </p>
              <p className="text-xs text-[#ded7c8] mt-0.5">
                Otomatis memilih event terdekat, atau pilih event lain di bawah:
              </p>
            </div>

            <div className="max-h-80 divide-y divide-line/60 overflow-y-auto">
              {events.length === 0 ? (
                <p className="px-4 py-5 text-center text-xs text-muted">
                  Belum ada event terdaftar.
                </p>
              ) : (
                events.map((ev) => {
                  const isCurrent = ev.id === selectedEvent?.id;
                  const evMeta = [ev.tanggalLabel, ev.lokasi].filter(Boolean).join(" · ");
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isCurrent}
                      onClick={() => {
                        setSelectedEventId(ev.id);
                        setMenuOpen(false);
                      }}
                      className={`flex w-full items-start justify-between gap-2.5 px-4 py-3 text-left transition-colors ${
                        isCurrent ? "bg-gold/20" : "hover:bg-panel2"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-sm font-bold leading-snug ${
                              isCurrent ? "text-gold-light" : "text-white"
                            }`}
                          >
                            {ev.nama}
                          </span>
                          {ev.isSelesai && (
                            <span className="rounded bg-panel2 border border-line px-1.5 py-0.5 text-[10px] font-bold text-muted">
                              Selesai
                            </span>
                          )}
                        </div>
                        {evMeta && (
                          <p className="mt-0.5 text-[11px] text-[#ded7c8] truncate">{evMeta}</p>
                        )}
                        <p className="mt-0.5 text-[10px] font-semibold text-gold-light/80">
                          {ev.juriList.length} juri bertugas
                        </p>
                      </div>
                      <span
                        className={`mt-0.5 shrink-0 text-sm font-black ${
                          isCurrent ? "text-gold-light" : "text-transparent"
                        }`}
                        aria-hidden="true"
                      >
                        ✓
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Header Logo + Judul + Event Terpilih Otomatis */}
      <div className="mb-6 text-center">
        <div className="mb-3 flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/ticon-512.png"
            alt="MBtech Riding With Style Awards 2026"
            width={96}
            height={96}
            className="h-24 w-24 rounded-2xl object-contain"
          />
        </div>
        <p className="text-[0.65rem] tracking-[0.35em] text-muted">MBTECH</p>
        <h1 className="font-title gold-text mt-0.5 text-2xl font-bold leading-tight sm:text-3xl">
          RIDING WITH STYLE
        </h1>
        <p className="font-title mt-0.5 text-base tracking-[0.35em] text-gold-light">
          AWARDS 2026
        </p>

        <hr className="hairline mx-auto mt-4 w-44" />

        {/* Kotak Nama Event Terdekat / Terpilih */}
        {selectedEvent ? (
          <button
            type="button"
            onClick={() => events.length > 1 && setMenuOpen((v) => !v)}
            className={`mt-3 inline-flex max-w-full flex-col items-center rounded-xl px-4 py-1.5 transition-colors ${
              events.length > 1 ? "hover:bg-gold/10 cursor-pointer" : "cursor-default"
            }`}
            title={events.length > 1 ? "Klik atau tekan ☰ di kanan atas untuk ganti event" : undefined}
          >
            <span className="text-sm font-bold text-white break-words">
              {selectedEvent.nama}
            </span>
            {meta && (
              <span className="mt-0.5 text-[11px] text-[#ded7c8]">{meta}</span>
            )}
          </button>
        ) : (
          <p className="mt-3 text-xs text-muted">Aplikasi Penjurian &amp; Rekap Nilai</p>
        )}
      </div>

      <div className="card p-5 sm:p-6">
        <LoginForm key={selectedEvent?.id ?? "none"} selectedEvent={selectedEvent} />
        <PwaInstallPrompt />
      </div>

      <p className="mt-5 text-center text-xs text-muted">
        Keputusan dewan juri bersifat mutlak dan final.
      </p>
    </main>
  );
}
