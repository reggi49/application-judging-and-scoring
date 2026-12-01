"use client";

import { useActionState, useState } from "react";
import { saveKriteriaAction } from "../actions";
import { FormMessage, SubmitButton } from "@/components/FormBits";

type KriteriaRowDraft = {
  localKey: string;
  id: number | null;
  kode: string;
  nama: string;
  deskripsi: string;
  bobot: string;
};

export function KriteriaForm({
  eventId,
  kriteriaList,
  canEdit,
  lockReason,
}: {
  eventId: number;
  kriteriaList: { id: number; kode: string; nama: string; deskripsi: string; bobot: string }[];
  canEdit: boolean;
  lockReason?: string;
}) {
  const [state, formAction] = useActionState(saveKriteriaAction, {});
  const [rows, setRows] = useState<KriteriaRowDraft[]>(() =>
    kriteriaList.map((k, idx) => ({
      localKey: `existing-${k.id}-${idx}`,
      id: k.id,
      kode: k.kode,
      nama: k.nama,
      deskripsi: k.deskripsi,
      bobot: k.bobot,
    })),
  );

  const total = rows.reduce((sum, r) => {
    const num = parseFloat(r.bobot.replace(",", ".")) || 0;
    return sum + num;
  }, 0);

  const isValidTotal = rows.length > 0 && Math.abs(total - 100) < 0.001;

  const updateRow = (idx: number, patch: Partial<KriteriaRowDraft>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    if (!canEdit || rows.length >= 12) return;
    setRows((prev) => [
      ...prev,
      {
        localKey: `new-${Date.now()}-${prev.length}`,
        id: null,
        kode: `KRIT${prev.length + 1}`,
        nama: "",
        deskripsi: "",
        bobot: "0.00",
      },
    ]);
  };

  const removeRow = (idx: number) => {
    if (!canEdit || rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const rowsPayload = JSON.stringify(
    rows.map((r) => ({
      id: r.id,
      kode: r.kode,
      nama: r.nama,
      deskripsi: r.deskripsi,
      bobot: r.bobot,
    })),
  );

  return (
    <form action={formAction} className="card max-w-3xl space-y-5 p-5 sm:p-6">
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="rowsJson" value={rowsPayload} />

      {!canEdit && (
        <div className="rounded-lg border border-warn/50 bg-warn/10 p-3.5 text-sm text-warn">
          {lockReason ?? "Kriteria terkunci dan tidak dapat diubah."}
        </div>
      )}

      <div className="space-y-4">
        {rows.map((k, idx) => (
          <div key={k.localKey} className="rounded-lg border border-line bg-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="num text-xs font-bold text-muted">#{idx + 1}</span>
                <input
                  value={k.kode}
                  onChange={(e) => updateRow(idx, { kode: e.target.value.toUpperCase() })}
                  disabled={!canEdit}
                  maxLength={20}
                  aria-label="Kode kriteria"
                  placeholder="KODE"
                  className="w-32 rounded-md border border-gold/50 bg-panel2 px-2.5 py-1 text-xs font-mono font-bold uppercase text-gold-light focus:border-gold focus:outline-none"
                  required
                />
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor={`bobot_${k.localKey}`} className="text-xs uppercase tracking-wider text-muted">
                  Bobot (%)
                </label>
                <input
                  id={`bobot_${k.localKey}`}
                  className="input num w-24 text-right font-bold text-gold-light"
                  value={k.bobot}
                  disabled={!canEdit}
                  onChange={(e) => updateRow(idx, { bobot: e.target.value })}
                  required
                />
                {canEdit && rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    className="btn btn-danger btn-sm px-2.5 py-1.5 text-xs font-bold"
                    title="Hapus kriteria ini"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3">
              <label htmlFor={`nama_${k.localKey}`} className="label">
                Nama Kriteria *
              </label>
              <input
                id={`nama_${k.localKey}`}
                className="input"
                value={k.nama}
                onChange={(e) => updateRow(idx, { nama: e.target.value })}
                disabled={!canEdit}
                placeholder="Contoh: Kreativitas Design"
                required
              />
            </div>

            <div className="mt-3">
              <label htmlFor={`deskripsi_${k.localKey}`} className="label">
                Deskripsi / Panduan Penilaian
              </label>
              <textarea
                id={`deskripsi_${k.localKey}`}
                rows={2}
                className="input text-sm"
                value={k.deskripsi}
                onChange={(e) => updateRow(idx, { deskripsi: e.target.value })}
                disabled={!canEdit}
                placeholder="Panduan singkat untuk dewan juri..."
              />
            </div>
          </div>
        ))}
      </div>

      {canEdit && rows.length < 12 && (
        <div className="flex justify-start">
          <button type="button" onClick={addRow} className="btn btn-ghost btn-sm border border-gold/50 text-gold-light">
            + Tambah Kriteria Baru
          </button>
        </div>
      )}

      {/* Indikator Total Bobot */}
      <div className="flex items-center justify-between rounded-lg border border-line bg-panel2 p-4">
        <div>
          <span className="text-sm font-semibold text-cream">Total Bobot Keseluruhan</span>
          <p className="text-xs text-muted">Total harus tepat 100,00%</p>
        </div>
        <div className="text-right">
          <span
            className={`num font-title text-2xl font-bold ${
              isValidTotal ? "text-ok" : "text-danger"
            }`}
          >
            {total.toFixed(2)}%
          </span>
          {!isValidTotal && (
            <p className="text-[0.7rem] text-danger">Wajib tepat 100%</p>
          )}
        </div>
      </div>

      <FormMessage state={state} />

      {canEdit && (
        <SubmitButton className="btn btn-gold w-full" disabled={!isValidTotal}>
          Simpan Konfigurasi Kriteria
        </SubmitButton>
      )}
    </form>
  );
}
