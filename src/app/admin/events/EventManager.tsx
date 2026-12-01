"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createEventAction,
  selectAdminEventAction,
  toggleEventSelesaiAction,
  updateEventAction,
} from "../actions";
import type { ActionState } from "@/lib/action-state";
import { FormMessage, SubmitButton } from "@/components/FormBits";

export type EventListItem = {
  id: number;
  nama: string;
  tanggal: string | null;
  tanggalLabel: string;
  lokasi: string | null;
  isSelesai: boolean;
  pesertaCount: number;
  karyaCount: number;
  kriteriaCount: number;
  nilaiCount: number;
  juriIds: number[];
};

export type JuriMasterOption = {
  id: number;
  kodeJuri: string;
  nama: string;
  isActive: boolean;
};

export function EventManager({
  events,
  selectedEventId,
  juriOptions,
}: {
  events: EventListItem[];
  selectedEventId: number | null;
  juriOptions: JuriMasterOption[];
}) {
  const router = useRouter();
  const [createState, createFormAction] = useActionState(createEventAction, {});
  const [toggleState, toggleFormAction] = useActionState(toggleEventSelesaiAction, {});
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editJuriIds, setEditJuriIds] = useState<Set<number>>(new Set());
  const [createJuriIds, setCreateJuriIds] = useState<Set<number>>(
    () => new Set(juriOptions.filter((j) => j.isActive).map((j) => j.id)),
  );
  const [isPendingSwitch, startSwitch] = useTransition();

  const [editState, editFormAction, isEditPending] = useActionState(
    async (prev: ActionState, fd: FormData) => {
      const res = await updateEventAction(prev, fd);
      if (res.ok) {
        setEditingId(null);
        router.refresh();
      }
      return res;
    },
    {},
  );

  const openEdit = (ev: EventListItem) => {
    setEditingId(ev.id);
    setEditJuriIds(new Set(ev.juriIds));
  };

  const toggleCreateJuri = (id: number) => {
    setCreateJuriIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleEditJuri = (id: number) => {
    setEditJuriIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAndGo = (eventId: number) => {
    const fd = new FormData();
    fd.set("eventId", String(eventId));
    startSwitch(async () => {
      await selectAdminEventAction(fd);
      router.push("/admin");
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <FormMessage state={createState} />
      <FormMessage state={editState} />
      <FormMessage state={toggleState} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        {/* Daftar Event */}
        <section aria-label="Daftar Event" className="space-y-4">
          {events.length === 0 ? (
            <div className="card p-8 text-center text-muted">
              Belum ada event terdaftar. Buat event pertama melalui formulir di samping.
            </div>
          ) : (
            events.map((ev) => {
              const isSelected = ev.id === selectedEventId;
              const isEditing = editingId === ev.id;
              return (
                <article
                  key={ev.id}
                  className={`card p-5 transition-colors ${
                    isSelected ? "border-2 border-gold shadow-lg" : "border-line"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="num rounded bg-panel2 px-2 py-0.5 text-xs font-bold text-muted">
                          #{ev.id}
                        </span>
                        <span className={`badge text-xs ${ev.isSelesai ? "badge-gold" : "badge-ok"}`}>
                          {ev.isSelesai ? "Selesai · Read-only" : "Berlangsung"}
                        </span>
                        {isSelected && (
                          <span className="badge badge-warn text-xs">Sedang Dikelola</span>
                        )}
                      </div>
                      <h2 className="font-title gold-text mt-2 text-xl font-bold break-words">
                        {ev.nama}
                      </h2>
                      <p className="mt-1 text-sm text-[#ded7c8]">
                        {[
                          ev.tanggalLabel ? `Tanggal: ${ev.tanggalLabel}` : "Tanggal: belum diisi",
                          ev.lokasi ? `Lokasi: ${ev.lokasi}` : "Lokasi: belum diisi",
                        ].join(" · ")}
                      </p>
                    </div>
                  </div>

                  {/* Statistik ringkas */}
                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-lg border border-line bg-panel2/60 p-2.5 text-center">
                      <div className="text-[10px] uppercase tracking-wider text-muted">Peserta / Karya</div>
                      <div className="num text-base font-bold text-white">
                        {ev.pesertaCount} / {ev.karyaCount}
                      </div>
                    </div>
                    <div className="rounded-lg border border-line bg-panel2/60 p-2.5 text-center">
                      <div className="text-[10px] uppercase tracking-wider text-muted">Kriteria</div>
                      <div className="num text-base font-bold text-gold-light">{ev.kriteriaCount}</div>
                    </div>
                    <div className="rounded-lg border border-line bg-panel2/60 p-2.5 text-center">
                      <div className="text-[10px] uppercase tracking-wider text-muted">Juri Bertugas</div>
                      <div className="num text-base font-bold text-white">{ev.juriIds.length}</div>
                    </div>
                    <div className="rounded-lg border border-line bg-panel2/60 p-2.5 text-center">
                      <div className="text-[10px] uppercase tracking-wider text-muted">Nilai Masuk</div>
                      <div className="num text-base font-bold text-[#a3f7bf]">{ev.nilaiCount}</div>
                    </div>
                  </div>

                  {/* Form Edit */}
                  {isEditing ? (
                    <form action={editFormAction} className="mt-4 space-y-3 rounded-xl border border-gold/50 bg-[#1a1712] p-4">
                      <input type="hidden" name="id" value={ev.id} />
                      <input type="hidden" name="includeJuri" value="1" />
                      <div>
                        <label htmlFor={`edit-nama-${ev.id}`} className="label text-xs">
                          Nama Event *
                        </label>
                        <input
                          id={`edit-nama-${ev.id}`}
                          name="nama"
                          defaultValue={ev.nama}
                          className="input text-sm font-semibold"
                          required
                          minLength={3}
                          maxLength={160}
                        />
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor={`edit-tgl-${ev.id}`} className="label text-xs">
                            Tanggal Event
                          </label>
                          <input
                            id={`edit-tgl-${ev.id}`}
                            name="tanggal"
                            type="date"
                            defaultValue={ev.tanggal ?? ""}
                            className="input text-sm"
                          />
                        </div>
                        <div>
                          <label htmlFor={`edit-lok-${ev.id}`} className="label text-xs">
                            Lokasi Event
                          </label>
                          <input
                            id={`edit-lok-${ev.id}`}
                            name="lokasi"
                            defaultValue={ev.lokasi ?? ""}
                            placeholder="Contoh: ICE BSD, Tangerang"
                            className="input text-sm"
                            maxLength={160}
                          />
                        </div>
                      </div>

                      <div>
                        <p className="label text-xs mb-1.5">Checklist Dewan Juri Event Ini</p>
                        <div className="grid gap-1.5 sm:grid-cols-2">
                          {juriOptions.map((j) => (
                            <label
                              key={j.id}
                              className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-panel2/70 px-3 py-2 text-xs font-semibold text-white hover:border-gold/60"
                            >
                              <input
                                type="checkbox"
                                name="juriIds"
                                value={j.id}
                                checked={editJuriIds.has(j.id)}
                                onChange={() => toggleEditJuri(j.id)}
                                className="h-4 w-4 accent-gold cursor-pointer"
                              />
                              <span className="num text-gold-light font-bold">{j.kodeJuri}</span>
                              <span className="truncate">{j.nama}</span>
                              {!j.isActive && <span className="text-[10px] text-warn">(Nonaktif)</span>}
                            </label>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          disabled={isEditPending}
                          className="btn btn-ghost btn-sm"
                        >
                          Batal
                        </button>
                        <button type="submit" disabled={isEditPending} className="btn btn-gold btn-sm">
                          {isEditPending ? "Menyimpan…" : "Simpan Perubahan"}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => selectAndGo(ev.id)}
                          disabled={isPendingSwitch}
                          className={`btn btn-sm font-bold ${isSelected ? "btn-gold" : "btn-ghost border border-gold/50 text-gold-light"}`}
                        >
                          {isSelected ? "Buka Dashboard Event" : "Kelola Event Ini"}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(ev)}
                          className="btn btn-ghost btn-sm border border-line"
                        >
                          Edit Info & Juri
                        </button>
                      </div>

                      <form action={toggleFormAction}>
                        <input type="hidden" name="eventId" value={ev.id} />
                        <SubmitButton
                          className={`btn btn-sm ${ev.isSelesai ? "btn-ghost border border-gold/60 text-gold-light" : "btn-danger"}`}
                          confirm={
                            ev.isSelesai
                              ? `Buka kembali event "${ev.nama}" agar juri & admin bisa mengedit lagi?`
                              : `Tandai event "${ev.nama}" SELESAI? Semua nilai, kriteria, dan data karya pada event ini akan dikunci (read-only).`
                          }
                        >
                          {ev.isSelesai ? "Buka Kembali" : "Tandai Selesai ■"}
                        </SubmitButton>
                      </form>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>

        {/* Form Buat Event Baru */}
        <section>
          <form action={createFormAction} className="card space-y-4 p-5 shadow-xl lg:sticky lg:top-28">
            <div>
              <h2 className="font-title gold-text text-xl font-bold">+ Buat Event Baru</h2>
              <p className="mt-1 text-xs text-[#ded7c8]">
                Event lama tetap tersimpan utuh. Event baru otomatis menyalin 4 kriteria default dan mulai dari slot 001.
              </p>
            </div>

            <div>
              <label htmlFor="ev-nama" className="label">
                Nama Event *
              </label>
              <input
                id="ev-nama"
                name="nama"
                className="input"
                placeholder="Misal: MBtech RWSA 2026 Seri Bandung"
                required
                minLength={3}
                maxLength={160}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ev-tanggal" className="label">
                  Tanggal Event
                </label>
                <input id="ev-tanggal" name="tanggal" type="date" className="input" />
              </div>
              <div>
                <label htmlFor="ev-lokasi" className="label">
                  Lokasi
                </label>
                <input
                  id="ev-lokasi"
                  name="lokasi"
                  className="input"
                  placeholder="Kota / Venue"
                  maxLength={160}
                />
              </div>
            </div>

            <div>
              <label htmlFor="ev-slots" className="label">
                Jumlah Slot Nomor Awal (001–N)
              </label>
              <input
                id="ev-slots"
                name="initialSlots"
                type="number"
                min={0}
                max={250}
                defaultValue={100}
                className="input num"
              />
              <p className="mt-1 text-xs text-muted">
                Isi `0` bila ingin mendaftarkan peserta satu per satu secara manual, atau `100` untuk menyiapkan slot nomor `001–100`.
              </p>
            </div>

            <div>
              <p className="label mb-1.5">Tugaskan Dewan Juri</p>
              {juriOptions.length === 0 ? (
                <p className="text-xs text-warn">Belum ada akun juri di Master Juri.</p>
              ) : (
                <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                  {juriOptions.map((j) => (
                    <label
                      key={j.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-line bg-panel2/60 px-3 py-2 text-xs font-semibold text-white hover:border-gold/60"
                    >
                      <input
                        type="checkbox"
                        name="juriIds"
                        value={j.id}
                        checked={createJuriIds.has(j.id)}
                        onChange={() => toggleCreateJuri(j.id)}
                        className="h-4 w-4 accent-gold cursor-pointer"
                      />
                      <span className="num font-bold text-gold-light">{j.kodeJuri}</span>
                      <span className="flex-1 truncate">{j.nama}</span>
                      {!j.isActive && <span className="text-[10px] text-warn">(Nonaktif)</span>}
                    </label>
                  ))}
                </div>
              )}
            </div>

            <SubmitButton className="btn btn-gold w-full py-3 font-extrabold">
              Buat Event Baru
            </SubmitButton>
          </form>
        </section>
      </div>
    </div>
  );
}
