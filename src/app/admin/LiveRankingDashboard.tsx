"use client";

import { useActionState, useEffect, useState } from "react";
import type { RankingData } from "@/lib/ranking";
import type { RankRow } from "@/lib/scoring";
import { toggleEventSelesaiAction } from "./actions";
import { FormMessage, SubmitButton } from "@/components/FormBits";

export function LiveRankingDashboard({
  initial,
  eventMeta,
}: {
  initial: RankingData;
  eventMeta: string;
}) {
  const [data, setData] = useState<RankingData>(initial);
  const [isSelesai, setIsSelesai] = useState(initial.event.isSelesai);
  const [autoPoll, setAutoPoll] = useState(true);
  const [lastSync, setLastSync] = useState<Date>(() => new Date(initial.generatedAt));
  const [loading, setLoading] = useState(false);
  const [toggleState, toggleFormAction] = useActionState(toggleEventSelesaiAction, {});

  const eventId = data.event.id;

  const refresh = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/ranking?eventId=${eventId}`, { cache: "no-store" });
      if (res.ok) {
        const j = (await res.json()) as RankingData;
        setData(j);
        setIsSelesai(j.event.isSelesai);
        setLastSync(new Date());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!autoPoll) return;
    const iv = setInterval(() => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    }, 12_000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPoll, eventId]);

  return (
    <div className="space-y-6">
      {/* Header & kontrol event */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <p className="text-[0.75rem] uppercase tracking-[0.2em] text-gold-light font-bold">
            {data.event.nama}
            {eventMeta ? ` · ${eventMeta}` : ""}
          </p>
          <h1 className="font-title gold-text text-2xl font-bold sm:text-3xl">Ranking Live</h1>
          <p className="mt-0.5 text-xs text-muted" suppressHydrationWarning>
            Sinkronisasi terakhir: {lastSync.toLocaleTimeString("id-ID")} · {loading ? "memuat…" : "siap"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoPoll((a) => !a)}
            className={`btn btn-sm ${autoPoll ? "btn-gold" : "btn-ghost"}`}
          >
            {autoPoll ? "● Polling aktif (12s)" : "○ Polling jeda"}
          </button>
          <button type="button" onClick={refresh} className="btn btn-ghost btn-sm" disabled={loading}>
            Segarkan sekarang
          </button>
        </div>
      </div>

      {/* Status Event (Berlangsung vs Selesai) */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="label">Status Event Ini</span>
            <span className={`badge text-sm ${isSelesai ? "badge-gold" : "badge-ok"}`}>
              {isSelesai
                ? "Selesai · Terkunci Read-Only"
                : "Berlangsung · Juri dapat menilai & input dibuka"}
            </span>
          </div>
          <form action={toggleFormAction} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="eventId" value={eventId} />
            {isSelesai ? (
              <SubmitButton
                className="btn btn-ghost btn-sm border border-gold/60 text-gold-light"
                confirm={`Buka kembali event "${data.event.nama}" agar penilaian/data bisa diubah lagi?`}
              >
                Buka Kembali Event ▶
              </SubmitButton>
            ) : (
              <SubmitButton
                className="btn btn-danger btn-sm"
                confirm={`Tandai event "${data.event.nama}" SELESAI? Semua nilai akan dikunci (read-only).`}
              >
                Tandai Event Selesai ■
              </SubmitButton>
            )}
          </form>
        </div>
        <FormMessage state={toggleState} />
      </div>

      {/* Progres Juri */}
      <div className="card p-4">
        <h2 className="font-title text-base font-bold text-gold-light">Progres Juri Event Ini</h2>
        {data.progress.length === 0 ? (
          <p className="mt-2 text-sm text-warn">
            Belum ada juri aktif yang ditugaskan di event ini. Atur di menu <strong>Event</strong> atau <strong>Juri</strong>.
          </p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.progress.map((p) => {
              const pct = p.total > 0 ? Math.round((p.final / p.total) * 100) : 0;
              return (
                <div key={p.juriId} className="rounded-lg border border-line bg-panel p-3">
                  <div className="flex items-baseline justify-between">
                    <span className="font-medium text-cream">{p.nama}</span>
                    <span className="num text-xs text-muted">{p.kodeJuri}</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-bg">
                    <div className="h-full bg-gold transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="num mt-1.5 text-xs text-muted">
                    <span className="text-gold-light">{p.final}</span>/{p.total} final
                    {p.draft > 0 && ` · ${p.draft} draft`}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Peringkat Resmi */}
      <section aria-labelledby="h-resmi">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 id="h-resmi" className="font-title text-lg font-bold text-gold-light">
            Peringkat Resmi ({data.resmi.length})
          </h2>
          <p className="text-xs text-muted">
            Hanya karya yang sudah FINAL oleh seluruh {data.juri.length} juri aktif di event ini
          </p>
        </div>
        <RankingTable rows={data.resmi} data={data} showRank empty="Belum ada karya yang selesai dinilai semua juri." />
      </section>

      {/* Belum Lengkap */}
      {data.belumLengkap.length > 0 && (
        <section aria-labelledby="h-parsial">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 id="h-parsial" className="font-title text-lg font-bold text-warn">
              Belum Lengkap ({data.belumLengkap.length})
            </h2>
            <p className="text-xs text-muted">Menunggu juri lain submit final — belum masuk peringkat resmi</p>
          </div>
          <RankingTable rows={data.belumLengkap} data={data} showRank={false} empty="" />
        </section>
      )}

      {/* Belum Dinilai */}
      {data.belumDinilai.length > 0 && (
        <section aria-labelledby="h-belum">
          <h2 id="h-belum" className="font-title mb-2 text-lg font-bold text-muted">
            Belum Ada Nilai Final ({data.belumDinilai.length})
          </h2>
          <RankingTable rows={data.belumDinilai} data={data} showRank={false} empty="" />
        </section>
      )}
    </div>
  );
}

function RankingTable({
  rows,
  data,
  showRank,
  empty,
}: {
  rows: RankRow[];
  data: RankingData;
  showRank: boolean;
  empty: string;
}) {
  if (rows.length === 0) return <p className="card p-6 text-center text-sm text-muted">{empty}</p>;
  return (
    <div className="card table-wrap">
      <table className="tbl">
        <thead>
          <tr>
            {showRank && <th className="w-16">#</th>}
            <th>ID Karya</th>
            <th>Karya / Peserta</th>
            <th className="num">Juri</th>
            {data.juri.map((j) => (
              <th key={j.id} className="num text-right" title={j.nama}>
                {j.kodeJuri}
              </th>
            ))}
            {data.kriteria.map((k) => (
              <th key={k.id} className="num text-right" title={`${k.nama} (${k.bobotBp / 100}%)`}>
                {k.kode}
              </th>
            ))}
            <th className="num text-right">Total</th>
            <th className="num text-right">Rata-rata</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const byJuri = new Map(r.perJuri.map((p) => [p.juriId, p.skorText]));
            return (
              <tr key={r.karyaId} className={showRank && r.peringkat && r.peringkat <= 3 ? "bg-gold/5" : ""}>
                {showRank && (
                  <td className="num font-title text-lg font-bold text-gold-light">
                    {r.peringkat}
                    {r.seri && <span className="ml-1 badge badge-warn">SERI</span>}
                  </td>
                )}
                <td className="num font-semibold text-gold-light">{r.kodeKarya}</td>
                <td>
                  <div className="font-medium">{r.namaKarya}</div>
                  <div className="text-xs text-muted">
                    {r.namaPeserta} ({r.kodePeserta})
                  </div>
                </td>
                <td className="num">
                  <span className={`badge ${r.lengkap ? "badge-ok" : "badge-warn"}`}>
                    {r.juriFinal}/{r.juriTotal}
                  </span>
                </td>
                {data.juri.map((j) => (
                  <td key={j.id} className="num text-right text-muted">
                    {byJuri.get(j.id) ?? "—"}
                  </td>
                ))}
                {data.kriteria.map((k) => (
                  <td key={k.id} className="num text-right text-muted">
                    {r.perKriteriaRata[k.id] ?? "—"}
                  </td>
                ))}
                <td className="num text-right">{r.totalText}</td>
                <td className="num text-right font-title text-lg font-bold text-gold-light">{r.rataText}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
